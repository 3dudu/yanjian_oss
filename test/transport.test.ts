import { afterEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { beforeAll } from "vitest";
import { EngineAdapter } from "@web3d/engine/adapter.ts";
import { UnsupportedError } from "../src/platform/xhs.ts";
import { XhsTransport } from "../src/ai/transport.ts";
import { source } from "../scripts/paths.mjs";

let spec = "";
beforeAll(async () => { spec = (await EngineAdapter.create(readFileSync(`${source}/apps/wechat/engine/sculta.wasm`))).spec(""); });
afterEach(() => vi.useRealTimers());

const call = (content = "盒子") => ({ round: 1, timeoutMs: 1, body: JSON.stringify({ promptVersion: "v", messages: [{ role: "user", content }] }) });
const reply = (content: string) => async () => ({ choices: [{ message: { content } }] });
const send = (generate: (req: any) => Promise<any>, c = call()) => new XhsTransport(generate, async () => spec).send("j", c);
const body = async (p: Promise<{ status?: number; body?: string }>) => { const r = await p; return [r.status, JSON.parse(r.body!)]; };

describe("XhsTransport", () => {
  test("成功时回复是花括号部分，系统提示词排在最前", async () => {
    let asked: any;
    const out = await body(send(async (req) => { asked = req; return reply('好的 {"action":"answer"} 完')(); }));
    expect(out).toEqual([200, { status: "done", text: '{"action":"answer"}', usage: null }]);
    expect(asked.messages.map((m: any) => m.role)).toEqual(["system", "user"]);
    expect(asked.max_output_tokens).toBe(2048);
  });
  test("没有花括号时原文交给修正", async () => {
    expect((await body(send(reply("抱歉"))))[1].text).toBe("抱歉");
  });
  test.each([
    ["AI_QUOTA_EXCEEDED", 429, "DAILY_LIMIT"], ["AI_CONTENT_BLOCKED", 200, "CONTENT"], ["AI_NOT_ALLOWED", 200, "UPGRADE"], ["boom", 200, "BUSY"],
  ])("%s", async (errMsg, status, error) => {
    expect(await body(send(async () => { throw { errMsg }; }))).toEqual([status, { error }]);
  });
  test("没有 AI 能力", async () => {
    expect((await body(send(async () => { throw new UnsupportedError("AI"); })))[1].error).toBe("UPGRADE");
  });
  test("放不下时不调用", async () => {
    const generate = vi.fn();
    expect((await body(send(generate, call("x".repeat(12000)))))[1].error).toBe("OFF_TOPIC");
    expect(generate).not.toHaveBeenCalled();
  });
  test("120 秒没有回复算超时", async () => {
    vi.useFakeTimers();
    const p = send(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await p).toEqual({ error: "timeout" });
  });
  test("取消后丢弃结果", async () => {
    let done!: (v: any) => void;
    const t = new XhsTransport(() => new Promise((r) => (done = r)), async () => spec), p = t.send("j", call());
    await new Promise((r) => setTimeout(r));
    t.cancel("j");
    done(await reply("{}")());
    expect(await p).toEqual({ error: "offline" });
  });
});
