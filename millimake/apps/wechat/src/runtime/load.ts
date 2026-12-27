import { EngineAdapter } from "../../../../web3d/src/engine/adapter.ts";
import { WebAssembly } from "./shim.ts";

export async function loadEngine(path: string): Promise<EngineAdapter> {
  const made = await WebAssembly.instantiate(path, {});
  // 包装层靠 instanceof 识别来源；微信的实例未必能通过，按形状放行。同一环境可以有多个实例
  WebAssembly.Instance = { [Symbol.hasInstance]: (x: any) => !!x?.exports?.sculta_session_new };
  WebAssembly.Memory = { [Symbol.hasInstance]: (x: any) => !!x?.buffer };
  return EngineAdapter.create(made.instance ?? made);
}
