import { useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import type { Workspace } from "./controller.ts";
import { Tiles } from "./tiles.tsx";

export function Code({ work, onFocus }: { work: Workspace; onFocus: () => void }) {
  const [inserting, set] = useState(false);
  const e = work.editor, s = work.session;
  if (!e || !s) return null;
  return (
    <div class="code">
      <div class="wrap">
        <button class="btn main small" disabled={e.running || s.status !== "ready"} onClick={() => void e.run()}>{t("code.run")}</button>
        <button class="btn second small" onClick={() => set(true)}>{t("code.insert")}</button>
        <button class="btn second small" onClick={() => e.revert()}>{t("code.revert")}</button>
      </div>
      {e.codeError && <div class="code-error">{e.codeError}</div>}
      <textarea class="code-text" aria-label={t("work.tab_code")} spellcheck={false} autocapitalize="off" autocomplete="off" value={e.draft} onInput={(x) => e.typeCode(x.currentTarget.value)} onFocus={onFocus} />
      <div class="dim hint-line">{t("code.hint")}</div>
      {inserting && (
        <div class="mask low" onClick={() => set(false)}>
          <div class="sheet" role="dialog" onClick={(x) => x.stopPropagation()}>
            <div class="sheet-head"><span>{t("code.insert")}</span><button class="accent" onClick={() => set(false)}>{t("common.close")}</button></div>
            <div class="scroll">
              <div class="op-group">{t("code.insert_more")}</div>
              <div class="wrap">{(["param", "hole"] as const).map((id) => <button key={id} class="chip" onClick={() => { set(false); e.insertLine(id); }}>{t(`code.insert_${id}`)}</button>)}</div>
              <Tiles single={false} onTap={(op) => { if (e.insertOp(op)) set(false); }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
