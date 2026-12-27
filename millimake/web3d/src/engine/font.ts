// 立体字字库：只有脚本用到时才加载，并在建模前指出字库里没有的字
import { EngineError, type EvalInput } from "./adapter.ts";
import { FONT, missingGlyphs, usesFont } from "./script.ts";

export interface FontFiles { bytes: Uint8Array; /** 字库包含的全部字 */ chars: string }
/** 首次使用时加载，成功后一直复用；失败的下次再试 */
export function lazyFont(load: () => Promise<FontFiles>): () => Promise<FontFiles> {
  let cached: Promise<FontFiles> | undefined;
  return () => (cached ??= load().catch((e) => { cached = undefined; throw e; }));
}

export async function withFont(input: EvalInput, load: () => Promise<FontFiles>): Promise<EvalInput> {
  if (!usesFont(input.script)) return input;
  const { bytes, chars } = await load(), missing = missingGlyphs(input.script, chars);
  if (missing) throw new EngineError("GLYPH", missing);
  return { ...input, assets: { ...input.assets, [FONT]: bytes } };
}
