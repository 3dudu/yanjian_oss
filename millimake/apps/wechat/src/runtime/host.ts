import { requestAnimationFrame } from "./shim.ts";
import { pack, unpack } from "./wire.ts";
declare const wx: any;

/** 每段文件的大小。只在导入和打开含导入文件的项目时传，比画面数据的分段大 */
const FILE_PART = 256 * 1024;

/** EngineClient 需要的那部分浏览器 Worker 接口 */
interface Slot { busy: boolean; onmessage: ((e: { data: any }) => void) | null; onerror: ((e: { message: string }) => void) | null; postMessage(data: any): void; terminate(): void }

/** 把唯一的微信 Worker 分成几个“虚拟 Worker”，接口与浏览器一致，EngineClient 可以直接用 */
export class WorkerHost {
  private real: any = null;
  private seq = 0;
  private stopped = false;
  private readonly slots = new Map<number, Slot>();
  private readonly streams = new Map<number, { reply: any; out: Uint8Array; at: number }>();
  /** 传给当前 Worker 的文件。同一份内容只传一次，换 Worker 后重传 */
  private files = new Map<Uint8Array, { id: number; done: Promise<void> }>();
  private readonly waiting = new Map<number, () => void>();
  /** 微信只允许一个 Worker：新的启动前先结束旧的 */
  private static running: WorkerHost | null = null;

  private start(): any {
    if (this.real) return this.real;
    if (WorkerHost.running !== this) WorkerHost.running?.stop();
    WorkerHost.running = this;
    // 实验 Worker 在 iPhone 上快 4～10 倍，但可能被系统回收；不支持时微信会忽略这个选项
    const w = wx.createWorker("workers/engine.js", { useExperimentalWorker: true });
    if (!w) throw new Error("wx.createWorker returned nothing");
    w.onMessage((m: any) => { if (w === this.real) this.receive(m); });
    w.onError?.((e: any) => { if (w === this.real) this.kill(e?.message ?? "worker error"); });
    w.onProcessKilled?.(() => { if (w === this.real) this.kill("killed by system"); });
    return (this.real = w);
  }

  private upload(bytes: Uint8Array): Promise<void> {
    const known = this.files.get(bytes);
    if (known) return known.done;
    const id = ++this.seq;
    const done = new Promise<void>((finish) => {
      let at = 0;
      const next = () => {
        if (at && at >= bytes.length) { this.waiting.delete(id); return finish(); }
        const b = bytes.slice(at, at + FILE_PART).buffer;
        this.real.postMessage({ file: id, total: bytes.length, at, b });
        at += FILE_PART;
      };
      this.waiting.set(id, next);
      next();
    });
    this.files.set(bytes, { id, done });
    return done;
  }
  private post(slot: number, data: any): void {
    const w = this.start(), files: Uint8Array[] = data.op === "importAsset" ? [data.bytes] : Object.values(data.input?.assets ?? {});
    if (!files.length) return w.postMessage(pack({ slot, data }));
    void Promise.all(files.map((f) => this.upload(f))).then(() => { if (w === this.real) w.postMessage(pack({ slot, data }, (b) => this.files.get(b)?.id)); });
  }

  private receive(m: any): void {
    if (m.got !== undefined) return this.waiting.get(m.got)?.();
    if (m.part === undefined) {
      const r = unpack(m);
      if (r.stream) this.streams.set(r.stream, { reply: r, out: new Uint8Array(r.total), at: 0 }); else this.deliver(r, r.bytes);
      return;
    }
    const s = this.streams.get(m.part);
    if (!s) return;
    s.out.set(new Uint8Array(m.b), s.at);
    s.at += m.b.byteLength;
    if (s.at < s.out.length) return void nextFrame(() => this.real?.postMessage({ next: m.part }));
    this.streams.delete(m.part);
    this.deliver(s.reply, s.out);
  }
  private deliver(r: any, bytes?: Uint8Array | null): void {
    const v = this.slots.get(r.slot);
    if (!v) return;
    if (bytes) { if (r.value) r.value.glb = bytes; else r.value = bytes; }
    v.busy = false;
    v.onmessage?.({ data: r });
  }

  /** 真正结束 Worker；其他虚拟 Worker 也随之失效，各自收到 onerror 后重建 */
  private kill(message: string, except?: number): void {
    this.real?.terminate();
    this.real = null;
    this.streams.clear();
    this.files.clear();
    this.waiting.clear();
    if (WorkerHost.running === this) WorkerHost.running = null;
    const lost = [...this.slots];
    this.slots.clear();
    for (const [slot, v] of lost) if (slot !== except) v.onerror?.({ message });
  }

  make(): Worker {
    // 页面关闭后，对话的试算可能还想再建一个；放行会把新页面的 Worker 挤掉
    if (this.stopped) throw new Error("host stopped");
    const slot = ++this.seq;
    const v: Slot = {
      busy: false, onmessage: null, onerror: null,
      postMessage: (data) => { if (!data.wasm) v.busy = true; this.post(slot, data); },
      // 还在算的只能连 Worker 一起结束，空闲的只丢掉自己的引擎
      terminate: () => {
        if (!this.slots.has(slot)) return;
        if (v.busy) return this.kill("another engine was stopped", slot);
        this.slots.delete(slot);
        this.real?.postMessage(pack({ slot, drop: true }));
      },
    };
    this.slots.set(slot, v);
    return v as unknown as Worker;
  }

  /** 离开工作区时调用：不再通知任何人 */
  stop(): void { this.stopped = true; this.slots.clear(); this.kill("stopped"); }
}

/** 页面切到后台时逐帧回调会停，不能让传输一直等下去 */
function nextFrame(f: () => void): void {
  let done = false;
  const once = () => { if (!done) { done = true; f(); } };
  try { requestAnimationFrame(once); } catch { /* 还没有画布 */ }
  setTimeout(once, 50);
}
