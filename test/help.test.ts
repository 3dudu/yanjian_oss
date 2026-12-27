import { beforeAll, describe, expect, test } from "vitest";
import { helpData } from "../scripts/help.mjs";

let help: Awaited<ReturnType<typeof helpData>>;
beforeAll(async () => { help = await helpData(); });

describe("帮助数据", () => {
  test("标题、正文和示例都不提打印、导出、导入等", () => {
    const text = JSON.stringify(help.data);
    expect(text.match(/.{0,20}(打印|切片|导出|导入|微信|复制).{0,20}/g)).toBeNull();
  });
  test("目录、链接、图片都指向存在的内容", () => {
    const { nav, ops, pages } = help.data;
    for (const id of [...Object.values(nav).flat(), ...ops.map((op) => `op-${op}`)]) expect(pages[id], id).toBeDefined();
    for (const [id, p] of Object.entries(pages)) for (const b of p.blocks) {
      for (const l of b.links ?? []) expect(pages[l.id], `${id} → ${l.id}`).toBeDefined();
      if (b.img) expect(help.images[`${b.img}.png`], `${id} ${b.img}`).toBeDefined();
    }
    for (const op of ops) expect(help.images[`${op}.png`], op).toBeDefined();
  });
});
