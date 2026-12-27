import { openSettings, toast } from "../common/places.ts";
import { num, t, whenText } from "../common/text.ts";
import { compText, type Settings, type SettingsData } from "../project/settings.ts";
declare const wx: any, Page: any;

let settings: Settings;
Page({
  data: {
    name: "", volume: "", nozzle: "", compensate: false, hint: "", materials: [] as object[],
    t: { edit: t("printer.edit"), volume: t("printer.volume"), nozzle: t("printer.nozzle"), materials: t("printer.materials"), compensate: t("printer.compensate"), compensateHint: t("printer.compensate_hint"), active: t("printer.active") },
  },
  onShow() { settings = openSettings(); this.refresh(); },
  refresh() {
    const p = settings.data.printer;
    this.setData({
      name: p.name || t("printer.default_name"), volume: `${p.size.map(num).join(" × ")} mm`, nozzle: `${num(p.nozzle)} mm`,
      compensate: settings.compensates, hint: t(settings.compensates ? "printer.hint" : "printer.hint_off"),
      materials: p.materials.map((m) => ({ name: m.name, on: m.name === p.active, value: `${compText(m.holeComp)} mm`, note: m.calibratedAt ? t("printer.calibrated", { date: whenText(m.calibratedAt) }) : t("printer.typical") })),
    });
  },
  change(f: (d: SettingsData) => void) {
    try { settings.update(f); } catch (e) { console.error(e); toast(t("error.save")); }
    this.refresh();
  },
  toggle(e: any) { this.setData({ compensate: e.detail.value }); this.change((d: SettingsData) => { d.compensate = e.detail.value; }); },
  pick(e: any) { this.change((d: SettingsData) => { d.printer.active = e.currentTarget.dataset.name; }); },
  edit() { wx.navigateTo({ url: "/printeredit/index" }); },
  calibrate(e: any) { wx.navigateTo({ url: `/calibrate/index?name=${encodeURIComponent(e.currentTarget.dataset.name)}` }); },
});
