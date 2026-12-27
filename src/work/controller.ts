// 一次打开的工作台：引擎、项目会话、画面。规则照微信版 work/index.ts
import samples from "@protocol-data/samples.json";
import { num, sizeText, t } from "@wx/common/text.ts";
import { createProject, errorKey, Session } from "@wx/project/session.ts";
import { ChatSession } from "@wx/project/chat.ts";
import { ChatEngine } from "@web3d/ai/session.ts";
import { XhsTransport } from "../ai/transport.ts";
import type { App } from "../context.ts";
import { bareClient, FontClient } from "../engine/client.ts";
import { loadFontFiles } from "../engine/load.ts";
import { generateText } from "../platform/xhs.ts";
import { aiAllowed, askConsent } from "../ui/consent.ts";
import { confirm, toast } from "../ui/dialog.tsx";
import { dataUrl } from "../ui/data-url.ts";
import type { Route } from "../ui/nav.tsx";
import { Editor } from "./edit.ts";
import { Stage } from "./stage.ts";

declare const ENGINE_VERSION: string; // 构建时填入
const THUMB_PX = 192, STILL_PX = 720;
export type Tab = "params" | "ops" | "code" | "chat";
export type WorkRoute = Extract<Route, { name: "work" }>;

const whenShown = (): Promise<void> => new Promise((done) => {
  if (!document.hidden) return done();
  const seen = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", seen); done(); } };
  document.addEventListener("visibilitychange", seen);
});

export class Workspace {
  readonly engine: FontClient;
  stage: Stage | null = null;
  session: Session | null = null;
  editor: Editor | null = null;
  chat: ChatSession | null = null;
  onChange: () => void = () => {};
  closed = false;
  id = "";
  name = "";
  tab: Tab = "params";
  /** 打开之前的提示：正在载入或出错 */
  private boot = t("work.loading");
  private bootError = "";
  /** 拖动不实时的模型，松手后到算完之间 */
  private computing = false;
  /** 画不了 3D，显示静态图 */
  flat = false;
  still = "";
  private drawing = false;
  private redraw = false;
  private thumbTimer: ReturnType<typeof setTimeout> | undefined;

  private unwatch = () => {};
  private readonly wake = () => { if (!document.hidden) this.chat?.wake(); };

  constructor(readonly app: App, private readonly route: WorkRoute) {
    this.engine = new FontClient(() => app.host.make(), async () => app.host.setFont(await loadFontFiles()));
  }

  /** 画布挂到页面上之后调用 */
  async start(canvas: HTMLCanvasElement): Promise<void> {
    await new Promise((r) => setTimeout(r)); // 先让“正在打开”画出来：建画面要占住主线程
    if (this.closed) return;
    this.unwatch = this.app.files.watch(() => this.changed());
    // 画面按 id 找标注层；页面栈里可能还有别的工作台，只让当前这个叫 overlay
    document.getElementById("overlay")?.removeAttribute("id");
    if (canvas?.nextElementSibling) canvas.nextElementSibling.id = "overlay";
    try { this.stage ??= new Stage(canvas); } catch (e) { console.warn(e); this.flat = true; }
    document.addEventListener("visibilitychange", this.wake);
    await this.open();
  }

  private async open(): Promise<void> {
    const { store } = this.app;
    this.boot = t("work.loading");
    this.bootError = "";
    this.id = this.route.id ?? this.id;
    if (this.route.chat && !this.id) { // 新建对话：生成出模型之前没有项目
      this.boot = "";
      this.name = t("projects.new_title");
      this.tab = "chat";
      return this.openChat(null);
    }
    const isNew = !this.id;
    if (isNew) {
      const sample = this.route.sample as keyof typeof samples;
      const from = this.route.tryCode ?? { name: t(`sample.${sample}`), code: samples[sample] };
      this.name = from.name;
      this.changed();
      try { this.id = await createProject(this.engine, store, ENGINE_VERSION, from.name, from.code, 0); }
      catch (e) { console.error(e); return this.fail((e as { code?: string }).code ? errorKey(e) : "error.save"); }
      if (this.closed) return;
    }
    const s = await this.openProject(this.id);
    if (this.closed) return;
    this.openChat(s);
    if (isNew && s.status === "ready") await this.noticeOnce();
  }

  async openProject(id: string): Promise<Session> {
    const { store, settings } = this.app;
    this.id = id;
    this.name = store.meta(id)?.name || t("projects.untitled");
    const s = (this.session = new Session(this.engine, store, id, ENGINE_VERSION, (glb, keep) => (this.stage ? this.stage.show(glb, keep) : this.showStill())));
    s.whenShown = whenShown;
    s.live = settings.data.realtime;
    const editor = (this.editor = new Editor(s, () => { this.markPart(); this.changed(); }));
    s.onChange = () => { if (s.status !== "loading") this.computing = false; editor.follow(); this.markPart(); this.changed(); };
    s.onSettled = () => this.saveThumbnail();
    await s.open();
    return s;
  }

