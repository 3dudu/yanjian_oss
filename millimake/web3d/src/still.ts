import type { EngineClient } from "./engine/client.ts";
import type { CutAngles, ViewPayload } from "@millimake/protocol";
import type { Display } from "./viewer.ts";

export class NoWebglError extends Error { readonly code = "NO_WEBGL"; }

/** 没有 WebGL 时的退路：显示引擎软件渲染的固定视角图片 */
export class StillDisplay implements Display {
  readonly webgl = false;
  private latest = 0;
  private readonly img = document.createElement("img");

  constructor(canvas: HTMLCanvasElement, private readonly engine: EngineClient) {
    this.img.style.cssText = "width:100%;height:100%;object-fit:contain;display:none";
    canvas.replaceWith(this.img);
  }

  async setModel(): Promise<void> {
    const size = Math.min(1024, Math.round(innerWidth * Math.min(devicePixelRatio, 2)));
    const png = await this.engine.preview(size);
    // 先在另一张图里解码再替换：连续拖动时，不能释放还在解码的地址
    const turn = ++this.latest, url = URL.createObjectURL(new Blob([png], { type: "image/png" })), next = new Image();
    next.src = url;
    await next.decode();
    if (turn !== this.latest) return URL.revokeObjectURL(url); // 已有更新的结果
    URL.revokeObjectURL(this.img.src);
    this.img.src = url;
    this.img.style.display = "block";
  }

  resetView(): void {}
  setView(view: ViewPayload): void { document.body.dataset.theme = view.theme; }
  facing(): CutAngles { return { azimuth: 0, tilt: 0 }; }
  snapshot(width: number, height: number): Promise<Uint8Array> { return this.engine.preview(Math.max(width, height)); }
  async bench(): Promise<number> { throw new NoWebglError("fps needs WebGL"); }
}
