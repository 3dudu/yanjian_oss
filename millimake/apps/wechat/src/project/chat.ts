import type { ChatInput, JobResult } from "../../../../web3d/src/ai/types.ts";
import type { ChatPayload, ChatReply, SavedChat } from "../../../../web3d/src/ai/session.ts";
import { FONT } from "../../../../web3d/src/engine/script.ts";
import type { AiResponse, AiTransport } from "./ai-client.ts";
import type { Session } from "./session.ts";
import { newId, type ProjectStore } from "./store.ts";

/** 与手机应用的格式相同 */
export interface ChatMessage {
  id: string; role: "user" | "assistant"; text: string; errorKey?: string;
  /** 这条回复生成的那一步 */ revId?: string; seq?: number; before?: number[]; after?: number[];
  /** 生成期间模型有改动，等用户决定是否应用的代码 */ script?: string;
}
/** 还没有结果的请求。每一步都先存盘，被关闭后从这里继续 */
export interface PendingJob { jobId: string; text: string; baseRev: string; /** 共用模块给出的进度，没有时从头开始 */ state?: SavedChat; /** 已收到、还没有处理完的回复 */ response?: AiResponse }
export interface ChatData { messages: ChatMessage[]; pending: PendingJob | null }

export interface ChatHost {
  /** ChatEngine.handle */
  step(p: ChatPayload): Promise<ChatReply>;
  /** 用生成的代码新建项目。id 固定为对话的 ID：中途被关闭后重来，不会建出两个 */
  create(r: JobResult, request: string, id: string): Promise<Session>;
  /** 打印机规格，和新建模型用的孔径补偿 */
  context(): { printer: NonNullable<ChatInput["printer"]>; holeComp: number };
  /** 用户同意把内容发给服务器 */
  allowed(): boolean;
  whenShown(): Promise<void>;
  loadFont(): Promise<void>;
}
class AiError extends Error { constructor(readonly code: string) { super(code); } }

const HISTORY = 8, KEEP_MESSAGES = 100;
const ENGINE_ERRORS = ["SCRIPT", "GLYPH", "NOT_WATERTIGHT", "TOO_LARGE", "TIMEOUT"];
/** 重试没有用，直接结束；其余的保留请求，可以重试 */
const FINAL = ["NOT_FOUND", "UNSOLVED", "CONTENT", "OFF_TOPIC"];
const CONTENT_KEY = "chat.error_content";
const KEYS: Record<string, string> = {
  OFFLINE: "chat.error_offline", BUSY: "chat.error_busy", RATE_LIMIT: "chat.error_busy", ACTIVE_JOB: "chat.error_active", UNSOLVED: "chat.error_unsolved",
  DAILY_LIMIT: "chat.error_limit", BUDGET: "chat.error_budget", UPGRADE: "chat.error_upgrade", CONSENT: "ai.error_consent", CONTENT: CONTENT_KEY, VIEW: "chat.error_engine", OFF_TOPIC: "chat.error_topic",
};
const errorKey = (code: string): string => KEYS[code] ?? "chat.error_server";
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 新建一次对话的数据：先存盘，再打开工作区去发送 */
export const startChat = (text: string): ChatData => ({ messages: [{ id: newId(), role: "user", text }], pending: { jobId: newId(), text, baseRev: "" } });

/**
 * 一个项目的对话，规则与手机应用的 ChatSession 一致，只用官方服务。生成、试算和修正的规则都在共用模块里。
 * 发请求前、收到回复后都先存盘：任何时刻被关闭，重新打开后都从那一步继续，不重复占用次数。
 * 新建项目时还没有工作区（session 为 null），生成成功后由 create 建立。
 */
export class ChatSession {
  messages: ChatMessage[];
  pending: PendingJob | null;
  /** 空表示空闲；否则为 chat.status_ 后面的部分 */
  status = "";
  /** 没能继续的原因，等用户点重试；此时 pending 仍在 */
  offline = "";
  onChange: () => void = () => {};
  private stopped = "";
  private closed = false;

  constructor(private readonly api: AiTransport, private readonly host: ChatHost, private readonly store: ProjectStore, public session: Session | null) {
    const saved = store.loadChat(session?.id ?? "");
    this.messages = saved?.messages ?? [];
    this.pending = saved?.pending ?? null;
  }

  get idle(): boolean { return !this.status && !this.pending; }
  close(): void { this.closed = true; }

