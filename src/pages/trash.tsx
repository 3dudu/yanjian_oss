import { useState } from "preact/hooks";
import { t, whenText } from "@wx/common/text.ts";
import { useApp } from "../context.ts";
import { confirm, toast } from "../ui/dialog.tsx";
import { TitleBar } from "../ui/nav.tsx";

export function Trash() {
  const { store } = useApp();
  const [, setTurn] = useState(0);
  const change = (f: () => void) => {
    try { f(); } catch (e) { console.error(e); toast(t("error.save")); }
    setTurn((n) => n + 1);
  };
  const rows = store.listTrash();
  const clear = async () => {
    if (await confirm(t("me.trash_clear"), t("me.trash_clear_text"), t("common.delete"))) change(() => store.emptyTrash());
  };
  return (
    <>
      <TitleBar title={t("me.trash")} />
      <div class="scroll"><div class="page">
        {rows.length === 0 ? <div class="nothing">{t("me.trash_empty")}</div> : (
          <>
            <div class="group top">
              {rows.map((m) => (
                <div class="item" key={m.id}>
                  <div class="item-main">{m.name || t("projects.untitled")}<div class="item-note">{whenText(m.deletedAt!)}</div></div>
                  <button class="btn second small" onClick={() => change(() => store.restore(m.id))}>{t("common.restore")}</button>
                </div>
              ))}
            </div>
            <div class="group-foot">{t("me.trash_keep")}</div>
            <button class="btn second wide bad" onClick={() => void clear()}>{t("me.trash_clear")}</button>
          </>
        )}
      </div></div>
    </>
  );
}
