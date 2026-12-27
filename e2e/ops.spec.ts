import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, pill, subtitle } from "./helpers.ts";

const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
const tile = (page: Page, name: string) => page.locator(".tiles").first().getByRole("button", { name, exact: true });
const code = (page: Page) => page.getByRole("textbox", { name: "代码" });
const open = async (page: Page) => { await start(page); await openSample(page, "空白方块"); await page.getByRole("button", { name: "展开面板" }).click(); };

test("圆角：调半径后完成记一步；取消时模型与代码不变", async ({ page }) => {
  await open(page);
  await tab(page, "代码");
  const before = await code(page).inputValue();
  await tab(page, "操作");
  await expect(page.locator(".tile-icon").first()).toHaveJSProperty("complete", true);
  expect(await page.locator(".tile-icon").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await tile(page, "圆角").click();
  await expect(subtitle(page)).toHaveText("正在调整");
  await page.getByRole("button", { name: "取消" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await tab(page, "代码");
  await expect(code(page)).toHaveValue(before);

  await tab(page, "操作");
  await tile(page, "圆角").click();
  const radius = page.locator(".param input[type=range]").first();
  await radius.fill("2");
  await page.getByRole("button", { name: "完成" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await tab(page, "代码");
  await expect(code(page)).toHaveValue(/fillet/);
});

test("只有一个零件时组合功能提示先加零件", async ({ page }) => {
  await open(page);
  await tab(page, "操作");
  await page.locator(".tile.off").first().click();
  await expect(page.getByRole("status")).toHaveText("需要两个零件。先添加一个新零件，再来组合。");
});

test("改代码运行后尺寸变化；写错时显示报错且模型不变；插入只改代码", async ({ page }) => {
  await open(page);
  await tab(page, "代码");
  const before = (await pill(page).first().textContent())!;
  await code(page).fill("part = box(11, 12, 13, z0=0)");
  await page.getByRole("button", { name: "运行" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await expect(page.locator(".size-open")).toHaveText("宽 11.0 × 深 12.0 × 高 13.0 mm");
  expect(before).not.toContain("11.0");

  await code(page).fill("part = box(");
  await page.getByRole("button", { name: "运行" }).click();
  await expect(page.locator(".code-error")).not.toBeEmpty();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await page.getByRole("button", { name: "还原" }).click();
  await expect(code(page)).toHaveValue("part = box(11, 12, 13, z0=0)");

  await page.getByRole("button", { name: "插入" }).click();
  await page.locator(".sheet").getByRole("button", { name: "圆角", exact: true }).first().click();
  await expect(code(page)).toHaveValue(/fillet/);
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await expect(page.getByRole("button", { name: "复制" })).toHaveCount(0);
});