  async send(text: string): Promise<void> {
    text = text.trim();
    if (!this.idle || !text) return;
    this.add({ id: newId(), role: "user", text });
    this.pending = { jobId: newId(), text, baseRev: this.revId };
    this.save();
    await this.resume();
  }

  /** 继续未完成的请求。打开项目时和点重试时调用 */
  async resume(): Promise<void> {
    const job = this.pending;
    if (!job || this.status) return;
    this.offline = "";
    this.set("sending");
    try { await this.follow(job); } catch (e) {
      if (this.isLive(job)) {
        const code = e instanceof AiError ? e.code : "VIEW"; // 其余都是引擎没有响应，进度已存盘，可以重试
        console.warn("chat stopped", code, e);
        if (FINAL.includes(code)) this.fail(job, code); else { this.offline = errorKey(code); this.stopped = code; }
      }
    } finally {
      if (this.pending === job || !this.pending) this.set("");
    }
  }

  /** 回到前台：上次因断网停下的自动继续，其他情况等用户点重试 */
  wake(): void { if (this.offline && this.stopped === "OFFLINE") void this.resume(); }

  /** 立即停止等待；后端是否收到取消不影响本地 */
  cancel(): void {
    const job = this.pending;
    if (!job) return;
    this.finish({ id: job.jobId, role: "assistant", text: "", errorKey: "chat.cancelled" });
    this.offline = "";
    this.set("");
    this.api.cancel(job.jobId);
  }

  /** 应用之前因模型有改动而没有自动应用的结果 */
  async applyLater(id: string): Promise<boolean> {
    const w = this.session, i = this.messages.findIndex((m) => m.id === id), m = this.messages[i];
    if (!w || !m?.script || !this.idle) return false;
    this.set("applying");
    const before = w.metrics.size, asked = this.messages.slice(0, i).reverse().find((x) => x.role === "user")?.text ?? "";
    let ok = false;
    try { ok = await w.applyChat(m.script, asked, m.id) === ""; } catch (e) { console.warn("apply failed", e); }
    if (this.closed) return ok;
    if (ok) { this.messages = this.messages.map((x) => (x === m ? this.applied(m.id, m.text, before, w) : x)); this.save(); }
    this.set("");
    return ok;
  }

  /** 每次等待之后都先看 isLive：页面可能已关闭，这时什么都不能再写 */
  private async follow(job: PendingJob): Promise<void> {
    let step = await this.next(job);
    for (;;) {
      if (!this.isLive(job)) return;
      if (step.error) { this.advance(job, step.state); throw new AiError(step.error); }
      if (!step.call) {
        if (!step.done) { this.api.report(job.jobId, 1, false); return this.fail(job, "UNSOLVED"); }
        this.set("applying");
        const problem = await this.accept(job, step.done);
        if (problem === null) return;
        if (!problem) return this.api.report(job.jobId, step.parts ?? 0, true);
        console.warn("result rejected", problem);
        this.set("fixing");
        step = await this.next(job, step.state, problem); // 此时不存盘：中途被关闭的话，重新处理已存的回复会再走到这里
        continue;
      }
      this.advance(job, step.state);
      if (!this.host.allowed()) throw new AiError("CONSENT");
      this.set(step.call.phase);
      const response = await this.api.send(job.jobId, step.call);
      if (!this.isLive(job)) return;
      if (response.error === "offline") throw new AiError("OFFLINE");
      job.response = response;
      this.save();
      this.set("checking");
      step = await this.next(job);
    }
  }

  /** 交给共用模块走一步。没有回复时重新取得这一轮的请求 */
  private async next(job: PendingJob, state = job.state, rejected?: string): Promise<ChatReply> {
    const p: ChatPayload = { provider: { kind: "official" } };
    if (!state) p.input = this.input(job);
    else {
      p.state = state;
      if (rejected !== undefined) p.rejected = rejected; else if (job.response) p.response = job.response as ChatPayload["response"];
    }
    // 只有用到立体字时才下载字库；试算时才发现没有，会被当成代码的错
    if (`${job.response?.body}${JSON.stringify(state?.chat.usable)}${p.input?.script}${state?.chat.input.script}`.includes(FONT)) {
      try { await this.host.loadFont(); } catch (e) { console.warn(e); throw new AiError("OFFLINE"); }
    }
    for (let left = 1; ; left--) {
      await this.host.whenShown(); // 在后台不能建 Worker
      try { return await this.host.step(p); } catch (e) { if (!left || !this.isLive(job)) throw e; }
    }
  }
  private advance(job: PendingJob, state: SavedChat): void { job.state = state; delete job.response; this.save(); }

