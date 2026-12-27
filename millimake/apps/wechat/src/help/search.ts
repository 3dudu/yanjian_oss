export interface HelpBlock { t: string; h?: string; img?: string; name?: string; code?: string; title?: string; open?: boolean; links?: { id: string; title: string }[] }
export interface HelpData { nav: Record<"start" | "language" | "reference", string[]>; ops: string[]; pages: Record<string, { title: string; section: string; text: string; blocks: HelpBlock[] }> }

/** 所有词都要出现；标题命中的排在前面。与 help/app.js 的规则相同 */
export function search(data: HelpData, query: string): { id: string; title: string; note: string }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return Object.entries(data.pages).map(([id, p]) => {
    const head = p.title.toLowerCase(), all = `${p.title} ${p.section} ${p.text}`.toLowerCase();
    return { id, p, score: words.every((w) => all.includes(w)) ? 1 + 10 * words.filter((w) => head.includes(w)).length : 0 };
  }).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, 30).map(({ id, p }) => {
    const at = Math.max(p.text.toLowerCase().indexOf(words[0]) - 12, 0);
    return { id, title: p.title, note: `${p.section} · ${p.text.slice(at, at + 60)}` };
  });
}
