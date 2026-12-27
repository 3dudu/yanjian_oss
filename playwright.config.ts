import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  // 软件 WebGL 生成环境贴图很慢，几个用例并行时会占住主线程几秒
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: { baseURL: "http://localhost:4599", channel: "chrome", viewport: { width: 390, height: 844 }, hasTouch: true, locale: "zh-CN", launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  webServer: { command: "node e2e/serve.mjs", url: "http://localhost:4599", reuseExistingServer: false },
});
