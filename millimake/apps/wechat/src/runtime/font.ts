import { lazyFont } from "../../../../web3d/src/engine/font.ts";
import { WebAssembly } from "./shim.ts";

/** 从分包里的数据 WASM 取字库；分包要先由主线程下载好 */
export const fontFrom = (path: string) => lazyFont(async () => {
  const made = await WebAssembly.instantiate(path, {}), e = (made.instance ?? made).exports, n = e.font(), m = new Uint8Array(e.memory.buffer);
  return { bytes: m.slice(0, n), chars: new TextDecoder().decode(m.subarray(n, n + e.chars())) };
});
