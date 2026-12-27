import type { Box } from "@millimake/protocol";
import type { EvalOutput, EvalInput, Format, HoleDef, Metrics, ParamDef } from "../../../../web3d/src/engine/adapter.ts";
import { newId, type ProjectStore, type Revision, type Summary } from "./store.ts";

/** EngineClient 中用到的部分 */
export interface Engine {
  onCrash: (reason: "timeout" | "trap") => void;
  evaluate(input: EvalInput): Promise<EvalOutput>;
  setParams(params: Record<string, number>): Promise<EvalOutput | "superseded">;
  export(format: Format): Promise<Uint8Array>;
}
/** previewing：操作面板正在试一步，还没有记成一步 */
export type Status = "loading" | "ready" | "adjusting" | "previewing" | "restoring" | "failed";
/** 算得比这慢的模型，拖动时不更新，松手后再算 */
export const LIVE_MS = 300;
const DRAFT_MS = 300, TOLERANCE_MM = 0.01;

const ERRORS: Record<string, string> = { NOT_WATERTIGHT: "error.not_watertight", DOWNLOAD: "work.download_failed", TOO_LARGE: "error.too_large", EXPORT_MISMATCH: "error.export_mismatch", TIMEOUT: "error.timeout", TRAP: "error.timeout" };
export const errorKey = (e: unknown): string => ERRORS[(e as { code?: string })?.code ?? ""] ?? "error.script";
const crashed = (e: unknown) => ["TRAP", "TIMEOUT"].includes((e as { code?: string })?.code ?? "");

/** 导入的文件，以及已经读出的尺寸 */
export interface ImportedFile { name: string; sha256: string; bytes: Uint8Array; metrics: Metrics }

/** 先算出结果再存盘，失败时不会留下空项目 */
export async function createProject(engine: Engine, store: ProjectStore, engineVersion: string, name: string, script: string, holeComp: number, id?: string, file?: ImportedFile): Promise<string> {
  if (id && store.head(id)) return id; // 上次已经建好，只是还没来得及打开
  const metrics = file?.metrics ?? (await engine.evaluate({ script, params: {}, holeComp, assets: {} })).metrics;
  return store.create(name, { id: newId(), seq: 0, parent: "", script, params: {}, holeComp, assets: file ? [{ name: file.name, sha256: file.sha256 }] : [], summary: { key: file ? "rev.imported" : "rev.created", args: { name } }, engineVersion, metrics, createdAt: Date.now() }, id, file && { [file.sha256]: file.bytes });
}

/**
 * 一个打开的项目：把存储、引擎和画面串起来，规则与鸿蒙的 WorkspaceSession 一致。
 * 每次请求领一个序号，只采纳最新序号的结果；引擎按发送顺序执行，因此采纳的结果就是引擎当前的模型，
 * 显示、存盘和导出始终一致。打开、撤销、恢复期间不接受调参。
 */
export class Session {
  status: Status = "loading";
  rev: Revision | null = null;
  params: ParamDef[] = [];
  holes: HoleDef[] = [];
  /** 零件名及各自的外形 */
  parts: string[] = [];
  boxes: Record<string, Box> = {};
  /** 参数取当前值的完整代码 */
  source = "";
  /** 导入的文件，按脚本中的名字 */
  assets: Record<string, Uint8Array> = {};
  metrics: Metrics = { size: [0, 0, 0], volume: 0, watertight: true, triangles: 0 };
  error = "";
  geometryChanged = false;
  /** 拖动时实时计算；关闭后总是松手才更新 */
  live = true;
  /** 任何字段变化后调用 */
  onChange: () => void = () => {};
  /** 打开或存盘完成后调用，用来更新缩略图、准备导出文件 */
  onSettled: () => void = () => {};
  /** 小程序在后台时不能建 Worker，恢复前先等它回到前台 */
  whenShown: () => Promise<void> = () => Promise.resolve();
  /** 最近一次算出的参数和尺寸，必须成对使用 */
  private applied: { params: Record<string, number>; metrics: Metrics } = { params: {}, metrics: this.metrics };
  private turn = 0;
  private inflight: Promise<void> = Promise.resolve();
  private draftAt = 0;
  private lastMs = 0;
  private crashedWhileLoading = false;
  private closed = false;

