import type { EvalInput, EvalOutput } from "../../../../web3d/src/engine/adapter.ts";
import { EngineClient } from "../../../../web3d/src/engine/client.ts";
import { usesFont } from "../../../../web3d/src/engine/script.ts";

/** 建模前先把字库分包下载好：Worker 自己不能下载。下载失败时报 DOWNLOAD，不会被当成代码的错 */
export class FontClient extends EngineClient {
  constructor(make: () => Worker, wasm: ArrayBuffer, private readonly loadFont: () => Promise<void>) { super(make, wasm); }
  override async evaluate(input: EvalInput): Promise<EvalOutput> {
    if (usesFont(input.script)) {
      try { await this.loadFont(); } catch (e) { throw Object.assign(new Error(`font not downloaded: ${String((e as Error)?.message ?? e)}`), { code: "DOWNLOAD" }); }
    }
    return super.evaluate(input);
  }
}
