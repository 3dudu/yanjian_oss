// 打包后的合规检查：任何一项不过就让构建失败
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ALLOWED = new Set([".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".json"]);
const UNZIPPED_LIMIT = 30 * 1024 * 1024;
/** XML 命名空间只是标识符，不会联网 */
const NAMESPACE = /https?:\/\/www\.w3\.org\//g;
const BANNED = { "new Function": /new Function\b/, XMLHttpRequest: /XMLHttpRequest/, localStorage: /localStorage/ };

export function audit(dir) {
  const errors = [];
  let total = 0;
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  for (const file of walk(dir)) {
    const name = relative(dir, file), ext = extname(file).toLowerCase();
    total += statSync(file).size;
    if (!ALLOWED.has(ext)) { errors.push(`${name}: 不允许的文件类型`); continue; }
    if (![".html", ".css", ".js"].includes(ext)) continue;
    const text = readFileSync(file, "utf8");
    if (ext === ".html") {
      if (/<script(?![^>]*\ssrc=)[^>]*>/i.test(text)) errors.push(`${name}: 有内联脚本`);
      if (/<[^>]+\son[a-z]+\s*=/i.test(text)) errors.push(`${name}: 有 on*= 事件属性`);
    }
    if (/https?:\/\/[a-z0-9]/i.test(text.replace(NAMESPACE, ""))) errors.push(`${name}: 有外链 http(s)://`);
    if (ext === ".js") for (const [what, pattern] of Object.entries(BANNED)) if (pattern.test(text)) errors.push(`${name}: 用了 ${what}`);
  }
  if (total > UNZIPPED_LIMIT) errors.push(`解压后 ${(total / 1048576).toFixed(1)} MiB，超过 30 MiB`);
  return errors;
}
