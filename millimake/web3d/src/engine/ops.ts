// 把功能清单中的一项变成脚本。纯函数，不接触引擎；三端外壳通过 composeOp 消息使用
import catalog from "../../../protocol/ops.json";
import type { Box, OpRequest, OpResult } from "@millimake/protocol";
import { EngineError } from "./adapter.ts";
import { missingGlyphs, type ParamDef } from "./script.ts";

type Num = number | string;
export interface OpDef { id: string; target: string; text?: boolean; choices?: Record<string, string[]>; params: Num[][]; code: string[] }
export const OPS = catalog.groups.flatMap((g) => g.ops.map((o) => ({ ...o, group: g.id }))) as unknown as (OpDef & { group: string })[];
const MAPS = catalog.maps as Record<string, Record<string, string>>;
/** 新零件与已有零件之间的空隙 */
const GAP = 10;
const AXES = ["x", "y", "z"];

const tidy = (n: number) => Number(n.toFixed(4)) || 0;
/** 引擎不接受以负号开头的部分写法，负数统一加括号 */
const lit = (n: number) => (tidy(n) < 0 ? `(0 - ${-tidy(n)})` : String(tidy(n)));

/** 计算清单中的算式：四则运算、括号、min、max 和变量 */
export function calc(expr: Num, env: Record<string, number>): number {
  if (typeof expr === "number") return expr;
  const t = expr.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|[-+*/(),]/g) ?? [];
  let i = 0;
  const sum = (): number => { let v = product(); while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + product() : v - product(); return v; };
  const product = (): number => { let v = atom(); while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * atom() : v / atom(); return v; };
  const atom = (): number => {
    const k = t[i++];
    if (k === "(") { const v = sum(); i++; return v; }
    if ((k === "min" || k === "max") && t[i] === "(") {
      const all: number[] = [];
      do { i++; all.push(sum()); } while (t[i] === ",");
      i++;
      return Math[k](...all);
    }
    const v = k in env ? env[k] : Number(k);
    if (Number.isNaN(v)) throw new Error(`ops.json: unknown name ${k} in "${expr}"`);
    return v;
  };
  return sum();
}

/** 滑杆的步长：范围越小越细 */
const autoStep = (range: number) => [[1, 0.01], [4, 0.05], [20, 0.1], [100, 0.5]].find(([r]) => range <= r)?.[1] ?? 1;

/** 各面的宽、高、厚，以及从外面看时向右、向上为正的摆放方式。刀具沿 Z、以原点为中心 */
function onFace(face: string, me: string, b: Box, u: string, v: string) {
  const [w, d, h] = b.max.map((n, i) => n - b.min[i]), [cx, cy, cz] = b.max.map((n, i) => (n + b.min[i]) / 2);
  const shift = u === "0" && v === "0" ? "" : ` | move(${u}, ${v}, 0)`;
  const at = (x: string, y: string, z: string) => ` | move(${x}, ${y}, ${z})`;
  /** 沿外法线到刀具中心的距离 */
  const out = (from: number, sign: number, T: string, S: string) => `${lit(from)} ${sign > 0 ? "+" : "-"} ((${T}) / 2 - (${S}))`;
  const c = [lit(cx), lit(cy), lit(cz)];
  const faces: Record<string, { size: number[]; place: (T: string, S: string) => string }> = {
    // 顶面用 on()，主体高度变化时会跟随
    top: { size: [w, d, h], place: (_, S) => `${shift}${cx || cy ? at(c[0], c[1], "0") : ""} | on(${me}, gap=0 - (${S}))` },
    bottom: { size: [w, d, h], place: (T, S) => `${shift} | rot(180, 0, 0)${at(c[0], c[1], out(b.min[2], -1, T, S))}` },
    front: { size: [w, h, d], place: (T, S) => `${shift} | rot(90, 0, 0)${at(c[0], out(b.min[1], -1, T, S), c[2])}` },
    back: { size: [w, h, d], place: (T, S) => `${shift} | rot(90, 0, 0) | rot(0, 0, 180)${at(c[0], out(b.max[1], 1, T, S), c[2])}` },
    right: { size: [d, h, w], place: (T, S) => `${shift} | rot(90, 0, 0) | rot(0, 0, 90)${at(out(b.max[0], 1, T, S), c[1], c[2])}` },
    left: { size: [d, h, w], place: (T, S) => `${shift} | rot(90, 0, 0) | rot(0, 0, 0 - 90)${at(out(b.min[0], -1, T, S), c[1], c[2])}` },
  };
  return faces[face];
}

/** 展开 @place(T, S)。参数内可以有括号 */
function expandPlace(code: string, place: (T: string, S: string) => string): string {
  const at = code.indexOf("@place(");
  if (at < 0) return code;
  const args: string[] = [];
  let depth = 0, i = at + 7, from = i;
  for (; depth >= 0; i++) {
    if (code[i] === "(") depth++;
    else if (code[i] === ")") depth--;
    if (depth < 0 || (depth === 0 && code[i] === ",")) { args.push(code.slice(from, i).trim()); from = i + 1; }
  }
  return code.slice(0, at) + place(args[0], args[1]) + code.slice(i);
}

