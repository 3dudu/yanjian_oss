export interface ParamDef { name: string; label: string; value: number; min: number; max: number; step: number; unit: string }

const NUM = "-?\\d+(?:\\.\\d+)?";
// 例：width = 40  # [20..80, step=1] mm: 宽度
const PARAM = new RegExp(`^([A-Za-z_]\\w*)(\\s*=\\s*)(${NUM})(\\s*#\\s*\\[\\s*(${NUM})\\s*\\.\\.\\s*(${NUM})\\s*,\\s*step\\s*=\\s*(${NUM})\\s*\\]\\s*([^:]*):\\s*(.+?)\\s*)$`);

export function parseParams(script: string): ParamDef[] {
  return script.split("\n").flatMap((line) => {
    const m = PARAM.exec(line);
    return m ? [{ name: m[1], label: m[9], value: +m[3], min: +m[5], max: +m[6], step: +m[7], unit: m[8].trim() }] : [];
  });
}

/** diameter 为打印后的目标直径；建模时会再加上补偿值 */
export interface HoleDef { name: string; label: string; diameter: number }

/** 列出脚本中 hole() 的直径。支持数字、顶层变量，以及变量乘除一个数；算不出的不列 */
export function parseHoles(script: string, params: Record<string, number>): HoleDef[] {
  const vars = new Map<string, HoleDef>();
  for (const line of script.split("\n")) {
    const m = new RegExp(`^([A-Za-z_]\\w*)\\s*=\\s*(${NUM})\\s*(?:#\\s*hole\\s*:\\s*(.+?)\\s*)?(?:#.*)?$`).exec(line);
    if (m) vars.set(m[1], { name: m[1], label: m[3] ?? "", diameter: params[m[1]] ?? +m[2] });
  }
  for (const p of parseParams(script)) vars.set(p.name, { name: p.name, label: p.label, diameter: params[p.name] ?? p.value });
  const out: HoleDef[] = [], seen = new Set<string>();
  for (const m of script.matchAll(new RegExp(`\\bhole\\(\\s*([A-Za-z_]\\w*|${NUM})\\s*(?:([*/])\\s*(${NUM})\\s*)?,`, "g"))) {
    const key = m[0].replace(/\s/g, ""), v = vars.get(m[1]);
    if (seen.has(key) || (!v && !/^[\d-]/.test(m[1])) || script.slice(0, m.index).endsWith("def ")) continue;
    seen.add(key);
    const base = v ? v.diameter : +m[1], k = m[3] ? +m[3] : 1;
    out.push(v && !m[2] ? v : { name: "", label: "", diameter: m[2] === "/" ? base / k : base * k });
  }
  return out;
}

/** 固定用小数点，不受系统语言影响，也不出现指数写法 */
const literal = (n: number) => String(Number(n.toFixed(6)));

/** 自动加在脚本前面的行数，报错行号要扣除 */
export const PRELUDE_LINES = 3;

/** 立体字用的字库。脚本写 font="cn.ttf"，由调用方作为文件提供 */
export const FONT = "cn.ttf";
export const usesFont = (script: string) => script.includes(`"${FONT}"`);
/** 字库里没有的字；引擎遇到时会画成方框而不报错 */
export function missingGlyphs(script: string, chars: string): string {
  const out = new Set<string>();
  for (const m of script.matchAll(/\btext(?:3d)?\(\s*"([^"]*)"([^\n]*)/g)) {
    if (m[2].includes(`"${FONT}"`)) for (const c of m[1]) if (!chars.includes(c)) out.add(c);
  }
  return [...out].join("");
}

/** 把参数的当前值写回脚本，得到可以单独运行的完整代码 */
export function bakeParams(script: string, params: Record<string, number>): string {
  return script.split("\n").map((line) => {
    const m = PARAM.exec(line);
    return m && m[1] in params ? m[1] + m[2] + literal(params[m[1]]) + m[4] : line;
  }).join("\n");
}

/** 加上单位和补偿孔宏，并用覆盖值替换对应的参数行 */
export function composeScript(script: string, params: Record<string, number>, holeComp: number): string {
  if (!(holeComp >= -0.5 && holeComp <= 1)) throw new RangeError(`hole_comp out of range: ${holeComp}`);
  const defs = new Map(parseParams(script).map((p) => [p.name, p]));
  for (const [name, v] of Object.entries(params)) {
    const d = defs.get(name);
    if (!d) throw new RangeError(`unknown parameter: ${name}`);
    if (!(v >= d.min && v <= d.max)) throw new RangeError(`${name} must be within ${d.min}..${d.max}, got ${v}`);
  }
  return [
    `units("mm")`,
    `hole_comp = ${literal(holeComp)}`,
    "def hole(d, h) = cyl((d + hole_comp) / 2 / cos(pi / 128), h, segs=128)",
    bakeParams(script, params),
  ].join("\n");
}
