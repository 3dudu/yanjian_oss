import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, pill } from "./helpers.ts";

const shot = async (page: Page) => { await page.waitForTimeout(300); return (await page.screenshot({ clip: { x: 0, y: 170, width: 300, height: 250 } })).toString("base64"); };
const tool = (page: Page, name: string) => page.locator(".tools").getByRole("button", { name });

test("测量：三条尺寸与尺寸栏一致", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  const [w, d, h] = (await pill(page).textContent())!.match(/[\d.]+/g)!;
  await tool(page, "测量").click();
  await expect(page.locator("#overlay text")).toHaveCount(3);
  const labels = (await page.locator("#overlay text").allTextContents()).join(" ");
  for (const n of [w, d, h]) expect(labels).toContain(n);
  await tool(page, "测量").click();
  await expect(page.locator("#overlay text")).toHaveCount(0);
});

test("剖切：移动、预设、翻转、对着我都改变画面", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  const whole = await shot(page);
  await tool(page, "剖切").click();
  const half = await shot(page);
  expect(half).not.toBe(whole);
  await page.getByRole("slider", { name: "剖切位置" }).fill("20");
  const moved = await shot(page);
  expect(moved).not.toBe(half);
  await page.getByRole("button", { name: "剖切角度" }).click();
  await page.getByRole("button", { name: "侧面", exact: true }).click();
  const side = await shot(page);
  expect(side).not.toBe(moved);
  await expect(page.locator(".cut-value").first()).toHaveText("270°");
  await page.getByRole("button", { name: "保留另一半" }).click();
  await expect(page.locator(".cut-value").first()).toHaveText("90°");
  await page.getByRole("button", { name: "正对屏幕" }).click();
  expect(await shot(page)).not.toBe(side);
  await page.getByRole("slider", { name: "方向" }).fill("45");
  await expect(page.locator(".cut-value").first()).toHaveText("45°");
});

test("显示：四种方式和七个标准视角", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  let last = await shot(page);
  for (const style of ["线框", "透视", "实体 + 网格", "实体"]) {
    await tool(page, "显示").click();
    await page.getByRole("menuitemradio", { name: style, exact: true }).click();
    const now = await shot(page);
    expect(now, style).not.toBe(last);
    last = now;
  }
  await tool(page, "显示").click();
  await expect(page.locator(".menu-view")).toHaveCount(7);
  await page.locator(".menu-view").nth(5).click();
  expect(await shot(page)).not.toBe(last);
});
