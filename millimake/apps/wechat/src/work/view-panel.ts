import type { StandardView } from "@millimake/protocol";
import { t } from "../common/text.ts";
import { at, type Methods } from "./state.ts";
declare const wx: any;

const VIEWS: StandardView[] = ["iso", "front", "back", "left", "right", "top", "bottom"];
/** 默认视角能看到正面、左侧和顶面，切掉这几侧时切面朝向用户 */
const PRESETS = [["front", 0, 0], ["side", 270, 0], ["top", 0, 90]] as const;

export const viewData = {
  tool: "none", menu: false, style: "solid", section: 50, azimuth: 0, tilt: 0, cutOpen: false, preset: "front",
  styles: (["solid", "mesh", "wire", "xray"] as const).map((id) => ({ id, name: t(`style.${id}`) })),
  views: VIEWS.map((id) => ({ id, name: t(`view.${id}`) })),
  presets: [...PRESETS.map(([id]) => id), "face"].map((id) => ({ id, name: t(`section.${id}`) })),
};

/** 工具条上的测量、剖切、显示 */
export const viewMethods: Methods = {
  touch(e) { at.work.stage?.touch(e.type, e.changedTouches); if (this.data.menu) this.setData({ menu: false }); },
  toggleTool(e) {
    const id = e.currentTarget.dataset.id, tool = this.data.tool === id ? "none" : id;
    this.setData({ tool, menu: false });
    at.work.stage?.set({ tool });
  },
  toggleMenu() { this.setData({ menu: !this.data.menu }); },
  pickStyle(e) { const style = e.currentTarget.dataset.id; this.setData({ style, menu: false }); at.work.stage?.set({ style }); },
  look(e) { this.setData({ menu: false }); at.work.stage?.look(e.currentTarget.dataset.id); },

  slideSection(e) { at.work.stage?.set({ section: e.detail.value / 100 }); },
  dropSection(e) { this.setData({ section: e.detail.value }); this.slideSection(e); },
  toggleAngles() { const cutOpen = !this.data.cutOpen; this.setData({ cutOpen }); at.work.stage?.set({ cutOpen }); },
  /** 保留另一半，切面不动 */
  flip() {
    const s = at.work.stage;
    if (!s) return;
    const { cut, section } = s.state;
    s.set({ section: 1 - section });
    this.setCut((cut.azimuth + 180) % 360, -cut.tilt);
    this.setData({ section: Math.round((1 - section) * 100) });
  },
  preset(e) {
    const id = e.currentTarget.dataset.id, p = PRESETS.find((x) => x[0] === id), face = p ? null : at.work.stage?.facing();
    if (p) this.setCut(p[1], p[2]); else if (face) this.setCut(face.azimuth, face.tilt);
  },
  slideAngle(e) {
    const cut = { ...at.work.stage!.state.cut, [e.currentTarget.dataset.k]: e.detail.value };
    at.work.stage!.set({ cut });
    this.setData({ [`${e.currentTarget.dataset.k}Text`]: `${e.detail.value}°` });
  },
  dropAngle(e) { const cut = { ...at.work.stage!.state.cut, [e.currentTarget.dataset.k]: e.detail.value }; this.setCut(cut.azimuth, cut.tilt); },
  setCut(azimuth: number, tilt: number) {
    at.work.stage?.set({ cut: { azimuth, tilt } });
    this.setData({ azimuth, tilt, azimuthText: `${azimuth}°`, tiltText: `${tilt}°`, preset: PRESETS.find((p) => p[1] === azimuth && p[2] === tilt)?.[0] ?? "" });
  },
};
