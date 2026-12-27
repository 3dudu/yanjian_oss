import { opText } from "@wx/common/ops.ts";
import { partLabel, t } from "@wx/common/text.ts";
import { shortName } from "@wx/project/ops.ts";
import { nav } from "../ui/nav.tsx";
import { ParamRow } from "../ui/param-row.tsx";
import { Switch } from "../ui/switch.tsx";
import type { Workspace } from "./controller.ts";
import { Tiles } from "./tiles.tsx";

export function Ops({ work }: { work: Workspace }) {
  const e = work.editor, s = work.session;
  if (!e || !s) return null;
  const o = e.ops, op = o.op;
  const chips = (keys: string[], on: string, name: (k: string) => string, pick: (k: string) => void) => (
    <div class="wrap">{keys.map((id) => <button key={id} class={`chip ${id === on ? "on" : ""}`} aria-pressed={id === on} onClick={() => pick(id)}>{name(id)}</button>)}</div>
  );
  if (!op) return (
    <div class="scroll"><div class="inner">
      {s.parts.length > 1 && <><div class="dim">{t("ops.part")}</div>{chips(s.parts, o.part, partLabel, (id) => o.choosePart(id))}</>}
      <Tiles single={s.parts.length < 2} onTap={(x) => e.start(x)} />
    </div></div>
  );
  const face = o.choices.face;
  return (
    <>
      <div class="op-head">
        <button class="btn second small" onClick={() => e.cancel()}>{t("common.cancel")}</button>
        <div class="op-title">
          {o.busy && <div class="spin" />}<span>{t(`op.${op.id}`)}</span>
          <button class="op-help" aria-label={t("ops.help")} onClick={() => nav.push({ name: "help", id: `op-${op.id}` })}><span class="icon small i-help" /></button>
        </div>
        <button class="btn main small" disabled={o.blocked} onClick={() => void e.finish()}>{t("ops.done")}</button>
      </div>
      <div class="scroll"><div class="inner">
        {o.problem && <div class="error flat">{o.problem}</div>}
        {op.text && <input class="text-input" maxLength={40} placeholder={t("ops.text_hint")} aria-label={t("ops.text_hint")} value={e.text} onInput={(x) => e.type(x.currentTarget.value)} />}
        {op.target === "combine" && <><div class="dim">{t("ops.other")}</div>{chips(o.others, o.other, partLabel, (id) => void o.chooseOther(id))}</>}
        {op.choices.filter((c) => c.key !== "where" || o.parts.length).map((c) => (
          <div key={c.key}><div class="dim">{opText("opc", op.id, c.key)}</div>{chips(c.values, o.choices[c.key], (v) => t(`opv.${v}`), (v) => void o.choose(c.key, v))}</div>
        ))}
        {o.params.map((p) => <ParamRow key={p.name} p={p} label={opText("opp", op.id, shortName(p.name))} off={false} onDrag={(v) => void o.adjust(p.name, v)} onDone={(v) => void o.adjust(p.name, v)} />)}
        {op.target === "combine" && <div class="line"><span class="grow">{t("ops.keep")}</span><Switch checked={o.keep} label={t("ops.keep")} onChange={(on) => void o.setKeep(on)} /></div>}
        {/* 除顶面外，位置按当时的尺寸写定 */}
        {!!face && face !== "top" && (op.group === "holes" || op.id === "engrave" || op.id === "emboss") && <div class="dim hint-line">{t("ops.face_hint")}</div>}
      </div></div>
    </>
  );
}
