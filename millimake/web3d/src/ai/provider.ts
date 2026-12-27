// 大模型服务的差异都收在这里：请求正文、回复、错误码和单价。不含密钥，请求头由外壳添加
import type { Message, Usage } from "./types.ts";

/** 每百万 token 的价格（元）；peak 为高峰时段的倍数 */
export interface Price { cached: number; input: number; output: number; peak?: number }
export type ModelKind = "deepseek" | "zhipu" | "openai";
export type Provider = { kind: "official" } | { kind: ModelKind; baseUrl: string; model: string; price?: Price };
export type AiErrorCode =
  | "BAD_KEY" | "NO_BALANCE" | "NO_MODEL" | "RATE_LIMIT" | "BUSY" | "OFFLINE" | "BAD_REQUEST" // 通用
  | "DAILY_LIMIT" | "BUDGET" | "UPGRADE" | "ACTIVE_JOB" | "NOT_FOUND" | "CONTENT" | "OFF_TOPIC"; // 只有官方服务有。CONTENT：内容检测不通过，目前只有小程序；OFF_TOPIC：与 3D 建模无关

/** DeepSeek 官方价，2026-12-25 */
export const DEEPSEEK_PRICES: Record<string, Price> = {
  "deepseek-flash": { cached: 0.02, input: 1, output: 4, peak: 2 },
  "deepseek-v4-pro": { cached: 0.15, input: 4.5, output: 13.5, peak: 2 },
};
/** 智谱官方价，2026-12-25，不分高峰低谷。5.1 按较贵的长输入档 */
export const ZHIPU_PRICES: Record<string, Price> = {
  "glm-5.3-flash": { cached: 0.23, input: 0.8, output: 2.8 },
  "glm-5.3-flashx": { cached: 0.57, input: 2, output: 7 },
  "glm-5.4": { cached: 2, input: 8, output: 28 },
  "glm-5.3": { cached: 2, input: 8, output: 28 },
  "glm-5.2": { cached: 2, input: 8, output: 28 },
  "glm-5.1": { cached: 2, input: 8, output: 28 },
};
/** 内置单价。智谱的其他模型按最贵的算，免得超出花费上限；不认识时为 undefined */
export const knownPrice = (kind: ModelKind, model: string): Price | undefined =>
  kind === "deepseek" ? DEEPSEEK_PRICES[model] : kind === "zhipu" ? ZHIPU_PRICES[model.toLowerCase()] ?? ZHIPU_PRICES["glm-5.4"] : undefined;
const OFFICIAL_ERRORS = ["DAILY_LIMIT", "BUDGET", "UPGRADE", "ACTIVE_JOB", "NOT_FOUND", "BAD_REQUEST", "CONTENT", "OFF_TOPIC"];
/** 单次请求等回复的时限 */
const TIMEOUT_MS = 120_000;
/** 官方服务：提交后轮询，直到有结果的总时限。后端一轮最多 4 分钟，另留排队时间 */
const OFFICIAL_TIMEOUT_MS = 360_000;

/** 请求参数。openai 是通用兼容接口：不发 thinking。智谱 5.3 起不能关闭思考，关了会报错，且默认用最高强度：要求不思考时改用最低强度 */
export function requestBody({ kind = "deepseek", name, thinking, effort }: { kind?: ModelKind; name: string; thinking: boolean; effort?: string }, messages: Message[]): object {
  const common = { model: name, messages, stream: false, response_format: { type: "json_object" } };
  if (kind === "openai") return { ...common, max_tokens: 8_000, temperature: 0.2 };
  if (kind === "zhipu") return { ...common, max_tokens: 32_000, thinking: { type: "enabled" }, reasoning_effort: (thinking && effort) || "low" };
  return { ...common, max_tokens: thinking ? 32_000 : 8_000, thinking: { type: thinking ? "enabled" : "disabled" }, ...(thinking ? (effort ? { reasoning_effort: effort } : {}) : { temperature: 0.2 }) };
}

