// 对话建模的编排：生成 → 试算 → 修正或核对。纯逻辑，不发请求、不存盘。
// 每一步返回新的 state（可直接转成 JSON），调用方先存盘再调用模型，中断后用同一个 state 继续
import type { PartReport } from "@millimake/protocol";
import { fixPrompt, layoutPrompt, reviewPrompt, userPrompt, type Floating } from "./prompt.ts";
import { MAX_SCRIPT, type ChatInput, type CheckResult, type JobResult, type Message, type Usage } from "./types.ts";

export interface Checker {
  /** 能读取导入的文件。不能时，含导入文件的项目不试算 */ readonly assets?: boolean;
  check(script: string, holeComp: number): Promise<CheckResult>;
  /** 把算不出来的滑杆范围收窄到可用的位置 */ narrow(script: string, holeComp: number): Promise<string>;
}

/** 生成、核对和修正合计的上限 */
export const ROUNDS = 4;

/** 只带最近几条对话；保存的回复最长多少字符，正常的回复远小于它 */
const MAX_TURNS = 8, MAX_REPLY = 40_000;

export interface ChatState {
  v: 1; input: ChatInput;
  /** 不含系统提示词 */ messages: Message[];
  /** 已要求调用模型的次数 */ rounds: number;
  usage: Usage;
  /** 每轮失败的原因，供评测分析 */ problems: string[];
  /** 最后由程序收窄了滑杆范围 */ narrowed: boolean;
  /** 最近一次能用的结果；之后的修改算不出来时采用 */ usable: JobResult | null;
  /** usable 没有断开或穿插 */ clean: boolean;
  /** usable 的滑杆问题 */ sliders: string[];
  /** 上一个能算出来的版本 */ parts: PartReport[];
  /** 修改前的模型中悬空的零件，需要时才试算；null 表示原来的代码算不出来 */ before?: { floating: Floating[]; parts: PartReport[] } | null;
}
export type Reply =
  | { text: string; usage?: Usage | null }
  /** 调用失败且不再重试 */ | { failed: true }
  /** 结果在应用时算不出来，附报错 */ | { rejected: string };
export type Step = { state: ChatState; call: true } | { state: ChatState; /** 解决不了时为 null */ done: JobResult | null };

export function begin(input: ChatInput): ChatState {
  input = { ...input, history: input.history.slice(-MAX_TURNS) };
  return { v: 1, input, messages: [{ role: "user", content: userPrompt(input) }], rounds: 1, usage: { cached: 0, input: 0, output: 0 }, problems: [], narrowed: false, usable: null, clean: false, sliders: [], parts: [] };
}

/** 交回模型的回复，得到下一步。不改动传入的 state，同一步可以重做 */
export async function advance(old: ChatState, reply: Reply, checker: Checker): Promise<Step> {
  const s = JSON.parse(JSON.stringify(old)) as ChatState;
  const ask = (content: string) => { s.messages.push({ role: "user", content }); };
  const fail = (problem: string) => { s.problems.push(problem); ask(fixPrompt(problem.slice(0, 2000))); };
  const finish = async (): Promise<Step> => {
    if (s.usable && s.sliders.length) { // 模型没有修好：收窄范围，保证滑杆拖到头也能用
      s.narrowed = true;
      s.usable.script = await checker.narrow(s.usable.script, s.input.holeComp);
      s.sliders = [];
    }
    return { state: s, done: s.usable };
  };
  const next = async (): Promise<Step> => { if (s.rounds >= ROUNDS) return finish(); s.rounds++; return { state: s, call: true }; };

  if ("failed" in reply) return finish();
  if ("rejected" in reply) {
    s.usable = null; s.clean = false; s.sliders = []; s.parts = [];
    if (s.messages[s.messages.length - 1].role === "user" && s.messages.length > 1) s.messages.pop(); // 核对请求没有得到回复，换成报错
    fail(reply.rejected);
    return next();
  }
  if (reply.usage) for (const k of ["cached", "input", "output"] as const) s.usage[k] += reply.usage[k];
  s.messages.push({ role: "assistant", content: reply.text.slice(0, MAX_REPLY) });
  const r = parseReply(reply.text);
  if (!r) { fail("The reply was not the required JSON object, or the script was missing or too long."); return next(); }
  if (r === "ok" || r.action === "answer") {
    if (s.usable) return finish();
    if (r !== "ok") return { state: s, done: r };
    fail("There is no script to confirm yet.");
    return next();
  }
  if (s.input.assets.length && !checker.assets) return { state: s, done: r };

  const c = await checker.check(r.script, s.input.holeComp), good = c.ok && !c.findings.length;
  if (c.ok && (good || !s.clean)) { // 有断开或穿插的版本，不取代没有问题的
    s.usable = { ...r, size: c.metrics.size, verified: true };
    s.sliders = c.sliders; s.clean = good;
  }
  if (!c.ok) { fail(c.message); return next(); }
  const previous = s.parts;
  s.parts = c.parts;
  s.problems.push(...c.sliders);
  const floating = await misplaced(s, c, checker);
  if (c.findings.length) fail([...c.findings.map((f) => `${f.part}: ${f.message}`), ...(floating.length ? [layoutPrompt(floating)] : [])].join("\n"));
  else {
    s.problems.push(...floating.map((f) => `${f.part}: floating at ${f.z}`));
    ask(reviewPrompt(c, { floating, before: previous, editing: !!s.input.script }));
  }
  return next();
}

/** 悬空的零件。修改已有模型时，原来就悬空的不算 */
async function misplaced(s: ChatState, c: Extract<CheckResult, { ok: true }>, checker: Checker): Promise<Floating[]> {
  if (!c.floating.length || !s.input.script) return c.floating;
  if (s.before === undefined) {
    const b = await checker.check(s.input.script, s.input.holeComp);
    s.before = b.ok ? { floating: b.floating, parts: b.parts } : null;
  }
  if (!s.before) return []; // 不知道原来怎么摆，就不要求重摆
  const { floating, parts } = s.before, size = (list: PartReport[], name: string) => [...(list.find((p) => p.name === name)?.size ?? [])].sort((a, b) => a - b);
  const known = new Set(parts.map((p) => p.name)), now = new Set(c.parts.map((p) => p.name));
  /** 改了名：原来的悬空零件不见了，高度和尺寸却相同 */
  const renamed = (f: Floating) => !known.has(f.part) && floating.some((o) => !now.has(o.part) && Math.abs(o.z - f.z) < 0.01 && size(parts, o.part).every((n, i) => Math.abs(n - size(c.parts, f.part)[i]) < 0.01));
  return c.floating.filter((f) => !floating.some((o) => o.part === f.part) && !renamed(f));
}

function parseReply(text: string): JobResult | "ok" | null {
  let r: Record<string, unknown>;
  try { r = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch { return null; }
  if (typeof r !== "object" || r === null) return null;
  if (r.action === "ok") return "ok";
  if (typeof r.reply !== "string") return null;
  const reply = r.reply.trim().slice(0, 1000), name = typeof r.name === "string" ? r.name.trim().slice(0, 40) : "";
  if (r.action === "answer") return reply ? { action: "answer", reply, name: "", script: "", verified: false } : null;
  if (r.action !== "model" || typeof r.script !== "string" || !r.script.trim() || r.script.length > MAX_SCRIPT) return null;
  return { action: "model", reply, name, script: r.script.trim(), verified: false };
}
