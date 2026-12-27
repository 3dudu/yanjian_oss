// 测量、剖切、显示。规则照微信版 work/view-panel.ts
import type { CutAngles, StandardView } from "@millimake/protocol";
import { useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import type { Stage, Look } from "./stage.ts";

const VIEWS: StandardView[] = ["iso", "front", "back", "left", "right", "top", "bottom"];
const STYLES = ["solid", "mesh", "wire", "xray"] as const;
/** 默认视角能看到正面、左侧和顶面，切掉这几侧时切面朝向用户 */
const PRESETS = [["front", 0, 0], ["side", 270, 0], ["top", 0, 90]] as const;

export type Page = "drawings" | "inspect" | "history";
const PAGES: Page[] = ["drawings", "inspect", "history"];

/** 画不了 3D 时 stage 为空，只留下打开整页的按钮 */
export function ViewTools({ stage, bottom, onOpen }: { stage: Stage | null; bottom: number; onOpen: (page: Page) => void }) {
  const [, setTurn] = useState(0), [menu, setMenu] = useState(false);
  const pages = PAGES.map((id) => <button key={id} class="tool" onClick={() => { setMenu(false); onOpen(id); }}><span class={`icon i-${id}`} />{t(`tool.${id}`)}</button>);
  if (!stage) return <div class="float tools">{pages}</div>;
  const look = stage.state;
  const set = (o: Partial<Look>) => { stage.set(o); setTurn((n) => n + 1); };
  const toggle = (tool: "measure" | "section") => { setMenu(false); set({ tool: look.tool === tool ? "none" : tool }); };
  const cut = (c: CutAngles) => set({ cut: c });
  const preset = PRESETS.find((p) => p[1] === look.cut.azimuth && p[2] === look.cut.tilt)?.[0] ?? "";
  /** 保留另一半，切面不动 */
  const flip = () => set({ section: 1 - look.section, cut: { azimuth: (look.cut.azimuth + 180) % 360, tilt: -look.cut.tilt } });

  const button = (id: string, on: boolean, tap: () => void) => (
    <button class={`tool ${on ? "on" : ""}`} aria-pressed={on} onClick={tap}><span class={`icon i-${id}`} />{t(`tool.${id}`)}</button>
  );
  const angle = (key: "azimuth" | "tilt", min: number, max: number) => (
    <div class="cut-line">
      <span class="cut-name">{t(`section.${key}`)}</span>
      <input class="grow" type="range" aria-label={t(`section.${key}`)} min={min} max={max} value={look.cut[key]} onInput={(e) => cut({ ...look.cut, [key]: Number(e.currentTarget.value) })} />
      <span class="cut-value">{look.cut[key]}°</span>
    </div>
  );

  return (
    <>
      <div class="float tools">
        {button("measure", look.tool === "measure", () => toggle("measure"))}
        {button("section", look.tool === "section", () => toggle("section"))}
        {button("display", menu || look.style !== "solid", () => setMenu(!menu))}
        {pages}
      </div>
      {menu && (
        <div class="float menu" role="menu">
          {STYLES.map((id) => (
            <button key={id} class="menu-row" role="menuitemradio" aria-checked={look.style === id} onClick={() => { setMenu(false); set({ style: id }); }}>
              <span class="grow">{t(`style.${id}`)}</span>{look.style === id && <span class="icon small i-check accent" />}
            </button>
          ))}
          <div class="menu-line" />
          <div class="menu-views">{VIEWS.map((id) => <button key={id} class="menu-view" onClick={() => { setMenu(false); stage.look(id); }}>{t(`view.${id}`)}</button>)}</div>
        </div>
      )}
      {look.tool === "section" && (
        <div class="float cut" style={{ bottom: `${bottom + 44}px` }}>
          <div class="cut-line">
            <input class="grow" type="range" aria-label={t("tool.section_position")} min={1} max={99} value={Math.round(look.section * 100)} onInput={(e) => set({ section: Number(e.currentTarget.value) / 100 })} />
            <button class="cut-tap" aria-label={t("section.flip")} onClick={flip}><span class="icon small i-flip" /></button>
            <button class={`cut-tap ${look.cutOpen ? "accent" : ""}`} aria-label={t("section.angle")} aria-expanded={look.cutOpen} onClick={() => set({ cutOpen: !look.cutOpen })}><span class="icon small i-angle" /></button>
          </div>
          {look.cutOpen && (
            <>
              <div class="cut-presets">
                {PRESETS.map(([id, azimuth, tilt]) => <button key={id} class={`cut-preset ${preset === id ? "accent" : ""}`} onClick={() => cut({ azimuth, tilt })}>{t(`section.${id}`)}</button>)}
                <button class="cut-preset" onClick={() => cut(stage.facing())}>{t("section.face")}</button>
              </div>
              {angle("azimuth", 0, 359)}
              {angle("tilt", -90, 90)}
            </>
          )}
        </div>
      )}
    </>
  );
}
