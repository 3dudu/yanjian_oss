import type { Metrics, Vec3 } from "../../../../web3d/src/engine/adapter.ts";
import { num } from "../common/text.ts";
import { errorKey, type ImportedFile } from "./session.ts";

/** 引擎能读的格式，与手机应用相同 */
export const IMPORT_TYPES = ["stl", "obj", "3mf", "glb", "gltf", "ply", "off", "amf", "dae", "fbx", "usdz", "usda", "x3d", "wrl", "vox"];
export const IMPORT_MAX = 32 * 1024 * 1024;
export const UNITS = [{ id: "mm", mm: 1 }, { id: "cm", mm: 10 }, { id: "in", mm: 25.4 }];
/** 这些格式自带单位 */
const HAS_UNIT = [".glb", ".gltf", ".3mf", ".amf", ".usdz", ".usda", ".dae", ".fbx"];
/** Worker 读完文件的结果 */
export type Inspected = Metrics & { union: boolean; sha256: string };

const split = (name: string): [string, string] => { const i = name.lastIndexOf("."); return i > 0 ? [name.slice(0, i), name.slice(i).toLowerCase()] : [name, ""]; };
export const askUnit = (name: string): boolean => !HAS_UNIT.includes(split(name)[1]);
export const importable = (name: string): boolean => IMPORT_TYPES.includes(split(name)[1].slice(1));

/** 单位只影响最后的缩放，换单位不用重新读文件 */
export function scaled(m: Metrics, mm: number): Metrics {
  return { size: m.size.map((n) => n * mm) as Vec3, volume: m.volume * mm ** 3, watertight: m.watertight, triangles: m.triangles };
}
export function importPlan(name: string, bytes: Uint8Array, m: Inspected, mm: number): { name: string; script: string; file: ImportedFile } {
  const [base, ext] = split(name), k = num(mm);
  return {
    name: base, script: `part = load("part${ext}"${m.union ? ", union=true" : ""}) | scale(${k}, ${k}, ${k})`,
    file: { name: `part${ext}`, sha256: m.sha256, bytes, metrics: scaled(m, mm) },
  };
}
/** 读不懂文件时引擎报的是脚本错误 */
export const importError = (e: unknown): string => { const key = errorKey(e); return key === "error.script" ? "error.unreadable" : key; };
