import { ChatEngine } from "./ai/session.ts";
import { Bridge } from "./bridge.ts";
import { EngineClient } from "./engine/client.ts";
import { lazyFont } from "./engine/font.ts";
import EngineWorker from "./engine/worker.ts?worker&inline";
import { StillDisplay } from "./still.ts";
import { Viewer, type Display } from "./viewer.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
/** 部分设备和模拟器禁用了 WebGL，此时退回静态图，保证建模和导出可用 */
function makeDisplay(engine: EngineClient): Display {
  try { return new Viewer(canvas); } catch (e) { console.warn("WebGL unavailable", e); return new StillDisplay(canvas, engine); }
}
const get = async (name: string) => { const r = await fetch(`./engine/${name}`); if (!r.ok) throw new Error(`${name}: ${r.status}`); return r; };
const load = Promise.all([
  get("sculta.wasm").then((r) => r.arrayBuffer()),
  get("engine.json").then((r) => r.json() as Promise<{ version: string }>),
]);
/** 约 2 MB，只在用到立体字时读取 */
const font = lazyFont(async () => {
  const [bytes, chars] = await Promise.all([get("cn.ttf").then((r) => r.arrayBuffer()), get("cn.txt").then((r) => r.text())]);
  return { bytes: new Uint8Array(bytes), chars };
});

let chat: ChatEngine | undefined, engine: EngineClient | undefined, display: Display | undefined;
// 原生端发来 "__init__" 和一个端口，之后所有通信都走这个端口
addEventListener("message", async (e) => {
  if (e.data !== "__init__" || !e.ports[0]) return;
  const port = e.ports[0];
  try {
    const [wasm, meta] = await load;
    engine ??= new EngineClient(() => new EngineWorker(), wasm);
    chat ??= new ChatEngine(() => new EngineClient(() => new EngineWorker(), wasm), font);
    display ??= makeDisplay(engine);
    new Bridge(port, engine, display, font, chat).send({ v: 1, id: "0", type: "ready", payload: { engineVersion: meta.version, webgl: display.webgl } });
  } catch (err) {
    port.postMessage(JSON.stringify({ v: 1, id: "0", type: "crashed", payload: { reason: "load", message: String(err) } }));
  }
});
