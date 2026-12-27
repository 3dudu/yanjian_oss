// 打包成小工具：引擎转 JS，millimake 的共用代码和本地界面打成经典脚本，再压成 zip
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import * as esbuild from "esbuild";
import { aliases, nodePaths, textPlugin } from "./scripts/aliases.mjs";
import { root, source } from "./scripts/paths.mjs";
import { appCss, fontJs, opIcons } from "./scripts/assets.mjs";
import { writeHelp } from "./scripts/help.mjs";
import { audit } from "./scripts/audit.mjs";

const dist = `${root}/dist`, zip = `${root}/millimake_xhs.zip`;
const { version } = JSON.parse(readFileSync(`${source}/web3d/public/engine/engine.json`, "utf8"));
const app = JSON.parse(readFileSync(`${root}/package.json`, "utf8"));
const common = {
  define: { APP_VERSION: JSON.stringify(app.version), ENGINE_VERSION: JSON.stringify(version), "import.meta.url": '""' },
  bundle: true, format: "iife", target: ["es2017", "chrome61"], minify: true, legalComments: "none", charset: "utf8",
  alias: aliases(), nodePaths, inject: [`${root}/src/polyfill.js`], logLevel: "warning", jsx: "automatic", jsxImportSource: "preact", plugins: [textPlugin],
};

const promptCheck = `${root}/.cache/check-prompt.mjs`;
await esbuild.build({ entryPoints: [`${root}/scripts/check-prompt.ts`], outfile: promptCheck, bundle: true, platform: "node", format: "esm", alias: aliases(), nodePaths, logLevel: "error" });
console.log("system prompt", await (await import(promptCheck)).check(`${source}/apps/wechat/engine/sculta.wasm`), "chars");

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
if (existsSync(`${root}/static`)) cpSync(`${root}/static`, dist, { recursive: true });
for (const [entry, out] of [["src/main.tsx", "app.js"], ["src/engine/worker.ts", "worker.js"]])
  if (existsSync(`${root}/${entry}`)) await esbuild.build({ ...common, entryPoints: [`${root}/${entry}`], outfile: `${dist}/${out}` });
fontJs(dist);
await appCss(dist);
await opIcons(dist);
await writeHelp(dist);
const { samplePngs } = await import(`${source}/protocol/samples-png.mjs`);
await samplePngs(`${dist}/samples`, `${source}/apps/wechat/engine/sculta.wasm`);

rmSync(zip, { force: true });
if (readdirSync(dist).length) {
  execFileSync("zip", ["-qr", zip, ".", "-x", "*.DS_Store"], { cwd: dist });
  console.log("zip", (statSync(zip).size / 1e6).toFixed(2), "MB");
}

const problems = audit(dist);
if (statSync(zip).size > 10 * 1024 * 1024) problems.push("zip 超过 10 MiB");
if (problems.length) {
  rmSync(zip, { force: true });
  throw new Error(`包检查没有通过：\n${problems.join("\n")}`);
}
// 小红书的构建技能如果装在上级目录，再用它查一遍
const skill = `${root}/../.claude/skills/minitool-zip-builder/scripts/audit_artifact.mjs`;
if (existsSync(skill)) execFileSync("node", [skill, zip], { stdio: "inherit" });
