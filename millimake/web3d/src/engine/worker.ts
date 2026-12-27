import type { DrawingPayload } from "@millimake/protocol";
import { EngineAdapter, EngineError, type EvalInput, type Format } from "./adapter.ts";

export type Job =
  | { op: "evaluate"; input: EvalInput; trial?: boolean }
  | { op: "export"; format: Format }
  | { op: "preview"; size: number }
  | { op: "heapBytes" }
  | { op: "minWall" }
  | { op: "drawing"; options: DrawingPayload }
  | { op: "report" }
  | { op: "spec"; topic: string }
  | { op: "importAsset"; name: string; bytes: Uint8Array; scaleToMm: number };

let engine: Promise<EngineAdapter>;

function run(e: EngineAdapter, job: Job): unknown {
  if (job.op === "evaluate") return e.evaluate(job.input, job);
  if (job.op === "export") return e.export(job.format);
  if (job.op === "drawing") return e.drawing(job.options);
  if (job.op === "report") return e.report();
  if (job.op === "spec") return e.spec(job.topic);
  if (job.op === "minWall") return e.minWall();
  if (job.op === "heapBytes") return e.heapBytes();
  if (job.op === "preview") return e.preview(job.size);
  return e.inspectAsset(job.name, job.bytes, job.scaleToMm);
}

self.onmessage = async ({ data }: MessageEvent<{ wasm: ArrayBuffer } | Job>) => {
  // WASM 由主线程传入，Worker 不发网络请求，避免依赖各平台是否拦截 Worker 请求
  if ("wasm" in data) { engine = EngineAdapter.create(data.wasm); return; }
  try {
    postMessage({ value: run(await engine, data) });
  } catch (e) {
    postMessage({ error: { code: e instanceof EngineError ? e.code : "TRAP", message: String((e as Error)?.message ?? e) } });
  }
};
