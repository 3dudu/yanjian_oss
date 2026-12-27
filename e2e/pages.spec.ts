import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, pill, screen, slider, subtitle } from "./helpers.ts";

const sheet = (page: Page) => screen(page).locator(".sheet-page");
const tool = (page: Page, name: string) => page.locator(".tools").getByRole("button", { name });
const chip = (page: Page, name: string) => sheet(page).getByRole("button", { name, exact: true });
const picture = (page: Page) => sheet(page).locator(".paper img");
const loaded = async (page: Page) => {
  await expect.poll(() => picture(page).evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0)).catch(() => 0)).toBeGreaterThan(0);
  return (await picture(page).getAttribute("src"))!;
};
const saved = (page: Page) => page.evaluate(() => (window as any).__calls.filter((c: any[]) => c[0] === "save"));

test("5 类图纸各出一张图，可切 7 个视角，可缩放和保存到相册", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await tool(page, "图纸").click();
  const seen = new Set([await loaded(page)]);
  expect([...seen][0]).toContain("data:image/svg+xml");
  await expect(chip(page, "轴测图")).toHaveCount(0);
  await page.getByRole("button", { name: "保存到相册" }).click();
  await expect.poll(async () => (await saved(page)).length).toBe(1);
  expect((await saved(page))[0][1]).toContain("data:image/png");

  for (const kind of ["渲染图", "剖面图", "网格图", "刻度图"]) {
    await chip(page, kind).click();
    await expect.poll(async () => seen.has(await loaded(page))).toBe(false);
    seen.add(await loaded(page));
  }
  for (const view of ["四视图", "轴测图", "主视图", "后视图", "左视图", "右视图", "俯视图"]) {
    await chip(page, view).click();
    await expect(chip(page, view)).toHaveClass(/on/);
    await loaded(page);
  }

  const box = (await sheet(page).locator(".paper").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.dblclick(x, y);
  await expect(picture(page)).toHaveAttribute("style", /scale\(2\.5\)/);
  await page.mouse.dblclick(x, y);
  await expect(picture(page)).toHaveAttribute("style", /scale\(1\)/);
  await sheet(page).getByRole("button", { name: "返回" }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(pill(page)).toBeVisible();
});

test("检查页列出各零件的尺寸和壁厚", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await tool(page, "检查").click();
  await expect(sheet(page).getByText("质量检查")).toBeVisible();
  const parts = await sheet(page).locator(".part-report").count();
  expect(parts).toBeGreaterThan(0);
  await expect(sheet(page).getByText("最薄处")).toHaveCount(parts);
  await expect(sheet(page).getByText(/宽 [\d.]+ × 深/)).toHaveCount(parts);
});

test("历史：切换任意一步、存版本、改名、删除版本", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  const before = (await pill(page).textContent())!;
  await slider(page).fill((await slider(page).getAttribute("max"))!);
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  const after = (await pill(page).textContent())!;

  await tool(page, "历史").click();
  const rows = sheet(page).locator(".cell");
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasText: "第 1 步" }).locator(".pick").click();
  await expect(pill(page)).toHaveText(before);
  await expect(page.getByRole("status")).toHaveText("已切换到第 1 步");

  await tool(page, "历史").click();
  await rows.filter({ hasText: "第 2 步" }).locator(".pick").click();
  await expect(pill(page)).toHaveText(after);

  await tool(page, "历史").click();
  await sheet(page).getByRole("button", { name: "保存为版本", exact: true }).first().click();
  await page.getByRole("dialog").getByRole("textbox").fill("定稿");
  await page.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await chip(page, "版本").click();
  await expect(rows).toHaveText([/定稿/]);
  await rows.getByRole("button", { name: "重命名" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("终稿");
  await page.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await expect(rows).toHaveText([/终稿/]);
  await rows.getByRole("button", { name: "删除" }).click();
  await expect(sheet(page).getByText("还没有保存的版本。")).toBeVisible();
});

test("做过的操作在历史里有名称", async ({ page }) => {
  await start(page);
  await openSample(page, "空白方块");
  await page.getByRole("button", { name: "展开面板" }).click();
  await page.getByRole("tab", { name: "操作" }).click();
  await page.locator(".tiles").first().getByRole("button", { name: "圆角", exact: true }).click();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await page.getByRole("button", { name: "收起面板" }).click();
  await tool(page, "历史").click();
  await expect(sheet(page).locator(".cell").first()).toContainText("圆角");
});
