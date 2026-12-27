import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, pill, screen, slider } from "./helpers.ts";

const tab = (page: Page, name: string) => page.locator(".tabbar").getByRole("button", { name }).click();
const sw = (page: Page, name: string) => screen(page).getByRole("switch", { name });
/** 只拖不松手：发 input，不发 change */
const dragOnly = (page: Page) => slider(page).evaluate((r: HTMLInputElement) => { r.value = r.max; r.dispatchEvent(new Event("input", { bubbles: true })); });

for (const live of [true, false]) {
  test(`实时计算${live ? "打开时拖动就重算" : "关闭后松手才重算"}`, async ({ page }) => {
    await start(page);
    await tab(page, "我的");
    await expect(sw(page, "拖动时实时计算")).toBeChecked();
    if (!live) await sw(page, "拖动时实时计算").click();
    await tab(page, "项目");
    await openSample(page, "收纳盒");
    const before = (await pill(page).textContent())!;
    await dragOnly(page);
    if (live) await expect(pill(page)).not.toHaveText(before);
    else {
      await page.waitForTimeout(1500);
      await expect(pill(page)).toHaveText(before);
      await slider(page).dispatchEvent("change");
      await expect(pill(page)).not.toHaveText(before);
    }
  });
}

test("关掉 AI 对话后再生成会重新征求同意", async ({ page }) => {
  await start(page);
  await tab(page, "我的");
  await sw(page, "AI 对话").click();
  await page.getByRole("button", { name: "同意" }).click();
  await expect(sw(page, "AI 对话")).toBeChecked();
  await sw(page, "AI 对话").click();
  await expect(sw(page, "AI 对话")).not.toBeChecked();
  await tab(page, "项目");
  await page.getByRole("textbox", { name: "新建项目" }).fill("盒子");
  await page.getByRole("button", { name: "生成", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("使用 AI 对话");
});

test("回收站计数、隐私、许可和版本号", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await screen(page).getByRole("button", { name: "返回" }).click();
  await page.getByRole("button", { name: "更多" }).click();
  await page.getByRole("menuitem", { name: "删除" }).click();
  await tab(page, "我的");
  const trash = screen(page).getByRole("button", { name: /回收站/ });
  await expect(trash).toContainText("1");
  await trash.click();
  await screen(page).getByRole("button", { name: "恢复" }).click();
  await screen(page).getByRole("button", { name: "返回" }).click();
  await expect(trash).toContainText("保留 30 天");

  await screen(page).getByRole("button", { name: "隐私政策" }).click();
  await expect(screen(page).getByText("只保存在这台手机上")).toBeVisible();
  await screen(page).getByRole("button", { name: "返回" }).click();
  await screen(page).getByRole("button", { name: "开源许可" }).click();
  for (const name of ["Sculta", "Noto Sans SC", "three.js", "Preact"]) await expect(screen(page).getByText(name, { exact: false }).first()).toBeVisible();
  await screen(page).getByRole("button", { name: "返回" }).click();
  await expect(screen(page).getByText("1.0.0")).toBeVisible();
});

test("开源许可页给出本应用源代码地址", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "我的" }).click();
  await page.getByRole("button", { name: /开源|许可/ }).click();
  await expect(page.getByText("github.com/3dudu/yanjian_oss")).toBeVisible();
});
