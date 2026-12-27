// 小红书能力的唯一入口。没有 window.xhs（旧客户端、电脑预览）时返回明确结果，不抛意外错误
export class UnsupportedError extends Error { constructor(what: string) { super(`unsupported: ${what}`); } }

const xhs = (): any => (window as any).xhs;
function api(name: string): (o?: object) => Promise<any> {
  const tool = xhs()?.miniTool;
  if (typeof tool?.[name] !== "function") throw new UnsupportedError(name);
  return (o) => tool[name](o);
}

export const available = (): boolean => !!xhs()?.miniTool;

export async function userDataPath(): Promise<string | null> {
  const now = xhs()?.launchOptions?.miniToolEnv?.userDataPath;
  if (now) return now;
  try { return (await api("getLaunchOptions")())?.miniToolEnv?.userDataPath ?? null; } catch { return null; }
}

export async function saveImage(dataUrl: string): Promise<void> { await api("saveImageToPhotosAlbum")({ filePath: dataUrl }); }

const cut = (s: string, n: number) => [...s].slice(0, n).join("");
export async function postNote(n: { title: string; content: string; images: string[] }): Promise<void> {
  const post = api("postNote"), write = api("writeTempFile"), image_resources: { url: string }[] = [];
  for (const data of n.images) image_resources.push({ url: (await write({ data })).filePath });
  await post({ title: cut(n.title, 20), content: cut(n.content, 1000), pageType: "photo_publish", mediaInfo: { image_resources } });
}

/** 容器里拿不到实测值时的顶部避让（逻辑像素） */
const FALLBACK_TOP = 76;
const visible = (r: any) => !!r && r.width > 0 && r.height > 0;
/** 各页标题栏的高度，和 app.css 一致 */
const BAR = 44;
/**
 * 页面内容要让开宿主按钮和安全区；不在小红书里时全是 0。
 * 拿得到胶囊位置时，标题栏放到胶囊左侧同一行，capsule 是标题栏右边要让出的宽度。
 */
export async function insets(): Promise<{ top: number; bottom: number; capsule: number }> {
  if (!available()) return { top: 0, bottom: 0, capsule: 0 };
  let info = xhs().launchOptions?.miniToolEnv?.windowInfo;
  try { info = (await api("getWindowInfo")()) ?? info; } catch { /* 用启动时的快照 */ }
  const b = info?.menuButtons ?? {}, buttons = visible(b.capsule) ? [b.capsule] : [b.back, b.me, b.share].filter(visible);
  const top = buttons.length ? Math.max(info.safeArea?.top ?? 0, ...buttons.map((r: any) => r.bottom)) : FALLBACK_TOP;
  const bottom = info?.safeArea && info.screenHeight ? Math.max(0, info.screenHeight - info.safeArea.bottom) : 0;
  const c = b.capsule;
  if (visible(c) && c.top > 0 && c.left > window.innerWidth / 2 && c.left < window.innerWidth)
    return { top: Math.max(0, c.top + (c.height - BAR) / 2), bottom, capsule: window.innerWidth - c.left + 8 };
  return { top, bottom, capsule: 0 };
}

export function vibrate(): void {
  try { void api("vibrateShort")({ type: "light" }).catch(() => {}); } catch { /* 没有震动能力 */ }
}

export function generateText(req: object, model = "DeepSeek-V4.1-Flash-1017"): Promise<any> {
  const ai = xhs()?.AI;
  return ai ? ai.createModel(model).generateText(req) : Promise.reject(new UnsupportedError("AI"));
}
