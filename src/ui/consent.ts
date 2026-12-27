// 用 AI 前说明数据去向，同意后记在本机
import { t } from "@wx/common/text.ts";
import type { App } from "../context.ts";
import { confirm } from "./dialog.tsx";

/** 发送的内容或用途有变化时加 1，重新征求同意 */
const VERSION = "1";
const path = (app: App) => `${app.root}/consent`;
export const aiAllowed = (app: App): boolean => app.files.exists(path(app)) && app.files.readText(path(app)) === VERSION;
/** 已同意时直接返回 true */
export async function askConsent(app: App): Promise<boolean> {
  if (aiAllowed(app)) return true;
  const yes = await confirm(t("chat.consent_title"), t("chat.consent_mini"), t("chat.consent_agree"));
  if (yes) try { app.files.write(path(app), VERSION); } catch (e) { console.warn(e); return false; }
  return yes;
}
export const revokeConsent = (app: App): void => { if (app.files.exists(path(app))) app.files.remove(path(app)); };
