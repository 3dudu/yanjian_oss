import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import { EngineAdapter } from "@web3d/engine/adapter.ts";
import { source } from "../scripts/paths.mjs";
import { DUMMY_WASM, FontClient } from "../src/engine/client.ts";
import { createHandler } from "../src/engine/handler.ts";
import { WorkerHost } from "../src/engine/host.ts";

const wasm = readFileSync(`${source}/apps/wechat/engine/sculta.wasm`);
const font = { bytes: new Uint8Array(readFileSync(`${source}/engine/font/cn.ttf`)), chars: readFileSync(`${source}/engine/font/cn.txt`, "utf8") };

/** 假的 Worker：同样的处理函数，异步收发 */
function setup() {
  const made: any[] = [];
  const spawn = () => {
    const w: any = { onmessage: null, onerror: null, dead: false, terminate() { w.dead = true; } };
    const handle = createHandler(() => EngineAdapter.create(wasm), (m) => setTimeout(() => { if (!w.dead) w.onmessage?.({ data: m }); }));
    w.postMessage = (m: unknown) => { const copy = structuredClone(m); setTimeout(() => { if (!w.dead) void handle(copy as any); }); };
    made.push(w);
    return w as Worker;
  };
  const host = new WorkerHost(spawn);
  const client = () => new FontClient(() => host.make(), async () => { host.setFont(font); });
  return { host, client, made };
}
const input = (script: string) => ({ script, params: {}, holeComp: 0, assets: {} });
const width = async (c: FontClient, w: number) => (await c.evaluate(input(`part = box(${w}, 2, 2)`))).metrics.size[0];

describe("一个 Worker 里的多个引擎", () => {
  test("两个 client 共用一个 Worker，结果互不串", async () => {
    const { client, made } = setup(), a = client(), b = client();
    expect(await Promise.all([width(a, 10), width(b, 20)])).toEqual([10, 20]);
    expect((await a.setParams({}) as any).metrics.size[0]).toBe(10);
    expect(made).toHaveLength(1);
  });

  test("结束正在计算的引擎会换掉 Worker，其他引擎收到通知并能继续", async () => {
    const { client, made } = setup(), a = client(), b = client(), crashed = vi.fn();
    a.onCrash = crashed;
    await width(a, 10);
    const busy = width(b, 20).catch((e) => e.code);
    await Promise.resolve();
    b.dispose();
    expect(await busy).toBe("TRAP");
    expect(crashed).toHaveBeenCalledOnce();
    expect(await width(a, 30)).toBe(30);
    expect(made).toHaveLength(2);
  });

  test("后台超过 25 秒后重建 Worker，模型能重新算出来", async () => {
    const { host, client, made } = setup(), a = client(), crashed = vi.fn();
    a.onCrash = crashed;
    await width(a, 10);
    host.suspended(5_000);
    expect(crashed).not.toHaveBeenCalled();
    host.suspended(31_000);
    expect(crashed).toHaveBeenCalledOnce();
    expect(made[0].dead).toBe(true);
    expect(await width(a, 10)).toBe(10);
  });

  test("Worker 建不起来时任务失败而不是一直等", async () => {
    const host = new WorkerHost(() => { throw new Error("SecurityError"); });
    await expect(new FontClient(() => host.make(), async () => {}).evaluate(input("part = box(1,1,1)"))).rejects.toMatchObject({ code: "TRAP" });
  });

  test("stop 之后不再建引擎", async () => {
    const { host, client, made } = setup();
    await width(client(), 10);
    host.stop();
    expect(() => host.make()).toThrow();
    expect(made[0].dead).toBe(true);
  });

  test("立体中文字：用到时加载字库；缺字报 GLYPH；下载失败报 DOWNLOAD", async () => {
    const { client, host } = setup(), c = client();
    const out = await c.evaluate(input('part = text3d("言件", height=10, depth=2, font="cn.ttf")'));
    expect(out.metrics.triangles).toBeGreaterThan(0);
    await expect(c.evaluate(input('part = text3d("\u{2A6A5}", height=10, depth=2, font="cn.ttf")'))).rejects.toMatchObject({ code: "GLYPH" });
    const broken = new FontClient(() => host.make(), async () => { throw new Error("x"); });
    await expect(broken.evaluate(input('part = text3d("言", height=10, depth=2, font="cn.ttf")'))).rejects.toMatchObject({ code: "DOWNLOAD" });
    expect(DUMMY_WASM.byteLength).toBe(8);
  });
});
