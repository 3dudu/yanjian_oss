import type { ParamDef } from "../../../../web3d/src/engine/adapter.ts";
import { num, steps, toStep, unitSuffix } from "../common/text.ts";

/** 一行滑杆。text 是输入框里的数字，at 是滑块的刻度 */
export const row = (p: ParamDef, label: string) => ({ name: p.name, label, unit: unitSuffix(p.unit).trim(), text: num(p.value), steps: steps(p), at: toStep(p, p.value), /** iPhone 的数字键盘没有负号 */ keyboard: p.min < 0 ? "text" : "digit" });
/** 拖动时只改数字：改滑块的刻度会让它跳动 */
export const texts = (list: string, params: ParamDef[]) => Object.fromEntries(params.map((p, i) => [`${list}[${i}].text`, num(p.value)]));
