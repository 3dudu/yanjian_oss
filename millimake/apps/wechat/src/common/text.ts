import { TEXT } from "../generated/text.ts";
import type { Revision, VersionMark } from "../project/store.ts";
import type { Metrics } from "../../../../web3d/src/engine/adapter.ts";

type Args = Record<string, string | number>;
const all: Record<string, string> = TEXT;
/** 没有这条文案时为 undefined */
export const find = (key: string): string | undefined => all[key];
export const t = (key: string, args: Args = {}): string => (all[key] ?? key).replace(/\{(\w+)\}/g, (m, a) => (a in args ? String(args[a]) : m));

/** 最多两位小数，去掉末尾的零 */
export const num = (n: number): string => String(Math.round(n * 100) / 100);
export const sizeText = (m: Metrics): string => t("size.whd", { w: m.size[0].toFixed(1), d: m.size[1].toFixed(1), h: m.size[2].toFixed(1) });
/** 示例的英文名称有译文；用户自己写的名称原样显示 */
export const paramLabel = (name: string, label: string): string => all[`param.${label.toLowerCase().replace(/ /g, "_")}`] ?? (label || name);
export const unitSuffix = (unit: string): string => (unit === "°" ? "°" : unit ? ` ${unit}` : "");
/** 零件的变量名：由操作面板建的显示成“圆柱 2”，自己写的原样显示 */
export function partLabel(name: string): string {
  if (name === "part") return t("ops.main_part");
  const m = /^([a-z]+)(\d+)$/.exec(name), op = m && find(`op.${m[1]}`);
  return op ? t("ops.part_name", { op, n: m[2] }) : name;
}
/** 这一步做了什么 */
export function summaryText({ summary: { key, args } }: Revision): string {
  if (key === "rev.param_changed") return t(key, { ...args, param: paramLabel(String(args.param), String(args.label ?? "")), unit: unitSuffix(String(args.unit ?? "")), from: num(Number(args.from)), to: num(Number(args.to)) });
  return t(key, key === "rev.op" ? { op: t(`op.${args.op}`) } : args);
}
export const markText = (m: VersionMark, rev: Revision): string => m.name || (m.auto ? t(m.auto.key, m.auto.args) : summaryText(rev));
/** 今天显示时刻，昨天显示“昨天”，更早显示月日 */
export function whenText(at: number, now: number = Date.now()): string {
  const d = new Date(at), two = (n: number) => String(n).padStart(2, "0"), day = (x: number) => new Date(x).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(at)) / 86400_000);
  return days <= 0 ? `${two(d.getHours())}:${two(d.getMinutes())}` : days === 1 ? t("common.yesterday") : `${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 滑杆用整数刻度，避开小数步长的误差 */
export const steps = (p: { min: number; max: number; step: number }): number => Math.max(1, Math.round((p.max - p.min) / p.step));
export const toStep = (p: { min: number; step: number }, v: number): number => Math.round((v - p.min) / p.step);
export const fromStep = (p: { min: number; max: number; step: number }, i: number): number => Math.min(p.max, Number((p.min + i * p.step).toFixed(6)));
