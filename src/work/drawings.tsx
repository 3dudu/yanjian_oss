import { useEffect, useRef, useState } from "preact/hooks";
import type { DrawingPayload } from "@millimake/protocol";
import { t } from "@wx/common/text.ts";
import { drawBlueprint, svgSize } from "@wx/work/blueprint.ts";
import { available, saveImage } from "../platform/xhs.ts";
import { dataUrl } from "../ui/data-url.ts";
import { toast } from "../ui/dialog.tsx";
import type { Workspace } from "./controller.ts";
import { Sheet } from "./sheet.tsx";

const KINDS = ["blueprint", "shaded", "section", "wire", "scale"] as const;
const VIEWS = ["quad", "iso", "front", "back", "left", "right", "top"] as const;
const SHOWN_PX = 1200, SAVED_PX = 2400;
type Kind = (typeof KINDS)[number];
interface Picture { key: string; src: string; /** 三视图是矢量图，保存时再画成 PNG */ svg: string }

export function drawingPayload(work: Workspace, kind: Kind, view: string, size: number): DrawingPayload {
  const names = { front: "view.front", right: "view.right", top: "view.top", iso: "view.iso", part: "drawing.part", size: "drawing.size", volume: "drawing.volume", mesh: "drawing.mesh", ok: "drawing.ok" };
  return { kind, view: kind === "blueprint" ? "quad" : view, size, title: work.name, mark: t("app.name"), labels: Object.fromEntries(Object.entries(names).map(([k, v]) => [k, t(v)])) } as DrawingPayload;
}

export function rasterize(svg: string): string {
  const { width, height } = svgSize(svg), canvas = document.createElement("canvas"), k = SAVED_PX / width;
  canvas.width = SAVED_PX;
  canvas.height = Math.round(height * k);
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.scale(k, k);
  drawBlueprint(pen, svg);
  return canvas.toDataURL("image/png");
}

const HOME = { s: 1, x: 0, y: 0 };
/** 双指缩放、拖动，双击在原大和 2.5 倍之间切换 */
function Zoom({ src }: { src: string }) {
  const [at, setAt] = useState(HOME);
  const points = useRef(new Map<number, { x: number; y: number }>()), tapped = useRef(0), moved = useRef(false);
  useEffect(() => setAt(HOME), [src]);
  const middle = () => {
    const p = [...points.current.values()];
    const x = p.reduce((n, q) => n + q.x, 0) / p.length, y = p.reduce((n, q) => n + q.y, 0) / p.length;
    return { x, y, spread: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  };
  const move = (e: PointerEvent) => {
    if (!points.current.has(e.pointerId)) return;
    const was = middle();
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = middle(), box = e.currentTarget as HTMLElement;
    if (Math.hypot(now.x - was.x, now.y - was.y) > 2) moved.current = true;
    setAt((v) => {
      const s = Math.max(1, Math.min(8, was.spread ? v.s * now.spread / was.spread : v.s));
      const mx = box.clientWidth * (s - 1) / 2, my = box.clientHeight * (s - 1) / 2;
      const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
      return { s, x: clamp(v.x + now.x - was.x, mx), y: clamp(v.y + now.y - was.y, my) };
    });
  };
  const up = (e: PointerEvent) => {
    points.current.delete(e.pointerId);
    if (points.current.size || moved.current || e.type !== "pointerup") return;
    const again = e.timeStamp - tapped.current < 350;
    tapped.current = again ? 0 : e.timeStamp;
    if (again) setAt((v) => (v.s > 1 ? HOME : { s: 2.5, x: 0, y: 0 }));
  };
  return (
    <div class="zoom" onPointerDown={(e) => { if (!points.current.size) moved.current = false; points.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); e.currentTarget.setPointerCapture?.(e.pointerId); }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <img alt="" draggable={false} src={src} style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${at.s})` }} />
    </div>
  );
}

export function Drawings({ work, onClose, onShare }: { work: Workspace; onClose: () => void; onShare: (dataUrl: string) => void }) {
  const [kind, setKind] = useState<Kind>("blueprint"), [view, setView] = useState<string>("quad");
  const [drawn, setPicture] = useState<Picture | null>(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  /** 只认当前种类和视角的图：刚切换时旧图不能再显示和保存 */
  const key = kind === "blueprint" ? kind : `${kind}-${view}`, picture = drawn?.key === key ? drawn : null;
  useEffect(() => {
    let live = true; // 连续切换时只显示最后一次
    setPicture(null);
    setFailed(false);
    work.engine.drawing(drawingPayload(work, kind, view, SHOWN_PX)).then((bytes) => {
      if (!live) return;
      if (kind !== "blueprint") return setPicture({ key, src: dataUrl(bytes), svg: "" });
      const svg = new TextDecoder().decode(bytes);
      setPicture({ key, src: dataUrl(bytes, "image/svg+xml"), svg });
    }).catch((e) => { console.error(e); if (live) setFailed(true); });
    return () => { live = false; };
  }, [kind, view]);

  const png = async (act: (url: string) => void | Promise<void>) => {
    if (!picture || busy) return;
    setBusy(true);
    try { await act(picture.svg ? rasterize(picture.svg) : dataUrl(await work.engine.drawing(drawingPayload(work, kind, view, SAVED_PX)))); }
    catch (e: any) {
      if (!/cancel/i.test(e?.errMsg ?? "")) { console.error(e); toast(t(available() ? "share.failed" : "share.unavailable")); }
    } finally { setBusy(false); }
  };
  const chips = <T extends string>(ids: readonly T[], on: T, pick: (id: T) => void, prefix: string) => (
    <div class="chip-line"><div class="chip-row">{ids.map((id) => <button key={id} class={`chip ${on === id ? "on" : ""}`} onClick={() => pick(id)}>{t(`${prefix}.${id}`)}</button>)}</div></div>
  );

  return (
    <Sheet title={t("drawing.title")} sub={work.name} onClose={onClose}>
      {chips(KINDS, kind, setKind, "drawing")}
      {kind !== "blueprint" && chips(VIEWS, view as (typeof VIEWS)[number], setView, "view")}
      <div class="paper">
        {picture ? <Zoom src={picture.src} /> : <div class={`paper-note ${failed ? "bad" : ""}`}>{failed ? t("drawing.failed") : <div class="spin" />}</div>}
      </div>
      <div class="foot">
        <button class="btn second" disabled={!picture || busy} onClick={() => void png(onShare)}>{t("share.post")}</button>
        <button class="btn main" disabled={!picture || busy} onClick={() => void png(async (url) => { await saveImage(url); toast(t("share.saved")); })}>{t("share.save")}</button>
      </div>
    </Sheet>
  );
}
