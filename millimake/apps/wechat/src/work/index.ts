import samples from "../../../../protocol/samples.json";
import { EXPORT_FORMATS, type Format } from "../../../../web3d/src/engine/adapter.ts";
import { ChatEngine } from "../../../../web3d/src/ai/session.ts";
import { EngineClient } from "../../../../web3d/src/engine/client.ts";
import { aiAllowed, askConsent, deviceId } from "../common/consent.ts";
import { choose, exportDir, onDesktop, openSettings, openStore, sendFile, toast } from "../common/places.ts";
import { fromStep, num, paramLabel, sizeText, t, toStep, unitSuffix } from "../common/text.ts";
import { AiClient, wxHttp } from "../project/ai-client.ts";
import { ChatSession } from "../project/chat.ts";
import { OpSession } from "../project/ops.ts";
import { wxFiles } from "../project/files.ts";
import { createProject, errorKey, Session } from "../project/session.ts";
import { compText, fits } from "../project/settings.ts";
import { exportFileName } from "../project/store.ts";
import { FontClient } from "../runtime/font-client.ts";
import { WorkerHost } from "../runtime/host.ts";
import { chatView } from "./chat-view.ts";
import { editData, editMethods } from "./edit-panel.ts";
import { Exporter } from "./exporter.ts";
import { importData, importMethods } from "./import-panel.ts";
import { pagesData, pagesMethods } from "./pages.ts";
import { row, texts } from "./rows.ts";
import { Stage } from "./stage.ts";
import { at, type Work } from "./state.ts";
import { viewData, viewMethods } from "./view-panel.ts";
declare const wx: any, Page: any, require: any, getCurrentPages: any;
declare const ENGINE_VERSION: string; // 构建时填入

/** 默认只列前三种 */
const COMMON = 3;
const formats = (all: boolean) => EXPORT_FORMATS.slice(0, all ? undefined : COMMON).map((id) => ({ id, name: id.toUpperCase(), note: t(`export.${id}`) }));
const THUMB_PX = 192, STILL_PX = 720;
const WASM = "/engine/sculta.wasm.br" as unknown as ArrayBuffer;
const loadFont = async (): Promise<void> => { await require.async("../font/index.js"); };
const whenShown = (): Promise<void> => (shown ? Promise.resolve() : new Promise((r) => onShown.push(r)));
const themeNow = (): "light" | "dark" => (wx.getAppBaseInfo().theme === "dark" ? "dark" : "light");

let shown = true, onShown: (() => void)[] = [];
const TABS = ["params", "ops", "code", "chat"].map((id) => ({ id, name: t(`work.tab_${id}`) }));
const TOOLS = ["measure", "section", "display", "drawings", "inspect", "history"].map((id) => ({ id, name: t(`tool.${id}`), tap: id === "display" ? "toggleMenu" : id === "measure" || id === "section" ? "toggleTool" : "openPage" }));
/** 面板收起时占标题栏以下空间的比例，与手机应用相同 */
const PANEL_RATIO = 0.42;

/** 标题栏自己画，要让开右上角的微信按钮；面板叠在画面下方 */
function layout(height: number) {
  const win = wx.getWindowInfo(), cap = wx.getMenuButtonBoundingClientRect(), status = win.statusBarHeight || 0;
  const nav = cap?.height ? (cap.top - status) * 2 + cap.height : 44, high = height - status - nav, safe = win.safeArea ? Math.max(0, win.screenHeight - win.safeArea.bottom) : 0;
  return { status, nav, side: cap?.width ? win.windowWidth - cap.left + 6 : 60, high, low: Math.round((high - safe) * PANEL_RATIO) + safe };
}

