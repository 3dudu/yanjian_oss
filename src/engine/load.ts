// 浏览器里的装配：选 Worker 或主线程、载入字库
import { lazyFont, type FontFiles } from "@web3d/engine/font.ts";

export const loadScript = (src: string) => new Promise<void>((done, fail) => {
  const s = document.createElement("script");
  s.src = src;
  s.onload = () => done();
  s.onerror = () => { s.remove(); fail(new Error(`cannot load ${src}`)); };
  document.body.appendChild(s);
});

/** Worker 能用就用 Worker，否则在主线程运行 */
export async function createSpawn(): Promise<() => Worker> {
  const probe = await new Promise<Worker | null>((done) => {
    try {
      const w = new Worker("worker.js"), no = () => { w.terminate(); done(null); };
      const timer = setTimeout(no, 3000);
      // 只用来探测：留着它的话，在首页时被容器回收了也发现不了
      w.onmessage = () => { clearTimeout(timer); w.terminate(); done(w); };
      w.onerror = () => { clearTimeout(timer); no(); };
    } catch { done(null); }
  });
  if (!probe) {
    await loadScript("worker.js");
    return () => (window as any).inlineEngine();
  }
  return () => new Worker("worker.js");
}

/** 2 MB 的立体字字库，只有脚本用到时才载入 */
export const loadFontFiles = lazyFont(async (): Promise<FontFiles> => {
  await loadScript("font.js");
  const { ttf, chars } = (window as any).MM_FONT, s = atob(ttf), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  delete (window as any).MM_FONT;
  return { bytes, chars };
});
