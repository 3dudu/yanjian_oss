// 用引擎逐字生成立体字，输出失败的字。用法：node check.mjs <字体> <字符文件> [wasm]
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

if (isMainThread) {
  const [font, list, wasm = new URL("../../web3d/public/engine/sculta.wasm", import.meta.url).pathname] = process.argv.slice(2);
  const chars = [...new Set(readFileSync(list, "utf8"))].filter((c) => c.trim()), n = Math.min(4, availableParallelism());
  const bad = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { font, wasm, chars: chars.filter((_, j) => j % n === i) } });
    w.once("message", ok); w.once("error", fail);
  })));
  process.stdout.write(bad.flat().join(""));
} else {
  const { loadSculta } = await import(new URL("../sculta/lib/edge.mjs", import.meta.url));
  const engine = await loadSculta(readFileSync(workerData.wasm), { fresh: true }), s = engine.createSession(), bad = [];
  s.insertAsset("cn.ttf", readFileSync(workerData.font));
  for (const c of workerData.chars) {
    // 小字和大字的容差不同，两种都要能生成
    try { for (const h of [5, 40]) s.eval(`units("mm")\np = text3d("${c}", height=${h}, depth=2, font="cn.ttf")`, { strict: true }); } catch { bad.push(c); }
  }
  parentPort.postMessage(bad);
}
