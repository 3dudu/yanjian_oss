import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { screen, subtitle } from "./helpers.ts";

async function open(page: Page) {
  await start(page);
  await page.getByRole("button", { name: "我的" }).click();
  await page.getByRole("button", { name: "帮助" }).click();
}

test("目录、搜索、功能页、试一试建出项目", async ({ page }) => {
  await open(page);
  await expect(screen(page).getByText("做出第一个零件")).toBeVisible();
  await expect(screen(page).getByText("导出和打印")).toHaveCount(0);
  expect(await screen(page).locator(".tile-icon").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await screen(page).getByRole("textbox", { name: "搜索帮助" }).fill("圆角");
  await screen(page).getByRole("button", { name: /^圆角 边和面/ }).click();
  await expect(screen(page).locator(".h1")).toHaveText("圆角");
  await screen(page).getByRole("button", { name: "试一试" }).first().click();
  await page.getByRole("button", { name: "知道了" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await screen(page).getByRole("button", { name: "返回" }).click();
  await expect(screen(page).locator(".h1")).toHaveText("圆角");
});

test("操作面板里的帮助打开这项功能的说明", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "空白方块" }).click();
  await page.getByRole("button", { name: "知道了" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await page.getByRole("button", { name: "展开面板" }).click();
  await page.getByRole("tab", { name: "操作" }).click();
  await page.locator(".tiles").first().getByRole("button", { name: "圆角", exact: true }).click();
  await page.locator(".op-help").click();
  await expect(screen(page).locator(".h1")).toHaveText("圆角");
});
