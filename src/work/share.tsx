import { useEffect, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";
import { available, postNote, saveImage } from "../platform/xhs.ts";
import { dataUrl } from "../ui/data-url.ts";
import { toast } from "../ui/dialog.tsx";
import type { Workspace } from "./controller.ts";
import { drawingPayload, rasterize } from "./drawings.tsx";

/** 一篇笔记最多带几张 */
const MAX = 4;
interface Item { id: string; name: string; src: string }

export function ShareSheet({ workspace: work, preset, onClose }: { workspace: Workspace; preset?: string; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>(() => (preset ? [{ id: "preset", name: t("drawing.title"), src: preset }] : []));
  const [picked, setPicked] = useState<string[]>([preset ? "preset" : "current"]), [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const draw = async (kind: "blueprint" | "shaded" | "section") => {
      const bytes = await work.engine.drawing(drawingPayload(work, kind, "quad", kind === "blueprint" ? 1200 : 2400));
      return kind === "blueprint" ? rasterize(new TextDecoder().decode(bytes)) : dataUrl(bytes);
    };
    const makes: [string, string, () => Promise<string>][] = [
      ["shaded", t("drawing.shaded"), () => draw("shaded")],
      ["blueprint", t("drawing.blueprint"), () => draw("blueprint")],
      ["section", t("drawing.section"), () => draw("section")],
    ];
    if (work.stage && !work.flat) makes.unshift(["current", t("share.current"), () => work.stage!.snapshot(1080, 1440)]);
    void (async () => {
      for (const [id, name, make] of makes) { // 一张张画，出一张显示一张
        try {
          const src = await make();
          if (!live) return;
          setItems((now) => [...now, { id, name, src }]);
        } catch (e) { console.warn("picture failed", id, e); }
      }
    })();
    return () => { live = false; };
  }, []);

  const chosen = items.filter((i) => picked.includes(i.id));
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : now.length < MAX ? [...now, id] : now));
  const act = async (send: () => Promise<void>) => {
    const s = work.session!, rev = s.rev?.id;
    setBusy(true);
    try {
      await send();
      if (rev) try { work.app.store.autoMark(work.id, rev, { key: "mark.exported", args: {} }); } catch (e) { console.warn(e); }
    } catch (e: any) {
      if (!/cancel/i.test(e?.errMsg ?? "")) { console.error(e); toast(t("share.failed")); }
    } finally { setBusy(false); }
  };
  const save = () => act(async () => { for (const i of chosen) await saveImage(i.src); toast(t("share.saved")); });
  const post = () => act(() => postNote({ title: work.name, content: work.view.size, images: chosen.map((i) => i.src) }));
  const off = busy || !chosen.length || !available();

  return (
    <div class="mask low">
      <div class="share-sheet" role="dialog" aria-label={t("share.title")}>
        <div class="share-head"><span class="grow">{t("share.title")}</span><button class="dim" onClick={onClose}>{t("common.close")}</button></div>
        <div class="share-items">
          {items.map((i) => (
            <label class={`share-item ${picked.includes(i.id) ? "on" : ""}`} key={i.id}>
              <img alt="" src={i.src} />
              <span><input type="checkbox" checked={picked.includes(i.id)} onChange={() => toggle(i.id)} />{i.name}</span>
            </label>
          ))}
        </div>
        {!available() && <div class="dim share-note">{t("share.unavailable")}</div>}
        <div class="foot">
          <button class="btn second" disabled={off} onClick={() => void post()}>{t("share.post")}</button>
          <button class="btn main" disabled={off} onClick={() => void save()}>{t("share.save")}</button>
        </div>
      </div>
    </div>
  );
}
