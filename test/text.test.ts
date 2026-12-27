import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { TEXT } from "../src/text.ts";
import { t } from "@wx/common/text.ts";
import { root } from "../scripts/paths.mjs";

/** 平台做不到或本版砍掉的东西，界面上不能提。“复制项目”保留，只禁“复制代码” */
const BANNED = /打印|切片|导出|导入|微信|复制代码|已复制/;
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && f !== "text.ts" ? [p] : []; });
const texts = TEXT as Record<string, string>;

test("覆盖的文案对共用模块生效", () => {
  expect(t("mark.exported", { format: "x" })).toBe("已分享");
  expect(t("chat.notice")).toBe("内容由 AI 生成，请核对尺寸");
});

test("共用模块会用到的文案不提打印、导出、导入、微信", () => {
  const spaces = /^(chat|work|error|rev|mark|me|notice|op|opg|opc|opp|opv|ops|code|tool|inspect|history|version|param|section|style|view|size|common|sample|help)\./;
  const unused = new Set(["chat.consent_text", "work.no_params_import", "rev.imported", "error.export_mismatch", "code.copy", "code.copied"]);
  expect(Object.keys(texts).filter((k) => spaces.test(k) && !unused.has(k) && BANNED.test(texts[k]))).toEqual([]);
});

test("本应用源码里用到的文案都存在且合规", () => {
  const bad: string[] = [];
  for (const file of files(join(root, "src"))) {
    const code = readFileSync(file, "utf8");
    for (const [, key] of code.matchAll(/\bt\(\s*"([\w.]+)"/g)) if (!(key in texts) || BANNED.test(texts[key])) bad.push(`${file}: ${key}`);
    for (const [, prefix] of code.matchAll(/\bt\(\s*`([\w.]+[._])\$\{/g)) {
      const keys = Object.keys(texts).filter((k) => k.startsWith(prefix));
      if (!keys.length) bad.push(`${file}: ${prefix}*`);
      bad.push(...keys.filter((k) => BANNED.test(texts[k])).map((k) => `${file}: ${k}`));
    }
  }
  expect(bad).toEqual([]);
});
