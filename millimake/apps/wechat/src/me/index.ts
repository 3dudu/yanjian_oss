import { aiAllowed, askConsent, revokeConsent } from "../common/consent.ts";
import { openSettings, openStore, toast } from "../common/places.ts";
import { t } from "../common/text.ts";
import { logout } from "../project/ai-client.ts";
declare const wx: any, Page: any;

const version = (): string => { try { return wx.getAccountInfoSync().miniProgram.version || t("me.version_dev"); } catch { return ""; } };
Page({
  data: {
    realtime: true, ai: false, trash: "", version: version(),
    t: { help: t("help.title"), helpHint: t("help.hint"), realtime: t("me.realtime"), realtimeHint: t("me.realtime_hint"), ai: t("me.ai"), aiHint: t("me.ai_hint"), privacy: t("me.privacy_policy"), trash: t("me.trash"), licenses: t("me.licenses"), version: t("me.version") },
  },
  onShow() {
    let n = 0;
    try { n = openStore().listTrash().length; } catch (e) { console.error(e); }
    this.setData({ realtime: openSettings().data.realtime, ai: aiAllowed(), trash: n ? String(n) : t("me.trash_keep") });
  },
  toggleRealtime(e: any) {
    this.setData({ realtime: e.detail.value });
    try { openSettings().update((d) => { d.realtime = e.detail.value; }); } catch (err) { console.error(err); toast(t("error.save")); this.setData({ realtime: !e.detail.value }); }
  },
  /** 打开时要先看过说明并同意 */
  async toggleAi(e: any) {
    this.setData({ ai: e.detail.value });
    if (e.detail.value) await askConsent(); else { revokeConsent(); logout(); }
    this.setData({ ai: aiAllowed() });
  },
  /** 微信自带的隐私保护指引页，内容在公众平台后台填写 */
  privacy() { if (wx.openPrivacyContract) wx.openPrivacyContract({ fail: (e: any) => { console.warn(e); toast(t("me.privacy_missing")); } }); else toast(t("me.privacy_missing")); },
  go(e: any) { wx.navigateTo({ url: e.currentTarget.dataset.url, fail: (err: any) => { console.error(err); toast(t("work.download_failed")); } }); },
});
