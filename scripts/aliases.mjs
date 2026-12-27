// esbuild、vitest 用同一套别名；tsconfig.json 里另抄一份
import { root, source } from "./paths.mjs";
import { engineJs } from "./engine.mjs";

export const aliases = () => ({
  sculta: `${source}/engine/sculta/lib/edge.mjs`,
  "@web3d": `${source}/web3d/src`,
  "@wx": `${source}/apps/wechat/src`,
  "@protocol-data": `${source}/protocol`,
  "@engine-js": engineJs(),
});
export const nodePaths = [`${source}/web3d/node_modules`, `${source}/node_modules`];

/** 对 generated/text.ts 的引用指向本应用的覆盖版（它自己再按 @wx 别名引用原文件） */
export const textFile = `${root}/src/text.ts`;
export const textImport = /^\.{1,2}\/(\.\.\/)*generated\/text\.ts$/;
export const textPlugin = { name: "text", setup: (b) => b.onResolve({ filter: textImport }, () => ({ path: textFile })) };
