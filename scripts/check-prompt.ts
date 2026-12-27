// 构建时用真实引擎生成一次系统提示词：上游改了提示词结构或超长时构建失败
import { readFileSync } from "node:fs";
import { EngineAdapter } from "@web3d/engine/adapter.ts";
import { compactSystem } from "../src/ai/prompt.ts";

export async function check(wasm: string): Promise<number> {
  const n = compactSystem((await EngineAdapter.create(readFileSync(wasm))).spec("")).length;
  if (n > 9000) throw new Error(`system prompt too long: ${n}`);
  return n;
}
