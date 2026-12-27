import type { DrawingPayload, PartReport, Report } from "@millimake/protocol";
import { ask, exportDir, toast } from "../common/places.ts";
import { markText, num, summaryText, t, whenText } from "../common/text.ts";
import { wxFiles } from "../project/files.ts";
import { errorKey } from "../project/session.ts";
import { exportFileName } from "../project/store.ts";
import { drawBlueprint, svgSize } from "./blueprint.ts";
import { at, type Methods } from "./state.ts";
declare const wx: any;

const KINDS = ["blueprint", "shaded", "section", "wire", "scale"] as const, VIEWS = ["quad", "iso", "front", "back", "left", "right", "top"] as const;
const SHOWN_PX = 1200, SAVED_PX = 2400;

export const pagesData = {
  /** 盖在工作区上的整页：drawings、inspect、history，空表示没有 */ page: "", pageTitle: "",
  kinds: KINDS.map((id) => ({ id, name: t(`drawing.${id}`) })), drawingViews: VIEWS.map((id) => ({ id, name: t(`view.${id}`) })),
  kind: "blueprint", drawingView: "quad", picture: "", drawingError: "",
  report: null as object | null, historyTab: "ops", steps: [] as object[], versions: [] as object[], noVersions: true, currentMarked: false,
};

type Row = { k: string; v: string; wide?: boolean };
function partRows(p: PartReport): Row[] {
  const axes = ["X", "Y", "Z"].filter((_, i) => p.symmetry[i]).join(" / "), r = (key: string, v: string, wide = false): Row => ({ k: t(`inspect.${key}`), v, wide });
  return [
    r("size", t("size.whd", { w: p.size[0].toFixed(1), d: p.size[1].toFixed(1), h: p.size[2].toFixed(1) }), true), r("volume", `${num(p.volume / 1000)} cm³`), r("area", `${(p.area / 100).toFixed(1)} cm²`),
    r("closed", t(p.watertight ? "inspect.yes" : "inspect.no")), r("wall", p.minWall === null ? "—" : `${num(p.minWall)} mm`), r("genus", String(p.genus)), r("planes", String(p.planes)), r("symmetry", axes || t("inspect.none")),
    ...p.bores.map((b): Row => ({ k: t(b.kind === "bore" ? "inspect.bore" : "inspect.boss") + (b.count > 1 ? ` × ${b.count}` : ""), v: t("inspect.bore_value", { d: num(b.diameter), h: num(b.depth) }) })),
    r("mesh", t("inspect.mesh_value", { v: p.vertices, f: p.triangles }), true),
  ];
}
export const reportView = (r: Report) => ({
  clean: !r.findings.length, findings: r.findings.map((f) => ({ ok: f.severity === "info", text: `${f.part}: ${f.message}` })),
  touching: r.contacts.length > 0, contacts: r.contacts.map((c): Row => ({ k: `${c.a} – ${c.b}`, v: c.kind === "Intersecting" ? t("inspect.overlap") : c.kind === "FlushContact" ? t("inspect.touch") : t("inspect.near", { n: num(c.distance) }) })),
  parts: r.parts.map((p) => ({ name: p.name, rows: partRows(p) })),
});

const drawingDir = () => `${wx.env.USER_DATA_PATH}/drawing`;
let turn = 0, svgPath = "", svgText = "";

