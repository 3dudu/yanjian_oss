// 主题由应用通过 ?theme= 传入，站内跳转时保留
const theme = new URLSearchParams(location.search).get("theme");
document.documentElement.dataset.theme = theme === "dark" || (!theme && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
addEventListener("DOMContentLoaded", () => {
  if (theme) for (const a of document.querySelectorAll('a[href$=".html"]')) a.href += `?theme=${theme}`;
});

/** 首页搜索：所有词都要出现；标题命中的排在前面 */
function search(pages) {
  const box = document.querySelector("#q"), found = document.querySelector("#found"), home = document.querySelector("#home");
  const low = pages.map((p) => ({ ...p, head: p.title.toLowerCase(), all: `${p.title} ${p.section} ${p.text}`.toLowerCase() }));
  box.addEventListener("input", () => {
    const words = box.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    home.hidden = words.length > 0;
    found.replaceChildren();
    if (!words.length) return;
    const score = (p) => words.every((w) => p.all.includes(w)) ? 1 + 10 * words.filter((w) => p.head.includes(w)).length : 0;
    const hits = low.map((p) => [score(p), p]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).slice(0, 30);
    for (const [, p] of hits) {
      const a = document.createElement("a"), title = document.createElement("span"), small = document.createElement("small"), at = Math.max(p.text.toLowerCase().indexOf(words[0]) - 12, 0);
      a.className = "row"; a.href = `${p.id}.html${theme ? `?theme=${theme}` : ""}`; title.textContent = p.title; small.textContent = `${p.section} · ${p.text.slice(at, at + 60)}`;
      a.append(title, small); found.append(a);
    }
    if (!hits.length) { const none = document.createElement("p"); none.textContent = found.dataset.none; found.append(none); }
  });
}
