import type { Box, OpRequest } from "@millimake/protocol";
import type { ParamDef } from "../../../../web3d/src/engine/adapter.ts";
import { composeOp } from "../../../../web3d/src/engine/ops.ts";
import { type OpDef, opLabels } from "../common/ops.ts";
import { t } from "../common/text.ts";
import type { Session } from "./session.ts";

/** 做完后体积应该变化的功能；没有变化说明位置不对 */
const SHOULD_CHANGE = ["holes", "edges", "deform"], TEXT_OPS = ["engrave", "emboss", "grooves"];
/** 变量名为“功能+序号_参数”，如 fillet1_r；返回参数部分 */
export const shortName = (name: string): string => name.slice(name.indexOf("_") + 1);

/** 所有零件的总外形；没有零件时为 undefined */
export function sceneBox(boxes: Record<string, Box>): Box | undefined {
  const all = Object.values(boxes), edge = (f: (...n: number[]) => number, k: "min" | "max") => [0, 1, 2].map((i) => f(...all.map((b) => b[k][i])));
  return all.length ? { min: edge(Math.min, "min"), max: edge(Math.max, "max") } : undefined;
}
/** 代码里最后赋值的几个零件，最近的在前 */
export function partsInCode(code: string, known: string[]): string[] {
  const names = code.split("\n").reverse().map((line) => /^([A-Za-z]\w*)\s*=/.exec(line)?.[1] ?? "");
  return [...new Set(names.filter((n) => known.includes(n)))];
}

/** 操作面板正在做的一步，规则与手机应用的 OpSession 一致。拖动和切换选项只记下目标，由循环依次计算，中间状态可以跳过 */
export class OpSession {
  op: OpDef | null = null;
  /** 要修改的零件 */
  part = "";
  other = "";
  keep = false;
  choices: Record<string, string> = {};
  text = "";
  params: ParamDef[] = [];
  /** 给用户看的一句话；blocked 为 true 时不能完成 */
  problem = "";
  blocked = true;
  busy = false;
  parts: string[] = [];
  onChange: () => void = () => {};
  private values: Record<string, number> = {};
  private source = "";
  private boxes: Record<string, Box> = {};
  private volume = 0;
  private result = "";
  private dirty = false;
  /** 零件、选项或文字每变一次加一；与 shown 不同时要重新生成代码，相同时只改滑杆 */
  private wanted = 0;
  private shown = -1;
  private loop: Promise<void> | null = null;

  constructor(private readonly session: Session) { this.choosePart(); }

  /** 选中的零件已不存在时，改选最后建的一个 */
  choosePart(want: string = this.part): void {
    const { parts } = this.session;
    this.part = parts.includes(want) ? want : parts[parts.length - 1] ?? "";
    this.onChange();
  }
  /** 现在能不能用这项功能；不能时返回原因的文案键 */
  static unavailable(op: OpDef, parts: string[]): string { return (op.target === "combine" || op.target === "remove") && parts.length < 2 ? "ops.need_two" : ""; }
  get others(): string[] { return this.parts.filter((p) => p !== this.part); }

  async start(op: OpDef): Promise<void> {
    const s = this.session;
    if (this.op || !s.beginPreview()) return;
    Object.assign(this, {
      op, source: s.source, parts: s.parts, boxes: s.boxes, volume: s.metrics.volume, keep: false, values: {}, shown: -1, params: [], problem: "", blocked: true,
      other: op.target === "combine" ? s.parts.find((p) => p !== this.part) ?? "" : "", text: op.text ? t("ops.sample_text") : "",
      choices: Object.fromEntries(op.choices.map((c) => [c.key, c.values[0]])),
    });
    await this.change(true);
  }
  choose(key: string, value: string): Promise<void> { this.choices = { ...this.choices, [key]: value }; return this.change(true); }
  chooseOther(part: string): Promise<void> { this.other = part; return this.change(true); }
  setKeep(on: boolean): Promise<void> { this.keep = on; return this.change(true); }
  setText(text: string): Promise<void> { this.text = text; return this.change(true); }
  adjust(name: string, value: number): Promise<void> {
    this.values[shortName(name)] = value;
    this.params = this.params.map((p) => (p.name === name ? { ...p, value } : p));
    return this.change(false);
  }

  /** 记成一步。还在计算时先等算完；做不出来则返回 false */
  async finish(): Promise<boolean> {
    while (this.loop) await this.loop;
    const op = this.op;
    if (!op || this.blocked) return false;
    this.op = null;
    const ok = await this.session.commitPreview(op.id);
    this.choosePart(ok ? this.result : this.part);
    return ok;
  }
  async cancel(): Promise<void> { this.close(); await this.session.cancelPreview(); }
  /** 预览已被别处结束（离开、撤销、崩溃恢复） */
  close(): void { this.op = null; this.choosePart(); }

  private change(recompose: boolean): Promise<void> {
    if (recompose) this.wanted++;
    this.dirty = true;
    this.loop ??= this.drive();
    this.onChange();
    return this.loop;
  }
  private async drive(): Promise<void> {
    await Promise.resolve(); // 保证 loop 先被赋值，再清空
    this.busy = true;
    while (this.dirty && this.op) await this.run(this.op);
    this.busy = false;
    this.loop = null;
    this.onChange();
  }
  private async run(op: OpDef): Promise<void> {
    const target = this.wanted;
    this.dirty = false;
    if (op.text && !this.text.trim()) return this.stop(t("ops.need_text"));
    try {
      if (this.shown === target) await this.session.previewParams(Object.fromEntries(this.params.map((p) => [p.name, p.value])));
      else {
        const r = composeOp(this.request(op)); // 字库里没有的字由 Worker 检查
        this.params = r.params.map((p) => ({ ...p, value: Math.min(p.max, Math.max(p.min, this.values[shortName(p.name)] ?? p.value)) }));
        this.result = r.part;
        this.onChange();
        await this.session.preview(r.script);
        this.shown = target;
      }
      this.blocked = false;
      this.problem = this.unchanged(op) ? t("ops.no_change") : "";
    } catch (e) {
      console.warn("op failed", e);
      this.stop(this.explain(op, e as Error & { code?: string }));
    }
    this.onChange();
  }
  private stop(why: string): void { this.problem = why; this.blocked = true; }
  private request(op: OpDef): OpRequest {
    return { op: op.id, script: this.source, part: this.part, box: this.boxes[this.part], scene: sceneBox(this.boxes), other: this.other, keep: this.keep, choices: this.choices, text: this.text, values: this.values, labels: opLabels(op) };
  }
  private unchanged(op: OpDef): boolean { return (SHOULD_CHANGE.includes(op.group) || TEXT_OPS.includes(op.id)) && Math.abs(this.session.metrics.volume - this.volume) < 1e-6 * this.volume; }
  /** 把引擎的报错换成下一步该怎么做；原文只在日志里 */
  private explain(op: OpDef, e: Error & { code?: string }): string {
    if (e.code === "GLYPH") return t("error.glyph", { chars: e.message });
    if (e.code === "DOWNLOAD") return t("work.download_failed");
    if (/matched 0/.test(e.message)) return t("ops.no_edges");
    return t(op.params.length && /self-intersect|invariant|watertight|too large|exceed|reduce/i.test(`${e.code} ${e.message}`) ? "ops.too_big" : "ops.failed");
  }
}
