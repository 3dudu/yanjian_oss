// 转成 JS 的引擎必须和原 WASM 算出一样的结果
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { EngineAdapter, type EvalOutput } from "@web3d/engine/adapter.ts";
import { composeOp, OPS } from "@web3d/engine/ops.ts";
import samples from "@protocol-data/samples.json";
import { source } from "../scripts/paths.mjs";

type Result = { metrics: EvalOutput["metrics"] } | { code: string };
const run = (e: EngineAdapter, script: string): Result => {
  try { return { metrics: e.evaluate({ script, params: {}, holeComp: 0, assets: {} }).metrics }; }
  catch (x) { return { code: (x as { code?: string }).code ?? String(x) }; }
};

const BASE = "part = box(40, 30, 20, z0=0)";
const cases: [string, string][] = Object.entries(samples);
const results = new Map<string, Result>();
let js: EngineAdapter;

beforeAll(async () => {
  const native = await EngineAdapter.create(readFileSync(`${source}/apps/wechat/engine/sculta.wasm`));
  const box = { min: [-20, -15, 0] as [number, number, number], max: [20, 15, 20] as [number, number, number] };
  for (const op of OPS) {
    const two = op.target === "combine" || op.target === "remove";
    const script = two ? `${BASE}\npeg = cyl(6, 30, z0=0)` : BASE;
    const made = composeOp({ op: op.id, script, part: "part", box, scene: box, other: two ? "peg" : "", choices: {}, text: op.text ? "AB" : undefined, values: {}, labels: {} });
    cases.push([`op ${op.id}`, made.script]);
  }
  // 原生结果要在替换 WebAssembly 之前全部算完
  for (const [name, script] of cases) results.set(name, run(native, script));
  await import("../src/engine/wasm-shim.ts");
  js = await EngineAdapter.create(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer);
});

describe("转换后的引擎", () => {
  test("覆盖全部示例和 66 项功能，且大部分能算出模型", () => {
    expect(cases.length).toBe(Object.keys(samples).length + 66);
    expect([...results.values()].filter((r) => "metrics" in r).length).toBeGreaterThan(60);
  });
  test("逐个结果一致", () => {
    const wrong: string[] = [];
    for (const [name, script] of cases) {
      const a = results.get(name)!, b = run(js, script);
      const same = "code" in a || "code" in b
        ? "code" in a && "code" in b && a.code === b.code
        : a.metrics.triangles === b.metrics.triangles && Math.abs(a.metrics.volume - b.metrics.volume) < 1e-3 && a.metrics.size.every((n, i) => Math.abs(n - b.metrics.size[i]) < 1e-3);
      if (!same) wrong.push(`${name}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
    }
    expect(wrong).toEqual([]);
  });
});
