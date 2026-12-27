// 检查页显示的内容。同微信版 work/pages.ts 的 reportView（原文件引用了 wx）
import type { PartReport, Report } from "@millimake/protocol";
import { num, t } from "@wx/common/text.ts";

export interface Row { k: string; v: string; wide?: boolean }
function partRows(p: PartReport): Row[] {
  const axes = ["X", "Y", "Z"].filter((_, i) => p.symmetry[i]).join(" / "), r = (key: string, v: string, wide = false): Row => ({ k: t(`inspect.${key}`), v, wide });
  return [
    r("size", t("size.whd", { w: p.size[0].toFixed(1), d: p.size[1].toFixed(1), h: p.size[2].toFixed(1) }), true), r("volume", `${num(p.volume / 1000)} cm³`), r("area", `${(p.area / 100).toFixed(1)} cm²`),
    r("closed", t(p.watertight ? "inspect.yes" : "inspect.no")), r("wall", p.minWall === null ? "—" : `${num(p.minWall)} mm`), r("genus", String(p.genus)), r("planes", String(p.planes)), r("symmetry", axes || t("inspect.none")),
    ...p.bores.map((b): Row => ({ k: t(b.kind === "bore" ? "inspect.bore" : "inspect.boss") + (b.count > 1 ? ` × ${b.count}` : ""), v: t("inspect.bore_value", { d: num(b.diameter), h: num(b.depth) }) })),
    r("mesh", t("inspect.mesh_value", { v: p.vertices, f: p.triangles }), true),
  ];
}
export const reportView = (r: Report) => ({
  clean: !r.findings.length, findings: r.findings.map((f) => ({ ok: f.severity === "info", text: `${f.part}: ${f.message}` })),
  contacts: r.contacts.map((c): Row => ({ k: `${c.a} – ${c.b}`, v: c.kind === "Intersecting" ? t("inspect.overlap") : c.kind === "FlushContact" ? t("inspect.touch") : t("inspect.near", { n: num(c.distance) }) })),
  parts: r.parts.map((p) => ({ name: p.name, rows: partRows(p) })),
});
