// 帮助内容复用微信版的生成结果：删掉打印和导出的页，改写和本应用不符的句子
import { mkdirSync, writeFileSync } from "node:fs";
import { source } from "./paths.mjs";

const DROP = ["start-holes", "start-print"];
/** [页, 原文, 改成]。改成空字符串即删掉这句；删空的段落整段去掉。原文找不到时构建失败 */
const REWRITE = [
  ["start-first", "在“项目”页点右上角的 <b>+</b>，选 <b>空白方块</b>。", "在“项目”页的示例里点 <b>空白方块</b>。"],
  ["start-first", "点右上角的 <b>导出</b>，选 3MF，保存后用切片软件打开。", "点右上角的分享图片按钮，把成品图保存到相册或发一篇笔记。"],
  ["start-first", "做错了点右上角的 <b>撤销</b>", "做错了点左上角的 <b>撤销</b>"],
  ["start-size", "，只影响显示，不影响导出", "，只影响显示"],
  ["start-size", "导出时也会自动记一个“已导出”的版本。", "分享图片时也会自动记一个“已分享”的版本。"],
  ["start-size", "打印时，零件的底面贴着打印平台。", "零件的底面贴着平台。"],
  ["lang-sketch", "，也不会导出", ""],
  ["lang-parts", "导出时，所有零件会放进同一个文件，切片软件里可以分开摆放。", ""],
  ["lang-parts", "和 GLB 等格式，不改变打印尺寸", "，不改变尺寸"],
  ["lang-hardware", "可以直接复制到自己的代码里使用", "可以照着写进自己的代码里"],
  ["lang-hardware", "打印时可以把中心距加大", "实物要啮合时可以把中心距加大"],
  ["lang-more", "处理导入的模型", "修复与切分"],
  ["lang-more", '<li class="h-li"><code class="h-code">load(&quot;文件名&quot;)</code> 读取随项目导入的文件；外壳互相重叠时加上 <code class="h-code">union=true</code>。</li>', ""],
  ["lang-more", "它们写进 GLB 文件，供渲染软件使用，与打印无关。", "它们只影响显示。"],
  ["reference", '<li class="h-li">导入的文件最大 32 MB。</li>', ""],
  ["op-text", "单独打印会散开", "单独做出来是散的"],
  ["op-hole", "，会按打印机设置补偿孔径", ""],
  ["op-hole", '<li class="h-li">直径按打印后的实际大小填写，应用会自动加大补偿收缩。</li>', ""],
  ["op-fillet", '<li class="h-li">想在打印时少用支撑，底边请用倒角而不是圆角。</li>', ""],
  ["op-ground", "贴在打印平台上", "贴在平台上"],
  ["op-split", "零件太高放不进打印机时，可以切开分两次打印", "想把零件分成两半时"],
  ["op-decimate", "适合面数过多的导入模型", "适合面数过多的模型"],
  ["op-remesh", "修复导入的模型", "修复有问题的模型"],
  ["op-repair", "修补导入模型的小破洞和重复面", "修补模型的小破洞和重复面"],
  ["op-material", "，不影响打印尺寸", "，不影响尺寸"],
];
const BANNED = /打印|切片|导出|导入|微信|复制/;
const unescape = (s) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const plain = (b) => unescape([b.title, b.name, b.h].filter(Boolean).join(" ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export async function helpData() {
  const { helpPages } = await import(`${source}/apps/wechat/help-pages.mjs`);
  const files = await helpPages(), { nav, ops, pages } = JSON.parse(files["data.js"].slice("module.exports=".length, -2));
  for (const id of DROP) delete pages[id];
  for (const key of Object.keys(nav)) nav[key] = nav[key].filter((id) => !DROP.includes(id));
  for (const [id, from, to] of REWRITE) {
    let found = false;
    for (const b of pages[id]?.blocks ?? []) for (const k of ["h", "title"]) if (b[k]?.includes(from)) { b[k] = b[k].split(from).join(to); found = true; }
    if (!found) throw new Error(`帮助原文变了，改写表要更新：${id}「${from}」`);
  }
  const images = {};
  for (const [id, p] of Object.entries(pages)) {
    p.blocks = p.blocks.filter((b) => b.t !== "text" || plain(b));
    for (const b of p.blocks) if (b.links) b.links = b.links.filter((l) => pages[l.id]);
    p.text = p.blocks.map(plain).join(" "); // 搜索用的正文按改写后的内容重新生成
    for (const s of [p.title, ...p.blocks.map((b) => `${plain(b)} ${b.code ?? ""}`)]) if (BANNED.test(s)) throw new Error(`帮助页 ${id} 里还有不适用的内容：${s.slice(0, 160)}`);
  }
  for (const name of [...ops, ...Object.values(pages).flatMap((p) => p.blocks.map((b) => b.img).filter(Boolean))]) if (files[`img/${name}.png`]) images[`${name}.png`] = files[`img/${name}.png`];
  return { data: { nav, ops, pages }, images };
}

export async function writeHelp(dist) {
  const { data, images } = await helpData();
  mkdirSync(`${dist}/help`, { recursive: true });
  for (const [name, bytes] of Object.entries(images)) writeFileSync(`${dist}/help/${name}`, bytes);
  writeFileSync(`${dist}/help.js`, `window.MM_HELP=${JSON.stringify(data)};\n`);
}
