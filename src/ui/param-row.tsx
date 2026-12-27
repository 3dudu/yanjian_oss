import { useState } from "preact/hooks";
import { fromStep, num, steps, t, toStep, unitSuffix } from "@wx/common/text.ts";
import type { ParamDef } from "@web3d/engine/adapter.ts";
import { toast } from "./dialog.tsx";

export interface RowProps { p: ParamDef; label: string; off: boolean; onDrag: (v: number) => void; onDone: (v: number) => void }
/** 名称、数字框、滑杆。数字框离开时生效 */
export function ParamRow({ p, label, off, onDrag, onDone }: RowProps) {
  const [typing, set] = useState<string | null>(null);
  const typed = () => {
    const text = (typing ?? "").trim(), v = Number(text);
    set(null);
    if (typing === null || text === num(p.value)) return;
    if (text !== "" && v >= p.min && v <= p.max) return onDone(v);
    toast(t("param.range", { name: "", min: num(p.min), max: num(p.max), unit: unitSuffix(p.unit) }));
  };
  return (
    <div class="param">
      <div class="line">
        <span class="grow">{label}</span>
        <input class="number" aria-label={label} inputMode={p.min < 0 ? "text" : "decimal"} disabled={off} value={typing ?? num(p.value)}
          onInput={(e) => set(e.currentTarget.value)} onBlur={typed} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <span class="unit">{unitSuffix(p.unit).trim()}</span>
      </div>
      <input class="slider" type="range" aria-label={label} min={0} max={steps(p)} step={1} value={toStep(p, p.value)} disabled={off}
        onInput={(e) => onDrag(fromStep(p, Number(e.currentTarget.value)))} onChange={(e) => onDone(fromStep(p, Number(e.currentTarget.value)))} />
    </div>
  );
}
