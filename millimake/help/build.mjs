#!/usr/bin/env node
// 由 Markdown、功能清单和文案生成离线帮助。图片由引擎渲染，也用作操作面板的图标。用法：build.mjs [输出目录]
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { loadEngine } from "./engine.mjs";
import { esc, html, inline, parse } from "./markdown.mjs";
import { demoOf, picture } from "./pictures.mjs";

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), read = (p) => readFileSync(at(p), "utf8"), json = (p) => JSON.parse(read(p));
export const LANGS = ["zh-Hans", "en"];
const TOPICS = ["", "deform", "curves", "uv", "remesh", "scene", "stdlib", "limits"];
/** 网页自身的文字 */
const UI = {
  "zh-Hans": { home: "帮助", start: "入门", ops: "功能说明", language: "语法教程", reference: "速查", search: "搜索帮助", none: "没有找到。换个说法试试。", try: "试一试", steps: "怎么用", sizes: "可以调的尺寸", options: "选项", notes: "提示", code: "对应的代码", original: "引擎手册原文（英文）", origin: "以下内容由建模引擎提供，单位以应用中的毫米为准。",
    how: { new: ["在“操作”页点“{op}”。", "选放在旁边还是正中，拖动滑杆调整尺寸。", "点“完成”。新零件可以继续移动，或与其他零件合并。"], modify: ["在“操作”页选要修改的零件，点“{op}”。", "调整下面的选项和尺寸，画面会立即变化。", "点“完成”记入操作历史；点“取消”恢复原样。"], combine: ["先准备好两个零件，并让它们重叠。", "选要保留的零件，点“{op}”，再选另一个零件。", "点“完成”。另一个零件默认会消失，需要时打开“保留另一个零件”。"], remove: ["选要去掉的零件，点“{op}”。", "点“完成”。至少要留下一个零件。"] } },
  en: { home: "Help", start: "Get started", ops: "Operations", language: "Language guide", reference: "Quick reference", search: "Search help", none: "Nothing found. Try other words.", try: "Try it", steps: "How to use it", sizes: "Sizes you can change", options: "Options", notes: "Tips", code: "The code it writes", original: "Original engine manual", origin: "This text comes from the modeling engine. The app always works in millimeters.",
    how: { new: ["On the Build tab, tap {op}.", "Choose beside or center, then drag the sliders.", "Tap Done. You can then move the new part or join it with others."], modify: ["On the Build tab, pick the part to change and tap {op}.", "Adjust the options and sizes below. The view updates right away.", "Tap Done to add it to the edit history, or Cancel to go back."], combine: ["Have two parts ready, and make them overlap.", "Pick the part to keep, tap {op}, then pick the other part.", "Tap Done. The other part disappears unless you turn on Keep the other part."], remove: ["Pick the part to remove and tap {op}.", "Tap Done. At least one part must remain."] } },
};

