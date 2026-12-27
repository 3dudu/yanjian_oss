// 容器禁用 WebAssembly：让引擎的包装层拿到 wasm2js 生成的 JS 模块
import * as engine from "@engine-js";

const fake = {
  Memory: class { static [Symbol.hasInstance](o: any) { return !!o && !!o.buffer; } },
  Module: class {},
  Instance: function () { return { exports: engine }; },
  RuntimeError: class extends Error {},
  instantiate: async () => ({ instance: { exports: engine }, module: {} }),
};
Object.defineProperty(globalThis, "WebAssembly", { configurable: true, writable: true, value: fake });
