// 盖在工作区上的整页
import type { ComponentChildren } from "preact";
import { t } from "@wx/common/text.ts";

export function Sheet({ title, sub, onClose, children }: { title: string; sub: string; onClose: () => void; children: ComponentChildren }) {
  return (
    <div class="sheet-page">
      <div class="nav">
        <button class="title-back" aria-label={t("common.back")} onClick={onClose}><span class="icon i-back" /></button>
        <div class="nav-title"><div class="nav-name">{title}</div><div class="nav-sub">{sub}</div></div>
      </div>
      {children}
    </div>
  );
}