/** 引擎输出的 PNG 压缩率低，重新压一遍。只保留文件头、图像数据和结束块 */
function shrink(png) {
  const b = Buffer.from(png), kept = [], data = [];
  for (let i = 8; i < b.length;) {
    const size = b.readUInt32BE(i), type = b.toString("latin1", i + 4, i + 8);
    if (type === "IDAT") data.push(b.subarray(i + 8, i + 8 + size)); else if (type === "IHDR" || type === "IEND") kept.push(b.subarray(i, i + 12 + size));
    i += 12 + size;
  }
  const body = Buffer.concat([Buffer.from("IDAT"), deflateSync(inflateSync(Buffer.concat(data)), { level: 9 })]), head = Buffer.alloc(4), crc = Buffer.alloc(4);
  head.writeUInt32BE(body.length - 4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([b.subarray(0, 8), kept[0], head, body, crc, kept[1]]);
}
/** 引擎语法着色：注释、文字、数字、已知语句 */
const highlight = (code) => esc(code).replace(/(#[^\n]*)|(&quot;.*?&quot;)|\b(\d+(?:\.\d+)?)\b|\b([a-z_]\w*)(?=\()/g, (all, c, s, n, f) => c ? `<i>${c}</i>` : s ? `<s>${s}</s>` : n ? `<u>${n}</u>` : f ? `<b>${f}</b>` : all);
const plain = (h) => h.replace(/<[^>]+>/g, " ").replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();

export async function buildHelp(out = at("dist")) {
  const kit = await loadEngine(), nav = json("nav.json"), catalog = json("../protocol/ops.json");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "img"), { recursive: true });
  for (const f of ["style.css", "app.js"]) cpSync(at(f), join(out, f));
  const done = new Set(), examples = [];
  const draw = async (name, make) => { if (!done.has(name)) { done.add(name); writeFileSync(join(out, "img", `${name}.png`), shrink(await make())); } };
  for (const o of kit.OPS) await draw(o.id, () => picture(kit, o, 240));

  for (const lang of LANGS) {
    const ui = UI[lang], t = json(`../i18n/${lang}.json`), notes = json(`${lang}/ops.json`), index = [];
    const text = (kind, op, name) => t[`${kind}.${op}.${name}`] ?? t[`${kind}.${name}`];
    mkdirSync(join(out, lang), { recursive: true });
    /** 可运行的示例：先算一遍，再配图 */
    const example = async (name, code, drawn = true) => {
      const r = await kit.run(code), pic = `ex-${createHash("sha256").update(code.replace(/\s*#.*$/gm, "")).digest("hex").slice(0, 10)}`;
      if (!r.metrics.watertight) throw new Error(`${lang}: ${name} is not watertight`);
      examples.push({ lang, name, code });
      if (drawn) await draw(pic, () => kit.icon(360));
      return `<figure>${drawn ? `<img src="../img/${pic}.png" alt="${esc(name)}" loading="lazy">` : ""}<figcaption><span>${esc(name)}</span><a class="try" href="/try?name=${encodeURIComponent(name)}&amp;code=${encodeURIComponent(code)}">${ui.try}</a></figcaption><pre>${highlight(code)}</pre></figure>`;
    };
    const page = (id, title, body, section) => {
      index.push({ id, title, section, text: plain(body).slice(0, 4000) });
      writeFileSync(join(out, lang, `${id}.html`), `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><link rel="stylesheet" href="../style.css"><script src="../app.js"></script><main>${id === "index" ? "" : `<h1>${esc(title)}</h1>`}${body}</main></html>`);
    };
    const link = (id, title, detail = "") => `<a class="row" href="${id}.html"><span>${esc(title)}</span>${detail ? `<small>${esc(detail)}</small>` : ""}</a>`;
    const titles = {};
    for (const section of ["start", "language", "reference"]) for (const id of nav[section]) {
      const doc = parse(read(`${lang}/${id}.md`)), parts = [];
      for (const b of doc.blocks) parts.push(b.kind === "code" && b.lang === "sculta" ? await example(b.name, b.code) : html(b, (c) => `<pre>${highlight(c.code)}</pre>`));
      if (id === "reference") parts.push(`<h2>${ui.original}</h2><p>${ui.origin}</p>`, ...TOPICS.map((k) => `<details><summary>${k || "core"}</summary><pre>${esc(kit.engine.spec(k))}</pre></details>`));
      titles[id] = doc.title;
      page(id, doc.title, parts.join("\n"), ui[section]);
    }
    for (const g of catalog.groups) for (const o of g.ops) {
      const name = t[`op.${o.id}`], demo = demoOf(o, lang), labels = {};
      for (const [p] of o.params) labels[p] = t["opp.format"].replace("{param}", text("opp", o.id, p)).replace("{op}", name);
      const base = demo.base ? (await kit.run(demo.base)).boxes.part : undefined;
      const code = kit.compose({ op: o.id, script: demo.base, part: "part", box: base, other: "other", choices: demo.choices, text: demo.text, values: demo.values, labels }).script;
      const list = (rows) => `<ul>${rows.map((r) => `<li>${r}</li>`).join("")}</ul>`;
      page(`op-${o.id}`, name, [
        `<img class="hero" src="../img/${o.id}.png" alt="${esc(name)}"><p>${esc(t[`op.${o.id}.tip`])}</p>`,
        `<h2>${ui.steps}</h2><ol>${ui.how[o.target].map((s) => `<li>${esc(s.replace("{op}", name))}</li>`).join("")}</ol>`,
        o.choices ? `<h2>${ui.options}</h2>${list(Object.entries(o.choices).map(([c, all]) => `<b>${esc(text("opc", o.id, c))}</b>${lang === "en" ? ": " : "："}${all.map((v) => esc(t[`opv.${v}`])).join(lang === "en" ? ", " : "、")}`))}` : "",
        o.params.length ? `<h2>${ui.sizes}</h2>${list(o.params.map(([p, , , , unit]) => `${esc(text("opp", o.id, p))}${unit ? ` (${unit})` : ""}`))}` : "",
        notes[o.id] ? `<h2>${ui.notes}</h2>${list(notes[o.id].map(inline))}` : "",
        `<h2>${ui.code}</h2>${await example(name, code, false)}`,
      ].join("\n"), t[`opg.${g.id}`]);
    }
    const tiles = (g) => `<h3>${esc(t[`opg.${g.id}`])}</h3><div class="tiles">${g.ops.map((o) => `<a href="op-${o.id}.html"><img src="../img/${o.id}.png" alt="" loading="lazy"><span>${esc(t[`op.${o.id}`])}</span></a>`).join("")}</div>`;
    const card = (section) => `<h2>${ui[section]}</h2><nav>${nav[section].map((id) => link(id, titles[id])).join("")}</nav>`;
    const found = [...index]; // 首页自己不进搜索
    page("index", ui.home, `<input id="q" type="search" placeholder="${ui.search}" aria-label="${ui.search}"><div id="found" data-none="${ui.none}"></div><div id="home">${card("start")}<h2>${ui.ops}</h2>${catalog.groups.map(tiles).join("")}${card("language")}${card("reference")}</div><script src="search.js"></script>`, "");
    writeFileSync(join(out, lang, "search.js"), `const PAGES = ${JSON.stringify(found)};\nsearch(PAGES);\n`);
  }
  return { out, examples, ops: kit.OPS.map((o) => o.id), nav };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildHelp(process.argv[2]);
