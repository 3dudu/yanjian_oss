import { wxFiles } from "../project/files.ts";
import { Settings } from "../project/settings.ts";
import { ProjectStore } from "../project/store.ts";
import { t } from "./text.ts";
declare const wx: any;

export const openStore = (): ProjectStore => new ProjectStore(`${wx.env.USER_DATA_PATH}/projects`, wxFiles());
/** 每个页面各有一份代码，内存不共享：每次用前重新读取 */
export const openSettings = (): Settings => new Settings({ get: () => wx.getStorageSync("settings"), set: (v) => wx.setStorageSync("settings", v) });
/** 供发送用的临时文件，每次发送前清空 */
export const exportDir = (): string => `${wx.env.USER_DATA_PATH}/export`;
export const toast = (title: string): void => { wx.showToast({ title, icon: "none", duration: 2500 }); };

/** 电脑上的微信不能把文件发到聊天，改为保存 */
export const onDesktop: boolean = ["windows", "mac", "ohos_pc"].includes(wx.getDeviceInfo().platform);
/** 必须由点击直接调用，中间不能有异步步骤 */
export function sendFile(filePath: string, sent: () => void = () => {}): void {
  const fileName = filePath.split("/").pop()!;
  const done = { success: () => { sent(); toast(t(onDesktop ? "export.done" : "share.sent", { file: fileName })); }, fail: (e: any) => { if (!/cancel/i.test(e?.errMsg ?? "")) { console.error(e); toast(t("share.failed")); } } };
  if (onDesktop && wx.saveFileToDisk) wx.saveFileToDisk({ filePath, ...done });
  else if (!onDesktop && wx.shareFileMessage) wx.shareFileMessage({ filePath, fileName, ...done });
  else toast(t("share.phone_only"));
}

/** 弹出输入框；取消时返回 null */
export async function ask(title: string, content: string, placeholder = ""): Promise<string | null> {
  const r = await wx.showModal({ title, content, editable: true, placeholderText: placeholder, confirmText: t("common.save"), cancelText: t("common.cancel") });
  return r.confirm ? String(r.content ?? "").trim() : null;
}
/** 从底部弹出菜单；取消时返回 -1 */
export const choose = (itemList: string[]): Promise<number> => wx.showActionSheet({ itemList }).then((r: any) => r.tapIndex, () => -1);
