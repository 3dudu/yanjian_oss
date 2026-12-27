import { decodeFrame, encodeFrame, type DrawingPayload, type Envelope, type ModelPayload, type OpRequest, type ViewPayload } from "@millimake/protocol";
import { EngineError, type EngineClient, type EvalInput, type EvalOutput, type Format } from "./engine/client.ts";
import type { ChatEngine, ChatPayload } from "./ai/session.ts";
import { withFont, type FontFiles } from "./engine/font.ts";
import { composeOp } from "./engine/ops.ts";
import { NoWebglError } from "./still.ts";
import type { Display } from "./viewer.ts";

class ProtocolError extends Error { readonly code = "PROTOCOL"; }
interface Reply { type: string; payload: object; body?: Uint8Array }

function modelInput(p: ModelPayload, body: Uint8Array = new Uint8Array()): EvalInput {
  const assets: Record<string, Uint8Array> = {};
  let at = 0;
  for (const a of p.assets) { assets[a.name] = body.subarray(at, at + a.size); at += a.size; }
  if (at !== body.length) throw new ProtocolError(`asset sizes add up to ${at}, body has ${body.length} bytes`);
  return { script: p.script, params: p.params, holeComp: p.holeComp, assets };
}
/** 把 SVG 画成指定宽度的 PNG。文字用系统字体，因此中日韩文字也能显示 */
async function rasterize(svg: Uint8Array, width: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("rasterize failed"))), "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
const evaluated = ({ glb: _, ...rest }: EvalOutput): Reply => ({ type: "evaluated", payload: rest });

export class Bridge {
  constructor(private readonly port: MessagePort, private readonly engine: EngineClient, private readonly viewer: Display, private readonly font: () => Promise<FontFiles>, private readonly chat: ChatEngine) {
    engine.onCrash = (reason) => this.send({ v: 1, id: "0", type: "crashed", payload: { reason } });
    port.onmessage = ({ data }) => void this.receive(data);
  }

  send(msg: Envelope, body?: Uint8Array): void {
    // 不能用转移方式 postMessage(frame, [frame])：ArkWeb 收到后内容会丢失
    this.port.postMessage(encodeFrame(msg, body));
  }

  private async receive(data: string | ArrayBuffer): Promise<void> {
    let msg: Envelope, body: Uint8Array | undefined;
    // 连 id 都读不出来，无法回复，只能记录
    try { ({ msg, body } = decodeFrame(data)); } catch (e) { console.error(e); return; }
    try {
      const r = await this.handle(msg.type, msg.payload, body);
      this.send({ v: 1, id: msg.id, type: r.type, ok: true, payload: r.payload }, r.body);
    } catch (e) {
      const code = e instanceof EngineError || e instanceof ProtocolError || e instanceof NoWebglError ? e.code : "INTERNAL";
      this.send({ v: 1, id: msg.id, type: msg.type === "open" || msg.type === "evaluate" || msg.type === "setParams" ? "evaluated" : msg.type, ok: false, payload: {}, error: { code, message: String((e as Error)?.message ?? e) } });
    }
  }

  private async handle(type: string, payload: any, body?: Uint8Array): Promise<Reply> {
    switch (type) {
      case "open": {
        const out = await this.engine.evaluate(await withFont(modelInput(payload, body), this.font));
        await this.viewer.setModel(out.glb);
        if (!payload.keepView) this.viewer.resetView();
        return evaluated(out);
      }
      case "evaluate": return evaluated(await this.engine.trial(await withFont(modelInput(payload, body), this.font)));
      case "setParams": {
        const out = await this.engine.setParams(payload.params);
        if (out === "superseded") return { type: "evaluated", payload: { superseded: true } };
        await this.viewer.setModel(out.glb); // 保持当前视角
        return evaluated(out);
      }
      case "chat": return { type, payload: await this.chat.handle(payload as ChatPayload, body || payload.assets ? modelInput({ script: "", params: {}, holeComp: 0, assets: payload.assets ?? [] }, body).assets : {}) };
      case "composeOp": { const o = payload as OpRequest; return { type, payload: composeOp(o, o.text ? (await this.font()).chars : undefined) }; }
      case "export": return { type, payload: { format: payload.format }, body: await this.engine.export(payload.format as Format) };
      case "importAsset": {
        if (!body) throw new ProtocolError("importAsset needs a body");
        return { type, payload: { metrics: await this.engine.importAsset(payload.name, body, payload.scaleToMm) } };
      }
      case "setView": this.viewer.setView(payload as ViewPayload); return { type, payload: {} };
      case "resetView": this.viewer.resetView(payload.view); return { type, payload: {} };
      case "snapshot": return { type, payload: {}, body: await this.viewer.snapshot(payload.width, payload.height) };
      case "drawing": {
        const o = payload as DrawingPayload, bytes = await this.engine.drawing(o);
        return { type, payload: {}, body: o.kind === "blueprint" && o.format !== "svg" ? await rasterize(bytes, o.size) : bytes };
      }
      case "report": return { type, payload: await this.engine.report() };
      case "spec": return { type, payload: { text: await this.engine.spec(payload.topic ?? "") } };
      case "facing": return { type, payload: this.viewer.facing() };
      case "analyze": return { type, payload: { minWall: await this.engine.minWall() } };
      case "bench": return { type, payload: {
        engineBytes: await this.engine.heapBytes(),
        ...(payload.fpsSeconds ? { fps: await this.viewer.bench(payload.fpsSeconds, payload.triangles) } : {}),
      } };
      default: throw new ProtocolError(`unknown message type: ${type}`);
    }
  }
}
