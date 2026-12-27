import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { pill, screen, subtitle } from "./helpers.ts";

const code = (width: number) => `width = ${width}  # [20..80, step=1] mm: 宽\npart = box(width, 30, 10, z0=0)`;
const model = (width: number, reply: string) => ({ text: JSON.stringify({ action: "model", reply, name: "垫块", script: code(width) }) });
const OK = { text: '{"action":"ok"}' };
const queue = (page: Page, items: object[]) => page.evaluate((q) => localStorage.setItem("__ai", q), JSON.stringify(items));
const asked = (page: Page) => page.evaluate(() => (window as any).__calls.filter((c: any[]) => c[0] === "ai").length);
const bubbles = (page: Page) => screen(page).locator(".bubble");

async function generate(page: Page, text: string) {
  await page.getByRole("textbox", { name: "新建项目" }).fill(text);
  await page.getByRole("button", { name: "生成", exact: true }).click();
  await page.getByRole("button", { name: "同意" }).click();
}
async function say(page: Page, text: string) {
  await screen(page).locator(".compose textarea").fill(text);
  await screen(page).getByRole("button", { name: "发送" }).click();
}
async function created(page: Page) {
  await start(page);
  await queue(page, [model(40, "做了一个垫块"), OK]);
  await generate(page, "40 宽的垫块");
  await page.getByRole("button", { name: "知道了" }).click();
  await expect(pill(page)).toHaveText("宽 40.0 × 深 30.0 × 高 10.0 mm");
}

test("一句话生成项目，再改一次记成第 2 步", async ({ page }) => {
  await created(page);
  await expect(bubbles(page)).toHaveText([/40 宽的垫块/, /做了一个垫块/]);
  await expect(bubbles(page).nth(1)).toContainText("40 × 30 × 10 mm");
  await queue(page, [model(50, "加宽到 50"), OK]);
  await say(page, "加宽到 50");
  await expect(pill(page)).toHaveText("宽 50.0 × 深 30.0 × 高 10.0 mm");
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await expect(bubbles(page).nth(3)).toContainText("第 2 步 · 当前");
});

test("回复被截断，几次都不成时说明解决不了，模型不变", async ({ page }) => {
  await created(page);
  const half = { text: '{"action":"model","reply":"好","name":"x","script":"part = box(' };
  await queue(page, [half, half, half, half]);
  await say(page, "加宽到 60");
  await expect(bubbles(page).last()).toContainText("没能生成可用的模型");
  await expect(pill(page)).toHaveText("宽 40.0 × 深 30.0 × 高 10.0 mm");
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
});

test("当天次数用完时说明原因，可以取消", async ({ page }) => {
  await created(page);
  await queue(page, [{ error: "AI_QUOTA_EXCEEDED" }]);
  await say(page, "加宽到 60");
  await expect(screen(page).getByText("今天的 AI 次数已用完，明天再试")).toBeVisible();
  await screen(page).locator(".progress").getByRole("button", { name: "取消" }).click();
  await expect(bubbles(page).last()).toContainText("已取消");
});

test("生成中被关掉，重开后从首页继续并完成", async ({ page }) => {
  await start(page);
  await queue(page, [{ hang: true }]);
  await generate(page, "40 宽的垫块");
  await expect.poll(() => asked(page)).toBe(1);
  await page.waitForTimeout(500); // 等进度落盘
  await queue(page, [model(40, "做了一个垫块"), OK]);
  await page.reload();
  await page.getByRole("button", { name: "继续" }).click();
  await page.getByRole("button", { name: "知道了" }).click();
  await expect(pill(page)).toHaveText("宽 40.0 × 深 30.0 × 高 10.0 mm");
  await expect(bubbles(page)).toHaveCount(2);
});
