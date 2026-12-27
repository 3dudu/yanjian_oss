import { openSettings, toast } from "../common/places.ts";
import { num, t } from "../common/text.ts";
import { parsePrinter } from "../project/settings.ts";
declare const wx: any, Page: any;

const FIELDS = ["width", "depth", "height", "nozzle"];
Page({
  data: { name: "", fields: [] as { id: string; label: string; text: string }[], t: { name: t("printer.name"), save: t("common.save") } },
  onLoad() {
    const p = openSettings().data.printer, v = [...p.size, p.nozzle];
    this.setData({ name: p.name || t("printer.default_name"), fields: FIELDS.map((id, i) => ({ id, label: t(`printer.${id}`), text: num(v[i]) })) });
  },
  type(e: any) { this.setData({ [`fields[${e.currentTarget.dataset.i}].text`]: e.detail.value }); },
  save() {
    const v = parsePrinter(this.data.fields.map((f: { text: string }) => f.text));
    if (!v) return toast(t("printer.invalid"));
    try { openSettings().update((d) => { Object.assign(d.printer, v, { name: this.data.name.trim() }); }); } catch (e) { console.error(e); return toast(t("error.save")); }
    wx.navigateBack();
  },
});
