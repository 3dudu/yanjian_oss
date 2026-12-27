import * as THREE from "three";
import type { CutAngles, StandardView, ViewPayload } from "@millimake/protocol";
import { Viewer } from "../../../../web3d/src/viewer.ts";
import { t } from "../common/text.ts";
import { dress, host, type Mark } from "../runtime/shim.ts";
declare const wx: any;

/** 预先生成的反射贴图：336×256，R、G、B 三个平面，半浮点 */
function environment(): THREE.Texture {
  const w = 336, h = 256, n = w * h, raw = new Uint16Array(wx.getFileSystemManager().readCompressedFileSync({ filePath: "/work/env.bin.br", compressionAlgorithm: "br" }));
  const data = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) data[i * 4 + c] = raw[c * n + i]; data[i * 4 + 3] = 0x3c00; }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping as unknown as THREE.Mapping, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
  map.needsUpdate = true;
  return map;
}
const label = (key: string) => t(key).replace("[n]", "{n}");
const COLORS = { light: { line: "#0a59f7", text: "#ffffff" }, dark: { line: "#5b8ff9", text: "#0d1420" } };

/** 画布一直延伸到面板后面，下边距另加面板的高度。右侧工具条和左下角尺寸占用的空间，模型会避开；展开剖切角度时卡片更高 */
const INSET = { right: 68, bottom: 48, angles: 164 };

export interface Look { theme: ViewPayload["theme"]; tool: ViewPayload["tool"]; style: ViewPayload["style"]; section: number; cut: CutAngles; /** 剖切角度已展开 */ cutOpen: boolean; /** 用外框标出的零件 */ highlight: string; /** 面板收起时的高度 */ panel: number }
interface Sized { node: any; width: number; height: number }
/** 3D 画布和叠在上面画尺寸标注的二维画布 */
export class Stage {
  readonly touch: (type: string, touches: any[]) => void;
  private readonly viewer: Viewer;
  private readonly pen: any;
  private view: StandardView = "iso";
  /** 当前显示状态，只通过 set 修改 */
  readonly state: Look = { theme: "light", tool: "none", style: "solid", section: 0.5, cut: { azimuth: 0, tilt: 0 }, cutOpen: false, highlight: "", panel: 0 };

  constructor(private readonly gl: Sized, private readonly flat: Sized) {
    this.touch = dress(gl.node, gl.width, gl.height);
    this.viewer = new Viewer(gl.node, environment());
    this.pen = flat.node.getContext("2d");
    this.fitFlat();
    host.onOverlay = (marks) => this.draw(marks);
  }

  async show(glb: Uint8Array, keepView: boolean): Promise<void> { await this.viewer.setModel(glb); if (!keepView) this.viewer.resetView(this.view); }
  look(view: StandardView): void { this.view = view; this.viewer.resetView(view); }
  set(o: Partial<Look>): void {
    const { cutOpen, panel, ...view } = Object.assign(this.state, o);
    this.viewer.setView({
      ...view, locale: "zh-Hans", labels: { w: label("measure.w"), d: label("measure.d"), h: label("measure.h") },
      insets: { top: 0, right: INSET.right, bottom: panel + INSET.bottom + (view.tool === "section" && cutOpen ? INSET.angles : 0), left: 0 },
    });
  }
  /** 正对屏幕的切面 */
  facing(): CutAngles { return this.viewer.facing(); }
  resize(width: number, height: number): void {
    Object.assign(this.flat, { width, height });
    this.gl.node.clientWidth = width; this.gl.node.clientHeight = height;
    this.fitFlat();
    host.onResize();
  }
  dispose(): void { host.onOverlay = () => {}; this.viewer.dispose(); }

  private fitFlat(): void {
    const { node, width, height } = this.flat, k = devicePixelRatio;
    node.width = width * k; node.height = height * k;
    this.pen.scale(k, k);
  }
  private draw(marks: Mark[]): void {
    const p = this.pen, c = COLORS[this.state.theme];
    p.clearRect(0, 0, this.flat.width, this.flat.height);
    p.strokeStyle = p.fillStyle = c.line;
    p.lineWidth = 1.5; p.font = "12px sans-serif"; p.textAlign = "center";
    for (const { tag, attrs: a, text } of marks) {
      p.beginPath();
      if (tag === "line") { p.moveTo(a.x1, a.y1); p.lineTo(a.x2, a.y2); p.stroke(); }
      else if (tag === "circle") { p.arc(a.cx, a.cy, a.r, 0, Math.PI * 2); p.fill(); }
      else if (tag === "rect") { p.arc(a.x + a.rx, a.y + a.rx, a.rx, Math.PI / 2, Math.PI * 1.5); p.arc(a.x + a.width - a.rx, a.y + a.rx, a.rx, -Math.PI / 2, Math.PI / 2); p.fill(); }
      else { p.fillStyle = c.text; p.fillText(text, a.x, a.y); p.fillStyle = c.line; }
    }
  }
}