  /** 返回空字符串表示已处理完，null 表示页面已关闭、留给下次处理；否则为引擎的报错 */
  private async accept(job: PendingJob, r: JobResult): Promise<string | null> {
    if (r.action === "answer") { this.finish({ id: job.jobId, role: "assistant", text: r.reply }); return ""; }
    await this.host.whenShown();
    let w = this.session;
    if (!w) {
      try { w = await this.host.create(r, job.text, job.jobId); } catch (e) { return this.isLive(job) ? this.explain(job, e) : null; }
      if (!this.isLive(job)) return null;
      this.session = w;
      this.finish(this.applied(job.jobId, r.reply, [], w));
      this.store.clearNewChat();
      return "";
    }
    for (;;) {
      while (["loading", "adjusting", "restoring"].includes(w.status) && this.isLive(job)) await pause(100); // 等正在进行的调参结束
      if (!this.isLive(job)) return null;
      if (w.status === "failed") throw new AiError("VIEW");
      if (this.revId !== job.baseRev && this.revId !== job.jobId) { this.finish({ id: job.jobId, role: "assistant", text: r.reply, script: r.script }); return ""; }
      const before = this.revId === job.jobId ? [] : w.metrics.size;
      let error: string;
      try { error = await w.applyChat(r.script, job.text, job.jobId); } catch (e) { return this.isLive(job) ? this.explain(job, e) : null; }
      if (!this.isLive(job)) return null; // 已经记成一步的，下次打开时按同一个 ID 认出来
      if (error === "busy") continue;
      this.finish(error ? { id: job.jobId, role: "assistant", text: "", errorKey: error } : this.applied(job.jobId, r.reply, before, w));
      return "";
    }
  }
  /** 引擎的报错交给模型修正；引擎没有响应、下载失败的留着重试；其余是存储问题，改代码没有用 */
  private explain(job: PendingJob, e: unknown): string {
    const { code = "", message } = e as { code?: string; message: string };
    if (ENGINE_ERRORS.includes(code)) return message || code;
    if (code === "TRAP") throw new AiError("VIEW");
    if (code === "DOWNLOAD") throw new AiError("OFFLINE");
    console.error(e);
    this.finish({ id: job.jobId, role: "assistant", text: "", errorKey: "error.save" });
    return "";
  }

  private applied(id: string, text: string, before: number[], w: Session): ChatMessage { return { id, role: "assistant", text, revId: w.rev?.id, seq: w.rev?.seq, before, after: w.metrics.size }; }

  private input(job: PendingJob): ChatInput {
    const w = this.session, { printer, holeComp } = this.host.context(), past = this.messages.filter((m, i, all) => m.text && ![CONTENT_KEY, "chat.error_topic"].includes(all[i + 1]?.errorKey ?? "")); // 没通过检测或与建模无关的话不再带上
    if (past.length && past[past.length - 1].role === "user") past.pop(); // 本次请求单独发送
    return {
      text: job.text, script: w?.source ?? "", ...(w ? { size: w.metrics.size } : {}), holeComp: w?.rev?.holeComp ?? holeComp, printer, assets: Object.keys(w?.assets ?? {}), locale: "zh-Hans",
      history: past.slice(-HISTORY).map(({ role, text }) => ({ role, text })),
    };
  }

  private get revId(): string { return this.session?.rev?.id ?? ""; }
  private isLive(job: PendingJob): boolean { return !this.closed && this.pending === job; }
  private set(status: string): void { this.status = status; if (!this.closed) this.onChange(); }
  private fail(job: PendingJob, code: string): void { this.finish({ id: job.jobId, role: "assistant", text: "", errorKey: errorKey(code) }); }
  private finish(m: ChatMessage): void { this.pending = null; this.add(m); this.save(); }
  private add(m: ChatMessage): void { this.messages = [...this.messages, m].slice(-KEEP_MESSAGES); }
  /** 存不下时对话仍可继续，只是关闭后不保留 */
  private save(): void { try { this.store.saveChat(this.session?.id ?? "", { messages: this.messages, pending: this.pending }); } catch (e) { console.error("chat not saved", e); } }
}
