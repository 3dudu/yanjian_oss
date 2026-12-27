// 把 help/ 生成的网页转成小程序能显示的内容：小程序不能显示网页，用 rich-text 显示文字，图片、代码、链接用普通组件
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildHelp } from "../../help/build.mjs";
import { smallPng } from "./small-png.mjs";

const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
/** rich-text 只认 class，不认标签选择器；换行和行首空格要写明 */
const code = (h) => h.replace(/<(i|s|u|b)>/g, '<span class="c-$1">').replace(/<\/[isub]>/g, "</span>").replace(/^ +/gm, (s) => "&nbsp;".repeat(s.length)).replace(/\n/g, "<br/>");
const rich = (h) => h.replace(/<a href="[^"]*">(.*?)<\/a>/g, '<span class="h-a">$1</span>').replace(/<(p|h2|h3|ul|ol|li|table|th|td|code)>/g, '<$1 class="h-$1">');
const links = (h) => [...h.matchAll(/<a href="([\w-]+)\.html">(.*?)<\/a>/g)].map(([, id, title]) => ({ id, title: unesc(title) }));

function blocks(body, where) {
  const out = [], token = /<(h2|p|ul|ol|pre)>([\s\S]*?)<\/\1>|<div class="wide">([\s\S]*?)<\/div>|<img class="hero" src="\.\.\/img\/([\w-]+)\.png"[^>]*>|<figure>([\s\S]*?)<\/figure>|<details><summary>(.*?)<\/summary><pre>([\s\S]*?)<\/pre><\/details>/g;
  const rest = body.replace(token, (all, tag, inner, table, hero, figure, fold, long) => {
    if (tag === "pre") out.push({ t: "code", h: code(inner) });
    else if (tag) out.push({ t: "text", h: rich(all), ...(links(all).length ? { links: links(all) } : {}) });
    else if (table) out.push({ t: "text", h: rich(table) });
    else if (hero) out.push({ t: "img", img: hero });
    else if (fold) out.push({ t: "fold", title: fold, h: code(long) });
    else {
      const [, name, raw] = /href="\/try\?name=([^&]*)&amp;code=([^"]*)"/.exec(figure), img = /img\/([\w-]+)\.png/.exec(figure)?.[1];
      out.push({ t: "try", name: decodeURIComponent(name), code: decodeURIComponent(raw), h: code(/<pre>([\s\S]*)<\/pre>/.exec(figure)[1]), ...(img ? { img } : {}) });
    }
    return "";
  });
  if (rest.trim()) throw new Error(`帮助页 ${where} 里有不认识的内容：${rest.trim().slice(0, 120)}`);
  return out;
}

/** 返回要写进分包的文件 */
export async function helpPages(lang = "zh-Hans") {
  const dir = mkdtempSync(join(tmpdir(), "wx-help-"));
  try {
    const { nav, ops } = await buildHelp(dir), read = (p) => readFileSync(join(dir, p), "utf8");
    const index = JSON.parse(/^const PAGES = (.*);$/m.exec(read(`${lang}/search.js`))[1]), pages = {}, used = new Set(ops);
    for (const { id, title, section, text } of index) {
      const body = /<main>(?:<h1>.*?<\/h1>)?([\s\S]*)<\/main>/.exec(read(`${lang}/${id}.html`))[1];
      pages[id] = { title, section, text, blocks: blocks(body, id) };
      for (const b of pages[id].blocks) if (b.img) used.add(b.img);
    }
    for (const p of Object.values(pages)) for (const b of p.blocks) for (const l of b.links ?? []) if (!pages[l.id]) throw new Error(`帮助里的链接 ${l.id} 不存在`);
    const files = { "data.js": `module.exports=${JSON.stringify({ nav, ops, pages })};\n` };
    for (const f of readdirSync(join(dir, "img"))) if (used.has(f.replace(/\.png$/, ""))) files[`img/${f}`] = smallPng(readFileSync(join(dir, "img", f)));
    return files;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
