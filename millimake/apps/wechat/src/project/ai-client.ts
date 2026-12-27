declare const wx: any, API_BASE: string; // API_BASE 构建时填入

/** 由共用模块给出，这里只负责发送 */
export interface AiCall { round: number; body: string; timeoutMs: number }
/** 有 error 时没有 status 和 body */
export interface AiResponse { status?: number; body?: string; error?: "offline" | "timeout" }
export type Http = (method: "GET" | "PUT" | "POST" | "DELETE", path: string, body?: string) => Promise<AiResponse>;
export interface AiTransport {
  /** 发出一轮并等到结果。不抛异常 */
  send(job: string, call: AiCall): Promise<AiResponse>;
  cancel(job: string): void;
  /** 对话结束后上报，只用于统计 */
  report(job: string, parts: number, ok: boolean): void;
}

const POLL_MS = 1000;
/** 轮询连续失败这么多次后算断网。后端仍在处理，之后可以继续取 */
const MAX_FAILURES = 5;

const SESSION = "session";
/** 官方服务的接口。回复不是 JSON 时（被网关或登录页拦截）按断网处理 */
const request = (method: string, path: string, body: string | undefined, header: object) => new Promise<AiResponse>((done) => {
  wx.request({
    url: `${API_BASE}/v1/${path}`, method, data: body, dataType: "text", responseType: "text", timeout: 20_000,
    header: { "content-type": "application/json", "x-platform": "wechat", ...header },
    success: (r: any) => { try { JSON.parse(r.data); done({ status: r.statusCode, body: r.data }); } catch { done({ error: "offline" }); } },
    fail: (e: any) => { console.warn("request failed", e?.errMsg); done({ error: "offline" }); },
  });
});

let logging: Promise<AiResponse> | null = null;
/** 微信登录。令牌由后端加密，小程序读不到里面的用户标识。同时只登录一次 */
const login = (): Promise<AiResponse> => (logging ??= (async (): Promise<AiResponse> => {
  const code = await new Promise<string>((done) => wx.login({ success: (r: any) => done(r.code ?? ""), fail: (e: any) => { console.warn("login failed", e?.errMsg); done(""); } }));
  if (!code) return { error: "offline" };
  const r = await request("POST", "wechat/login", JSON.stringify({ code }), {});
  if (r.status === 200) wx.setStorageSync(SESSION, JSON.parse(r.body!).session);
  return r;
})().finally(() => { logging = null; }));

/** 后端要求登录时才登录，成功后重发一次。device 只在后端没有启用微信登录时用到 */
export const wxHttp = (device: () => string): Http => async (method, path, body) => {
  const send = () => { const session = wx.getStorageSync(SESSION); return request(method, path, body, session ? { "x-session": session } : { "x-device": device() }); };
  const r = await send();
  if (r.status !== 401) return r;
  wx.removeStorageSync(SESSION);
  const l = await login();
  return l.status === 200 || l.status === 404 ? send() : l; // 404：后端没有启用微信登录
};
export const logout = (): void => wx.removeStorageSync(SESSION);

/** 提交后轮询。小程序切到后台时，后端仍会做完这一轮 */
export class AiClient implements AiTransport {
  private readonly cancelled = new Set<string>();
  constructor(private readonly http: Http, private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {}

  cancel(job: string): void { this.cancelled.add(job); void this.http("DELETE", `turns/${job}`); }
  report(job: string, parts: number, ok: boolean): void { void this.http("POST", `turns/${job}/outcome`, JSON.stringify({ parts, ok })); }

  async send(job: string, call: AiCall): Promise<AiResponse> {
    const path = `turns/${job}/${call.round}`, until = Date.now() + call.timeoutMs;
    let r = await this.http("PUT", path, call.body), failures = 0;
    for (;;) {
      if (this.cancelled.has(job)) { void this.http("DELETE", `turns/${job}`); return { error: "offline" }; } // 取消可能比提交先到，再通知一次
      if (r.error) { if (++failures >= MAX_FAILURES) return r; }
      else {
        failures = 0;
        const status = (JSON.parse(r.body!) as { status?: string } | null)?.status;
        if (r.status! >= 300 || (status !== "queued" && status !== "running")) return r;
        if (Date.now() > until) return { error: "timeout" };
      }
      await this.sleep(POLL_MS);
      if (this.cancelled.has(job)) return { error: "offline" };
      r = await this.http("GET", path);
      if (r.status === 404) r = await this.http("PUT", path, call.body); // 提交没有送达，或后端重启过
    }
  }
}
