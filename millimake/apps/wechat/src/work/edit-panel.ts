import { composeOp } from "../../../../web3d/src/engine/ops.ts";
import { COMMON, GROUPS, opLabels, opOf, OPS, type OpDef, opText } from "../common/ops.ts";
import { toast } from "../common/places.ts";
import { partLabel, t } from "../common/text.ts";
import { OpSession, partsInCode, sceneBox, shortName } from "../project/ops.ts";
import { row, texts } from "./rows.ts";
import { at, type Methods } from "./state.ts";
declare const wx: any;

const tile = (o: OpDef) => ({ id: o.id, name: t(`op.${o.id}`), two: o.target === "combine" || o.target === "remove" });
/** 停止输入片刻后再计算 */
const TYPING_MS = 400;
let typing: ReturnType<typeof setTimeout>, shape = "";

export const editData = {
  groups: [{ id: "common", name: t("ops.common"), ops: COMMON.map(opOf).map(tile) }, ...GROUPS.map((g) => ({ id: g, name: t(`opg.${g}`), ops: OPS.filter((o) => o.group === g).map(tile) }))],
  single: true, partChips: [] as object[], showParts: false,
  op: "", opName: "", opProblem: "", opBlocked: true, opBusy: false, opText: "", hasText: false, opChoices: [] as object[], opRows: [] as object[], combine: false, keep: false, faceHint: false,
  code: "", codeError: "", running: false, inserting: false,
};

