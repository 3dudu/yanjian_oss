import { useState } from "preact/hooks";
import { markText, summaryText, t, whenText } from "@wx/common/text.ts";
import type { Revision } from "@wx/project/store.ts";
import { ask, toast } from "../ui/dialog.tsx";
import type { Workspace } from "./controller.ts";
import { Sheet } from "./sheet.tsx";

export function History({ work, onClose }: { work: Workspace; onClose: () => void }) {
  const [tab, setTab] = useState<"ops" | "versions">("ops"), [, setTurn] = useState(0);
  const { store } = work.app, id = work.id, all = store.history(id), marks = store.marks(id), now = work.session!.rev?.id;
  const revs = new Map(all.map((r) => [r.id, r]));
  const marked = (rev: string) => marks.some((m) => m.revId === rev);
  const versions = marks.filter((m) => revs.has(m.revId)).map((m) => ({ rev: revs.get(m.revId)!, text: markText(m, revs.get(m.revId)!), time: m.createdAt }));
  const rows = tab === "ops" ? all.map((r) => ({ rev: r, text: summaryText(r), time: r.createdAt })) : versions;

  const write = (change: () => void, done: string) => {
    try { change(); toast(done); } catch (e) { console.error(e); toast(t("error.save")); }
    setTurn((n) => n + 1);
  };
  /** 存为版本；已经是版本时改名 */
  const save = async (rev: Revision) => {
    const old = marks.find((m) => m.revId === rev.id);
    const name = await ask(t("version.name"), "", old ? markText(old, rev) : summaryText(rev));
    if (name === null || work.closed) return;
    write(() => store.saveMark(id, rev.id, name), t("version.saved", { name: name || summaryText(rev) }));
  };
  const checkout = async (rev: Revision) => {
    const s = work.session!;
    onClose();
    if (s.rev?.id === rev.id) return;
    const ok = await s.checkout(rev.id);
    if (!work.closed) toast(t(ok && !s.error ? "work.switched" : s.error || "error.save", { n: rev.seq }));
  };

  return (
    <Sheet title={t("tool.history")} sub={work.name} onClose={onClose}>
      <div class="scroll"><div class="page">
        <div class="segment">{(["ops", "versions"] as const).map((k) => <button key={k} class={`seg ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{t(`history.tab_${k}`)}</button>)}</div>
        <button class="btn second block save-version" onClick={() => now && void save(revs.get(now)!)}>{t(now && marked(now) ? "common.rename" : "version.save")}</button>
        {!rows.length ? <div class="empty">{t("version.empty")}</div> : (
          <div class="cells">
            {rows.map(({ rev, text, time }) => (
              <div class="cell" key={rev.id}>
                <button class="pick grow" onClick={() => void checkout(rev)}><div>{text}</div><div class="dim">{t("projects.version", { n: rev.seq })} · {whenText(time)}</div></button>
                {rev.id === now && <span class="icon i-check accent" />}
                {tab === "ops"
                  ? <button class="cell-tap" aria-label={t("version.save")} onClick={() => void save(rev)}><span class={`icon ${marked(rev.id) ? "i-starred accent" : "i-star dim"}`} /></button>
                  : (
                    <>
                      <button class="cell-tap" aria-label={t("common.rename")} onClick={() => void save(rev)}><span class="icon i-edit dim" /></button>
                      <button class="cell-tap" aria-label={t("common.delete")} onClick={() => write(() => store.removeMark(id, rev.id), t("version.removed"))}><span class="icon i-trash dim" /></button>
                    </>
                  )}
              </div>
            ))}
          </div>
        )}
      </div></div>
    </Sheet>
  );
}
