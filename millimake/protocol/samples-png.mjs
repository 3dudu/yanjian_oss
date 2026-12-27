// 用引擎自带的渲染把 samples.json 里的示例画成缩略图：node protocol/samples-png.mjs <输出目录> [引擎 wasm] [边长，默认 256]
// 各端的 sync-web.sh 和微信小程序的 build.mjs 共用，输出文件名为 <示例 ID>.png
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export async function samplePngs(outDir, wasmPath, size = 256) {
  const at = (p) => fileURLToPath(new URL(p, import.meta.url));
  const { outputFiles: [{ text }] } = await build({
    bundle: true, write: false, format: "esm", platform: "node", logLevel: "warning",
    alias: { sculta: at("../engine/sculta/lib/edge.mjs") }, entryPoints: [at("../web3d/src/engine/adapter.ts")],
  });
  const { EngineAdapter } = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
  const engine = await EngineAdapter.create(readFileSync(wasmPath));
  mkdirSync(outDir, { recursive: true });
  for (const [id, script] of Object.entries(JSON.parse(readFileSync(at("samples.json"), "utf8")))) {
    engine.evaluate({ script, params: {}, holeComp: 0, assets: {} });
    writeFileSync(join(outDir, `${id}.png`), engine.preview(size));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, wasm = fileURLToPath(new URL("../web3d/public/engine/sculta.wasm", import.meta.url)), size = "256"] = process.argv.slice(2);
  if (!out) { console.error("用法：node protocol/samples-png.mjs <输出目录> [引擎 wasm] [边长]"); process.exit(1); }
  await samplePngs(resolve(out), wasm, Number(size));
}
