import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { EngineAdapter } from "@web3d/engine/adapter.ts";
import { compactSystem, fit, shrink } from "../src/ai/prompt.ts";
import { source } from "../scripts/paths.mjs";

let spec = "";
beforeAll(async () => { spec = (await EngineAdapter.create(readFileSync(`${source}/apps/wechat/engine/sculta.wasm`))).spec(""); });

describe("compactSystem", () => {
  test("放得进内置模型的限额，保留建模规则", () => {
    const s = compactSystem(spec);
    expect(s.length).toBeLessThanOrEqual(9000);
    expect(s).not.toMatch(/printer/i);
    expect(s).not.toContain("# Parts that work together");
    expect(s).toContain("box(");
    expect(s).toContain("cn.ttf");
    expect(s).toContain("1500 tokens");
    expect(s.split("# Examples of scripts that work")[1].match(/^## \w+/gm)).toEqual(["## box"]);
  });
  test("上游提示词结构变了就报错", () => {
    expect(() => shrink("# Common dimensions (diameter)\n# Examples of scripts that work")).toThrow(/Parts that work together/);
  });
});

const size = (ms: { content: string }[]) => ms.reduce((n, m) => n + m.content.length, 0);
const first = (history: number) => `User language: zh-Hans\n\nRecent conversation:\nuser: ${"旧".repeat(history)}\n\nassistant: 好\n\nThere is no current model. Create a new one.\n\nRequest: 盒子`;
const turn = (role: "user" | "assistant", n: number) => ({ role, content: "x".repeat(n) });

describe("fit", () => {
  const system = "s".repeat(9000);
  test("放得下时原样带上系统提示词", () => {
    const out = fit(system, [{ role: "user", content: first(10) }])!;
    expect(out).toEqual([{ role: "system", content: system }, { role: "user", content: first(10) }]);
  });
  test("超长时先删最近对话", () => {
    const out = fit(system, [{ role: "user", content: first(4000) }])!;
    expect(out[1].content).toBe("User language: zh-Hans\n\nThere is no current model. Create a new one.\n\nRequest: 盒子");
    expect(size(out)).toBeLessThanOrEqual(12000);
  });
  test("仍超长时只留第一条和最后两条", () => {
    const messages = [{ role: "user" as const, content: first(10) }, turn("assistant", 1500), turn("user", 1500), turn("assistant", 500), turn("user", 500)];
    const out = fit(system, messages)!;
    expect(out.length).toBe(4);
    expect(out.slice(2)).toEqual(messages.slice(-2));
    expect(size(out)).toBeLessThanOrEqual(12000);
  });
  test("超过 40 条也要裁", () => {
    const out = fit(system, [{ role: "user", content: "a" }, ...Array.from({ length: 44 }, (_, i) => turn(i % 2 ? "user" : "assistant", 1))])!;
    expect(out.length).toBeLessThanOrEqual(40);
  });
  test("怎么裁都放不下返回 null", () => { expect(fit(system, [{ role: "user", content: "x".repeat(4000) }])).toBeNull(); });
});
