// 把唯一的 Worker 分成几个“虚拟 Worker”，接口与浏览器一致，EngineClient 直接用。规则同微信版 runtime/host.ts
import type { FontFiles } from "@web3d/engine/font.ts";
import type { Reply } from "./handler.ts";

/** 容器在页面隐藏 30 秒后回收 Worker，且不一定通知；超过这个时间就当它没了 */
const RECYCLE_MS = 25_000;

interface Slot { busy: boolean; onmessage: ((e: { data: any }) => void) | null; onerror: ((e: { message: string }) => void) | null; postMessage(data: any): void; terminate(): void }

export class WorkerHost {
  private real: Worker | null = null;
  private seq = 0;
  private stopped = false;
  private font: FontFiles | null = null;
  private readonly slots = new Map<number, Slot>();

  constructor(private readonly spawn: () => Worker) {}

  setFont(font: FontFiles): void {
    if (this.font === font) return;
    this.font = font;
    this.real?.postMessage({ font });
  }

  private start(): Worker {
    if (this.real) return this.real;
    const w = this.spawn();
    w.onmessage = ({ data }) => { if (w === this.real) this.deliver(data as Reply); };
    w.onerror = (e) => { if (w === this.real) this.kill(e.message ?? "worker error"); };
    if (this.font) w.postMessage({ font: this.font });
    return (this.real = w);
  }

  private post(slot: number, data: unknown): void {
    try { this.start().postMessage({ slot, data }); }
    catch (e) { setTimeout(() => this.kill(String((e as Error)?.message ?? e))); } // 页面隐藏时不能建 Worker
  }

  private deliver(r: Reply): void {
    const v = this.slots.get(r.slot);
    if (!v) return;
    v.busy = false;
    v.onmessage?.({ data: r });
  }

  /** 真正结束 Worker；其他虚拟 Worker 也随之失效，各自收到 onerror 后重建 */
  private kill(message: string, except?: number): void {
    this.real?.terminate();
    this.real = null;
    const lost = [...this.slots];
    this.slots.clear();
    for (const [slot, v] of lost) if (slot !== except) v.onerror?.({ message });
  }

  /** 页面回到前台时调用，ms 为隐藏了多久 */
  suspended(ms: number): void { if (ms >= RECYCLE_MS && this.real) this.kill("recycled"); }

  make(): Worker {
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
        this.real?.postMessage({ slot, drop: true });
      },
    };
    this.slots.set(slot, v);
    return v as unknown as Worker;
  }

  stop(): void { this.stopped = true; this.slots.clear(); this.kill("stopped"); }
}
