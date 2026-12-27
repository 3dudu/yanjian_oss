import { paramLabel, t } from "@wx/common/text.ts";
import { ParamRow } from "../ui/param-row.tsx";
import type { Workspace } from "./controller.ts";

export function Params({ work }: { work: Workspace }) {
  const s = work.session, holes = work.holes;
  if (!s) return null;
  const off = s.status !== "ready" && s.status !== "adjusting";
  return (
    <div class="scroll"><div class="inner">
      {s.status === "ready" && !s.params.length && <div class="dim">{t("work.no_params")}</div>}
      {s.params.map((p) => <ParamRow key={p.name} p={p} label={paramLabel(p.name, p.label)} off={off} onDrag={(v) => work.drag(p.name, v)} onDone={(v) => work.finish(p.name, v)} />)}
      {holes.length > 0 && (
        <>
          <div class="line dim">{t("holes.title")}</div>
          <div class="cells">{holes.map((h, i) => <div class="cell" key={i}><span class="grow">{h.label}</span><span class="dim">{h.text}</span></div>)}</div>
        </>
      )}
    </div></div>
  );
}
