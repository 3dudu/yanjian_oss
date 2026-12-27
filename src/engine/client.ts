import { EngineClient, EngineError, type EvalInput, type EvalOutput } from "@web3d/engine/client.ts";
import { usesFont } from "@web3d/engine/script.ts";

/** 引擎只把这 8 个字节当作模块头检查，实际代码来自 wasm2js */
export const DUMMY_WASM = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer;
/** 转成 JS 的引擎比 WASM 慢几倍，放宽超时 */
export const TIMEOUT_MS = 60_000;

export const bareClient = (make: () => Worker) => new EngineClient(make, DUMMY_WASM, { timeoutMs: TIMEOUT_MS });

/** 建模前先把字库载入 */
export class FontClient extends EngineClient {
  constructor(make: () => Worker, private readonly loadFont: () => Promise<void>) { super(make, DUMMY_WASM, { timeoutMs: TIMEOUT_MS }); }
  override async evaluate(input: EvalInput): Promise<EvalOutput> {
    if (usesFont(input.script)) {
      try { await this.loadFont(); } catch (e) { throw Object.assign(new EngineError("TRAP", `font not loaded: ${String((e as Error)?.message ?? e)}`), { code: "DOWNLOAD" }); }
    }
    return super.evaluate(input);
  }
}
