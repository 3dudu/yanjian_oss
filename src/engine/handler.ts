// Worker 里的处理逻辑：一个 Worker 放多个互相独立的引擎，用 slot 区分
import { EngineError, type EngineAdapter } from "@web3d/engine/adapter.ts";
import { withFont, type FontFiles } from "@web3d/engine/font.ts";
import type { Job } from "@web3d/engine/worker.ts";

export type Message = { font: FontFiles } | { slot: number; drop: true } | { slot: number; data: Job | { wasm: ArrayBuffer } };
export type Reply = { slot: number; value: unknown } | { slot: number; error: { code: string; message: string } };

export function createHandler(load: () => Promise<EngineAdapter>, post: (m: Reply) => void) {
  const engines = new Map<number, Promise<EngineAdapter>>();
  let font: FontFiles | null = null;
  const getFont = async () => { if (!font) throw new EngineError("GLYPH", "font not loaded"); return font; };

  async function run(e: EngineAdapter, j: Job): Promise<unknown> {
    if (j.op === "evaluate") return e.evaluate(await withFont(j.input, getFont), j);
    if (j.op === "preview") return e.preview(j.size);
    if (j.op === "drawing") return e.drawing(j.options);
    if (j.op === "report") return e.report();
    if (j.op === "spec") return e.spec(j.topic);
    if (j.op === "minWall") return e.minWall();
    if (j.op === "heapBytes") return e.heapBytes();
    throw new Error(`unsupported: ${j.op}`);
  }

  return async (m: Message): Promise<void> => {
    if ("font" in m) { font = m.font; return; }
    if ("drop" in m) { engines.delete(m.slot); return; }
    const { slot, data } = m;
    if ("wasm" in data) {
      const e = load();
      e.catch(() => {}); // 加载失败由第一个任务报告
      engines.set(slot, e);
      return;
    }
    try { post({ slot, value: await run(await engines.get(slot)!, data) }); }
    catch (e) { post({ slot, error: { code: e instanceof EngineError ? e.code : "TRAP", message: String((e as Error)?.message ?? e) } }); }
  };
}
