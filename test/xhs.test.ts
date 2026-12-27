import { afterEach, expect, test, vi } from "vitest";
import * as xhs from "../src/platform/xhs.ts";

afterEach(() => vi.unstubAllGlobals());

test("没有 window.xhs 时给出明确结果而不是崩溃", async () => {
  vi.stubGlobal("window", {});
  expect(xhs.available()).toBe(false);
  expect(await xhs.userDataPath()).toBeNull();
  expect(await xhs.insets()).toEqual({ top: 0, bottom: 0, capsule: 0 });
  await expect(xhs.saveImage("data:image/png;base64,AA")).rejects.toThrow(xhs.UnsupportedError);
  await expect(xhs.generateText({})).rejects.toThrow(xhs.UnsupportedError);
  xhs.vibrate();
});

test("发笔记：图片先落临时文件，标题截到 20 字、正文截到 1000 字", async () => {
  const sent: any[] = [];
  vi.stubGlobal("window", { xhs: { miniTool: { writeTempFile: async ({ data }: any) => ({ filePath: `tmp:${data.slice(-2)}` }), postNote: async (o: any) => { sent.push(o); } } } });
  await xhs.postNote({ title: "字".repeat(30), content: "文".repeat(1200), images: ["data:image/png;base64,AA", "data:image/png;base64,BB"] });
  expect([...sent[0].title]).toHaveLength(20);
  expect([...sent[0].content]).toHaveLength(1000);
  expect(sent[0].pageType).toBe("photo_publish");
  expect(sent[0].mediaInfo.image_resources).toEqual([{ url: "tmp:AA" }, { url: "tmp:BB" }]);
});

test("胶囊左侧那一行：标题栏与胶囊居中对齐，右边让出胶囊", async () => {
  const stub = (capsule: object) => vi.stubGlobal("window", { innerWidth: 390, xhs: { miniTool: { getWindowInfo: async () => ({ safeArea: { top: 47 }, screenHeight: 844, menuButtons: { capsule } }) } } });
  stub({ left: 295, top: 56, width: 87, height: 32, bottom: 88 });
  expect(await xhs.insets()).toMatchObject({ top: 50, capsule: 103 });
  stub({ width: 87, height: 32, bottom: 88 }); // 位置信息不全：整行下移
  expect(await xhs.insets()).toMatchObject({ top: 88, capsule: 0 });
});

test("顶部避让取胶囊按钮下沿；取不到时用保底值", async () => {
  vi.stubGlobal("window", { xhs: { miniTool: { getWindowInfo: async () => ({ safeArea: { top: 47 }, screenHeight: 844, menuButtons: { capsule: { width: 87, height: 32, bottom: 88 } } }) } } });
  expect((await xhs.insets()).top).toBe(88);
  vi.stubGlobal("window", { xhs: { miniTool: {} } });
  expect((await xhs.insets()).top).toBe(76);
});
