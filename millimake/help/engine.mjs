// 在 Node 里使用与手机相同的引擎和功能清单，供生成图片和检查示例
import { build } from "esbuild";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
export async function loadEngine() {
  const dir = mkdtempSync(join(tmpdir(), "help-")), out = join(dir, "engine.mjs");
  try {
    await build({
      stdin: { contents: `export { EngineAdapter } from "./engine/adapter.ts"; export { composeOp, OPS } from "./engine/ops.ts"; export { withFont } from "./engine/font.ts";`, resolveDir: at("../web3d/src"), loader: "ts" },
      bundle: true, platform: "node", format: "esm", outfile: out, alias: { sculta: at("../engine/sculta/lib/edge.mjs") }, loader: { ".wasm": "empty" }, logLevel: "warning",
    });
    const { EngineAdapter, composeOp, OPS, withFont } = await import(pathToFileURL(out).href);
    const wasm = readFileSync(at("../web3d/public/engine/sculta.wasm"));
    const engine = await EngineAdapter.create(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    const font = { bytes: new Uint8Array(readFileSync(at("../web3d/public/engine/cn.ttf"))), chars: readFileSync(at("../web3d/public/engine/cn.txt"), "utf8") };
    const run = async (script, params = {}) => engine.evaluate(await withFont({ script, params, holeComp: 0.2, assets: {} }, async () => font));
    return { engine, OPS, run, compose: (r) => composeOp(r, font.chars), sheet: (view, size) => engine.drawing({ kind: "shaded", view, size }), icon: (size) => engine.preview(size) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