  constructor(private readonly engine: Engine, private readonly store: ProjectStore, readonly id: string, private readonly engineVersion: string, private readonly show: (glb: Uint8Array, keepView: boolean) => Promise<void>, private readonly now: () => number = Date.now) {
    engine.onCrash = (reason) => { if (!this.closed) void this.recover(reason); };
  }

  /** 当前结果的编号；导出的文件只对同一编号有效 */
  get version(): number { return this.turn; }
  /** 拖动时不更新，松手后才算 */
  get slow(): boolean { return !this.live || this.lastMs > LIVE_MS; }
  get canUndo(): boolean { return this.status === "previewing" || this.status === "ready" && this.store.canUndo(this.id); }
  /** 离开页面后，迟到的结果和崩溃通知都不再处理 */
  close(): void { this.closed = true; this.turn++; }

  /** 上次拖动时被关闭的，接着用草稿中的参数 */
  async open(): Promise<void> {
    this.crashedWhileLoading = false;
    this.set("loading");
    this.rev = this.store.head(this.id);
    const draft = this.store.loadDraft(this.id);
    if (draft) {
      this.discardDraft(); // 先删除，避免有问题的草稿让每次打开都失败
      if (await this.load(draft, false)) return this.saveApplied();
      if (this.stopped()) return;
    }
    await this.load({}, true);
  }

  /** 拖动中：更新画面和草稿，不记成一步 */
  adjust(name: string, value: number): Promise<void> {
    if (this.status !== "ready" && this.status !== "adjusting") return Promise.resolve();
    this.params = this.params.map((p) => (p.name === name ? { ...p, value } : p));
    if (this.now() - this.draftAt > DRAFT_MS) this.saveDraft();
    this.set("adjusting");
    if (this.slow) return Promise.resolve();
    return (this.inflight = this.send());
  }
  /** 松手：算完最终值后记成一步 */
  async commit(name: string): Promise<void> {
    if (this.status !== "adjusting") return;
    this.saveDraft();
    if (this.slow) this.inflight = this.send();
    await this.settle();
    if (this.is("adjusting")) this.saveApplied(name); // 否则已出错并回到上一步，或正在恢复
  }

  async undo(): Promise<boolean> {
    if (this.status === "previewing") { await this.cancelPreview(); return true; } // 撤销正在试的这一步
    return this.move(() => this.store.undo(this.id));
  }
  checkout(revId: string): Promise<boolean> { return this.move(() => this.store.checkout(this.id, revId)); }
  /** 没有可去的那一步时返回 false；存盘失败的原因在 error 里 */
  private async move(pick: () => Revision | null): Promise<boolean> {
    if (!await this.pause()) return true; // 正忙，忽略这次点按
    let next: Revision | null = null, error = "";
    try { next = pick(); } catch (e) { console.error(e); error = "error.save"; }
    this.rev = next ?? this.rev;
    await this.load({}, true, error, true);
    return !!next || !!error;
  }

  /** 操作面板开始试一步。之后画面随 preview 变化，但不记成一步，也不写草稿；最后必须取消或提交 */
  beginPreview(): boolean {
    if (this.status !== "ready" || !this.rev) return false;
    this.error = "";
    this.set("previewing");
    return true;
  }
  /** 显示一段试验代码，视角不变。算不出时抛出引擎的错误，画面保持上一个结果 */
  async preview(script: string): Promise<void> {
    const turn = ++this.turn;
    await this.previewed(turn, await this.engine.evaluate({ script, params: {}, holeComp: this.rev!.holeComp, assets: this.assets }));
  }
  /** 只改试验代码里的滑杆 */
  async previewParams(values: Record<string, number>): Promise<void> {
    const turn = ++this.turn, out = await this.engine.setParams(values);
    if (out !== "superseded") await this.previewed(turn, out);
  }
  private async previewed(turn: number, out: EvalOutput): Promise<void> {
    if (turn !== this.turn || !this.is("previewing")) return;
    this.params = out.params;
    this.absorb(out, this.overrides());
    await this.show(out.glb, true);
    this.onChange();
  }
  async cancelPreview(): Promise<void> {
    if (this.status !== "previewing") return;
    this.set("loading");
    await this.load({}, true, "", true);
  }
  /** 把画面上的结果记成一步。滑杆的当前值已写进代码 */
  async commitPreview(op: string): Promise<boolean> {
    if (this.status !== "previewing") return false;
    const next = { ...this.next({ key: "rev.op", args: { op } }, {}, this.metrics), script: this.source };
    this.status = "ready";
    if (this.save(next)) return true;
    this.set("loading");
    await this.load({}, true, "error.save", true);
    return false;
  }

