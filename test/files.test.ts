import { afterEach, describe, expect, test, vi } from "vitest";
import { newId, ProjectStore, type Revision } from "@wx/project/store.ts";
import { openFiles, xhsDisk, type Disk, type PersistentFiles } from "../src/platform/files.ts";

class Cut extends Error {}
/** 内存里的磁盘。failAt：第几次写操作时断电，写文件断电会留下半个文件 */
class FakeDisk implements Disk {
  data = new Map<string, string>();
  writes: string[] = [];
  ops = 0;
  failAt = Infinity;
  private step(half?: () => void) { if (++this.ops >= this.failAt) { if (this.ops === this.failAt) half?.(); throw new Cut(); } }
  /** 总容量（按 base64 字符算），超出时像真机一样留下半个文件再报错 */
  quota = Infinity;
  /** 路径里含这个的下一次写失败（一次） */
  failWrite = "";
  /** 路径里含这个的读取报 IO 错误 */
  failRead = "";
  get used() { return [...this.data.values()].reduce((n, v) => n + v.length, 0); }
  async exists(p: string) { return this.data.has(p); }
  async read(p: string) { if (this.failRead && p.includes(this.failRead)) throw new Error("io error"); const v = this.data.get(p); if (v === undefined) throw new Error(`no file ${p}`); return v; }
  async write(p: string, b64: string) { this.step(() => this.data.set(p, b64.slice(0, (b64.length >> 3) * 4)));
    if (this.failWrite && p.endsWith(this.failWrite)) { this.failWrite = ""; throw new Error("write failed"); }
    const room = this.quota - this.used + (this.data.get(p)?.length ?? 0);
    if (b64.length > room) { this.data.set(p, b64.slice(0, Math.max(0, room >> 2) * 4)); throw new Error("quota"); } this.data.set(p, b64); this.writes.push(p); }
  async unlink(p: string) { this.step(); this.data.delete(p); }
  async mkdir() {}
  async info() { return { usedBytes: 5, limitBytes: 10, writeChunkMaxBytes: 1e6, readChunkMaxBytes: 1e6 }; }
  clone() { const d = new FakeDisk(); d.data = new Map(this.data); return d; }
}

const rev = (over: Partial<Revision> = {}): Revision => ({ id: newId(), seq: 0, parent: "", script: "part = box(1, 1, 1)", params: {}, holeComp: 0, assets: [], summary: { key: "rev.created", args: { name: "盒子" } }, engineVersion: "1", metrics: { size: [1, 1, 1], volume: 1, watertight: true, triangles: 12 }, createdAt: Date.now(), ...over });
const open = async (disk: Disk | null) => { const files = await openFiles(disk, "/u"); return { files, store: new ProjectStore("/u/projects", files) }; };