export function composeOp(r: OpRequest, glyphs?: string): OpResult {
  const op = OPS.find((o) => o.id === r.op);
  if (!op) throw new EngineError("SCRIPT", `unknown operation: ${r.op}`);
  const used = new Set(r.script.match(/[A-Za-z_]\w*/g) ?? []);
  const text = (r.text ?? "").trim();
  if (op.text) {
    if (!text) throw new EngineError("SCRIPT", "text is empty");
    const bad = [...new Set(text)].filter((c) => c === '"' || c === "\\" || c < " ").join("") + (glyphs ? missingGlyphs(`text3d("${text.replace(/["\\]/g, "")}", font="cn.ttf")`, glyphs) : "");
    if (bad) throw new EngineError("GLYPH", bad);
  }
  // 同一功能第几次使用：所有名字一起换，避免与已有的变量或零件重名
  const names = [...op.params.map((p) => p[0] as string), "p", "t", "n"];
  let k = 1;
  const taken = () => (op.target === "new" && used.has(`${op.id}${k}`)) || names.some((n) => used.has(`${op.id}${k}_${n}`));
  while (taken()) k++;
  const id = `${op.id}${k}`, me = op.target === "new" ? id : r.part;
  const choices: Record<string, string> = {};
  for (const [c, all] of Object.entries(op.choices ?? {})) choices[c] = all.includes(r.choices[c]) ? r.choices[c] : all[0];

  const box = r.box ?? { min: [0, 0, 0], max: [1, 1, 1] }, [w, d, h] = box.max.map((n, i) => n - box.min[i]);
  const has = (n: string) => op.params.some((p) => p[0] === n), face = onFace(choices.face ?? "top", me, box, has("u") ? "$u" : "0", has("v") ? "$v" : "0");
  const [U, V, N] = face.size, axis = AXES.indexOf(choices.axis ?? "x");
  const env: Record<string, number> = { w, d, h, U, V, N, A: [w, d, h][axis], B: axis === 2 ? w : h, min: Math.min(w, d, h), max: Math.max(w, d, h), chars: Math.max([...text].reduce((n, c) => n + (c > "\u2000" ? 1 : 0.6), 0), 1) };
  const params = op.params.map(([name, value, lo, hi, unit, fixed]): ParamDef => {
    let min = calc(lo, env), max = calc(hi, env);
    const whole = unit === "" && fixed === undefined, step = whole || unit === "°" || unit === "%" ? 1 : (fixed as number) ?? autoStep(max - min);
    min = tidy(Math.ceil(min / step - 1e-6) * step);
    max = tidy(Math.max(Math.floor(max / step + 1e-6) * step, min + step));
    const v = r.values[name as string] ?? calc(value, env);
    return { name: `${id}_${name}`, label: (r.labels[name as string] ?? String(name)).replace("{k}", k > 1 ? ` ${k}` : ""), value: tidy(Math.min(max, Math.max(min, Math.round(v / step) * step))), min, max, step, unit: unit as string };
  });

  const turn = (v: string) => AXES.map((_, i) => (i === axis ? v : "0"));
  const [rx, ry, rz] = turn(`${id}_angle`), [sx, sy, sz] = turn(`${id}_pitch`);
  const vars: Record<string, string> = { rx, ry, rz, sx, sy, sz, b: r.other ?? "", text };
  // 方位词加引号，否则会被脚本里同名的变量（常见的如 x）盖掉
  for (const [c, v] of Object.entries(choices)) vars[c] = MAPS[c]?.[v] ?? `"${v}"`;
  for (const p of params) vars[p.name.slice(id.length + 1)] = p.name;
  const flat = choices.face === undefined || choices.face === "top" || choices.face === "bottom";
  const nums: Record<string, string> = {
    x0: lit(box.min[0]), x1: lit(box.max[0]), z0: lit(box.min[2]), cx: lit((box.min[0] + box.max[0]) / 2), cy: lit((box.min[1] + box.max[1]) / 2), cz: lit((box.min[2] + box.max[2]) / 2),
    U: flat ? `size_x(${me})` : lit(U), V: flat ? `size_y(${me})` : lit(V), N: lit(N), sink: lit(Math.min(0.3, N * 0.2)), nscale: lit(3 / env.max), cell: lit(env.max / 45), floor: lit(Math.min(box.min[2], r.scene?.min[2] ?? Infinity)),
  };
  const beside = r.scene && r.choices.where !== "center" ? ` | align("x", "min", ${lit(Math.ceil(r.scene.max[0] + GAP))})` : "";
  const code = op.code.map((line) => expandPlace(line.replace("@new", beside), face.place)
    .replace(/\$_(\w+)/g, `${id}_$1`).replace(/\$(\w+)/g, (all, n) => (n === "me" ? me : n in vars ? vars[n] : all)).replace(/#(\w+)/g, (all, n) => nums[n] ?? all));
  if (op.target === "combine" && !r.keep) code.push(`del("${r.other}")`);

  const lines = params.map((p) => `${p.name} = ${p.value}  # [${p.min}..${p.max}, step=${p.step}] ${p.unit}: ${p.label}`);
  return { script: [r.script.trimEnd(), ...lines, ...code].filter(Boolean).join("\n"), params, part: me };
}
