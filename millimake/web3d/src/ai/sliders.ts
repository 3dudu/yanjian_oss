import { EngineAdapter, EngineError, type EvalInput, type ParamDef } from "../engine/adapter.ts";
import type { Box, Report } from "@millimake/protocol";

/** 会影响打印的问题：零件断开或互相穿插 */
export const serious = (r: Report) => r.findings.filter((f) => ["FLOATING_SHELL", "PART_INTERSECTION"].includes(f.code));

/** 允许的误差（mm） */
const BED_TOLERANCE = 0.1;
/** 没有落在台面上的零件；俯视重叠但都落在台面上的可以打印，不算 */
export const offBed = (boxes: Record<string, Box>) => Object.entries(boxes).map(([part, b]) => ({ part, z: tidy(b.min[2]) })).filter((f) => Math.abs(f.z) > BED_TOLERANCE);

/** 看起来想写成滑杆、但格式不对或数值不合理的行。手机会忽略格式不对的行，用户就少一个滑杆 */
export function badLines(script: string, params: ParamDef[]): string[] {
  const names = new Set(params.map((p) => p.name)), out: string[] = [];
  for (const line of script.split("\n")) {
    const name = /^\s*([A-Za-z_]\w*)\s*=[^#]*#\s*\[/.exec(line)?.[1];
    if (name && !names.has(name)) out.push(`"${line.trim()}" is not a valid slider line; use: name = 40  # [20..80, step=1] mm: Label`);
  }
  for (const p of params) if (!(p.min < p.max && p.step > 0 && p.value >= p.min && p.value <= p.max)) out.push(`${p.name}: value ${p.value} must lie inside [${p.min}..${p.max}] and step must be positive`);
  return out;
}

/** 只改一个参数时的问题；没有问题返回空字符串 */
export function probe(engine: EngineAdapter, { script, holeComp, assets }: Omit<EvalInput, "params">, name: string, value: number): string {
  try {
    engine.evaluate({ script, params: { [name]: value }, holeComp, assets });
    return serious(engine.report()).map((f) => `${f.part}: ${f.message}`).join("; ");
  } catch (e) {
    if (e instanceof EngineError && e.code === "TRAP") throw e; // 引擎已不可用
    return (e as Error).message || "failed";
  }
}

export const tidy = (n: number) => Number(n.toFixed(6));

/** 从能算的当前值向 bad 一端二分，返回步长刻度上最远的可用值 */
export function furthest(p: ParamDef, bad: number, works: (v: number) => boolean): number {
  const dir = Math.sign(bad - p.value);
  let lo = 0, hi = Math.ceil(tidy(Math.abs(bad - p.value) / p.step));
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (works(tidy(p.value + dir * mid * p.step))) lo = mid; else hi = mid;
  }
  return tidy(p.value + dir * lo * p.step);
}

/** 改写某个滑杆的范围；两端相同时去掉滑杆注释，变成固定尺寸 */
export function setRange(script: string, name: string, min: number, max: number): string {
  return script.split("\n").map((line) => {
    if (!new RegExp(`^${name}\\s*=`).test(line)) return line;
    return min < max ? line.replace(/\[[^,\]]*,/, `[${min}..${max},`) : line.replace(/\s*#\s*\[.*$/, "");
  }).join("\n");
}
