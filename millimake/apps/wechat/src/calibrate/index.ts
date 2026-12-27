import { exportDir, onDesktop, openSettings, sendFile, toast } from "../common/places.ts";
import { num, t } from "../common/text.ts";
import { wxFiles } from "../project/files.ts";
import { averageGap, compText, HOLES, toNumber } from "../project/settings.ts";
declare const wx: any, Page: any;
/** 构建时用引擎生成的测试件，base64 */
declare const PIECE_3MF: string;

Page({
  data: {
    material: "", texts: HOLES.map(() => ""), result: "", note: t("calib.fill"), odd: false, file: "",
    holes: HOLES.map((n) => ({ label: t("calib.hole", { n: num(n) }), hint: n.toFixed(2) })),
    t: { step1: t("calib.step1"), step2: t("calib.step2"), result: t("calib.result"), save: t("common.save"), send: t(onDesktop ? "common.save" : "share.send") },
  },
  onLoad(q: { name: string }) {
    this.setData({ material: decodeURIComponent(q.name) });
    // 发送必须由点击直接触发，所以先把文件写好
    try {
      const files = wxFiles(), dir = exportDir(), file = `${dir}/${t("calib.piece")}.3mf`;
      files.mkdir(dir);
      files.write(file, wx.base64ToArrayBuffer(PIECE_3MF));
      this.setData({ file });
    } catch (e) { console.error(e); toast(t("error.save")); }
  },
  send() { sendFile(this.data.file); },
  type(e: any) {
    this.data.texts[e.currentTarget.dataset.i] = e.detail.value;
    const v = this.data.texts.map(toNumber), gap = averageGap(HOLES, v), filled = v.every((n: number | null) => n !== null);
    this.setData({ result: gap === null ? "" : `${compText(gap)} mm`, odd: filled && gap === null, note: t(filled ? "calib.odd" : "calib.fill") });
  },
  save() {
    const gap = averageGap(HOLES, this.data.texts.map(toNumber));
    if (gap === null) return;
    try { openSettings().calibrate(this.data.material, gap); } catch (e) { console.error(e); return toast(t("error.save")); }
    wx.navigateBack({ success: () => toast(t("calib.saved")) });
  },
});
