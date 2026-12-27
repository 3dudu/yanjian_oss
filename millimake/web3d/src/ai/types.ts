import type { PartReport, Report } from "@millimake/protocol";
import type { HoleDef, Metrics, ParamDef } from "../engine/adapter.ts";

export interface Turn { role: "user" | "assistant"; text: string }
export interface ChatInput {
  text: string;
  /** 参数已取当前值的完整代码；空字符串表示新建 */
  script: string;
  size?: number[];
  holeComp: number;
  /** 导入文件的名称 */
  assets: string[];
  printer?: { size: number[]; nozzle: number; material: string };
  history: Turn[];
  locale: string;
}
export const MAX_SCRIPT = 20_000;

export interface Message { role: "system" | "user" | "assistant"; content: string }
export interface Usage { cached: number; input: number; output: number }

export type CheckResult =
  | { ok: true; metrics: Metrics; parts: PartReport[]; params: ParamDef[]; holes: HoleDef[]; /** 零件断开或互相穿插 */ findings: Report["findings"]; /** 最低点不在台面（Z = 0）上的零件 */ floating: { part: string; z: number }[]; /** 滑杆的问题：格式不对，或拖到两端时算不出来 */ sliders: string[] }
  | { ok: false; code: string; message: string };

export interface JobResult { action: "model" | "answer"; reply: string; name: string; script: string; size?: number[]; /** 已试算通过 */ verified: boolean }