describe("持久化文件层", () => {
  test("重新打开后项目、缩略图、回收站都在", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    const keep = a.store.create("盒子", rev()), gone = a.store.create("旧的", rev());
    a.store.rename(keep, "收纳盒 🎁");
    const thumb = new Uint8Array([137, 80, 78, 71, 0, 255, 1, 2, 3]);
    a.store.saveThumbnail(keep, a.store.head(keep)!.id, thumb);
    a.store.trash(gone);
    await a.files.flush();
    const b = await open(disk);
    expect(b.files.persistent).toBe(true);
    expect(b.store.list().map((p) => p.meta.name)).toEqual(["收纳盒 🎁"]);
    expect(b.store.listTrash().map((m) => m.name)).toEqual(["旧的"]);
    expect(b.files.readBytes(b.store.list()[0].thumb)).toEqual(thumb);
  });

  test("落盘途中任意一步断电，重开后是提交前或提交后的完整状态", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    const id = a.store.create("盒子", rev({ script: "old" }));
    a.store.saveChat(id, { messages: [{ id: "m", role: "user", text: "旧" }], pending: null });
    await a.files.flush();
    for (let n = 1; n < 12; n++) {
      const d = disk.clone(), b = await open(d), before = b.store.head(id)!;
      d.failAt = n;
      b.files.onError = () => {}; // 断电本来就会报错
      b.store.commit(id, rev({ script: "new", parent: before.id }));
      b.store.saveChat(id, { messages: [{ id: "m", role: "user", text: "新" }], pending: null });
      await b.files.flush();
      const c = await open(d.clone());
      const pair = [c.store.head(id)?.script, c.store.loadChat(id)?.messages[0].text];
      expect([["old", "旧"], ["new", "新"]], `第 ${n} 步断电`).toContainEqual(pair);
    }
  });

  test("写入失败时报告错误，内存仍可用，下次落盘重试", async () => {
    const disk = new FakeDisk(), a = await open(disk), errors: unknown[] = [];
    a.files.onError = (e) => errors.push(e);
    disk.failAt = 1;
    const id = a.store.create("盒子", rev());
    await a.files.flush();
    expect(errors.length).toBeGreaterThan(0);
    expect(a.store.list()).toHaveLength(1);
    disk.failAt = Infinity;
    await a.files.flush();
    expect((await open(disk)).store.meta(id)?.name).toBe("盒子");
  });

  test("存满以后删掉项目能腾出空间，之后照常保存", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.files.onError = () => {};
    const big = a.store.create("大", rev({ script: "x".repeat(4000) })), keep = a.store.create("小", rev());
    await a.files.flush();
    disk.quota = disk.used + 600;
    a.files.mkdir("/u/x");
    a.files.write("/u/x/new", "y".repeat(2000));
    await a.files.flush();
    a.store.trash(big);
    a.store.emptyTrash();
    await a.files.flush();
    const b = await open(disk);
    expect(b.store.list().map((p) => p.meta.id)).toEqual([keep]);
    expect(b.files.readText("/u/x/new")).toBe("y".repeat(2000));
  });

  test("存满时改名不会把原文件删掉", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.files.onError = () => {};
    a.files.mkdir("/u/x");
    a.files.write("/u/x/a", "原内容".repeat(100));
    await a.files.flush();
    disk.quota = disk.used;
    a.files.rename("/u/x/a", "/u/x/b");
    await a.files.flush();
    const b = await open(disk);
    expect(b.files.exists("/u/x/a") || b.files.exists("/u/x/b")).toBe(true);
  });

  test("放不下的缩略图不会一直挡住其他保存", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.files.onError = () => {};
    disk.quota = 2000;
    a.files.mkdir("/u/p/cache");
    a.files.write("/u/p/cache/t.png", new Uint8Array(4000).buffer);
    await a.files.flush();
    a.files.write("/u/p/settings.json", "{}");
    await a.files.flush();
    expect((await open(disk)).files.readText("/u/p/settings.json")).toBe("{}");
  });

  test("备份清单写失败后再被强杀，不会串文件", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.files.onError = () => {};
    a.files.mkdir("/u/x");
    a.files.write("/u/x/a", "A0");
    await a.files.flush();
    a.files.write("/u/x/a", "A1");
    disk.failWrite = "manifest.bak.json";
    await a.files.flush();
    a.files.write("/u/x/c", "C1");
    a.files.remove("/u/x/a"); // 重试时让别的文件先分到编号
    a.files.write("/u/x/a", "A2");
    disk.failWrite = "manifest.json"; // 重试时只写了数据块就被关掉
    await a.files.flush();
    const b = await open(disk.clone());
    expect(["A1", "A2"]).toContain(b.files.readText("/u/x/a"));
  });

  test("某个文件一时读不出来时不从清单里删掉", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.files.mkdir("/u/x");
    a.files.write("/u/x/a", "A");
    await a.files.flush();
    disk.failRead = "/blob/";
    const b = await open(disk);
    b.files.mkdir("/u/x");
    b.files.write("/u/x/b", "B");
    await b.files.flush();
    disk.failRead = "";
    const c = await open(disk);
    expect([c.files.readText("/u/x/a"), c.files.readText("/u/x/b")]).toEqual(["A", "B"]);
  });

  test("清单读不出来时拒绝打开，不覆盖原数据", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    a.store.create("盒子", rev());
    await a.files.flush();
    const before = new Map(disk.data);
    disk.failRead = "manifest";
    await expect(open(disk)).rejects.toThrow("读取");
    expect(disk.data).toEqual(before);
  });

  test("写失败后自动重试，期间标记为未保存", async () => {
    vi.useFakeTimers();
    const disk = new FakeDisk(), a = await open(disk), seen: boolean[] = [];
    a.files.onError = () => {};
    a.files.watch(() => seen.push(a.files.failed));
    disk.failWrite = "manifest.json";
    a.files.mkdir("/u/x");
    a.files.write("/u/x/a", "A");
    await vi.advanceTimersByTimeAsync(500);
    expect(a.files.failed).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(a.files.failed).toBe(false);
    expect(seen).toEqual([true, false]);
    expect((await openFiles(disk, "/u")).readText("/u/x/a")).toBe("A");
    vi.useRealTimers();
  });

  test("删除的文件在磁盘上也删掉", async () => {
    const disk = new FakeDisk(), a = await open(disk);
    const id = a.store.create("盒子", rev());
    a.store.trash(id);
    await a.files.flush();
    a.store.emptyTrash();
    await a.files.flush();
    expect([...disk.data.keys()].filter((p) => p.includes("/blob/"))).toEqual([]);
  });

  test("同一文件连续改 100 次只落盘一次，且不需要手动 flush", async () => {
    vi.useFakeTimers();
    const disk = new FakeDisk(), a = await open(disk);
    a.files.mkdir("/u/x");
    for (let i = 0; i < 100; i++) a.files.write("/u/x/a.json", String(i));
    await vi.advanceTimersByTimeAsync(1000);
    expect(disk.writes.filter((p) => p.includes("/blob/"))).toHaveLength(1);
    expect((await openFiles(disk, "/u")).readText("/u/x/a.json")).toBe("99");
    vi.useRealTimers();
  });

  test("没有文件系统时只存内存", async () => {
    const a = await open(null);
    a.store.create("盒子", rev());
    await a.files.flush();
    expect(a.files.persistent).toBe(false);
    expect(a.store.list()).toHaveLength(1);
    expect(await a.files.usage()).toBeNull();
    expect(await (await open(new FakeDisk())).files.usage()).toEqual({ used: 5, limit: 10 });
  });
});