/** 用量。缓存命中字段 DeepSeek 与其他家不同，没有则记 0 */
export function parseUsage(kind: ModelKind = "deepseek", u: unknown): Usage {
  const d = (u ?? {}) as { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  const cached = (kind === "deepseek" ? d.prompt_cache_hit_tokens : d.prompt_tokens_details?.cached_tokens) ?? 0;
  return { cached, input: (d.prompt_tokens ?? 0) - cached, output: d.completion_tokens ?? 0 };
}

/** 智谱把欠费（1113）和套餐到期、用完（1308 起）也报成 429，重试没有用。返回业务错误码，其他情况为 undefined */
export function zhipuBlocked(kind: ModelKind = "deepseek", status: number, body: unknown): string | undefined {
  const code = String((body as { error?: { code?: unknown } } | null)?.error?.code ?? "");
  return kind === "zhipu" && status === 429 && (code === "1113" || (/^13\d\d$/.test(code) && code >= "1308")) ? code : undefined;
}

export interface Ask { system: string; promptVersion: string; messages: Message[]; /** 不思考，直接作答 */ direct: boolean; /** 只发必需的参数 */ minimal: boolean }

/** url 省略时发给官方服务 */
export function requestFor(p: Provider, a: Ask): { url?: string; body: string; timeoutMs: number } {
  // 固定字段顺序：外壳存取进度后顺序可能变，同一轮重发的正文仍要一样
  const asked = a.messages.map(({ role, content }): Message => ({ role, content }));
  if (p.kind === "official") return { body: JSON.stringify({ promptVersion: a.promptVersion, messages: asked }), timeoutMs: OFFICIAL_TIMEOUT_MS };
  if (!/^https:\/\/[^/\s]+/i.test(p.baseUrl)) throw new Error("the base URL must start with https://");
  const messages: Message[] = [{ role: "system", content: a.system }, ...asked];
  const body = a.minimal ? { model: p.model, messages, stream: false } : requestBody({ kind: p.kind, name: p.model, thinking: !a.direct, effort: "low" }, messages);
  return { url: `${p.baseUrl.replace(/\/+$/, "")}/chat/completions`, body: JSON.stringify(body), timeoutMs: TIMEOUT_MS };
}

export type Answer = { text: string; usage: Usage | null } | { error: AiErrorCode; usage?: Usage };

export function parseResponse(p: Provider, status: number, body: string): Answer {
  let d: any = null;
  try { d = JSON.parse(body); } catch { /* 网关或登录页的内容，按状态码处理 */ }
  if (p.kind === "official") {
    if (status >= 200 && status < 300 && d?.status === "done" && typeof d.text === "string") return { text: d.text, usage: d.usage ?? null };
    if (status === 413) return { error: "BAD_REQUEST" };
    return { error: OFFICIAL_ERRORS.includes(d?.error) ? d.error : "BUSY" };
  }
  if (status < 200 || status >= 300) {
    if (zhipuBlocked(p.kind, status, d)) return { error: "NO_BALANCE" };
    const known: Record<number, AiErrorCode> = { 401: "BAD_KEY", 403: "BAD_KEY", 402: "NO_BALANCE", 404: "NO_MODEL", 429: "RATE_LIMIT" };
    return { error: known[status] ?? (status >= 400 && status < 500 ? "BAD_REQUEST" : "BUSY") };
  }
  const text = d?.choices?.[0]?.message?.content, usage = d?.usage ? parseUsage(p.kind, d.usage) : null;
  if (typeof text !== "string" || !text.trim()) return usage ? { error: "BUSY", usage } : { error: "BUSY" };
  return { text, usage };
}

/** DeepSeek 的高峰时段：北京时间工作日 9–12、14–18 点。法定节假日不算高峰，这里没有排除，估算会偏高 */
export function isPeak(at: Date): boolean {
  const t = new Date(at.getTime() + 8 * 3600_000), h = t.getUTCHours(), d = t.getUTCDay();
  return d >= 1 && d <= 5 && ((h >= 9 && h < 12) || (h >= 14 && h < 18));
}

/** 估算金额（元）；没有单价或用量时为 null */
export function cost(price: Price | undefined, u: Usage | null | undefined, at: Date): number | null {
  if (!price || !u) return null;
  return ((u.cached * price.cached + u.input * price.input + u.output * price.output) / 1e6) * (isPeak(at) ? price.peak ?? 1 : 1);
}
