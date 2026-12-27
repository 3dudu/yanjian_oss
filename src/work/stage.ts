// 3D 画布。尺寸标注由 Viewer 直接画在 svg#overlay 上
import type { CutAngles, StandardView, ViewPayload } from "@millimake/protocol";
import { Viewer } from "@web3d/viewer.ts";
import { t } from "@wx/common/text.ts";
import { dataUrl } from "../ui/data-url.ts";

export interface Look { theme: ViewPayload["theme"]; tool: ViewPayload["tool"]; style: ViewPayload["style"]; section: number; cut: CutAngles; /** 剖切角度已展开 */ cutOpen: boolean; /** 用外框标出的零件 */ highlight: string; /** 面板收起时的高度 */ panel: number }
/** 右侧工具条和左下角尺寸占用的空间，模型会避开；展开剖切角度时卡片更高 */
const INSET = { right: 68, bottom: 48, angles: 164 };
const label = (key: string) => t(key).replace("[n]", "{n}");

export class Stage {
  private readonly viewer: Viewer;
  private view: StandardView = "iso";
  private readonly media = matchMedia("(prefers-color-scheme: dark)");
  private readonly themed = () => this.set({ theme: this.media.matches ? "dark" : "light" });
  readonly state: Look = { theme: "light", tool: "none", style: "solid", section: 0.5, cut: { azimuth: 0, tilt: 0 }, cutOpen: false, highlight: "", panel: 0 };

  /** 画不了 3D 时抛错 */
  constructor(canvas: HTMLCanvasElement) {
    this.viewer = new Viewer(canvas);
    this.media.addListener?.(this.themed);
    this.themed();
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
  async snapshot(width: number, height: number): Promise<string> { return dataUrl(await this.viewer.snapshot(width, height)); }
  dispose(): void { this.media.removeListener?.(this.themed); this.viewer.dispose(); }
}