Page({
  data: {
    ...viewData, ...pagesData, ...editData, ...importData, status: 0, nav: 44, side: 100, high: 0, low: 0, expanded: false, tabs: TABS, tools: TOOLS,
    name: "", subtitle: "", busy: t("work.loading"), message: "", failed: false, ready: false, canUndo: false,
    /** 画不了 3D，显示静态图 */ flat: false, still: "", size: "", params: [] as object[], noParams: false, hasHoles: false, holes: [] as object[], comp: "", compHint: "", accent: "#0A59F7", track: "#E3E6E9",
    /** 新建对话还没有生成出模型时为 false */ hasModel: true, tab: "params", text: "", messages: [] as object[], noMessages: true, idle: true, applying: false, chatStatus: "", chatError: "", scrollTo: "",
    asks: ["chat.ask_holes", "chat.ask_round", "chat.ask_thick"].map((k) => t(k)),
    sheet: false, format: "3mf", file: "", exportError: "",
    formats: formats(false), moreFormats: false, checks: [] as object[], material: "", materialNote: "", outdated: "", wall: null as { ok: boolean; text: string } | null, comping: false,
    t: {
      back: t("common.back"), chatEmpty: t("chat.empty"), stale: t("chat.stale"), apply: t("chat.apply"), cancel: t("common.cancel"), input: t("chat.input"), inputNew: t("chat.input_new"), sendChat: t("chat.send"), notice: t("chat.notice"), retry: t("common.retry"),
      holes: t("holes.title"), undo: t("common.undo"), export: t("export.title"), close: t("common.close"), send: onDesktop ? t("common.save") : t("share.send"), preparing: t("share.preparing"),
      expand: t("work.expand"), collapse: t("work.collapse"), noParams: t("work.no_params"), position: t("tool.section_position"), flip: t("section.flip"), angle: t("section.angle"), azimuth: t("section.azimuth"), tilt: t("section.tilt"),
      part: t("ops.part"), done: t("ops.done"), help: t("ops.help"), textHint: t("ops.text_hint"), keep: t("ops.keep"), faceHint: t("ops.face_hint"),
      run: t("code.run"), insert: t("code.insert"), revert: t("code.revert"), copy: t("code.copy"), codeHint: t("code.hint"), insertMore: t("code.insert_more"), insertParam: t("code.insert_param"), insertHole: t("code.insert_hole"),
      flat: t("work.still"), importTitle: t("import.title"), unitHint: t("import.unit_hint"), importIt: t("import.action"), material: t("export.material"), more: t("export.more"), less: t("export.less"), png: t("drawing.export_png"), svg: t("drawing.export_svg"), quality: t("inspect.quality"), clean: t("inspect.clean"), contacts: t("inspect.contacts"),
      tabOps: t("history.tab_ops"), tabVersions: t("history.tab_versions"), saveVersion: t("version.save"), rename: t("common.rename"), remove: t("common.delete"), noVersions: t("version.empty"),
    },
  },
  ...viewMethods, ...pagesMethods, ...editMethods, ...importMethods,

  onLoad(query: { id?: string; sample?: string; chat?: string; try?: string; import?: string; name?: string }) {
    at.closed = false; shown = true;
    at.work = { id: query.id, draft: "", synced: "" };
    this.query = query;
    this.themed = () => this.applyTheme();
    wx.onThemeChange?.(this.themed);
  },
  onReady() { this.measure(() => this.start()); },
  onShow() { shown = true; onShown.splice(0).forEach((f) => f()); at.work.chat?.wake(); },
  onHide() { shown = false; },
  onUnload() {
    at.closed = true;
    wx.offThemeChange?.(this.themed);
    clearTimeout(at.work.thumbTimer);
    at.work.chat?.close();
    at.work.session?.close();
    at.work.exporter?.cancel();
    at.work.engine?.dispose();
    at.work.host?.stop();
    at.work.stage?.dispose();
    at.work = {};
  },
  /** 电脑和平板上可以改窗口大小 */
  onResize() {
    this.measure(async () => {
      const [gl] = await this.canvases();
      if (!at.closed && gl?.node) at.work.stage?.resize(gl.width, gl.height);
    });
  },
  /** 系统报告的窗口高度不可靠：有的把自绘的标题栏扣掉了。直接量页面 */
  measure(then: () => void) {
    wx.createSelectorQuery().select(".page").boundingClientRect((box: any) => { if (!at.closed) { const size = layout(box?.height || wx.getWindowInfo().windowHeight); this.setData(size, then); at.work.stage?.set({ panel: size.low }); } }).exec();
  },
  /** 依次收起整页、面板、正在试的一步，最后才离开 */
  back() {
    if (this.data.page) this.closePage();
    else if (this.data.expanded) this.setData({ expanded: false });
    else if (at.work.ops?.op) this.cancelOp();
    else if (getCurrentPages().length > 1) wx.navigateBack(); else wx.reLaunch({ url: "/home/index" });
  },
  /** 面板的拖动在 panel.wxs 里处理，松手后把结果告诉这里 */
  setExpanded(e: { open: boolean }) { if (this.data.expanded !== e.open) this.setData({ expanded: e.open }); },
  title(name: string) { at.work.name = name; this.setData({ name }); },

  canvases(): Promise<any[]> {
    return new Promise((done) => {
      const q = wx.createSelectorQuery();
      for (const id of ["#gl", "#overlay"]) q.select(id).fields({ node: true, size: true });
      q.exec(done);
    });
  },
  applyTheme() {
    const theme = themeNow();
    this.setData(theme === "dark" ? { accent: "#5B8FF9", track: "#2C2C2E" } : { accent: "#0A59F7", track: "#E3E6E9" });
    at.work.stage?.set({ theme });
  },
  fail(key: string) { if (!at.closed) this.setData({ busy: "", subtitle: "", ready: false, failed: true, message: t(key) }); },
  retry() { if (at.work.session) void at.work.session.open(); else void this.start(); },

  /** 依次准备画面、引擎、项目；每一步都可以从头重试 */
  async start() {
    const w = at.work;
    this.setData({ failed: false, message: "", busy: t("work.downloading") });
    // 分包没下载好时 Worker 读不到引擎；require.async 会等它下载完
    try { await require.async("../engine/index.js"); } catch (e) { console.error(e); return this.fail("work.download_failed"); }
    if (at.closed) return;
    this.setData({ busy: t("work.loading") });
    try {
      if (!w.stage && !this.data.flat) {
        const [gl, flat] = await this.canvases();
        if (at.closed) return;
        w.stage = new Stage(gl, flat);
        w.stage.set({ panel: this.data.low });
        this.applyTheme();
      }
    } catch (e) { // 画不了 3D 的手机：改用引擎画的静态图，参数、图纸和导出照常可用
      console.error(e);
      if (at.closed) return;
      this.setData({ flat: true, tools: TOOLS.filter((x) => x.tap === "openPage") });
    }
    if (!w.engine) {
      const host = (w.host = new WorkerHost());
      w.engine = new FontClient(() => host.make(), WASM, loadFont);
    }
    try { w.store ??= openStore(); } catch (e) { console.error(e); return this.fail("error.save"); }
    if (this.query.chat && !w.id) {
      this.setData({ hasModel: false, tab: "chat", busy: "", "t.chatEmpty": t("chat.new_empty") });
      this.title(t("projects.new_title"));
      return this.openChat(null);
    }
    if (this.query.import && !w.id) return this.readImport(decodeURIComponent(this.query.import), decodeURIComponent(this.query.name));
    const isNew = !w.id;
    if (isNew) {
      const sample = this.query.sample as keyof typeof samples;
      // 帮助里的“试一试”：代码太长，不放在页面地址里
      const from = this.query.try ? wx.getStorageSync("try") as { name: string; code: string } : { name: t(`sample.${sample}`), code: samples[sample] };
      try { w.id = await createProject(w.engine, w.store, ENGINE_VERSION, from.name, from.code, openSettings().holeComp); }
      catch (e) { console.error(e); return this.fail((e as { code?: string }).code ? errorKey(e) : "error.save"); }
      if (at.closed) return;
    }
    await this.enter(w.id!, isNew);
  },
  async enter(id: string, isNew: boolean) {
    const s = await this.openProject(id);
    if (at.closed) return;
    this.openChat(s);
    if (isNew && s.status === "ready") this.noticeOnce();
  },

  async openProject(id: string): Promise<Session> {
    const w = at.work as Work, stage = w.stage;
    w.id = id;
    this.title(w.store.meta(id)?.name || t("projects.untitled"));
    const s = (w.session = new Session(w.engine, w.store, id, ENGINE_VERSION, (glb, keep) => (stage ? stage.show(glb, keep) : this.showStill())));
    s.whenShown = whenShown;
    s.live = openSettings().data.realtime;
    const ops = (w.ops = new OpSession(s));
    ops.onChange = () => this.renderOps();
    s.onChange = () => { this.render(); this.followCode(); this.followOps(); };
    s.onSettled = () => this.saveThumbnail();
    w.exporter = new Exporter(s, wxFiles(), exportDir(), () => { if (!at.closed) this.setData({ file: w.exporter!.path, exportError: w.exporter!.error ? t(w.exporter!.error) : "" }); });
    this.setData({ hasModel: true, "t.chatEmpty": t("chat.empty") });
    await s.open();
    return s;
  },

  /** 有没做完的请求就接着做 */
  openChat(session: Session | null) {
    const w = at.work as Work;
    const ai = new ChatEngine(() => new EngineClient(() => w.host.make(), WASM), null);
    const chat = (w.chat = new ChatSession(new AiClient(wxHttp(deviceId)), {
      context: () => { const s = openSettings(); return { printer: s.spec, holeComp: s.holeComp }; },
      step: (p) => ai.handle(p, w.session?.assets ?? {}), allowed: aiAllowed, whenShown, loadFont,
      create: async (r, request, id) => {
        const project = await createProject(w.engine, w.store, ENGINE_VERSION, r.name || [...request].slice(0, 20).join(""), r.script, openSettings().holeComp, id);
        if (at.closed) throw new Error("page closed");
        const s = await this.openProject(project);
        if (!at.closed) this.noticeOnce();
        return s;
      },
    }, w.store, session));
    chat.onChange = () => this.renderChat();
    this.renderChat();
    if (chat.pending) { this.setData({ tab: "chat" }); void chat.resume(); }
  },
  renderChat() {
    if (at.closed || !at.work.chat) return;
    this.setData({ ...chatView(at.work.chat), scrollTo: "" });
    this.setData({ scrollTo: "end" });
  },
  /** 离开操作页签等同取消正在试的一步 */
  pickTab(e: any) {
    const tab = e.currentTarget.dataset.tab;
    if (at.work.ops?.op) this.cancelOp();
    this.setData({ tab });
    this.renderChat();
    this.markPart();
  },
  sendAsk(e: any) { this.say(e.currentTarget.dataset.text); },
  sendChat() { this.say(this.data.text); },
  async say(text: string) {
    if (!text.trim() || !at.work.chat?.idle || !await askConsent() || at.closed) return;
    this.setData({ text: "" });
    void at.work.chat.send(text);
  },
  async retryChat() { if (await askConsent() && !at.closed) void at.work.chat?.resume(); },
  cancelChat() { at.work.chat?.cancel(); },
  async applyLater(e: any) { if (!await at.work.chat?.applyLater(e.currentTarget.dataset.id) && !at.closed) toast(t("error.script")); },

  render() {
    const s = at.work.session;
    if (at.closed || !s) return;
    const size = s.metrics.triangles ? sizeText(s.metrics) : "";
    if (s.status === "adjusting") return this.setData({ size, message: "", subtitle: t("work.adjusting"), ...texts("params", s.params), ...this.holeData() });
    const ready = s.status === "ready", failed = s.status === "failed", n = s.rev?.seq ?? 1;
    if (!ready && this.data.sheet && !this.data.comping) this.closeExport();
    this.setData({
      size, ready, failed, canUndo: s.canUndo,
      subtitle: ready ? t("work.saved", { n }) : failed ? t("projects.version", { n }) : s.status === "previewing" ? t("work.adjusting") : s.status === "restoring" ? t("work.restoring", { n }) : t("work.loading"),
      busy: s.status === "loading" ? t("work.calculating") : s.status === "restoring" ? t("work.restoring", { n }) : "",
      message: s.error ? t(s.error) : s.geometryChanged ? t("work.geometry_changed") : "",
    });
    if (s.status === "previewing") return; // 参数页签看不到，结束后再更新
    this.setData({ params: s.params.map((p) => row(p, paramLabel(p.name, p.label))), noParams: ready && !s.params.length, ...this.holeData() });
    if (ready && at.work.chat && this.data.tab === "chat") this.setData(chatView(at.work.chat)); // 撤销后“当前”标记要跟着变
  },
  holeData() {
    const s = at.work.session!, c = s.rev?.holeComp ?? 0;
    return {
      hasHoles: s.holes.length > 0,
      comp: c ? `+${num(c)} mm` : t("export.no_comp"), compHint: c ? t("holes.hint", { n: num(c) }) : t("holes.hint_off"),
      holes: s.holes.map((h, index) => ({ index, label: h.name ? paramLabel(h.name, h.label) : t("holes.unnamed"), text: c ? `${t("holes.designed", { n: num(h.diameter) })} · ${t("holes.modeled", { n: num(h.diameter + c) })}` : t("holes.designed", { n: num(h.diameter) }) })),
    };
  },

  /** 参数页签和操作面板共用的滑杆行；data-list 说明是哪一个 */
  rowOf(e: any) {
    const { list, i } = e.currentTarget.dataset, ops = list === "opRows", p = (ops ? at.work.ops?.params : at.work.session?.params)?.[i];
    return p && { p, ops, key: `${list}[${i}]`, adjust: (v: number) => (ops ? at.work.ops!.adjust(p.name, v) : at.work.session!.adjust(p.name, v)) };
  },
  drag(e: any) { const r = this.rowOf(e); if (r) void r.adjust(fromStep(r.p, e.detail.value)); },
  drop(e: any) {
    const r = this.rowOf(e);
    if (!r) return;
    this.setData({ [`${r.key}.at`]: e.detail.value }); // 与滑块的实际位置保持一致，之后若要退回旧值才会生效
    this.finish(r, fromStep(r.p, e.detail.value));
  },
  finish(r: any, value: number) {
    const s = at.work.session!, now = (r.ops ? at.work.ops!.params : s.params).find((p) => p.name === r.p.name)?.value;
    if (now !== value || s.status === "adjusting") void r.adjust(value);
    if (r.ops) return;
    if (s.slow) this.setData({ busy: t("work.calculating") }); // 算完后 render 会清掉
    void s.commit(r.p.name);
  },
  /** 在输入框里填好数字后离开 */
  typed(e: any) {
    const r = this.rowOf(e), text = String(e.detail.value).trim(), v = Number(text);
    if (!r || text === num(r.p.value)) return;
    const { min, max, unit } = r.p, ok = text !== "" && v >= min && v <= max && (r.ops || at.work.session!.status === "ready");
    // 页面数据里还是旧数字：先对齐成刚输入的，再改成新的才会显示
    this.setData({ [`${r.key}.text`]: text }, () => this.setData({ [`${r.key}.text`]: num(ok ? v : r.p.value), ...(ok && { [`${r.key}.at`]: toStep(r.p, v) }) }));
    if (!ok) return toast(t("param.range", { name: "", min: num(min), max: num(max), unit: unitSuffix(unit) }));
    this.finish(r, v);
  },
  async undo() {
    const s = at.work.session;
    if (s && !(await s.undo())) toast(t("work.first_version"));
  },
  /** 参数页签和导出面板共用：选耗材会同时改打印机设置；补偿值不同且有配合孔时重算，记成新的一步 */
  async compensate() {
    const s = at.work.session, settings = openSettings(), all = settings.data.printer.materials;
    if (!s || s.status !== "ready" || this.data.comping) return;
    const pick = await choose([t("export.no_comp"), ...all.map((m) => `${m.name}  ${compText(m.holeComp)} mm`)]);
    if (pick < 0 || at.closed) return;
    try { settings.use(pick ? all[pick - 1].name : ""); } catch (e) { console.error(e); return toast(t("error.save")); }
    await this.applyComp();
  },
  async applyComp() {
    const s = at.work.session!, want = openSettings().holeComp;
    if (s.holes.length && s.rev?.holeComp !== want) {
      this.setData({ comping: true });
      try { await s.setHoleComp(want); } finally { if (!at.closed) this.setData({ comping: false }); }
      if (at.closed) return;
      if (s.error) toast(t(s.error));
      if (s.status !== "ready") return this.closeExport();
      if (this.data.sheet) this.prepare(this.data.format);
    }
    if (this.data.sheet) this.checkPrint();
  },

  noop() {},

  openExport() {
    if (at.work.session?.status !== "ready") return;
    this.setData({ sheet: true, menu: false, wall: null });
    this.prepare(this.data.format);
    this.checkPrint();
  },
  /** 导出前核对：放不放得进打印机、最薄处、孔径按哪个补偿值做的 */
  async checkPrint() {
    const w = at.work, s = w.session!, settings = openSettings(), { size, nozzle } = settings.data.printer, ok = fits(s.metrics.size, size), version = s.version;
    const comp = s.rev?.holeComp ?? 0, want = settings.holeComp, args = { n: compText(comp), want: compText(want) };
    const note = !s.holes.length ? "comp_none" : comp === want ? (comp ? "comp" : "comp_off") : !want ? "comp_extra" : !comp ? "comp_missing" : "comp_differs";
    this.setData({
      wall: { ok: true, text: t("export.checking") },
      checks: [{ ok: s.metrics.watertight, text: t(s.metrics.watertight ? "export.watertight" : "export.not_watertight") }, { ok, text: t(ok ? "export.fits_size" : "export.too_big_size", { w: num(size[0]), d: num(size[1]), h: num(size[2]) }) }],
      material: settings.compensates ? settings.material.name : t("export.no_comp"), materialNote: t(`export.${note}`, args),
      outdated: s.holes.length && comp !== want ? (want ? t("holes.update", { material: settings.material.name, n: compText(want) }) : t("holes.update_off")) : "",
    });
    let min: number | null = null;
    try { min = await w.engine!.minWall(); } catch (e) { console.warn("wall check failed", e); }
    if (at.closed || version !== s.version) return;
    const thick = min !== null && min >= nozzle * 2;
    this.setData({ wall: min === null ? null : { ok: thick, text: t(thick ? "export.wall" : "export.wall_thin", { n: min.toFixed(1) }) } });
  },
  toggleFormats() { const moreFormats = !this.data.moreFormats; this.setData({ moreFormats, formats: formats(moreFormats) }); },
  closeExport() { at.work.exporter?.cancel(); this.setData({ sheet: false, file: "", exportError: "" }); },
  pickFormat(e: any) { const format = e.currentTarget.dataset.id; if (format === this.data.format && this.data.file) return; this.setData({ format }); this.prepare(format); },
  prepare(format: Format) { void at.work.exporter?.prepare(format, exportFileName(at.work.name!, t("projects.untitled"), format)); },
  send() { sendFile(this.data.file, () => { this.markExported(); this.closeExport(); }); },

  /** 导出过的一步自动存成版本，方便以后找回 */
  markExported() {
    const w = at.work;
    try { w.store!.autoMark(w.id!, w.session!.rev!.id, { key: "mark.exported", args: { format: this.data.format.toUpperCase() } }); } catch (e) { console.warn("not marked", e); }
  },

  /** 只画最新的模型：上一张还没画完时先记下来 */
  async showStill() {
    const w = at.work;
    if (w.drawing) { w.redraw = true; return; }
    w.drawing = true;
    try {
      do {
        w.redraw = false;
        const png = await w.engine!.preview(STILL_PX);
        if (!at.closed) this.setData({ still: `data:image/png;base64,${wx.arrayBufferToBase64(png.slice().buffer)}` });
      } while (w.redraw && !at.closed);
    } catch (e) { console.warn("still failed", e); } finally { w.drawing = false; }
  },
  /** 停下来一会儿再画，连续调整时不占用引擎。画不出来不影响使用 */
  saveThumbnail() {
    const w = at.work, rev = w.session?.rev;
    clearTimeout(w.thumbTimer);
    if (!rev || w.store!.thumbnail(w.id!, rev.id)) return;
    w.thumbTimer = setTimeout(async () => {
      if (at.closed || w.session!.status !== "ready" || w.session!.rev !== rev) return;
      try {
        const png = await w.engine!.preview(THUMB_PX);
        if (w.session!.rev === rev) w.store!.saveThumbnail(w.id!, rev.id, png);
      } catch (e) { console.warn("thumbnail failed", e); }
    }, 600);
  },
  noticeOnce() {
    try { if (wx.getStorageSync("noticed")) return; wx.setStorageSync("noticed", 1); } catch { return; }
    wx.showModal({ title: t("notice.local_title"), content: t("notice.local_text"), showCancel: false, confirmText: t("notice.ok") });
  },
});
