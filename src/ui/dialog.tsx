// 提示框、输入框、底部菜单、轻提示。小工具里没有系统弹窗
import { useEffect, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";

type Dialog =
  | { kind: "ask"; title: string; content: string; initial: string; done: (v: string | null) => void }
  | { kind: "confirm"; title: string; content: string; ok: string; cancel: boolean; done: (v: boolean) => void }
  | { kind: "choose"; items: string[]; done: (v: number) => void };

let queue: Dialog[] = [], note = "", timer: ReturnType<typeof setTimeout>;
let redraw = () => {};
function open<T>(make: (done: (v: T) => void) => Dialog): Promise<T> {
  return new Promise((resolve) => {
    const d = make((v) => { queue = queue.filter((x) => x !== d); redraw(); resolve(v); });
    queue = [...queue, d];
    redraw();
  });
}
/** 取消时返回 null */
export const ask = (title: string, content: string, initial = "") => open<string | null>((done) => ({ kind: "ask", title, content, initial, done }));
export const confirm = (title: string, content: string, ok = t("common.save"), cancel = true) => open<boolean>((done) => ({ kind: "confirm", title, content, ok, cancel, done }));
/** 取消时返回 -1 */
export const choose = (items: string[]) => open<number>((done) => ({ kind: "choose", items, done }));
export function toast(text: string): void {
  clearTimeout(timer);
  note = text;
  timer = setTimeout(() => { note = ""; redraw(); }, 2500);
  redraw();
}

function Ask({ d }: { d: Extract<Dialog, { kind: "ask" }> }) {
  const [value, set] = useState(d.initial);
  return (
    <div class="mask"><div class="dialog" role="dialog">
      <h2>{d.title}</h2>{d.content && <p>{d.content}</p>}
      <input value={value} maxLength={40} aria-label={d.title} onInput={(e) => set(e.currentTarget.value)} />
      <div class="buttons row-gap"><button class="btn second" onClick={() => d.done(null)}>{t("common.cancel")}</button><button class="btn main" onClick={() => d.done(value.trim())}>{t("common.save")}</button></div>
    </div></div>
  );
}

export function Overlays() {
  const [, set] = useState(0);
  useEffect(() => { redraw = () => set((n) => n + 1); redraw(); return () => { redraw = () => {}; }; }, []);
  const d = queue[0];
  return (
    <>
      {d?.kind === "ask" && <Ask d={d} />}
      {d?.kind === "confirm" && (
        <div class="mask"><div class="dialog" role="dialog">
          <h2>{d.title}</h2><p>{d.content}</p>
          <div class="buttons row-gap">{d.cancel && <button class="btn second" onClick={() => d.done(false)}>{t("common.cancel")}</button>}<button class="btn main" onClick={() => d.done(true)}>{d.ok}</button></div>
        </div></div>
      )}
      {d?.kind === "choose" && (
        <div class="mask low" onClick={() => d.done(-1)}><div class="menu-sheet" role="menu">
          {d.items.map((item, i) => <button key={item} role="menuitem" onClick={(e) => { e.stopPropagation(); d.done(i); }}>{item}</button>)}
          <button class="dim" onClick={() => d.done(-1)}>{t("common.cancel")}</button>
        </div></div>
      )}
      {note && <div class="toast" role="status">{note}</div>}
    </>
  );
}
