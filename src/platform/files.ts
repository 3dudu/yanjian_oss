// 项目存储要求同步读写，小红书只有异步接口：文件整份放在内存里，改动在后台落盘。
// 落盘是写时复制：改过的文件写成新的数据块 → 换清单（两份） → 删旧块。任何时刻断电，重开后都是上一次或这一次的完整状态
import type { Files } from "@wx/project/files.ts";

export interface DiskInfo { usedBytes: number; limitBytes: number; writeChunkMaxBytes: number; readChunkMaxBytes: number }
/** 内容一律用 base64 传 */
export interface Disk {
  read(path: string): Promise<string>;
  write(path: string, base64: string): Promise<void>;
  unlink(path: string): Promise<void>;
  mkdir(dir: string): Promise<void>;
  info(): Promise<DiskInfo | null>;
  /** 读失败时用来区分“没有这个文件”和“一时读不出来” */
  exists(path: string): Promise<boolean>;
}
export interface PersistentFiles extends Files {
  readonly persistent: boolean;
  /** 立即落盘。失败时不抛异常，交给 onError，下次再试 */
  flush(): Promise<void>;
  onError: (e: unknown) => void;
  /** 有改动还没能写进磁盘；会自动重试 */
  readonly failed: boolean;
  /** failed 变化时通知，返回取消订阅 */
  watch(f: () => void): () => void;
  usage(): Promise<{ used: number; limit: number } | null>;
}

/** 相对路径 → 数据块编号、是否二进制 */
type Entry = [id: number, binary: 0 | 1];
interface Manifest { v: 1; next: number; files: Record<string, Entry>; /** 可以删掉的旧块 */ trash: number[] }

/** 改动后多久落盘；期间的改动合并成一次 */
const DELAY_MS = 200;
const RETRY_MS = 5_000, READ_TRIES = 3;
const CHUNK = 0x8000;

function toBase64(data: string | Uint8Array): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let s = "";
  for (let i = 0; i < bytes.length; i += CHUNK) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const parse = (b64: string): Manifest | null => {
  try { const m = JSON.parse(new TextDecoder().decode(fromBase64(b64))); return m?.v === 1 && m.files ? m : null; } catch { return null; }
};

