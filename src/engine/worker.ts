// 同一个文件两种用法：作为 Worker 运行；Worker 起不来时用 <script> 载入，在主线程运行
import "./wasm-shim.ts";
import { EngineAdapter } from "@web3d/engine/adapter.ts";
import { createHandler } from "./handler.ts";
import { DUMMY_WASM } from "./client.ts";

const load = () => EngineAdapter.create(DUMMY_WASM);

if (typeof document === "undefined") {
  const handle = createHandler(load, (m) => (self as any).postMessage(m));
  self.onmessage = ({ data }) => void handle(data);
  (self as any).postMessage({ ready: true });
} else {
  (window as any).inlineEngine = () => {
    const w: any = { onmessage: null, onerror: null, dead: false, terminate() { w.dead = true; } };
    const handle = createHandler(load, (data) => { if (!w.dead) w.onmessage?.({ data }); });
    w.postMessage = (data: any) => setTimeout(() => { if (!w.dead) void handle(data); }, 30); // 让界面先画出提示
    return w;
  };
}
