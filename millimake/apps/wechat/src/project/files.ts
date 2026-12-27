declare const wx: any;
/** 存储用到的文件操作，全部同步。测试用内存实现 */
export interface Files {
  exists(path: string): boolean;
  mkdir(path: string): void;
  list(dir: string): string[];
  readText(path: string): string;
  readBytes(path: string): Uint8Array;
  write(path: string, data: string | ArrayBuffer): void;
  copy(from: string, to: string): void;
  /** 目标已存在时覆盖 */
  rename(from: string, to: string): void;
  remove(path: string): void;
  removeTree(dir: string): void;
}

export function wxFiles(): Files {
  const fs = wx.getFileSystemManager();
  const exists = (p: string) => { try { fs.accessSync(p); return true; } catch { return false; } };
  return {
    exists,
    mkdir: (p) => { if (!exists(p)) fs.mkdirSync(p, true); },
    list: (p) => fs.readdirSync(p),
    readText: (p) => fs.readFileSync(p, "utf8"),
    readBytes: (p) => new Uint8Array(fs.readFileSync(p)),
    write: (p, d) => (typeof d === "string" ? fs.writeFileSync(p, d, "utf8") : fs.writeFileSync(p, d)),
    copy: (a, b) => fs.copyFileSync(a, b),
    rename: (a, b) => {
      // 不确定各平台的微信改名时是否覆盖。先直接改名；不行再删旧的，此时中断由读取方从 .tmp 找回
      try { fs.renameSync(a, b); } catch (e) { if (!exists(b)) throw e; fs.unlinkSync(b); fs.renameSync(a, b); }
    },
    remove: (p) => fs.unlinkSync(p),
    removeTree: (p) => fs.rmdirSync(p, true),
  };
}

export const SPACE_WARN_MB = 160;
/** 递归 stat 的结果。各版本的格式不同：列表、按路径的映射，或只有一项 */
export function usedMB(stats: any): number {
  const list: any[] = Array.isArray(stats) ? stats.map((s) => s.stats) : typeof stats?.size === "number" ? [stats] : Object.values(stats ?? {});
  return list.reduce((n, s) => n + (typeof s?.isDirectory === "function" && s.isDirectory() ? 0 : s?.size ?? 0), 0) / 1048576;
}
