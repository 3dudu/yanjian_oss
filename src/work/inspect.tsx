import { useEffect, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { errorKey } from "@wx/project/session.ts";
import { toast } from "../ui/dialog.tsx";
import type { Workspace } from "./controller.ts";
import { reportView } from "./report.ts";
import { Sheet } from "./sheet.tsx";

export function Inspect({ work, onClose }: { work: Workspace; onClose: () => void }) {
  const [report, setReport] = useState<ReturnType<typeof reportView> | null>(null);
  useEffect(() => {
    let live = true;
    work.engine.report().then((r) => { if (live) setReport(reportView(r)); }, (e) => {
      console.error(e);
      if (live) { onClose(); toast(t(errorKey(e))); }
    });
    return () => { live = false; };
  }, []);

  return (
    <Sheet title={t("inspect.title")} sub={work.name} onClose={onClose}>
      <div class="scroll">
        {!report ? <div class="waiting"><div class="spin" /></div> : (
          <div class="page">
            <div class="label">{t("inspect.quality")}</div>
            <div class="cells">
              {report.clean && <div class="cell"><span class="icon i-inspect good-icon" /><span class="grow">{t("inspect.clean")}</span></div>}
              {report.findings.map((f) => <div class="cell"><span class={`icon ${f.ok ? "i-inspect good-icon" : "i-warn bad"}`} /><span class="grow">{f.text}</span></div>)}
            </div>
            {report.contacts.length > 0 && (
              <>
                <div class="label">{t("inspect.contacts")}</div>
                <div class="cells">{report.contacts.map((c) => <div class="cell"><span class="grow">{c.k}</span><span class="dim">{c.v}</span></div>)}</div>
              </>
            )}
            {report.parts.map((p) => (
              <div class="part-report" key={p.name}>
                <div class="label">{p.name}</div>
                <div class="cells">{p.rows.map((r) => <div class={`cell ${r.wide ? "wide" : ""}`}><span class="grow">{r.k}</span><span class="dim">{r.v}</span></div>)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
