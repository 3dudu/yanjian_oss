import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { useApp } from "../context.ts";
import { nav } from "../ui/nav.tsx";
import { Workspace, type Tab, type WorkRoute } from "./controller.ts";
import { Params } from "./params.tsx";
import { Chat } from "./chat.tsx";
import { Code } from "./code.tsx";
import { Ops } from "./ops.tsx";
import { ViewTools, type Page } from "./view.tsx";
import { Drawings } from "./drawings.tsx";
import { History } from "./history.tsx";
import { Inspect } from "./inspect.tsx";
import { ShareSheet } from "./share.tsx";

/** 面板收起时占标题栏以下空间的比例 */
const PANEL_RATIO = 0.42;
const TABS: Tab[] = ["params", "ops", "code", "chat"];

/** 面板：收起高度随屏幕，拖动把手跟手，松手决定展开还是收起 */
function usePanel(body: { current: HTMLDivElement | null }) {
  const [high, setHigh] = useState(0), [open, setOpen] = useState(false), [drag, setDrag] = useState<number | null>(null);
  const from = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  useEffect(() => {
    const el = body.current!, measure = () => { if (el.clientHeight) setHigh(el.clientHeight); };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const low = Math.round(high * PANEL_RATIO), rest = open ? high : low;
  const handle = {
    onPointerDown: (e: PointerEvent) => { from.current = { y: e.clientY, h: rest, moved: false }; (e.currentTarget as Element).setPointerCapture?.(e.pointerId); },
    onPointerMove: (e: PointerEvent) => {
      const s = from.current;
      if (!s) return;
      if (Math.abs(e.clientY - s.y) > 6) s.moved = true;
      if (s.moved) setDrag(Math.max(low, Math.min(high, s.h + s.y - e.clientY)));
    },
    onPointerUp: (e: PointerEvent) => {
      const s = from.current;
      from.current = null;
      setDrag(null);
      if (!s) return;
      const up = s.y - e.clientY;
      setOpen(!s.moved ? !open : up > 40 ? true : up < -40 ? false : open);
    },
  };
  return { height: drag ?? rest, low, open, setOpen, handle };
}

export function Work({ route, active }: { route: WorkRoute; active: boolean }) {
  const app = useApp();
  const [work] = useState(() => new Workspace(app, route));
  const [, setTurn] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null), body = useRef<HTMLDivElement>(null);
  const panel = usePanel(body);

  useEffect(() => {
    work.onChange = () => setTurn((n) => n + 1);
    void work.start(canvas.current!);
    return () => work.close();
  }, []);
  useEffect(() => { work.stage?.set({ panel: panel.low }); }, [panel.low, work.stage]);

  const [page, setPage] = useState<Page | "">("");
  /** 打开分享面板；src 是图纸页带来的图 */
  const [share, setShare] = useState<{ src?: string } | null>(null);
  const v = work.view;
  /** 生成出模型之前只有对话，面板占满 */
  const full = !work.session && work.tab === "chat";
  /** 依次收起面板、正在试的一步，最后才离开 */
  const back = () => (panel.open ? panel.setOpen(false) : work.editor?.ops.op ? work.editor.cancel() : nav.pop());

  return (
    <>
      <div class="nav">
        <button class="title-back" aria-label={t("common.back")} onClick={back}><span class="icon i-back" /></button>
        <div class={`nav-title ${work.session ? "with-right" : ""}`}><div class="nav-name">{work.name}</div>{v.subtitle && <div class="nav-sub">{v.subtitle}</div>}</div>
        {work.session && <button class="title-right" aria-label={t("share.title")} onClick={() => { if (v.ready) setShare({}); }}><span class="icon i-export" /></button>}
      </div>
      <div class="work" ref={body}>
        <div class="stage">
          {work.flat
            ? <div class="still">{work.still && <img alt="" src={work.still} />}<span>{t("work.still")}</span></div>
            : <><canvas id="gl" ref={canvas} /><svg class="overlay" /></>}
          {v.busy && <div class="busy">{v.busy}</div>}
          {work.session && (
            <>
              <div class="float actions">
                <button class={`action ${v.canUndo ? "" : "off"}`} aria-label={t("common.undo")} onClick={() => void work.undo()}><span class="icon i-undo" /></button>
              </div>
              <ViewTools stage={work.flat ? null : work.stage} bottom={panel.low} onOpen={(p) => { if (v.ready) setPage(p); }} />
              <div class="corner" style={{ bottom: `${panel.low + 12}px` }}>{v.size && <div class="float size-pill">{v.size}</div>}</div>
            </>
          )}
          {v.failed && <div class="banner"><span class="grow bad">{v.message}</span><button class="retry" onClick={() => work.retry()}>{t("common.retry")}</button></div>}
        </div>
        <div class="panel" style={{ height: full ? "100%" : `${panel.height}px` }}>
          {!full && <div class="handle-area" role="button" aria-label={t(panel.open ? "work.collapse" : "work.expand")} {...panel.handle}><div class="handle" /></div>}
          {work.session && !work.editor?.ops.op && <div class="segment tabs" role="tablist">{TABS.map((id) => <button key={id} role="tab" aria-selected={work.tab === id} class={`seg ${work.tab === id ? "on" : ""}`} onClick={() => work.pickTab(id)}>{t(`work.tab_${id}`)}</button>)}</div>}
          {panel.open && v.size && <div class="size-open">{v.size}</div>}
          {v.message && !v.failed && work.tab !== "chat" && <div class="error">{v.message}</div>}
          {work.tab === "params" && <Params work={work} />}
          {work.tab === "ops" && <Ops work={work} />}
          {work.tab === "code" && <Code work={work} onFocus={() => panel.setOpen(true)} />}
          {work.tab === "chat" && <Chat work={work} onFocus={() => panel.setOpen(true)} />}
        </div>
      </div>
      {page === "drawings" && <Drawings work={work} onClose={() => setPage("")} onShare={(src) => { setPage(""); setShare({ src }); }} />}
      {page === "inspect" && <Inspect work={work} onClose={() => setPage("")} />}
      {page === "history" && <History work={work} onClose={() => setPage("")} />}
      {share && <ShareSheet workspace={work} preset={share.src} onClose={() => setShare(null)} />}
    </>
  );
}
