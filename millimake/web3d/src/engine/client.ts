import { EngineError, type EngineErrorCode, type EvalInput, type EvalOutput, type Format, type Metrics } from "./adapter.ts";
import type { DrawingPayload, Report } from "@millimake/protocol";
import type { Job } from "./worker.ts";

export type { EvalInput, EvalOutput, Format, Metrics };
export { EngineError };
type Reply = { value: unknown } | { error: { code: EngineErrorCode; message: string } };
interface Task { job: () => Job; done: (v: unknown) => void; fail: (e: EngineError) => void; params?: Record<string, number> }

/** 串行执行；超时或崩溃时重建 Worker，之后需要重新 evaluate */
export class EngineClient {
  onCrash: (reason: "timeout" | "trap") => void = () => {};
  private worker: Worker | null = null;
  private queue: Task[] = [];
  private active: Task | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last: EvalInput | null = null;
  private readonly timeoutMs: number;

  constructor(private readonly makeWorker: () => Worker, private readonly wasm: ArrayBuffer, opts: { timeoutMs?: number } = {}) {
    this.timeoutMs = opts.timeoutMs ?? 10_000;
  }

  async evaluate(input: EvalInput): Promise<EvalOutput> {
    const out = (await this.add(() => ({ op: "evaluate", input }))) as EvalOutput;
    this.last = input;
    return out;
  }

  /** 只试算，不影响当前模型 */
  trial(input: EvalInput): Promise<EvalOutput> {
    return this.add(() => ({ op: "evaluate", input, trial: true })) as Promise<EvalOutput>;
  }

  /** 尚未开始的旧改动会被新改动取代，返回 "superseded" */
  async setParams(params: Record<string, number>): Promise<EvalOutput | "superseded"> {
    const waiting = this.queue.findIndex((t) => t.params);
    if (waiting >= 0) {
      const [old] = this.queue.splice(waiting, 1);
      params = { ...old.params, ...params };
      old.done("superseded");
    }
    let input: EvalInput | undefined;
    const out = await this.add(() => {
      if (!this.last) throw new EngineError("SCRIPT", "open a model before setParams");
      input = { ...this.last, params: { ...this.last.params, ...params } };
      return { op: "evaluate", input };
    }, params);
    if (out !== "superseded") this.last = input!;
    return out as EvalOutput | "superseded";
  }

  export(format: Format): Promise<Uint8Array> {
    return this.add(() => ({ op: "export", format })) as Promise<Uint8Array>;
  }

  drawing(options: DrawingPayload): Promise<Uint8Array> { return this.add(() => ({ op: "drawing", options })) as Promise<Uint8Array>; }
  report(): Promise<Report> { return this.add(() => ({ op: "report" })) as Promise<Report>; }
  spec(topic: string): Promise<string> { return this.add(() => ({ op: "spec", topic })) as Promise<string>; }

  minWall(): Promise<number | null> { return this.add(() => ({ op: "minWall" })) as Promise<number | null>; }

  heapBytes(): Promise<number> { return this.add(() => ({ op: "heapBytes" })) as Promise<number>; }

  preview(size: number): Promise<Uint8Array> {
    return this.add(() => ({ op: "preview", size })) as Promise<Uint8Array>;
  }

  importAsset(name: string, bytes: Uint8Array, scaleToMm: number): Promise<Metrics & { union: boolean }> {
    return this.add(() => ({ op: "importAsset", name, bytes, scaleToMm })) as Promise<Metrics & { union: boolean }>;
  }

  dispose(): void { this.reset(new EngineError("TRAP", "disposed")); }

  private add(job: () => Job, params?: Record<string, number>): Promise<unknown> {
    return new Promise((done, fail) => { this.queue.push({ job, done, fail, params }); this.next(); });
  }

  private next(): void {
    if (this.active) return;
    const task = this.queue.shift();
    if (!task) return;
    let job: Job;
    try { job = task.job(); } catch (e) { task.fail(e as EngineError); return this.next(); }
    this.active = task;
    this.timer = setTimeout(() => this.crash("timeout"), this.timeoutMs);
    this.start().postMessage(job);
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const w = this.makeWorker();
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (w !== this.worker || !this.active) return;
      if ("error" in data && data.error.code === "TRAP") return this.crash("trap", data.error.message);
      const task = this.active;
      clearTimeout(this.timer);
      this.active = null;
      if ("error" in data) task.fail(new EngineError(data.error.code, data.error.message)); else task.done(data.value);
      // 等调用方更新 last 之后再取下一项
      setTimeout(() => this.next(), 0);
    };
    w.onerror = (e) => { if (w === this.worker) this.crash("trap", e.message); };
    w.postMessage({ wasm: this.wasm });
    return (this.worker = w);
  }

  private crash(reason: "timeout" | "trap", message: string = reason): void {
    this.reset(new EngineError(reason === "timeout" ? "TIMEOUT" : "TRAP", message));
    this.onCrash(reason);
  }

  private reset(error: EngineError): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    const tasks = [...(this.active ? [this.active] : []), ...this.queue];
    this.active = null;
    this.queue = [];
    tasks.forEach((t) => t.fail(error));
  }
}