export const pagesMethods: Methods = {
  openPage(e) {
    const page = e.currentTarget.dataset.id;
    if (at.work.session?.status !== "ready") return;
    this.setData({ page, menu: false, pageTitle: t(page === "drawings" ? "drawing.title" : page === "inspect" ? "inspect.title" : "tool.history"), report: null, picture: "" });
    if (page === "drawings") void this.draw(); else if (page === "inspect") void this.inspect(); else this.listHistory();
  },
  closePage() { turn++; this.setData({ page: "", picture: "" }); },

  async inspect() {
    const mine = ++turn;
    try {
      const r = reportView(await at.work.engine!.report());
      if (!at.closed && mine === turn) this.setData({ report: r });
    } catch (e) { console.error(e); if (!at.closed && mine === turn) { this.closePage(); toast(t(errorKey(e))); } }
  },

  pickKind(e) { this.setData({ kind: e.currentTarget.dataset.id }); void this.draw(); },
  pickDrawingView(e) { this.setData({ drawingView: e.currentTarget.dataset.id }); void this.draw(); },
  drawing(size: number): Promise<Uint8Array> {
    const kind = this.data.kind as DrawingPayload["kind"], names = { front: "view.front", right: "view.right", top: "view.top", iso: "view.iso", part: "drawing.part", size: "drawing.size", volume: "drawing.volume", mesh: "drawing.mesh", ok: "drawing.ok" };
    return at.work.engine!.drawing({ kind, view: kind === "blueprint" ? "quad" : this.data.drawingView, size, title: at.work.name, mark: t("app.name"), labels: Object.fromEntries(Object.entries(names).map(([k, v]) => [k, t(v)])) as DrawingPayload["labels"] });
  },
  drawingName(ext: string): string {
    const { kind, drawingView } = this.data;
    return exportFileName(`${at.work.name}-${t(`drawing.${kind}`)}${kind === "blueprint" ? "" : `-${t(`view.${drawingView}`)}`}`, t("projects.untitled"), ext);
  },
  /** 连续切换时只显示最后一次 */
  async draw() {
    const mine = ++turn, flat = this.data.kind === "blueprint";
    this.setData({ picture: "", drawingError: "" });
    try {
      const bytes = await this.drawing(SHOWN_PX);
      if (at.closed || mine !== turn) return;
      const files = wxFiles(), dir = drawingDir(), data = bytes.slice().buffer;
      if (files.exists(dir)) files.removeTree(dir);
      files.mkdir(dir);
      // 矢量图写好备用：发送文件必须由点击直接触发。图片组件不认本地的 svg 文件，用 data URI 显示
      const path = `${dir}/${flat ? this.drawingName("svg") : `${mine}.png`}`;
      files.write(path, data);
      svgPath = flat ? path : "";
      svgText = flat ? new TextDecoder().decode(bytes) : "";
      this.setData({ picture: flat ? `data:image/svg+xml;base64,${wx.arrayBufferToBase64(data)}` : path });
    } catch (e) { console.error(e); if (!at.closed && mine === turn) this.setData({ drawingError: t("drawing.failed") }); }
  },
  /** 把矢量图画成 PNG，返回临时文件路径 */
  async rasterize(): Promise<string> {
    const node = await new Promise<any>((done, fail) => wx.createSelectorQuery().select("#paper").fields({ node: true }).exec(([r]: any[]) => (r?.node ? done(r.node) : fail(new Error("no canvas")))));
    const { width, height } = svgSize(svgText), pen = node.getContext("2d"), k = SAVED_PX / width;
    node.width = SAVED_PX; node.height = Math.round(height * k);
    pen.scale(k, k);
    drawBlueprint(pen, svgText);
    const r = await wx.canvasToTempFilePath({ canvas: node, fileType: "png", x: 0, y: 0, width: node.width, height: node.height, destWidth: node.width, destHeight: node.height });
    return r.tempFilePath;
  },
  async savePicture() {
    if (!this.data.picture) return;
    wx.showLoading({ title: t("share.preparing"), mask: true });
    let path = "";
    try {
      if (this.data.kind === "blueprint") path = await this.rasterize();
      else {
        const data = (await this.drawing(SAVED_PX) as Uint8Array).slice().buffer, files = wxFiles(), dir = exportDir();
        if (files.exists(dir)) files.removeTree(dir);
        files.mkdir(dir);
        files.write((path = `${dir}/drawing.png`), data);
      }
    } catch (e) { console.error(e); return this.pictureFailed(e); } finally { wx.hideLoading(); }
    if (at.closed) return;
    try { await wx.showShareImageMenu({ path }); } catch (e: any) {
      if (/cancel/i.test(e?.errMsg ?? "")) return;
      console.warn("share menu failed", e);
      try { await wx.previewImage({ urls: [path] }); } catch (e2) { console.error(e2); this.pictureFailed(e2); } // 预览里长按也能保存和转发
    }
  },
  /** 带上原因，手机上看不到日志 */
  pictureFailed(e: any) { if (!at.closed) wx.showModal({ title: t("drawing.failed"), content: String(e?.errMsg ?? e?.message ?? e).slice(0, 200), showCancel: false, confirmText: t("notice.ok") }); },
  /** 必须由点击直接触发，中间不能有异步步骤 */
  sendSvg() {
    if (!svgPath) return;
    if (!wx.shareFileMessage) return toast(t("share.phone_only"));
    wx.shareFileMessage({ filePath: svgPath, fileName: svgPath.split("/").pop(), fail: (e: any) => { if (!/cancel/i.test(e?.errMsg ?? "")) { console.error(e); toast(t("share.failed")); } } });
  },

  pickHistoryTab(e) { this.setData({ historyTab: e.currentTarget.dataset.id }); },
  listHistory() {
    const w = at.work, all = w.store!.history(w.id!), marks = w.store!.marks(w.id!), now = w.session!.rev?.id, revs = new Map(all.map((r) => [r.id, r]));
    const line = (r: (typeof all)[number], time: number) => ({ id: r.id, seq: r.seq, detail: `${t("projects.version", { n: r.seq })} · ${whenText(time)}`, current: r.id === now, marked: marks.some((m) => m.revId === r.id) });
    const versions = marks.filter((m) => revs.has(m.revId)).map((m) => ({ ...line(revs.get(m.revId)!, m.createdAt), text: markText(m, revs.get(m.revId)!) }));
    this.setData({ steps: all.map((r) => ({ ...line(r, r.createdAt), text: summaryText(r) })), versions, noVersions: !versions.length, currentMarked: marks.some((m) => m.revId === now) });
  },
  async checkout(e) {
    const { id, seq } = e.currentTarget.dataset, s = at.work.session!;
    this.closePage();
    if (s.rev?.id === id) return;
    const ok = await s.checkout(id);
    if (!at.closed) toast(t(ok && !s.error ? "work.switched" : s.error || "error.save", { n: seq }));
  },
  /** 存为版本；已经是版本时改名 */
  async saveVersion(e) {
    const w = at.work, id = e.currentTarget.dataset.id || w.session!.rev!.id, rev = w.store!.history(w.id!).find((r) => r.id === id), old = w.store!.marks(w.id!).find((m) => m.revId === id);
    if (!rev) return;
    const name = await ask(t("version.name"), old ? markText(old, rev) : summaryText(rev));
    if (name === null || at.closed) return;
    this.mark(() => w.store!.saveMark(w.id!, id, name), t("version.saved", { name: name || summaryText(rev) }));
  },
  removeVersion(e) { const w = at.work; this.mark(() => w.store!.removeMark(w.id!, e.currentTarget.dataset.id), t("version.removed")); },
  mark(write: () => void, done: string) {
    try { write(); toast(done); } catch (e) { console.error(e); toast(t("error.save")); }
    this.listHistory();
  },
};
