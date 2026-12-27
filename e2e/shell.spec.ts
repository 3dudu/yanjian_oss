import { expect, start, test } from "./fixtures.ts";

test("两个页签可切换，标题与胶囊按钮同一行且不重叠", async ({ page }) => {
  await start(page);
  await expect(page.locator(".title-bar")).toHaveText("言件");
  await page.getByRole("button", { name: "我的" }).click();
  await expect(page.locator(".title-bar")).toHaveText("我的");
  await page.getByRole("button", { name: "项目" }).click();
  await expect(page.locator(".title-bar")).toHaveText("言件");
  const bar = (await page.locator(".title-bar").boundingBox())!, text = (await page.locator(".title-text").boundingBox())!;
  expect(bar.y + bar.height / 2).toBe(72); // 胶囊 56–88 的中线
  expect(text.x + text.width).toBeLessThanOrEqual(page.viewportSize()!.width - 95);
  await expect(page.getByText("当前环境不能保存项目")).toHaveCount(0);
});

test("设置刷新后还在", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "我的" }).click();
  const realtime = page.getByRole("switch", { name: "拖动时实时计算" });
  await expect(realtime).toHaveAttribute("aria-checked", "true");
  await realtime.click();
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole("button", { name: "我的" }).click();
  await expect(realtime).toHaveAttribute("aria-checked", "false");
});

test("没有 window.xhs 时照常打开，并说明不能保存", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("当前环境不能保存项目，关闭后不保留")).toBeVisible();
});

test("Worker 起不来时改在主线程，照常打开", async ({ page, errors }) => {
  await start(page, "/?noworker");
  await expect(page.locator(".title-bar")).toHaveText("言件");
  errors.splice(0, errors.length, ...errors.filter((e) => !/worker/i.test(e))); // 被拦下的 Worker 本身会记一条
});
