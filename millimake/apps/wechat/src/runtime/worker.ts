// 微信只允许一个 Worker：里面放多个互相独立的引擎，用 slot 区分
import { EngineError, type EngineAdapter } from "../../../../web3d/src/engine/adapter.ts";
import { withFont } from "../../../../web3d/src/engine/font.ts";
import type { Job } from "../../../../web3d/src/engine/worker.ts";
import { fontFrom } from "./font.ts";
import { loadEngine } from "./load.ts";
import { slim } from "./slim.ts";
import { sha256 } from "./sha256.ts";
import { pack, unpack } from "./wire.ts";
declare const worker: any;

/** 每段的大小。真机上 32 KB 时画面稳定在 60 fps，再小只会更慢 */
const PART = 32 * 1024;
const engines = new Map<number, Promise<EngineAdapter>>();
const font = fontFrom("/font/font.wasm.br");
/** 大块内容分段发：主线程收到一段、画完一帧后再要下一段，否则实验 Worker 会卡住界面 */
const pending = new Map<number, { bytes: Uint8Array; at: number }>();
let ids = 0;
/** 导入的文件：主线程分段传来一次，之后的任务只带编号 */
const files = new Map<number, Uint8Array>();

function send(id: number): void {
  const p = pending.get(id);
  if (!p) return;
  const b = p.bytes.slice(p.at, p.at + PART).buffer;
  p.at += PART;
  if (p.at >= p.bytes.length) pending.delete(id);
  worker.postMessage({ part: id, b });
}
function reply(message: object, bytes: Uint8Array | null): void {
  if (!bytes || bytes.length <= PART) return worker.postMessage(pack({ ...message, bytes }));
  pending.set(++ids, { bytes, at: 0 });
  worker.postMessage(pack({ ...message, stream: ids, total: bytes.length }));
  send(ids);
}
async function run(e: EngineAdapter, j: Job): Promise<unknown> {
  if (j.op === "evaluate") return e.evaluate(await withFont(j.input, font), j);
  if (j.op === "export") return e.export(j.format);
  if (j.op === "preview") return e.preview(j.size);
  if (j.op === "heapBytes") return e.heapBytes();
  if (j.op === "minWall") return e.minWall();
  if (j.op === "drawing") return e.drawing(j.options);
  if (j.op === "report") return e.report();
  if (j.op === "spec") return e.spec(j.topic);
  if (j.op === "importAsset") return { ...e.inspectAsset(j.name, j.bytes, j.scaleToMm), sha256: sha256(j.bytes) };
}
worker.onMessage(async (m: any) => {
  if ("next" in m) return send(m.next);
  if ("file" in m) {
    if (!m.at) files.set(m.file, new Uint8Array(m.total));
    files.get(m.file)!.set(new Uint8Array(m.b), m.at);
    return worker.postMessage({ got: m.file });
  }
  const { slot, drop, data } = unpack(m, files);
  if (drop) return void engines.delete(slot);
  if (data.wasm) {
    const e = loadEngine(data.wasm);
    e.catch(() => {}); // 加载失败由第一个任务报告
    return void engines.set(slot, e);
  }
  try {
    const value: any = await run(await engines.get(slot)!, data);
    // 模型和文件的内容单独传，其余一次发完
    const bytes: Uint8Array | null = value instanceof Uint8Array ? value : value?.glb ? slim(value.glb) : null;
    reply({ slot, value: value instanceof Uint8Array ? null : bytes ? { ...value, glb: null } : value }, bytes);
  } catch (e: any) {
    worker.postMessage(pack({ slot, error: { code: e instanceof EngineError ? e.code : "TRAP", message: String(e?.message ?? e) } }));
  }
});
