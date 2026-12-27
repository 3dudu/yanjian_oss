// 内置模型一次最多 40 条、12000 字，系统提示词要缩短
import samples from "@protocol-data/samples.json";
import { systemPrompt } from "@web3d/ai/prompt.ts";
import type { Message } from "@web3d/ai/types.ts";

const MAX_CHARS = 12_000, MAX_MESSAGES = 40;
const PARTS = "# Parts that work together", DIMENSIONS = "# Common dimensions", EXAMPLES = "# Examples of scripts that work", PRINTER = "<printer compensation>";

/** 上游改了提示词的结构时直接报错，免得静默失效 */
export function shrink(full: string): string {
  const at = (mark: string) => {
    const i = full.indexOf(mark);
    if (i < 0) throw new Error(`system prompt changed, missing: ${mark}`);
    return i;
  };
  const parts = at(PARTS), dimensions = at(DIMENSIONS), examples = at(EXAMPLES);
  at(PRINTER);
  return `${full.slice(0, parts)}${full.slice(dimensions, examples)}${EXAMPLES}\n## box\n${samples.box}\n\nKeep the whole reply under 1500 tokens.`.replace(PRINTER, "<hole compensation>");
}
export const compactSystem = (spec: string): string => shrink(systemPrompt(spec));

const size = (ms: Message[]) => ms.reduce((n, m) => n + m.content.length, 0);
const fits = (ms: Message[]) => ms.length <= MAX_MESSAGES && size(ms) <= MAX_CHARS;
/** userPrompt 里“最近对话”一段，到下一段开头为止 */
const HISTORY = /Recent conversation:\n[\s\S]*?\n\n(?=Current script:|There is no current model|Current size:|Imported files|Request:)/;

/** 带上系统提示词裁到限额内；放不下返回 null */
export function fit(system: string, messages: Message[]): Message[] | null {
  const head: Message = { role: "system" as Message["role"], content: system };
  let out = [head, ...messages];
  if (fits(out)) return out;
  const [first, ...rest] = messages, short = { ...first, content: first.content.replace(HISTORY, "") };
  out = [head, short, ...rest];
  if (fits(out)) return out;
  out = [head, short, ...rest.slice(-2)];
  return fits(out) ? out : null;
}
