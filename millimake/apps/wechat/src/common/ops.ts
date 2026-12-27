import catalog from "../../../../protocol/ops.json";
import { OPS as RAW } from "../../../../web3d/src/engine/ops.ts";
import { find, t } from "./text.ts";

/** 建模功能。target：new 新建零件，modify 修改一个零件，combine 用到两个零件，remove 删除零件 */
export interface OpDef { id: string; group: string; target: string; text: boolean; params: string[]; choices: { key: string; values: string[] }[] }

export const OPS: OpDef[] = RAW.map((o) => ({
  id: o.id, group: o.group, target: o.target, text: !!o.text, params: o.params.map((p) => String(p[0])),
  choices: Object.entries({ ...o.choices, ...(o.target === "new" ? { where: ["beside", "center"] } : {}) }).map(([key, values]) => ({ key, values })),
}));
export const opOf = (id: string): OpDef => OPS.find((o) => o.id === id)!;
export const COMMON: string[] = catalog.common;
export const GROUPS: string[] = catalog.groups.map((g) => g.id);

/** 参数和选项的名称：先找这项功能专用的，再找通用的 */
export const opText = (kind: "opc" | "opp", op: string, name: string): string => find(`${kind}.${op}.${name}`) ?? t(`${kind}.${name}`);
/** 写进代码注释的参数名，如“半径（圆角）”。{k} 由 composeOp 换成序号 */
export const opLabels = (op: OpDef): Record<string, string> => Object.fromEntries(op.params.map((p) => [p, t("opp.format", { param: opText("opp", op.id, p), op: t(`op.${op.id}`), k: "{k}" })]));