export const editMethods: Methods = {
  /** 操作面板的全部内容；滑杆只在范围变化时重建，否则拖动时会跳 */
  renderOps() {
    const o = at.work.ops, s = at.work.session;
    if (at.closed || !o || !s) return;
    const chips = (keys: string[], on: string, name: (k: string) => string) => keys.map((id) => ({ id, name: name(id), on: id === on }));
    if (!o.op) {
      shape = "";
      this.setData({ op: "", single: s.parts.length < 2, showParts: s.parts.length > 1, partChips: chips(s.parts, o.part, partLabel) });
    } else {
      const op = o.op, now = op.id + o.params.map((p) => [p.name, p.min, p.max, p.step].join()).join(), face = o.choices.face;
      this.setData({
        op: op.id, opName: t(`op.${op.id}`), opProblem: o.problem, opBlocked: o.blocked, opBusy: o.busy, hasText: op.text, combine: op.target === "combine", keep: o.keep,
        faceHint: !!face && face !== "top" && (op.group === "holes" || op.id === "engrave" || op.id === "emboss"), // 除顶面外，位置按当时的尺寸写定
        opChoices: [
          ...(op.target === "combine" ? [{ key: "", name: t("ops.other"), values: chips(o.others, o.other, partLabel) }] : []),
          ...op.choices.filter((c) => c.key !== "where" || o.parts.length).map((c) => ({ key: c.key, name: opText("opc", op.id, c.key), values: chips(c.values, o.choices[c.key], (v) => t(`opv.${v}`)) })),
        ],
        ...(now === shape ? texts("opRows", o.params) : { opRows: o.params.map((p) => row(p, opText("opp", op.id, shortName(p.name)))) }),
      });
      shape = now;
    }
    this.markPart();
  },
  /** 有多个零件时，在画面上标出选中的 */
  markPart() {
    const { ops, session, stage } = at.work, highlight = this.data.tab === "ops" && ops && !ops.op && session!.parts.length > 1 ? ops.part : "";
    if (stage && stage.state.highlight !== highlight) stage.set({ highlight });
  },
  pickPart(e) { at.work.ops!.choosePart(e.currentTarget.dataset.id); },
  tapOp(e) {
    const op = opOf(e.currentTarget.dataset.id), o = at.work.ops!;
    if (this.data.inserting) return this.insertOp(op);
    const why = OpSession.unavailable(op, at.work.session!.parts);
    if (why) return toast(t(why));
    void o.start(op);
    this.setData({ opText: o.text });
  },
  opHelp() { wx.navigateTo({ url: `/help/index?id=op-${this.data.op}`, fail: (e: any) => { console.error(e); toast(t("work.download_failed")); } }); },
  chooseOp(e) { const { key, id } = e.currentTarget.dataset, o = at.work.ops!; void (key ? o.choose(key, id) : o.chooseOther(id)); },
  keepOther(e) { void at.work.ops!.setKeep(e.detail.value); },
  typeOpText(e) {
    const text = e.detail.value;
    this.data.opText = text;
    clearTimeout(typing);
    typing = setTimeout(() => { const o = at.work.ops; if (!at.closed && o?.op && o.text !== text) void o.setText(text); }, TYPING_MS);
  },
  cancelOp() { clearTimeout(typing); void at.work.ops?.cancel(); },
  async finishOp() {
    const o = at.work.ops!, text = this.data.opText;
    clearTimeout(typing);
    if (o.op?.text && o.text !== text) await o.setText(text); // 刚输入完就点完成
    if (await o.finish() && !at.closed) toast(t("ops.saved", { n: at.work.session!.rev!.seq }));
  },
  /** 撤销或崩溃恢复都会结束预览，这时面板跟着退出 */
  followOps() {
    const o = at.work.ops, s = at.work.session!;
    if (!o) return;
    if (o.op && s.status !== "previewing") { if (s.status === "restoring" || s.status === "failed") toast(t("ops.cancelled")); o.close(); }
    else if (!o.op && s.status === "ready" && !s.parts.includes(o.part)) o.choosePart();
    else if (!o.op && s.status === "ready") this.renderOps();
  },

  /** 参数、撤销、切换版本都会改变代码；有没运行的修改时不覆盖 */
  followCode() {
    const w = at.work, s = w.session!;
    if (s.status !== "ready" || s.source === w.synced) return;
    const clean = (w.draft ?? "") === (w.synced ?? "");
    w.synced = s.source;
    if (clean) this.resetCode(s.source);
  },
  /** 输入框的内容是用户改的，页面数据里还是旧值；先对齐一次，再改成新的才会生效 */
  resetCode(code: string) {
    const typed = at.work.draft ?? "";
    at.work.draft = code;
    this.setData({ codeError: "", ...(typed !== this.data.code && { code: typed }) }, () => this.setData({ code }));
  },
  typeCode(e) { at.work.draft = e.detail.value; },
  revertCode() { this.resetCode(at.work.session!.source); },
  copyCode() { wx.setClipboardData({ data: at.work.draft ?? "", success: () => toast(t("code.copied")) }); },
  focusCode() { this.setData({ expanded: true }); },
  async runCode() {
    const w = at.work, s = w.session!, script = (w.draft ?? "").trim();
    if (s.status !== "ready" || this.data.running) return;
    if (script === (w.synced ?? "").trim()) { this.setData({ codeError: "" }); return toast(t("code.unchanged")); }
    this.setData({ running: true, codeError: "" });
    let error = "";
    try { error = await s.runScript(script); if (error === "busy") error = ""; else if (!error) { w.synced = s.source; this.resetCode(s.source); toast(t("code.done", { n: s.rev!.seq })); } }
    catch (e: any) { error = e.code === "GLYPH" ? t("error.glyph", { chars: e.message }) : e.code === "DOWNLOAD" ? t("work.download_failed") : e.code === "TIMEOUT" ? t("error.timeout") : e.message; } // 引擎的报错含行号和修改建议，写代码的人需要原文
    if (!at.closed) this.setData({ running: false, codeError: error.startsWith("error.") ? t(error) : error });
  },
  openInsert() { this.setData({ inserting: true }); },
  closeInsert() { this.setData({ inserting: false }); },
  /** 变量要写在使用它的语句之前 */
  insertLine(e) { this.setData({ inserting: false }); this.resetCode(`${e.currentTarget.dataset.id === "hole" ? "screw = 4.2  # hole: 螺丝孔" : "size = 20  # [10..50, step=1] mm: 尺寸"}\n${at.work.draft ?? ""}`); },
  /** 用默认值把一项功能加到代码末尾，不运行 */
  insertOp(op: OpDef) {
    const s = at.work.session!, code = at.work.draft ?? "", parts = partsInCode(code, s.parts), why = OpSession.unavailable(op, parts), part = parts[0] ?? "part";
    if (why) return toast(t(why));
    this.setData({ inserting: false });
    try {
      this.resetCode(composeOp({ op: op.id, script: code, part, box: s.boxes[part], scene: sceneBox(s.boxes), other: parts[1], choices: {}, text: op.text ? t("ops.sample_text") : undefined, values: {}, labels: opLabels(op) }).script);
    } catch (e) { console.error(e); toast(t("ops.failed")); }
  },
};
