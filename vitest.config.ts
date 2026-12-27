import { defineConfig } from "vitest/config";
import { aliases, textFile, textImport } from "./scripts/aliases.mjs";
import { source } from "./scripts/paths.mjs";

export default defineConfig({
  resolve: {
    alias: [
      { find: textImport, replacement: textFile },
      // 测试里直接引用原文件时也走覆盖版；src/text.ts 自己引用的是原文件
      ...Object.entries(aliases()).map(([find, replacement]) => ({ find, replacement })),
    ],
  },
  server: { fs: { allow: [".", source] } },
  test: { include: ["test/**/*.test.ts"], testTimeout: 60_000, hookTimeout: 180_000 },
});
