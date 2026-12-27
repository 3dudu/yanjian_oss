// 引擎 WASM → JS。缓存名带 wasm 的摘要，引擎更新后自动重转（约 80 秒）
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { root, source } from "./paths.mjs";

export function engineJs() {
  const wasm = `${source}/apps/wechat/engine/sculta.wasm`;
  const out = `${root}/.cache/engine-${createHash("sha256").update(readFileSync(wasm)).digest("hex").slice(0, 8)}.js`;
  if (!existsSync(out)) {
    mkdirSync(`${root}/.cache`, { recursive: true });
    execFileSync(`${root}/node_modules/.bin/wasm2js`, [wasm, "-O", "-o", `${out}.tmp.js`], { stdio: "inherit" });
    renameSync(`${out}.tmp.js`, out);
  }
  return out;
}
if (process.argv[1] === `${root}/scripts/engine.mjs`) console.log(engineJs());