export async function openFiles(disk: Disk | null, root: string): Promise<PersistentFiles> {
  const data = new Map<string, string | Uint8Array>(), dirs = new Set<string>();
  const blob = (id: number) => `${root}/blob/${id}`, lists = [`${root}/manifest.json`, `${root}/manifest.bak.json`];
  const addDirs = (dir: string) => { const parts = dir.split("/"); parts.forEach((_, i) => dirs.add(parts.slice(0, i + 1).join("/"))); };
  addDirs(root);

  /** 磁盘上现在的清单 */
  let saved: Manifest = { v: 1, next: 1, files: {}, trash: [] };
  /** 读出来返回内容，文件不存在返回 null，存在但读不出来时抛错 */
  async function load(path: string): Promise<string | null> {
    for (let left = READ_TRIES - 1; ; left--) {
      try { return await disk!.read(path); } catch (e) {
        if (!(await disk!.exists(path))) return null;
        if (!left) throw e;
      }
    }
  }
  if (disk) {
    await disk.mkdir(`${root}/blob`).catch(() => {}); // 已经有了
    let found: Manifest | null = null, broken: unknown;
    for (const path of lists) {
      try { const text = await load(path); found = text === null ? null : parse(text); } catch (e) { broken = e; }
      if (found) break;
    }
    if (!found && broken) { // 当成空的打开会在下次保存时覆盖掉原有项目
      console.error(broken);
      throw new Error("读取项目失败，请关闭小工具后重新打开");
    }
    if (found) {
      saved = found;
      for (const [rel, [id, binary]] of Object.entries(saved.files)) {
        const path = `${root}/${rel}`;
        try {
          const text = await load(blob(id));
          if (text === null) { delete saved.files[rel]; continue; }
          const bytes = fromBase64(text);
          data.set(path, binary ? bytes : new TextDecoder().decode(bytes));
          addDirs(path.slice(0, path.lastIndexOf("/")));
        } catch (e) { console.warn("unreadable file", rel, e); } // 清单里保留，下次打开再读
      }
    }
  }

  const dirty = new Set<string>(), removed = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined, tail: Promise<void> = Promise.resolve();
  const change = () => { if (disk) timer ??= setTimeout(() => void files.flush(), DELAY_MS); };
  const put = (path: string, value: string | Uint8Array) => { data.set(path, value); dirty.add(path); removed.delete(path); change(); };
  const drop = (path: string) => { data.delete(path); dirty.delete(path); removed.add(path); change(); };

  /** 改名的目标 → 原路径：新文件没写成时不能先删原文件 */
  const renamed = new Map<string, string>();
  const rel = (path: string) => path.slice(root.length + 1);

  async function commit(changed: [string, string | Uint8Array][], gone: string[]): Promise<void> {
    const next: Manifest = { v: 1, next: saved.next, files: { ...saved.files }, trash: [] };
    const old: number[] = [...saved.trash], made: number[] = [];
    try {
      for (const [path, value] of changed) {
        const was = next.files[rel(path)], id = next.next++;
        if (was) old.push(was[0]);
        made.push(id);
        await disk!.write(blob(id), toBase64(value));
        next.files[rel(path)] = [id, typeof value === "string" ? 0 : 1];
      }
    } catch (e) { // 清单还没动，写了一半的块可以直接删掉腾地方
      saved.next = next.next;
      for (const id of made) await disk!.unlink(blob(id)).catch(() => {});
      throw e;
    }
    for (const path of gone) { const was = next.files[rel(path)]; if (was) old.push(was[0]); delete next.files[rel(path)]; }
    next.trash = old;
    try {
      const text = toBase64(JSON.stringify(next));
      for (const path of lists) await disk!.write(path, text);
    } catch (e) { // 主清单可能已经指向新块：编号不能再用，下次提交成功后再删
      saved.next = next.next;
      saved.trash = [...saved.trash, ...made];
      throw e;
    }
    saved = next;
    // 删不掉只是多占地方，记在清单里下次再删
    const left: number[] = [];
    for (const id of old) await disk!.unlink(blob(id)).catch(() => { left.push(id); });
    saved.trash = left;
  }

  async function save(): Promise<void> {
    if (!disk || (!dirty.size && !removed.size)) return;
    const changed = [...dirty].map((path): [string, string | Uint8Array] => [path, data.get(path)!]), gone = [...removed];
    dirty.clear(); removed.clear();
    try {
      try { await commit(changed, gone); } catch (e) {
        // 多半是存满了：先只提交删除腾出空间，再写一次
        const pending = new Set(changed.map(([path]) => path));
        const freed = gone.filter((path) => ![...renamed].some(([to, from]) => from === path && pending.has(to)));
        if (!freed.length) throw e;
        await commit([], freed);
        await commit(changed, gone.filter((path) => !freed.includes(path)));
      }
      renamed.clear();
    } catch (e) { // 改动留到下次。缩略图能重画，放不下就算了，不能让它挡住别的文件
      for (const [path] of changed) if (data.has(path) && !path.includes("/cache/")) dirty.add(path);
      for (const path of gone) if (!data.has(path)) removed.add(path);
      throw e;
    }
  }

  let failed = false, retry: ReturnType<typeof setTimeout> | undefined;
  const watchers = new Set<() => void>();
  const mark = (now: boolean, e?: unknown) => {
    if (now) retry = setTimeout(() => void files.flush(), RETRY_MS);
    if (now === failed) return;
    failed = now;
    if (now) files.onError(e);
    watchers.forEach((f) => f());
  };

  const files: PersistentFiles = {
    persistent: !!disk,
    onError: (e) => console.error("save failed", e),
    flush() {
      clearTimeout(timer);
      clearTimeout(retry);
      timer = undefined;
      return (tail = tail.then(save).then(() => mark(false), (e) => mark(true, e)));
    },
    get failed() { return failed; },
    watch(f) { watchers.add(f); return () => { watchers.delete(f); }; },
    async usage() {
      const i = await disk?.info().catch(() => null);
      return i ? { used: i.usedBytes, limit: i.limitBytes } : null;
    },
    exists: (p) => data.has(p) || dirs.has(p),
    mkdir: addDirs,
    list: (d) => [...new Set([...data.keys(), ...dirs].filter((p) => p.startsWith(`${d}/`)).map((p) => p.slice(d.length + 1).split("/")[0]))],
    readText(p) { const v = data.get(p); if (typeof v !== "string") throw new Error(`no file ${p}`); return v; },
    readBytes(p) { const v = data.get(p); if (v === undefined || typeof v === "string") throw new Error(`no file ${p}`); return v; },
    write(p, v) {
      if (!dirs.has(p.slice(0, p.lastIndexOf("/")))) throw new Error(`no dir for ${p}`);
      put(p, typeof v === "string" ? v : new Uint8Array(v));
    },
    copy(a, b) { const v = data.get(a); if (v === undefined) throw new Error(`no file ${a}`); put(b, v); },
    rename(a, b) { files.copy(a, b); drop(a); renamed.set(b, a); },
    remove(p) { if (!data.has(p)) throw new Error(`no file ${p}`); drop(p); },
    removeTree(d) {
      for (const p of [...data.keys()]) if (p.startsWith(`${d}/`)) drop(p);
      for (const p of [...dirs]) if (p === d || p.startsWith(`${d}/`)) dirs.delete(p);
    },
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden) void files.flush(); });
  return files;
}

/** 小红书文件系统（客户端 9.49 起）；没有时返回 null */
export async function xhsDisk(): Promise<Disk | null> {
  const tool = (window as any).xhs?.miniTool;
  if (!["writeFile", "appendFile", "readFile", "unlink", "mkdir", "statFile", "getFileStorageInfo"].every((n) => typeof tool?.[n] === "function")) return null;
  let info: DiskInfo;
  try { info = await tool.getFileStorageInfo(); } catch (e) { console.warn(e); return null; }
  // 每块单独编解码：base64 按 4 字符对齐，读取按 3 字节对齐
  const writeChars = Math.max(1, Math.floor((info.writeChunkMaxBytes || 512 * 1024) / 3)) * 4;
  const readBytes = Math.max(1, Math.floor((info.readChunkMaxBytes || 512 * 1024) / 3)) * 3;
  return {
    async write(filePath, data) {
      await tool.writeFile({ filePath, data: data.slice(0, writeChars), encoding: "base64" });
      for (let at = writeChars; at < data.length; at += writeChars) await tool.appendFile({ filePath, data: data.slice(at, at + writeChars), encoding: "base64" });
    },
    async read(filePath) {
      let out = "";
      for (let position = 0; ; position += readBytes) {
        const r = await tool.readFile({ filePath, encoding: "base64", position, length: readBytes });
        out += r.data;
        if (r.eof !== false) return out;
      }
    },
    unlink: (filePath) => tool.unlink({ filePath }),
    async mkdir(dirPath) { try { await tool.mkdir({ dirPath, recursive: true }); } catch { /* 已经有了 */ } },
    info: () => tool.getFileStorageInfo(),
    async exists(filePath) { try { await tool.statFile({ filePath }); return true; } catch { return false; } },
  };
}
