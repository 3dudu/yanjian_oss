// 操作面板和代码页签的状态。规则照微信版 work/edit-panel.ts
import { composeOp } from "@web3d/engine/ops.ts";
import { opLabels, type OpDef } from "@wx/common/ops.ts";
import { t } from "@wx/common/text.ts";
import { OpSession, partsInCode, sceneBox } from "@wx/project/ops.ts";
import type { Session } from "@wx/project/session.ts";
import { toast } from "../ui/dialog.tsx";

/** 停止输入片刻后再计算 */
const TYPING_MS = 400;

export class Editor {
  readonly ops: OpSession;
  /** 输入框里的代码，和上次从模型同步来的代码；两者不同表示有没运行的修改 */
  draft = "";
  private synced = "";
  codeError = "";
  running = false;
  text = "";
  private typing: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly session: Session, private readonly changed: () => void) {
    this.ops = new OpSession(session);
    this.ops.onChange = changed;
  }

  /** 模型变化后：操作面板和代码跟着走 */
  follow(): void {
    const o = this.ops, s = this.session;
    // 撤销或崩溃恢复都会结束预览，这时面板跟着退出
    if (o.op && s.status !== "previewing") { if (s.status === "restoring" || s.status === "failed") toast(t("ops.cancelled")); o.close(); }
    else if (!o.op && s.status === "ready" && !s.parts.includes(o.part)) o.choosePart();
    if (s.status !== "ready" || s.source === this.synced) return;
    const clean = this.draft === this.synced;
    this.synced = s.source;
    if (clean) this.reset(s.source);
  }

  start(op: OpDef): void {
    const why = OpSession.unavailable(op, this.session.parts);
    if (why) return toast(t(why));
    void this.ops.start(op);
    this.text = this.ops.text;
  }
  type(text: string): void {
    this.text = text;
    this.changed();
    clearTimeout(this.typing);
    this.typing = setTimeout(() => { if (this.ops.op && this.ops.text !== text) void this.ops.setText(text); }, TYPING_MS);
  }
  cancel(): void { clearTimeout(this.typing); if (this.ops.op) void this.ops.cancel(); }
  async finish(): Promise<void> {
    clearTimeout(this.typing);
    if (this.ops.op?.text && this.ops.text !== this.text) await this.ops.setText(this.text); // 刚输入完就点完成
    if (await this.ops.finish()) toast(t("ops.saved", { n: this.session.rev!.seq }));
  }

  reset(code: string): void { this.draft = code; this.codeError = ""; this.changed(); }
  typeCode(code: string): void { this.draft = code; }
  revert(): void { this.reset(this.session.source); }
  async run(): Promise<void> {
    const s = this.session, script = this.draft.trim();
    if (s.status !== "ready" || this.running) return;
    if (script === this.synced.trim()) { this.codeError = ""; this.changed(); return toast(t("code.unchanged")); }
    this.running = true;
    this.codeError = "";
    this.changed();
    let error = "";
    try {
      error = await s.runScript(script);
      if (error === "busy") error = "";
      else if (!error) { this.synced = s.source; this.reset(s.source); toast(t("code.done", { n: s.rev!.seq })); }
    } catch (e: any) { // 引擎的报错含行号和修改建议，写代码的人需要原文
      error = e.code === "GLYPH" ? t("error.glyph", { chars: e.message }) : e.code === "DOWNLOAD" ? t("work.download_failed") : e.code === "TIMEOUT" ? t("error.timeout") : e.message;
    }
    this.running = false;
    this.codeError = error.startsWith("error.") ? t(error) : error;
    this.changed();
  }
  /** 变量要写在使用它的语句之前 */
  insertLine(id: "param" | "hole"): void { this.reset(`${id === "hole" ? "screw = 4.2  # hole: 螺丝孔" : "size = 20  # [10..50, step=1] mm: 尺寸"}\n${this.draft}`); }
  /** 用默认值把一项功能加到代码末尾，不运行 */
  insertOp(op: OpDef): boolean {
    const s = this.session, parts = partsInCode(this.draft, s.parts), why = OpSession.unavailable(op, parts), part = parts[0] ?? "part";
    if (why) { toast(t(why)); return false; }
    try {
      this.reset(composeOp({ op: op.id, script: this.draft, part, box: s.boxes[part], scene: sceneBox(s.boxes), other: parts[1], choices: {}, text: op.text ? t("ops.sample_text") : undefined, values: {}, labels: opLabels(op) }).script);
    } catch (e) { console.error(e); toast(t("ops.failed")); }
    return true;
  }
  close(): void { clearTimeout(this.typing); }
}
