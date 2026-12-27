// 用应用自己的存储代码在 Node 里造数据，写进假文件系统
import type { Page } from "@playwright/test";
import { newId, ProjectStore, type Revision } from "@wx/project/store.ts";
import { openFiles, type Disk } from "../src/platform/files.ts";

export const revision = (script: string, over: Partial<Revision> = {}): Revision => ({ id: newId(), seq: 0, parent: "", script, params: {}, holeComp: 0, assets: [], summary: { key: "rev.created", args: { name: "x" } }, engineVersion: "0", metrics: { size: [40, 30, 20], volume: 1, watertight: true, triangles: 12 }, createdAt: Date.now(), ...over });

export async function seed(page: Page, fill: (store: ProjectStore) => void, used?: number) {
  const data = new Map<string, string>();
  const disk: Disk = { async read(p) { const v = data.get(p); if (v === undefined) throw new Error("no file"); return v; }, async write(p, v) { data.set(p, v); }, async unlink(p) { data.delete(p); }, async exists(p) { return data.has(p); }, async mkdir() {}, async info() { return null; } };
  const files = await openFiles(disk, "/data");
  fill(new ProjectStore("/data/projects", files));
  await files.flush();
  await page.addInitScript(({ entries, used }) => {
    if (localStorage.getItem("__seeded")) return;
    localStorage.setItem("__seeded", "1");
    for (const [k, v] of entries) localStorage.setItem(`__fs:${k}`, v);
    if (used) localStorage.setItem("__used", String(used));
  }, { entries: [...data], used });
}
