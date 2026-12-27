// 构建时生成的静态资源
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { source } from "./paths.mjs";

/** 立体字字库包成脚本：容器不允许 .ttf */
export function fontJs(dist) {
  const font = `${source}/engine/font/cn`;
  writeFileSync(`${dist}/font.js`, `window.MM_FONT=${JSON.stringify({ ttf: readFileSync(`${font}.ttf`).toString("base64"), chars: readFileSync(`${font}.txt`, "utf8") })};`);
}

/** 样式表后接上微信版的工具图标 */
export async function appCss(dist) {
  const { iconCss } = await import(`${source}/apps/wechat/icons.mjs`);
  appendFileSync(`${dist}/app.css`, iconCss());
}

/** 操作面板的图标：引擎画的效果图，和手机应用同一套 */
export async function opIcons(dist, size = 128) {
  const { loadEngine } = await import(`${source}/help/engine.mjs`), { picture } = await import(`${source}/help/pictures.mjs`), { smallPng } = await import(`${source}/apps/wechat/small-png.mjs`);
  const kit = await loadEngine();
  mkdirSync(`${dist}/ops`, { recursive: true });
  for (const op of kit.OPS) writeFileSync(`${dist}/ops/${op.id}.png`, smallPng(await picture(kit, op, size)));
}
