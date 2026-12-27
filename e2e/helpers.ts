import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

export const screen = (page: Page) => page.locator(".screen:not(.hidden)");
export const pill = (page: Page) => screen(page).locator(".size-pill");
export const subtitle = (page: Page) => screen(page).locator(".nav-sub");
export const slider = (page: Page) => screen(page).locator(".param input[type=range]").first();
/** 从示例新建；首次会提示项目只存在本机 */
export async function openSample(page: Page, name: string) {
  await page.getByRole("button", { name }).click();
  await page.getByRole("button", { name: "知道了" }).click();
  await expect(subtitle(page)).toHaveText("已保存 · 第 1 步");
}
