// 帮助正文用到的 Markdown 子集：标题、段落、列表、表格、代码块、粗体、行内代码、链接
export const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function inline(s) {
  // 行内代码先换成占位符，里面的符号不再解释
  const codes = [];
  return esc(s.replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>').replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${esc(codes[i].replace(/\\\|/g, "|"))}</code>`);
}

/** 返回 { title, blocks }；代码块交给 render 处理 */
export function parse(text) {
  const lines = text.split("\n"), blocks = [];
  let title = "";
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    const take = (test) => { const out = []; while (i < lines.length && test(lines[i])) out.push(lines[i++]); return out; };
    if (line.trim() === "") { i++; continue; }
    if (line.startsWith("```")) {
      const [, lang, name] = /^```(\w*)\s*(.*)$/.exec(line);
      i++;
      const code = take((l) => l !== "```").join("\n");
      i++;
      blocks.push({ kind: "code", lang, name, code });
    } else if (line.startsWith("# ")) { title = line.slice(2); i++; }
    else if (line.startsWith("## ")) { blocks.push({ kind: "h2", text: line.slice(3) }); i++; }
    else if (/^(- |\d+\. )/.test(line)) blocks.push({ kind: /^- /.test(line) ? "ul" : "ol", items: take((l) => /^(- |\d+\. )/.test(l)).map((l) => l.replace(/^(- |\d+\. )/, "")) });
    else if (line.startsWith("|")) {
      const rows = take((l) => l.startsWith("|")).map((l) => l.replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim()));
      blocks.push({ kind: "table", head: rows[0], rows: rows.slice(2) });
    } else blocks.push({ kind: "p", text: take((l) => l.trim() !== "" && !/^(```|#|- |\d+\. |\|)/.test(l)).join(" ") });
  }
  return { title, blocks };
}

export function html(b, code) {
  if (b.kind === "code") return code(b);
  if (b.kind === "h2" || b.kind === "p") return `<${b.kind}>${inline(b.text)}</${b.kind}>`;
  if (b.kind === "table") return `<div class="wide"><table><tr>${b.head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</table></div>`;
  return `<${b.kind}>${b.items.map((t) => `<li>${inline(t)}</li>`).join("")}</${b.kind}>`;
}