  async setHoleComp(holeComp: number): Promise<void> {
    if (holeComp === this.rev?.holeComp || !await this.pause()) return;
    const old = this.rev!;
    const next = this.next({ key: holeComp === 0 ? "rev.hole_comp_none" : "rev.hole_comp", args: { to: holeComp } }, old.params, old.metrics);
    next.holeComp = holeComp;
    this.rev = next;
    if (await this.load({}, false)) {
      next.metrics = this.metrics;
      if (this.save(next)) return;
    }
    if (this.stopped()) return;
    const error = this.error || "error.script";
    this.rev = old;
    await this.load({}, true, error, true);
  }

  /**
   * 应用对话生成的代码。这一步的 ID 取对话的 ID，重复应用时不会多出一步。
   * 返回空字符串表示成功，busy 表示正忙，error. 开头的是存盘问题；代码算不出来时抛出引擎的错误，模型不变
   */
  async applyChat(script: string, request: string, id: string): Promise<string> {
    return this.rev?.id === id ? "" : this.replace(script, { key: "rev.chat", args: { text: request.length > 40 ? `${request.slice(0, 40)}…` : request } }, id);
  }
  /** 运行改过的代码，成功后记成一步。返回值和错误与 applyChat 相同 */
  runScript(script: string): Promise<string> { return this.replace(script, { key: "rev.code_edited", args: {} }, newId()); }

  private async replace(script: string, summary: Summary, id: string): Promise<string> {
    if (!await this.pause()) return "busy";
    const old = this.rev!, turn = ++this.turn;
    let out: EvalOutput;
    try { out = await this.engine.evaluate({ script, params: {}, holeComp: old.holeComp, assets: this.assets }); } catch (e) {
      if (turn === this.turn && !crashed(e)) this.set("ready");
      throw e;
    }
    if (turn !== this.turn) return "busy";
    this.params = out.params;
    this.absorb(out, this.overrides());
    const next = { ...this.next(summary, {}, out.metrics), id, script };
    await this.show(out.glb, false);
    if (turn !== this.turn) return "busy";
    this.status = "ready";
    if (this.save(next)) return "";
    await this.load({}, true, "error.save", true); // 存不下就回到原来的模型
    return "error.save";
  }

  export(format: Format): Promise<Uint8Array> { return this.engine.export(format); }

  /** 停止接受调参并等待未完成的计算；不能继续时返回 false */
  private async pause(): Promise<boolean> {
    if (this.status !== "ready" && this.status !== "adjusting") return false;
    this.set("loading");
    await this.settle();
    return !this.stopped() && !!this.rev;
  }
  /** 等到没有未完成的调参请求为止，包括等待期间新发出的 */
  private async settle(): Promise<void> { let last; do { last = this.inflight; await last; } while (last !== this.inflight); }
  private is(s: Status): boolean { return this.status === s; }
  private stopped(): boolean { return this.closed || this.is("restoring") || this.is("failed"); }

  private async send(): Promise<void> {
    const params = this.overrides(), turn = ++this.turn, t = this.now();
    try {
      const out = await this.engine.setParams(params);
      if (turn !== this.turn || out === "superseded") return;
      this.lastMs = this.now() - t;
      this.absorb(out, params);
      this.error = "";
      await this.show(out.glb, true);
      this.onChange();
    } catch (e) {
      // 崩溃由 recover 处理；旧请求的失败不影响之后的改动
      if (turn !== this.turn || crashed(e)) return;
      this.set("loading");
      this.discardDraft();
      await this.load({}, true, errorKey(e), true);
    }
  }

