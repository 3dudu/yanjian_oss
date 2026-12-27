import { test as base, expect, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

export const mock = fileURLToPath(new URL("./mock-xhs.js", import.meta.url));
/** 默认装上假的 window.xhs；任何控制台错误和 CSP 违规都让测试失败 */
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error" && !/GL Driver|GPU stall/.test(m.text())) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await use(errors);
    expect(errors).toEqual([]);
  }, { auto: true }],
});
export { expect };
export async function start(page: Page, url = "/") {
  await page.addInitScript({ path: mock });
  await page.goto(url);
}
