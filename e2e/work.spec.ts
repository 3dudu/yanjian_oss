import type { Page } from "@playwright/test";
import { expect, start, test } from "./fixtures.ts";
import { openSample, pill, subtitle, slider } from "./helpers.ts";

const original = async (page: Page) => (await pill(page).textContent())!;

test("打开示例、拖滑杆记成一步、撤销、返回列表有缩略图、重开尺寸一致", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await expect(pill(page)).toContainText("宽");
  const before = await original(page);

  const first = slider(page);
  await first.fill((await first.getAttribute("max"))!);
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  await expect(pill(page)).not.toHaveText(before);
  await page.getByRole("button", { name: "撤销" }).click();
  await expect(pill(page)).toHaveText(before);
  await page.getByRole("button", { name: "撤销" }).click();
  await expect(page.getByRole("status")).toBeVisible(); // 已是第一步

  await page.waitForTimeout(1200); // 缩略图在停下来之后才画
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page.locator(".row img.thumb")).toHaveCount(1);
  await page.locator(".row .open").click();
  await expect(pill(page)).toHaveText(before);
});

test("在输入框里填数字；超出范围时还原", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  const input = page.locator(".param .number").first(), was = await input.inputValue(), max = await slider(page).evaluate((r: HTMLInputElement) => r.max);
  await input.fill("99999");
  await input.blur();
  await expect(input).toHaveValue(was);
  await input.fill(String(Number(was) + 5));
  await input.blur();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  expect(max).not.toBe("0");
});

test("后台很久回来后引擎重建，仍能调参", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await page.evaluate(() => {
    const flip = (hidden: boolean) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); };
    flip(true);
    const real = Date.now;
    Date.now = () => real() + 60_000;
    flip(false);
  });
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await slider(page).fill((await slider(page).getAttribute("max"))!);
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
});

test("Worker 起不来时同样能建模和调参", async ({ page, errors }) => {
  await start(page, "/?noworker");
  await openSample(page, "收纳盒");
  await slider(page).fill((await slider(page).getAttribute("max"))!);
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  errors.splice(0, errors.length, ...errors.filter((e) => !/worker/i.test(e)));
});

test("拖动把手展开和收起面板", async ({ page }) => {
  await start(page);
  await openSample(page, "收纳盒");
  const panel = page.locator(".panel"), low = (await panel.boundingBox())!.height;
  await page.getByRole("button", { name: "展开面板" }).click();
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(low * 1.8);
  await page.getByRole("button", { name: "返回" }).click(); // 先收起面板，不离开
  await expect.poll(async () => (await panel.boundingBox())!.height).toBeCloseTo(low, 0);
});
