import { newId } from "../project/store.ts";
import { t } from "./text.ts";
declare const wx: any;

const KEY = "aiConsent", DEVICE = "device";
/** 发送的内容或用途有变化时加 1，重新征求同意 */
const VERSION = 3;
export const aiAllowed = (): boolean => { try { return wx.getStorageSync(KEY) === VERSION; } catch { return false; } };
/** 首次使用前说明数据去向。已同意时直接返回 true */
export async function askConsent(): Promise<boolean> {
  if (aiAllowed()) return true;
  const r = await wx.showModal({ title: t("chat.consent_title"), content: t("chat.consent_mini"), confirmText: t("chat.consent_agree"), cancelText: t("common.cancel") });
  if (r.confirm) wx.setStorageSync(KEY, VERSION);
  return r.confirm;
}
export const revokeConsent = (): void => wx.removeStorageSync(KEY);

/** 随机的安装编号。后端没有启用微信登录时，用它计算每天的次数 */
export function deviceId(): string {
  let id = wx.getStorageSync(DEVICE);
  if (!id) wx.setStorageSync(DEVICE, (id = newId()));
  return id;
}