  /** 有没做完的请求就接着做 */
  private openChat(session: Session | null): void {
    const { app } = this, { store } = app;
    const spec = async () => { const e = bareClient(() => app.host.make()); try { return await e.spec(""); } finally { e.dispose(); } };
    const ai = new ChatEngine(() => bareClient(() => app.host.make()), null);
    const chat = (this.chat = new ChatSession(new XhsTransport(generateText, spec), {
      context: () => ({ printer: undefined as never, holeComp: 0 }),
      step: (p) => ai.handle(p, this.session?.assets ?? {}),
      allowed: () => aiAllowed(app),
      whenShown,
      loadFont: async () => app.host.setFont(await loadFontFiles()),
      create: async (r, request, id) => {
        const project = await createProject(this.engine, store, ENGINE_VERSION, r.name || [...request].slice(0, 20).join(""), r.script, 0, id);
        if (this.closed) throw new Error("page closed");
        const s = await this.openProject(project);
        if (!this.closed) void this.noticeOnce();
        return s;
      },
    }, store, session));
    chat.onChange = () => this.changed();
    if (chat.pending) { this.tab = "chat"; void chat.resume(); }
    this.changed();
  }
  /** 发出去了返回 true */
  async say(text: string): Promise<boolean> {
    if (!text.trim() || !this.chat?.idle || !(await askConsent(this.app)) || this.closed) return false;
    void this.chat.send(text);
    return true;
  }
  async retryChat(): Promise<void> { if ((await askConsent(this.app)) && !this.closed) void this.chat?.resume(); }
  async applyLater(id: string): Promise<void> {
    if (!(await this.chat?.applyLater(id)) && !this.closed) toast(t("error.script"));
  }

  changed(): void { if (!this.closed) this.onChange(); }
  private fail(key: string): void { this.bootError = t(key); this.boot = ""; this.changed(); }
  retry(): void { if (this.session) void this.session.open(); else void this.open(); }

  get view() {
    const s = this.session;
    if (!s) return { size: "", subtitle: "", ready: false, failed: !!this.bootError, busy: this.boot, message: this.bootError, canUndo: false };
    const n = s.rev?.seq ?? 1, ready = s.status === "ready", failed = s.status === "failed";
    const subtitle = s.status === "adjusting" || s.status === "previewing" ? t("work.adjusting") : ready ? t(this.app.files.failed ? "work.unsaved" : "work.saved", { n }) : failed ? t("projects.version", { n }) : s.status === "restoring" ? t("work.restoring", { n }) : t("work.loading");
    const busy = s.status === "loading" || this.computing ? t("work.calculating") : s.status === "restoring" ? t("work.restoring", { n }) : "";
    const message = s.status === "adjusting" ? "" : s.error ? t(s.error) : s.geometryChanged ? t("work.geometry_changed") : "";
    return { size: s.metrics.triangles ? sizeText(s.metrics) : "", subtitle, ready, failed, busy, message, canUndo: s.canUndo };
  }

  get holes(): { label: string; text: string }[] {
    return (this.session?.holes ?? []).map((h) => ({ label: h.name ? h.label || h.name : t("holes.unnamed"), text: t("holes.designed", { n: num(h.diameter) }) }));
  }

  drag(name: string, value: number): void { void this.session?.adjust(name, value); }
  /** 松手或输入完成：算完记成一步 */
  finish(name: string, value: number): void {
    const s = this.session;
    if (!s) return;
    if (s.params.find((p) => p.name === name)?.value !== value || s.status === "adjusting") void s.adjust(name, value);
    if (s.slow) { this.computing = true; this.changed(); }
    void s.commit(name);
  }
  async undo(): Promise<void> {
    if (this.session && !(await this.session.undo())) toast(t("work.first_version"));
  }
  /** 离开操作页签等同取消正在试的一步 */
  pickTab(tab: Tab): void {
    this.editor?.cancel();
    this.tab = tab;
    this.markPart();
    this.changed();
  }
  /** 有多个零件时，在画面上标出选中的 */
  private markPart(): void {
    const e = this.editor, s = this.session, highlight = this.tab === "ops" && e && !e.ops.op && s!.parts.length > 1 ? e.ops.part : "";
    if (this.stage && this.stage.state.highlight !== highlight) this.stage.set({ highlight });
  }

  /** 只画最新的模型：上一张还没画完时先记下来 */
  private async showStill(): Promise<void> {
    if (this.drawing) { this.redraw = true; return; }
    this.drawing = true;
    try {
      do {
        this.redraw = false;
        this.still = dataUrl(await this.engine.preview(STILL_PX));
        this.changed();
      } while (this.redraw && !this.closed);
    } catch (e) { console.warn("still failed", e); } finally { this.drawing = false; }
  }
  /** 停下来一会儿再画，连续调整时不占用引擎。画不出来不影响使用 */
  private saveThumbnail(): void {
    const { store } = this.app, rev = this.session?.rev, id = this.id;
    clearTimeout(this.thumbTimer);
    if (!rev || store.thumbnail(id, rev.id)) return;
    this.thumbTimer = setTimeout(async () => {
      if (this.closed || this.session!.status !== "ready" || this.session!.rev !== rev) return;
      try {
        const png = await this.engine.preview(THUMB_PX);
        if (this.session!.rev === rev) store.saveThumbnail(id, rev.id, png);
      } catch (e) { console.warn("thumbnail failed", e); }
    }, 600);
  }
  private async noticeOnce(): Promise<void> {
    const { files, root } = this.app, mark = `${root}/noticed`;
    if (files.exists(mark)) return;
    try { files.write(mark, "1"); } catch (e) { console.warn(e); return; }
    await confirm(t("notice.local_title"), t("notice.local_text"), t("notice.ok"), false);
  }

  close(): void {
    this.closed = true;
    this.chat?.close();
    this.unwatch();
    document.removeEventListener("visibilitychange", this.wake);
    clearTimeout(this.thumbTimer);
    this.editor?.close();
    this.session?.close();
    this.engine.dispose();
    this.stage?.dispose();
    void this.app.files.flush();
  }
}
