import type { EngineClient } from "../engine/client.ts";
import type { FontFiles } from "../engine/font.ts";
import { advance, begin, type ChatState, type Reply, type Step } from "./chat.ts";
import { ClientChecker } from "./checker.ts";
import { promptVersion, SPEC_TOPICS, systemPrompt } from "./prompt.ts";
import { cost, parseResponse, requestFor, type AiErrorCode, type Provider } from "./provider.ts";
import type { ChatInput, JobResult, Usage } from "./types.ts";

const RETRIES = 2, DELAY_MS = 2_000;

/** 外壳只负责存取，不解读 */
export interface SavedChat { v: 1; chat: ChatState; /** 思考超时，这一轮直接作答 */ direct?: boolean; /** 服务不认可选参数 */ minimal?: boolean; /** 这一轮因繁忙已重试的次数 */ tries?: number; /** 已要求调用模型的总次数 */ calls: number }
/** 开始：input。交回结果：state 加 response。只有 state：重新取得这一轮的请求。rejected：结果应用时的报错 */
export interface ChatPayload {
  provider: Provider; input?: ChatInput; state?: SavedChat;
  response?: { status: number; body: string } | { error: "offline" | "timeout" };
  rejected?: string;
}
export interface ChatReply {
  state: SavedChat;
  /** 请先存盘 state，再发送。url 省略时发给官方服务 */ call?: { round: number; url?: string; body: string; timeoutMs: number; /** 先等这么久再发 */ delayMs?: number; /** 第几次调用，与 used.call 对应 */ call: number; /** 这一轮在做什么，供显示进度 */ phase: "generating" | "checking" | "fixing" };
  /** null 表示解决不了 */ done?: JobResult | null; /** 完成时的零件数；0 表示只是回答 */ parts?: number;
  /** 这一轮没有推进，用返回的 state 可以重试 */ error?: AiErrorCode;
  /** 刚完成的这次调用的用量，未知时各项为 null。call 是第几次调用，用来避免重复记录。没有调用则省略 */ used?: { call: number; cost: number | null } & { [K in keyof Usage]: number | null };
}

export class ChatEngine {
  private engine: EngineClient | null = null;
  private system?: Promise<string>;
  constructor(private readonly make: () => EngineClient, private readonly font: (() => Promise<FontFiles>) | null) {}

  /** 单独的引擎，用完即释放：等模型回复可能要几分钟，不占内存 */
  private use(): EngineClient { return (this.engine ??= this.make()); }
  private release(): void { this.engine?.dispose(); this.engine = null; }

  private tail: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  /** 逐个处理：几次对话共用一个引擎，同时进行会互相读到对方的模型 */
  handle(p: ChatPayload, files: Record<string, Uint8Array>): Promise<ChatReply> {
    this.waiting++;
    const run = this.tail.then(() => this.step(p, files)).finally(() => { if (--this.waiting === 0) this.release(); });
    this.tail = run.catch(() => {});
    return run;
  }

  private prompt(): Promise<string> {
    return (this.system ??= (async () => { const all = []; for (const t of SPEC_TOPICS) all.push(await this.use().spec(t)); return systemPrompt(all.join("\n\n")); })().catch((e) => { this.system = undefined; throw e; }));
  }

  private async step(p: ChatPayload, files: Record<string, Uint8Array>): Promise<ChatReply> {
    if (p.input) return this.call({ v: 1, chat: begin(p.input), calls: 1 }, p.provider);
    const saved = p.state;
    if (!saved || saved.v !== 1) throw new Error("unknown chat state");
    if (p.rejected === undefined && !p.response) return this.call(saved, p.provider);
    const lost = saved.chat.input.assets.filter((a) => !(a in files));
    if (lost.length) throw new Error(`missing files: ${lost.join(", ")}`);
    const next = async (reply: Reply) => this.next(await advance(saved.chat, reply, new ClientChecker(this.use(), this.font, files)), saved, p.provider);
    if (p.rejected !== undefined) return next({ rejected: p.rejected });

    const { response, provider } = p, failed = "error" in response! ? response.error : null, official = provider.kind === "official";
    if (failed === "offline") return { state: saved, error: "OFFLINE" };
    const a = failed ? { error: "BUSY" as const } : parseResponse(provider, (response as { status: number }).status, (response as { body: string }).body);
    const u = "usage" in a ? a.usage : undefined;
    // 有回复、有用量或超时，说明模型确实运行过
    const billed: Pick<ChatReply, "used"> = failed || "text" in a || u ? { used: { call: saved.calls, ...(u ?? { cached: null, input: null, output: null }), cost: provider.kind === "official" ? null : cost(provider.price, u, new Date()) } } : {};
    const again = async (change: Partial<SavedChat>, delayMs?: number): Promise<ChatReply> => { const r = await this.call({ ...saved, ...change, calls: saved.calls + 1 }, provider); return { ...r, call: { ...r.call!, ...(delayMs ? { delayMs } : {}) }, ...billed }; };

    if (!("error" in a)) return { ...await next(a), ...billed };
    if (failed && provider.kind === "deepseek" && !saved.direct) return again({ direct: true });
    if (a.error === "BAD_REQUEST" && !official && !saved.minimal) return again({ minimal: true });
    const tries = saved.tries ?? 0;
    if (!failed && !official && (a.error === "BUSY" || a.error === "RATE_LIMIT") && tries < RETRIES) return again({ tries: tries + 1 }, DELAY_MS * 2 ** tries);
    if (!saved.chat.usable) return { state: billed.used ? { ...saved, calls: saved.calls + 1 } : saved, error: a.error, ...billed }; // 收过费的调用要换编号，重试才会另记一次
    return { ...await next({ failed: true }), ...billed }; // 核对时服务出错，不影响已有结果
  }

  private async next(s: Step, { minimal, calls }: SavedChat, provider: Provider): Promise<ChatReply> {
    const state: SavedChat = { v: 1, chat: s.state, calls, ...(minimal ? { minimal } : {}) };
    return "call" in s ? this.call({ ...state, calls: calls + 1 }, provider) : { state, done: s.done, parts: s.done?.action === "answer" ? 0 : s.state.parts.length };
  }

  private async call(state: SavedChat, provider: Provider): Promise<ChatReply> {
    const system = await this.prompt();
    return { state, call: { round: state.chat.rounds, call: state.calls, phase: state.chat.rounds === 1 ? "generating" : state.chat.usable ? "checking" : "fixing", ...requestFor(provider, { system, promptVersion: promptVersion(system), messages: state.chat.messages, direct: !!state.direct, minimal: !!state.minimal }) } };
  }
}
