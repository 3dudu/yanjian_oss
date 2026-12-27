// 内置模型扮演官方服务：回复的格式与 millimake 后端一致，ChatSession 不用改
import type { AiCall, AiResponse, AiTransport } from "@wx/project/ai-client.ts";
import { UnsupportedError } from "../platform/xhs.ts";
import { compactSystem, fit } from "./prompt.ts";

const TIMEOUT_MS = 120_000, MAX_OUTPUT = 2048;
const reply = (body: object, status = 200): AiResponse => ({ status, body: JSON.stringify(body) });

function failure(e: any): AiResponse {
  const text = `${e?.errMsg ?? ""} ${e?.errCode ?? ""} ${e?.code ?? ""} ${e?.message ?? ""}`;
  if (text.includes("AI_QUOTA_EXCEEDED")) return reply({ error: "DAILY_LIMIT" }, 429);
  if (text.includes("AI_CONTENT_BLOCKED")) return reply({ error: "CONTENT" });
  if (text.includes("AI_NOT_ALLOWED") || e instanceof UnsupportedError) return reply({ error: "UPGRADE" });
  console.warn("ai failed", e);
  return reply({ error: "BUSY" });
}

export class XhsTransport implements AiTransport {
  private readonly cancelled = new Set<string>();
  private system?: Promise<string>;
  constructor(private readonly generate: (req: object) => Promise<any>, private readonly spec: () => Promise<string>) {}

  cancel(job: string): void { this.cancelled.add(job); }
  report(): void {}

  async send(job: string, call: AiCall): Promise<AiResponse> {
    let timer: ReturnType<typeof setTimeout> | undefined, result: AiResponse;
    try {
      this.system ??= this.spec().then(compactSystem).catch((e) => { this.system = undefined; throw e; });
      const messages = fit(await this.system, JSON.parse(call.body).messages);
      if (!messages) return reply({ error: "OFF_TOPIC" });
      result = await Promise.race([
        this.generate({ messages, max_output_tokens: MAX_OUTPUT, temperature: 0.2 }).then((r) => {
          const text = String(r?.choices?.[0]?.message?.content ?? ""), from = text.indexOf("{"), to = text.lastIndexOf("}");
          return reply({ status: "done", text: from >= 0 && to > from ? text.slice(from, to + 1) : text, usage: null });
        }),
        new Promise<AiResponse>((done) => { timer = setTimeout(() => done({ error: "timeout" }), TIMEOUT_MS); }),
      ]);
    } catch (e) { result = failure(e); }
    finally { clearTimeout(timer); }
    return this.cancelled.has(job) ? { error: "offline" } : result;
  }
}