  private async load(extra: Record<string, number>, final: boolean, keepError = "", keepView = false): Promise<boolean> {
    const rev = this.rev;
    if (!rev) { this.fail("error.script"); return false; }
    const turn = ++this.turn, t = this.now(), params = { ...rev.params, ...extra };
    try {
      this.assets = this.store.readAssets(this.id, rev);
      const out = await this.engine.evaluate({ script: rev.script, params, holeComp: rev.holeComp, assets: this.assets });
      if (turn !== this.turn) return false;
      this.lastMs = this.now() - t;
      this.params = out.params;
      this.absorb(out, this.overrides());
      this.geometryChanged = final && rev.engineVersion !== this.engineVersion && rev.metrics.size.some((n, i) => Math.abs(n - out.metrics.size[i]) > TOLERANCE_MM);
      this.error = keepError;
      await this.show(out.glb, keepView);
      if (turn !== this.turn) return false;
      this.crashedWhileLoading = false;
      this.set("ready");
      if (final) this.onSettled();
      return true;
    } catch (e) {
      console.warn("load failed", e);
      if (final && turn === this.turn && !crashed(e)) this.fail(errorKey(e));
      return false;
    }
  }

  /** 引擎崩溃或被系统回收后重新打开当前版本；连续两次在打开时崩溃则停止，避免无限循环 */
  private async recover(reason: "timeout" | "trap"): Promise<void> {
    if (this.crashedWhileLoading) return this.fail("error.timeout");
    this.crashedWhileLoading = true;
    this.set("restoring");
    this.discardDraft();
    const turn = ++this.turn;
    await this.whenShown();
    if (turn !== this.turn) return;
    this.rev = this.store.head(this.id);
    await this.load({}, true, reason === "timeout" ? "error.timeout" : "", true);
  }

  private absorb(out: EvalOutput, params: Record<string, number>): void { this.holes = out.holes; this.parts = out.parts; this.boxes = out.boxes; this.source = out.source; this.metrics = out.metrics; this.applied = { params, metrics: out.metrics }; }

  private saveApplied(first = ""): void {
    const done = this.applied, changed = this.params.filter((p) => done.params[p.name] !== this.committed(p));
    if (!changed.length) { this.discardDraft(); this.set("ready"); this.onSettled(); return; }
    const p = changed.find((d) => d.name === first) ?? changed[0];
    this.status = "ready";
    this.save(this.next({ key: "rev.param_changed", args: { param: p.name, label: p.label, from: this.committed(p), to: done.params[p.name], unit: p.unit } }, done.params, done.metrics));
  }
  private next(summary: Summary, params: Record<string, number>, metrics: Metrics): Revision {
    const old = this.rev!;
    return { ...old, id: newId(), seq: 0, parent: old.id, params, summary, engineVersion: this.engineVersion, metrics, createdAt: Date.now() };
  }
  private save(rev: Revision): boolean {
    let ok = true;
    try { this.store.commit(this.id, rev); this.rev = rev; this.error = ""; } catch (e) { console.error(e); this.error = "error.save"; ok = false; }
    this.onChange();
    if (ok) this.onSettled();
    return ok;
  }

  private set(s: Status): void { this.status = s; this.onChange(); }
  private fail(key: string): void { this.error = key; this.set("failed"); }
  /** 草稿只是保险，写不进去也不能影响操作 */
  private saveDraft(): void { this.draftAt = this.now(); try { this.store.saveDraft(this.id, this.overrides()); } catch (e) { console.warn(e); } }
  private discardDraft(): void { try { this.store.discardDraft(this.id); } catch (e) { console.warn(e); } }
  private overrides(): Record<string, number> { return Object.fromEntries(this.params.map((p) => [p.name, p.value])); }
  /** 当前版本中该参数的值：覆盖值，或脚本中的默认值 */
  private committed(p: ParamDef): number {
    const v = this.rev!.params[p.name], m = v === undefined ? new RegExp(`^${p.name}\\s*=\\s*(-?[\\d.]+)`, "m").exec(this.rev!.script) : null;
    return v ?? (m ? Number(m[1]) : p.value);
  }
}
