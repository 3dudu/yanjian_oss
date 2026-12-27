import { expect, start, test } from "./fixtures.ts";
import { revision, seed } from "./seed.ts";

const two = () => (store: import("@wx/project/store.ts").ProjectStore) => {
  store.create("收纳盒", revision("part = box(1,1,1)", { createdAt: Date.now() - 1000 }));
  store.create("手机支架", revision("part = box(2,2,2)"));
};
const names = (page: import("@playwright/test").Page) => page.locator(".row .name");
const more = async (page: import("@playwright/test").Page, row: number, action: string) => {
  await page.getByRole("button", { name: "更多" }).nth(row).click();
  await page.getByRole("menuitem", { name: action }).click();
};

test("没有项目时给出提示和全部示例，点示例进工作台", async ({ page }) => {
  await start(page);
  await expect(page.getByText("还没有项目。从下面的示例开始。")).toBeVisible();
  await expect(page.locator(".sample")).toHaveCount(8);
  expect(await page.locator(".shot").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.locator(".sample").first().click();
  await expect(page.locator(".screen:not(.hidden) .nav-name")).not.toBeEmpty();
});

test("搜索、改名、复制、删除、恢复、清空，刷新后仍在", async ({ page }) => {
  await seed(page, two());
  await start(page);
  await expect(names(page)).toHaveText(["手机支架", "收纳盒"]);
  await page.getByRole("textbox", { name: "搜索项目" }).fill("收纳");
  await expect(names(page)).toHaveText(["收纳盒"]);
  await page.getByRole("textbox", { name: "搜索项目" }).fill("没有的");
  await expect(page.getByText("没有找到“没有的”")).toBeVisible();
  await page.getByRole("textbox", { name: "搜索项目" }).fill("");

  await more(page, 0, "重命名");
  await page.getByRole("textbox", { name: "项目名称" }).fill("新支架");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(names(page)).toHaveText(["新支架", "收纳盒"]);
  await more(page, 1, "复制");
  await expect(names(page)).toHaveText(["收纳盒 副本", "新支架", "收纳盒"]);
  await more(page, 0, "删除");
  await expect(names(page)).toHaveText(["新支架", "收纳盒"]);

  await page.waitForTimeout(500);
  await page.reload();
  await expect(names(page)).toHaveText(["新支架", "收纳盒"]);
  await page.getByRole("button", { name: "我的" }).click();
  await page.getByRole("button", { name: /回收站/ }).click();
  await page.getByRole("button", { name: "恢复" }).click();
  await expect(page.getByText("回收站是空的")).toBeVisible();
  await page.getByRole("button", { name: "返回" }).click();
  await page.getByRole("button", { name: "项目" }).click();
  await expect(names(page)).toHaveCount(3);

  await more(page, 0, "删除");
  await page.getByRole("button", { name: "我的" }).click();
  await page.getByRole("button", { name: /回收站/ }).click();
  await page.getByRole("button", { name: "清空回收站" }).click();
  await page.getByRole("button", { name: "删除", exact: true }).click();
  await expect(page.getByText("回收站是空的")).toBeVisible();
});

test("空间超过八成时提醒", async ({ page }) => {
  await seed(page, two(), 9e6);
  await start(page);
  await expect(page.getByText("空间快满了")).toBeVisible();
});
