import { render } from "preact";
import { t } from "@wx/common/text.ts";
import { AppContext, createApp, type App } from "./context.ts";
import { Help } from "./pages/help.tsx";
import { Home } from "./pages/home.tsx";
import { Licenses } from "./pages/licenses.tsx";
import { Me } from "./pages/me.tsx";
import { Privacy } from "./pages/privacy.tsx";
import { Trash } from "./pages/trash.tsx";
import { Work } from "./work/index.tsx";
import { insets } from "./platform/xhs.ts";
import { Overlays, toast } from "./ui/dialog.tsx";
import { nav, useStack, type Route } from "./ui/nav.tsx";

function page(route: Route, active: boolean) {
  if (route.name === "home") return <Home active={active} />;
  if (route.name === "me") return <Me active={active} />;
  if (route.name === "trash") return <Trash />;
  if (route.name === "work") return <Work route={route} active={active} />;
  if (route.name === "help") return <Help id={route.id} />;
  if (route.name === "privacy") return <Privacy />;
  if (route.name === "licenses") return <Licenses />;
  return null;
}

function Root({ app }: { app: App }) {
  const stack = useStack(), top = stack[stack.length - 1].route.name, tabs = top === "home" || top === "me";
  return (
    <AppContext.Provider value={app}>
      {stack.map(({ key, route }, i) => {
        const active = i === stack.length - 1;
        return (
          <div key={key} class={`screen ${active ? "" : "hidden"}`}>
            {page(route, active)}
            {active && tabs && (
              <nav class="tabbar">
                {(["home", "me"] as const).map((name) => (
                  <button key={name} class={top === name ? "on" : ""} aria-current={top === name ? "page" : undefined} onClick={() => { if (top !== name) nav.reset({ name }); }}>{t(name === "home" ? "tab.projects" : "tab.me")}</button>
                ))}
              </nav>
            )}
          </div>
        );
      })}
      <Overlays />
    </AppContext.Provider>
  );
}

async function main() {
  const el = document.getElementById("app")!;
  const measure = () => insets().then(({ top, bottom, capsule }) => {
    const css = document.documentElement.style;
    css.setProperty("--top", `${top}px`);
    css.setProperty("--bottom", `${bottom}px`);
    css.setProperty("--capsule", `${capsule}px`);
    document.documentElement.classList.toggle("in-row", capsule > 0);
  });
  render(<div class="boot"><div class="spin" /></div>, el);
  void measure();
  window.addEventListener("resize", () => void measure());
  const app = await createApp();
  app.files.onError = (e) => { console.error(e); toast(t("error.save")); };
  render(null, el);
  render(<Root app={app} />, el);
}
main().catch((e) => {
  console.error(e);
  render(<div class="boot">{String(e?.message ?? e)}</div>, document.getElementById("app")!);
});
