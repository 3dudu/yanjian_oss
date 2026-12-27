/** 数据格式和规则与手机应用的 SettingsStore 相同 */
export interface Material { name: string; /** 孔径补偿（mm）：打印出的孔通常偏小，建模时加大这个值 */ holeComp: number; /** 校准时间；0 表示还没有校准，holeComp 为常用值 */ calibratedAt: number }
export interface Printer { name: string; size: number[]; nozzle: number; materials: Material[]; active: string }
export interface SettingsData {
  formatVersion: number; realtime: boolean; printer: Printer;
  /** 是否由小程序补偿孔径。没设过时：校准过材料才补偿，避免与切片软件重复 */ compensate?: boolean;
}
export interface Slot { get(): unknown; set(v: SettingsData): void }

const fresh = (): SettingsData => ({
  formatVersion: 1, realtime: true,
  printer: { name: "", size: [256, 256, 256], nozzle: 0.4, materials: ["PLA", "PETG", "ABS", "TPU"].map((name) => ({ name, holeComp: 0.2, calibratedAt: 0 })), active: "PLA" },
});
const valid = (v: any): v is SettingsData => typeof v?.realtime === "boolean" && Array.isArray(v.printer?.materials) && v.printer.materials.length > 0 && v.printer.size?.length === 3 && v.printer.nozzle > 0;

export class Settings {
  data: SettingsData;
  private readonly slot: Slot;
  /** 内容损坏时使用默认值 */
  constructor(slot: Slot) { this.slot = slot; let v: unknown; try { v = slot.get(); } catch (e) { console.warn(e); } this.data = valid(v) ? v : fresh(); }

  /** 存不下时保持原值并抛出错误，界面与存储始终一致 */
  update(f: (d: SettingsData) => void): void {
    const next = JSON.parse(JSON.stringify(this.data)) as SettingsData;
    f(next);
    this.slot.set(next);
    this.data = next;
  }
  get material(): Material { const p = this.data.printer; return p.materials.find((m) => m.name === p.active) ?? p.materials[0]; }
  get compensates(): boolean { return this.data.compensate ?? this.data.printer.materials.some((m) => m.calibratedAt > 0); }
  /** 建模时实际使用的补偿值；不补偿时为 0 */
  get holeComp(): number { return this.compensates ? this.material.holeComp : 0; }
  calibrate(name: string, holeComp: number, at: number = Date.now()): void {
    this.update((d) => { d.printer.materials = d.printer.materials.map((m) => (m.name === name ? { name, holeComp, calibratedAt: at } : m)); d.compensate = true; });
  }
  /** 换耗材；空为不补偿 */
  use(name: string): void { this.update((d) => { d.compensate = !!name; if (name) d.printer.active = name; }); }
  /** 发给大模型的打印机规格 */
  get spec(): { size: number[]; nozzle: number; material: string } { const { size, nozzle, active } = this.data.printer; return { size, nozzle, material: active }; }
}

/** 长宽可以在打印平台上转 90 度摆放 */
export const fits = (m: number[], p: number[]): boolean => m[2] <= p[2] && ((m[0] <= p[0] && m[1] <= p[1]) || (m[1] <= p[0] && m[0] <= p[1]));

/** 填写的宽、深、高、喷嘴；超出范围时为 null */
export function parsePrinter(texts: string[]): { size: number[]; nozzle: number } | null {
  const v = texts.map(toNumber);
  return v.length === 4 && v.slice(0, 3).every((n) => n !== null && n >= 20 && n <= 2000) && v[3] !== null && v[3] >= 0.1 && v[3] <= 2 ? { size: v.slice(0, 3) as number[], nozzle: v[3] } : null;
}
/** 键盘可能给出逗号小数点 */
export function toNumber(text: string): number | null { const s = String(text).trim().replace(",", "."); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; }

/** 校准测试件上的孔，与手机应用相同。代码见 build.mjs */
export const HOLES = [3, 4, 5, 6, 8];
/** 不加补偿，量出来的差值才是打印机本身的偏差 */
export const PIECE = "piece = box(66, 20, 3, z0=0) | bevel(vertical, 2, segs=4)" + HOLES.map((n, i) => ` | cut(hole(${n}, 20), at=[(${[-27, -19, -9.5, 2, 16][i]}, 0, 0)])`).join("");
/** 名义直径与实测值的平均差。有没填的，或偏差超过 1 mm（多半是量错或填错）时为 null */
export function averageGap(nominal: number[], measured: (number | null)[]): number | null {
  let sum = 0;
  for (let i = 0; i < nominal.length; i++) { const m = measured[i]; if (m === null || m === undefined || Math.abs(nominal[i] - m) > 1) return null; sum += nominal[i] - m; }
  return Math.round((sum / nominal.length) * 100) / 100;
}
/** 带正负号，如 +0.2 */
export const compText = (n: number): string => `${n > 0 ? "+" : ""}${Math.round(n * 100) / 100}`;
