import { COMMON, GROUPS, opOf, OPS, type OpDef } from "@wx/common/ops.ts";
import { t } from "@wx/common/text.ts";

const groups = () => [{ id: "common", name: t("ops.common"), ops: COMMON.map(opOf) }, ...GROUPS.map((g) => ({ id: g, name: t(`opg.${g}`), ops: OPS.filter((o) => o.group === g) }))];
/** single：只有一个零件时，用到两个零件的功能变灰（点了给出原因） */
export function Tiles({ single, onTap }: { single: boolean; onTap: (op: OpDef) => void }) {
  return (
    <>
      {groups().map((g) => (
        <div key={g.id}>
          <div class="op-group">{g.name}</div>
          <div class="tiles">
            {g.ops.map((op) => (
              <button key={op.id} class={`tile ${single && (op.target === "combine" || op.target === "remove") ? "off" : ""}`} onClick={() => onTap(op)}>
                <img class="tile-icon" alt="" loading="lazy" src={`ops/${op.id}.png`} /><span class="tile-name">{t(`op.${op.id}`)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
