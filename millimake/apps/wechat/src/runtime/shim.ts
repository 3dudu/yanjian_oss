// 小程序没有浏览器全局对象；构建时把 Viewer、Three.js、引擎包装层用到的名字换成这里的实现。Worker 里没有 wx
declare const wx: any, WXWebAssembly: any;
type Any = any;

/** 一个平面图形，来自 Viewer 的尺寸标注 */
export interface Mark { tag: string; attrs: Record<string, number>; text: string }
export const host: { canvas: Any; /** 尺寸标注变化时调用 */ onOverlay: (marks: Mark[]) => void; /** 改了画布的 clientWidth、clientHeight 之后调用 */ onResize: () => void } = { canvas: null, onOverlay: () => {}, onResize: () => {} };
const page = typeof wx === "undefined" ? null : wx;

const native: Any = typeof WXWebAssembly !== "undefined" ? WXWebAssembly : {};
class Never {}
export const WebAssembly: Any = {
  Memory: native.Memory ?? Never, Instance: native.Instance ?? Never, Module: native.Module ?? Never, RuntimeError: native.RuntimeError ?? Never,
  instantiate: (path: string, imports: Any) => native.instantiate(path, imports),
};

const clock = page?.getPerformance?.(), t0 = Date.now();
export const performance: Any = { now: () => (typeof clock?.now === "function" ? clock.now() : Date.now() - t0) };

export class TextEncoder {
  encode(s = ""): Uint8Array {
    const b = unescape(encodeURIComponent(s)), out = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  }
}
export class TextDecoder {
  decode(input?: ArrayBuffer | ArrayBufferView): string {
    if (!input) return "";
    const b = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array((input as Any).buffer, (input as Any).byteOffset, input.byteLength);
    let s = "", chunk: number[] = [];
    for (let i = 0; i < b.length;) {
      const c = b[i++];
      let p = c < 0x80 ? c : c < 0xe0 ? ((c & 31) << 6) | (b[i++] & 63) : c < 0xf0 ? ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63) : ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
      if (p > 0xffff) { p -= 0x10000; chunk.push(0xd800 | (p >> 10), 0xdc00 | (p & 1023)); } else chunk.push(p);
      if (chunk.length > 4096) { s += String.fromCharCode(...chunk); chunk = []; }
    }
    return s + String.fromCharCode(...chunk);
  }
}
/** 部分安卓微信没有 Intl；标注只用到固定小数位 */
export const Intl: Any = { NumberFormat: class { private readonly o: Any; constructor(_: string, o: Any) { this.o = o; } format(n: number): string { return n.toFixed(this.o?.maximumFractionDigits ?? 0); } } };

// 微信回调里的时间与 performance.now() 不是同一个起点，统一成后者
export const requestAnimationFrame = (f: (t: number) => void) => host.canvas.requestAnimationFrame(() => f(performance.now()));
export const cancelAnimationFrame = (n: number) => host.canvas.cancelAnimationFrame(n);
/** Three.js 的渲染器从 self 上取逐帧回调；没有它，销毁时会报错 */
export const self: Any = { requestAnimationFrame, cancelAnimationFrame };
export const devicePixelRatio: number = page ? (page.getWindowInfo?.() ?? page.getSystemInfoSync()).pixelRatio : 1;
export class ResizeObserver { constructor(f: () => void) { host.onResize = f; } observe(): void {} disconnect(): void {} }

const overlay = {
  childNodes: [] as Any[],
  replaceChildren(...marks: Any[]): void { overlay.childNodes = marks; host.onOverlay(marks.map((m) => ({ tag: m.tag, attrs: m.attrs, text: m.textContent }))); },
};
export const document: Any = {
  body: { dataset: {} }, querySelector: () => overlay,
  createElementNS: (_: string, tag: string) => { const attrs: Record<string, number> = {}; return { tag, attrs, textContent: "", style: {}, setAttribute: (k: string, v: string) => { attrs[k] = +v; } }; },
  addEventListener() {}, removeEventListener() {},
};

/** 给小程序画布补上 Three.js 和 OrbitControls 要用的 DOM 接口；返回转发触摸事件的函数 */
export function dress(canvas: Any, width: number, height: number): (type: string, touches: Any[]) => void {
  const on: Record<string, Set<Any>> = {};
  const extra: Any = {
    style: {}, clientWidth: width, clientHeight: height, ownerDocument: document,
    addEventListener: (t: string, f: Any) => (on[t] ??= new Set()).add(f),
    removeEventListener: (t: string, f: Any) => on[t]?.delete(f),
    getRootNode: () => document, setPointerCapture() {}, releasePointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
  };
  for (const [k, value] of Object.entries(extra)) Object.defineProperty(canvas, k, { value, configurable: true, writable: true });
  host.canvas = canvas;
  const names: Record<string, string> = { touchstart: "pointerdown", touchmove: "pointermove", touchend: "pointerup", touchcancel: "pointercancel" };
  return (type, touches) => {
    const name = names[type];
    for (const t of touches) {
      const x = t.clientX ?? t.x, y = t.clientY ?? t.y;
      const ev = { type: name, pointerId: t.identifier, pointerType: "touch", pageX: x, pageY: y, clientX: x, clientY: y, button: 0, preventDefault() {}, stopPropagation() {} };
      for (const f of [...(on[name] ?? [])]) f(ev);
    }
  };
}
