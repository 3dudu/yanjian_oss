import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { audit } from "../scripts/audit.mjs";

const made: string[] = [];
const pack = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "audit-"));
  made.push(dir);
  for (const [name, text] of Object.entries({ "index.html": '<script src="app.js"></script>', "app.js": 'var ns="http://www.w3.org/2000/svg"', ...files })) writeFileSync(join(dir, name), text);
  return dir;
};
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("audit", () => {
  test("合规的包没有问题", () => { expect(audit(pack({}))).toEqual([]); });
  test("提示文字里单独的 https:// 不算外链", () => { expect(audit(pack({ "app.js": 'var tip="地址要以 https:// 开头"' }))).toEqual([]); });
  test.each([
    ["font.ttf", "x", /font\.ttf/],
    ["index.html", "<script>alert(1)</script>", /内联脚本/],
    ["index.html", '<body onload="go()">', /on\*/],
    ["app.css", "a{background:url(https://example.com/a.png)}", /外链/],
    ["app.js", 'load("https://example.com/a.js")', /外链/],
    ["app.js", "new Function('1')", /new Function/],
    ["app.js", "new XMLHttpRequest", /XMLHttpRequest/],
    ["app.js", "localStorage.a=1", /localStorage/],
  ])("%s: %s", (name, text, message) => { expect(audit(pack({ [name]: text })).join("\n")).toMatch(message); });
});
