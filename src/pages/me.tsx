import { useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { useApp } from "../context.ts";
import { aiAllowed, askConsent, revokeConsent } from "../ui/consent.ts";
import { toast } from "../ui/dialog.tsx";
import { nav, TitleBar, type Route } from "../ui/nav.tsx";
import { Switch } from "../ui/switch.tsx";

declare const APP_VERSION: string; // 构建时填入

export function Me(_: { active: boolean }) {
  const app = useApp(), { settings, store } = app;
  const [, setTurn] = useState(0), redraw = () => setTurn((n) => n + 1);
  const trashed = store.listTrash().length;
  const realtime = (on: boolean) => {
    try { settings.update((d) => { d.realtime = on; }); } catch (e) { console.error(e); toast(t("error.save")); }
    redraw();
  };
  /** 打开时要先看过说明并同意 */
  const ai = async (on: boolean) => {
    if (on) await askConsent(app);
    else try { revokeConsent(app); } catch (e) { console.error(e); toast(t("error.save")); }
    redraw();
  };
  const link = (route: Route, title: string, value = "", note = "") => (
    <button class="item" onClick={() => nav.push(route)}>
      <span class="item-main">{title}{note && <span class="item-note block">{note}</span>}</span>
      {value && <span class="item-value">{value}</span>}<span class="arrow" />
    </button>
  );
  const toggle = (title: string, note: string, on: boolean, change: (on: boolean) => void) => (
    <div class="item"><div class="item-main">{title}<div class="item-note">{note}</div></div><Switch checked={on} label={title} onChange={change} /></div>
  );
  return (
    <>
      <TitleBar title={t("tab.me")} back={false} />
      <div class="scroll"><div class="page">
        <div class="group top">{link({ name: "help" }, t("help.title"), "", t("help.hint"))}</div>
        <div class="group gap">
          {toggle(t("me.realtime"), t("me.realtime_hint"), settings.data.realtime, realtime)}
          {toggle(t("me.ai"), t("me.ai_hint"), aiAllowed(app), (on) => void ai(on))}
        </div>
        <div class="group gap">{link({ name: "trash" }, t("me.trash"), trashed ? String(trashed) : t("me.trash_keep"))}</div>
        <div class="group gap">
          {link({ name: "privacy" }, t("me.privacy_policy"))}
          {link({ name: "licenses" }, t("me.licenses"))}
          <div class="item"><div class="item-main">{t("me.version")}</div><div class="item-value">{APP_VERSION}</div></div>
        </div>
      </div></div>
    </>
  );
}
