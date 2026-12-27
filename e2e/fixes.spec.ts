import { expect, start, test } from "./fixtures.ts";
import { openSample, pill, screen, subtitle } from "./helpers.ts";

/** Chrome 61 上没有的接口 */
const oldWebView = () => {
  delete (String.prototype as any).trimEnd;
  delete (Element.prototype as any).replaceChildren;
  delete (Blob.prototype as any).arrayBuffer;
};

test("旧内核上操作、测量和出图可用", async ({ page }) => {
  await page.addInitScript(oldWebView);
  await start(page);
  await openSample(page, "空白方块");
  await page.getByRole("button", { name: "分享图片" }).click();
  await expect(page.locator(".share-item img")).toHaveCount(4);
  await page.locator(".share-sheet").getByRole("button", { name: "关闭" }).click();
  await page.locator(".tools").getByRole("button", { name: "测量" }).click();
  await expect(page.locator("#overlay text")).toHaveCount(3);
  await page.locator(".tools").getByRole("button", { name: "测量" }).click();
  await page.getByRole("button", { name: "展开面板" }).click();
  await page.getByRole("tab", { name: "操作" }).click();
  await page.locator(".tiles").first().getByRole("button", { name: "圆角", exact: true }).click();
  await page.getByRole("button", { name: "完成" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
});

test("在首页时后台回收了 Worker，回来打开项目不用等超时", async ({ page }) => {
  await page.addInitScript(() => {
    const all: Worker[] = [], Real = window.Worker;
    (window as any).Worker = function (url: string) { const w = new Real(url); all.push(w); return w; };
    (window as any).recycle = () => all.forEach((w) => w.terminate());
  });
  await start(page);
  await expect(page.locator(".title-bar")).toHaveText("言件");
  await page.evaluate(() => {
    const flip = (hidden: boolean) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); };
    flip(true);
    (window as any).recycle();
    const real = Date.now;
    Date.now = () => real() + 60_000;
    flip(false);
  });
  await openSample(page, "空白方块");
});

test("试一试打开的第二个工作台里测量标注画在自己上面", async ({ page }) => {
  await start(page);
  await openSample(page, "空白方块");
  await page.getByRole("button", { name: "展开面板" }).click();
  await page.getByRole("tab", { name: "操作" }).click();
  await page.locator(".tiles").first().getByRole("button", { name: "圆角", exact: true }).click();
  await page.locator(".op-help").click();
  await screen(page).getByRole("button", { name: "试一试" }).first().click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
  await screen(page).locator(".tools").getByRole("button", { name: "测量" }).click();
  await expect(screen(page).locator(".stage svg text")).toHaveCount(3);
});

test("写盘失败时标题栏显示未保存，恢复后自动保存", async ({ page, errors }) => {
  await start(page);
  await openSample(page, "收纳盒");
  await page.evaluate(() => localStorage.setItem("__full", "1"));
  const slider = screen(page).locator(".param input[type=range]").first(), before = (await pill(page).textContent())!;
  await slider.fill((await slider.getAttribute("max"))!);
  await expect(pill(page)).not.toHaveText(before);
  await expect(subtitle(page)).toHaveText("未保存 · 第 2 步");
  await page.evaluate(() => localStorage.removeItem("__full"));
  await expect(subtitle(page)).toHaveText("已保存 · 第 2 步");
  errors.splice(0, errors.length, ...errors.filter((e) => !/fail quota|\[object Object\]|save failed|JSHandle/.test(e))); // 写失败本身会记日志
});