describe("小红书文件系统", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("旧客户端没有文件接口时返回 null", async () => {
    vi.stubGlobal("window", { xhs: { miniTool: {} } });
    expect(await xhsDisk()).toBeNull();
  });

  test("超过分块上限时分次写和读，内容不变", async () => {
    const stored = new Map<string, Buffer>(), calls: string[] = [];
    vi.stubGlobal("window", { xhs: { miniTool: {
      getFileStorageInfo: async () => ({ usedBytes: 0, limitBytes: 100, writeChunkMaxBytes: 8, readChunkMaxBytes: 8 }),
      writeFile: async ({ filePath, data }: any) => { calls.push("write"); stored.set(filePath, Buffer.from(data, "base64")); },
      appendFile: async ({ filePath, data }: any) => { calls.push("append"); stored.set(filePath, Buffer.concat([stored.get(filePath)!, Buffer.from(data, "base64")])); },
      readFile: async ({ filePath, position = 0, length }: any) => { const all = stored.get(filePath)!, part = all.subarray(position, position + length); return { data: part.toString("base64"), eof: position + part.length >= all.length }; },
      unlink: async () => {}, mkdir: async () => { throw new Error("exists"); }, statFile: async ({ filePath }: any) => { if (!stored.has(filePath)) throw new Error("no file"); return {}; },
    } } });
    const disk = (await xhsDisk())!, data = Buffer.from("0123456789abcdefghij").toString("base64");
    await disk.mkdir("/d");
    await disk.write("/d/f", data);
    expect(calls).toEqual(["write", "append", "append", "append"]);
    expect(await disk.read("/d/f")).toBe(data);
  });
});
