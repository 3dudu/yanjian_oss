import { useEffect, useState } from "preact/hooks";
import { t } from "@wx/common/text.ts";

export type Route =
  | { name: "home" } | { name: "me" } | { name: "trash" } | { name: "licenses" } | { name: "privacy" }
  | { name: "help"; id?: string }
  | { name: "work"; id?: string; sample?: string; chat?: boolean; tryCode?: { name: string; code: string } };
export interface Entry { key: number; route: Route }

let seq = 0, stack: Entry[] = [{ key: 0, route: { name: "home" } }];
let listener = () => {};
const set = (next: Entry[]) => { stack = next; listener(); };
const entry = (route: Route): Entry => ({ key: ++seq, route });

export const nav = {
  push: (route: Route) => set([...stack, entry(route)]),
  pop: () => set(stack.length > 1 ? stack.slice(0, -1) : [entry({ name: "home" })]),
  replace: (route: Route) => set([...stack.slice(0, -1), entry(route)]),
  /** 回到根页面再打开 */
  reset: (route: Route) => set([entry(route)]),
  get depth() { return stack.length; },
};
export function useStack(): Entry[] {
  const [, redraw] = useState(0);
  useEffect(() => { listener = () => redraw((n) => n + 1); listener(); return () => { listener = () => {}; }; }, []);
  return stack;
}

export function TitleBar({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <div class="title-bar">
      {back && <button class="title-back" aria-label={t("common.back")} onClick={nav.pop}><span class="icon i-back" /></button>}
      <span class="title-text">{title}</span>
    </div>
  );
}
