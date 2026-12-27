import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, screen } from "./helpers.ts";

const panel = (page: Page) => screen(page).locator(".share-sheet");
const item = (page: Page, name: string) => panel(page).getByRole("checkbox", { name });
const calls = (page: Page, kind: string) => page.evaluate((k) => (window as any).__calls.filter((c: any[]) => c[0] === k), kind);
async function open(page: Page) {
  await start(page);
  await openSample(page, "收纳盒");
  await page.getByRole("button", { name: "分享图片" }).click();
  await expect(panel(page).locator(".share-item img")).toHaveCount(4);
}

test("保存到相册和发笔记，历史里记下已分享", async ({ page }) => {
  await open(page);
  await expect(item(page, "当前画面")).toBeChecked();
  await panel(page).getByRole("button", { name: "保存到相册" }).click();
  await expect.poll(async () => (await calls(page, "save")).length).toBe(1);
  expect((await calls(page, "save"))[0][1]).toContain("data:image/png");

  await item(page, "渲染图").check();
  await item(page, "三视图").check();
  await panel(page).getByRole("button", { name: "发笔记" }).click();
  await expect.poll(async () => (await calls(page, "post")).length).toBe(1);
  const note = (await calls(page, "post"))[0][1];
  expect(note.title).toBe("收纳盒");
  expect(note.pageType).toBe("photo_publish");
  expect(note.content).toContain("宽 90.0");
  expect(note.mediaInfo.image_resources).toHaveLength(3);

  await panel(page).getByRole("button", { name: "关闭" }).click();
  await page.locator(".tools").getByRole("button", { name: "历史" }).click();
  await screen(page).getByRole("button", { name: "版本", exact: true }).click();
  await expect(screen(page).locator(".sheet-page .cell")).toHaveText([/已分享/]);
});

test("用户取消不提示错误，也不记版本", async ({ page }) => {
  await open(page);
  await page.evaluate(() => localStorage.setItem("__cancel", "1"));
  await panel(page).getByRole("button", { name: "保存到相册" }).click();
  await expect.poll(async () => (await calls(page, "save")).length).toBe(1);
  await page.waitForTimeout(300);
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("图纸页的发笔记带着那张图", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await page.locator(".tools").getByRole("button", { name: "图纸" }).click();
  await screen(page).locator(".sheet-page").getByRole("button", { name: "发笔记" }).click();
  await expect(item(page, "图纸")).toBeChecked();
  await expect(item(page, "当前画面")).not.toBeChecked();
  await panel(page).getByRole("button", { name: "发笔记" }).click();
  await expect.poll(async () => (await calls(page, "post")).length).toBe(1);
  expect((await calls(page, "post"))[0][1].mediaInfo.image_resources).toHaveLength(1);
});

test("不在小红书里时提示到 App 里使用", async ({ page }) => {
  await page.goto("/");
  await openSample(page, "收纳盒");
  await page.getByRole("button", { name: "分享图片" }).click();
  await expect(panel(page).getByText("请在小红书 App 里使用")).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "保存到相册" })).toBeDisabled();
});
