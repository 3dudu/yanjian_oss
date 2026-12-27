import type { Metrics } from "../../../../web3d/src/engine/adapter.ts";
import type { ChatData } from "./chat.ts";
import type { Files } from "./files.ts";

/** 数据格式与鸿蒙、Android、iOS 相同，见 apps/ohos/entry/src/main/ets/project/ProjectModel.ets */
export interface Summary { key: string; args: Record<string, string | number> }
export interface Revision {
  id: string; seq: number; parent: string; script: string; params: Record<string, number>; holeComp: number;
  assets: { name: string; sha256: string }[]; summary: Summary; engineVersion: string; metrics: Metrics; createdAt: number;
}
export interface ProjectMeta { formatVersion: number; id: string; name: string; unit: string; head: string; updatedAt: number; /** 移到回收站的时间 */ deletedAt?: number }

/** 存成版本的一步。name 为空时显示 auto 或这一步的摘要 */
export interface VersionMark { revId: string; name?: string; auto?: Summary; createdAt: number }

/** 保留的步数；存成版本的不删。手机应用是 200，微信的本地文件合计只有 200 MB */
export const HISTORY_LIMIT = 100;
export const NAME_LIMIT = 40;
const TRASH_MS = 30 * 24 * 3600_000;

export function newId(): string {
  const h = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16));
  h[12] = 4; h[16] = 8 + (h[16] & 3);
  return h.map((n, i) => ([8, 12, 16, 20].includes(i) ? "-" : "") + n.toString(16)).join("");
}

/** 写入顺序固定为 版本文件 → project.json，每个文件先写 .tmp 再改名，任何时刻中断都能恢复 */
export class ProjectStore {
  /** 每一步的序号。写好的文件不会再变，记下来就不用每次存盘都把历史读一遍 */
  private readonly seqs = new Map<string, number>();
  /** 读过的导入文件，按摘要保存。每次给出同一份，引擎才知道不用重传 */
  private readonly assets = new Map<string, Uint8Array>();
  constructor(private readonly root: string, private readonly files: Files) { files.mkdir(root); }

  create(name: string, rev: Revision, id: string = newId(), /** 按摘要给出导入文件的内容 */ assets: Record<string, Uint8Array> = {}): string {
    try {
      this.files.mkdir(`${this.dir(id)}/revisions`);
      if (rev.assets.length) this.files.mkdir(`${this.dir(id)}/assets`);
      for (const [sha, bytes] of Object.entries(assets)) { this.writeAtomic(this.asset(id, sha), bytes.slice().buffer); this.assets.set(sha, bytes); }
      this.saveMeta({ formatVersion: 1, id, name, unit: "mm", head: "", updatedAt: rev.createdAt });
      this.commit(id, rev);
    } catch (e) { // 多半是空间不足，写了一半的文件不能留着占地方
      try { this.files.removeTree(this.dir(id)); } catch (e2) { console.warn("not cleaned", e2); }
      throw e;
    }
    return id;
  }
  /** 一步用到的导入文件，按脚本中的名字。同一项目的每一步都用同样的文件，所以清理历史时不用管它们 */
  readAssets(id: string, rev: Revision): Record<string, Uint8Array> {
    return Object.fromEntries(rev.assets.map(({ name, sha256 }) => {
      if (!this.assets.has(sha256)) this.assets.set(sha256, this.files.readBytes(this.asset(id, sha256)));
      return [name, this.assets.get(sha256)!];
    }));
  }
  private asset(id: string, sha: string): string { return `${this.dir(id)}/assets/${sha}`; }

  /** 最近修改的在前。创建到一半、没有任何版本的不显示 */
  list(): { meta: ProjectMeta; rev: Revision; thumb: string }[] {
    return this.files.list(this.root).filter((id) => !id.includes(".")).flatMap((id) => {
      const meta = this.meta(id), rev = meta && this.head(id);
      return meta && rev && !meta.deletedAt ? [{ meta, rev, thumb: this.thumbnail(id, rev.id) }] : [];
    }).sort((a, b) => b.meta.updatedAt - a.meta.updatedAt);
  }

  meta(id: string): ProjectMeta | null {
    const m = this.read(`${this.dir(id)}/project.json`) as ProjectMeta | null;
    if (m?.id === id) return m;
    const last = this.latest(id); // project.json 损坏时由版本文件重建
    return last && { formatVersion: 1, id, name: "", unit: "mm", head: last.id, updatedAt: last.createdAt };
  }
  /** 当前版本。指针失效时取最新的有效版本 */
  head(id: string): Revision | null {
    const m = this.meta(id);
    return m && ((m.head && this.revision(id, m.head)) || this.latest(id));
  }

  commit(id: string, rev: Revision): void {
    const meta = this.need(id), all = this.revisionIds(id).map((r) => ({ id: r, seq: this.seqOf(id, r) }));
    rev.seq = all.reduce((n, r) => Math.max(n, r.seq), 0) + 1;
    this.writeAtomic(`${this.dir(id)}/revisions/${rev.id}.json`, JSON.stringify(rev));
    this.saveMeta({ ...meta, head: rev.id, updatedAt: rev.createdAt });
    this.discardDraft(id);
    // 清理只是尽力而为，失败时下次提交再清
    try {
      const extra = all.length + 1 - HISTORY_LIMIT;
      if (extra <= 0) return;
      const marked = new Set(this.readMarks(id).map((m) => m.revId));
      all.filter((r) => !marked.has(r.id) && r.id !== rev.id).sort((a, b) => a.seq - b.seq).slice(0, extra).forEach((r) => this.files.remove(`${this.dir(id)}/revisions/${r.id}.json`));
    } catch (e) { console.warn("prune failed", e); }
  }
  /** 回到上一步；已是最早一步时返回 null，当前版本不变 */
  undo(id: string): Revision | null {
    const now = this.head(id), parent = now?.parent ? this.revision(id, now.parent) : null;
    return parent && this.moveTo(id, parent);
  }
  /** 切换到任意一步，其他步都保留；不存在或损坏时返回 null */
  checkout(id: string, revId: string): Revision | null {
    const rev = this.revision(id, revId);
    return rev && this.moveTo(id, rev);
  }
  private moveTo(id: string, rev: Revision): Revision {
    this.saveMeta({ ...this.need(id), head: rev.id, updatedAt: Date.now() });
    this.discardDraft(id);
    return rev;
  }
  /** 操作历史，最新的在前 */
  history(id: string): Revision[] { return this.revisions(id).sort((a, b) => b.seq - a.seq); }

  /** 存过的版本，最新的在前。对应的历史已不存在时不返回 */
  marks(id: string): VersionMark[] {
    const exist = new Set(this.revisionIds(id));
    return this.readMarks(id).filter((m) => exist.has(m.revId)).sort((a, b) => b.createdAt - a.createdAt);
  }
  /** 把某一步存为版本；已经是版本时改名，保留原来的保存时间 */
  saveMark(id: string, revId: string, name: string, at: number = Date.now()): void {
    const all = this.readMarks(id), clean = [...name.trim()].slice(0, NAME_LIMIT).join("");
    this.writeMarks(id, [...all.filter((m) => m.revId !== revId), { revId, ...(clean && { name: clean }), createdAt: all.find((m) => m.revId === revId)?.createdAt ?? at }]);
  }
  /** 自动标记（如导出）：已经是版本时不改动 */
  autoMark(id: string, revId: string, auto: Summary, at: number = Date.now()): void {
    const all = this.readMarks(id);
    if (!all.some((m) => m.revId === revId)) this.writeMarks(id, [...all, { revId, auto, createdAt: at }]);
  }
  /** 只去掉标记，历史仍在 */
  removeMark(id: string, revId: string): void { this.writeMarks(id, this.readMarks(id).filter((m) => m.revId !== revId)); }
  private readMarks(id: string): VersionMark[] { return (this.read(`${this.dir(id)}/versions.json`) as { marks?: VersionMark[] } | null)?.marks ?? []; }
  private writeMarks(id: string, marks: VersionMark[]): void { this.writeAtomic(`${this.dir(id)}/versions.json`, JSON.stringify({ marks })); }
  canUndo(id: string): boolean { const p = this.head(id)?.parent; return !!p && !!this.revision(id, p); }

  rename(id: string, name: string): void { this.saveMeta({ ...this.need(id), name }); }
  /** 只复制当前这一步 */
  duplicate(id: string, name: string, now: number): string {
    const rev = this.head(id);
    if (!rev) throw new Error(`no such project: ${id}`);
    const next = { ...rev, id: newId(), parent: "", createdAt: now }, copy = this.create(name, next, newId(), Object.fromEntries(rev.assets.map((a) => [a.sha256, this.files.readBytes(this.asset(id, a.sha256))]))), thumb = this.thumbnail(id, rev.id);
    try {
      if (thumb) { this.files.mkdir(`${this.dir(copy)}/cache`); this.files.copy(thumb, `${this.dir(copy)}/cache/${next.id}.png`); }
    } catch (e) { console.warn("thumbnail not copied", e); } // 下次打开时会重新生成
    return copy;
  }
  /** 移到回收站，保留 30 天 */
  trash(id: string, at: number = Date.now()): void { this.saveMeta({ ...this.need(id), deletedAt: at }); }
  restore(id: string): void { const { deletedAt: _, ...meta } = this.need(id); this.saveMeta(meta); }
  /** 最近删除的在前 */
  listTrash(): ProjectMeta[] { return this.files.list(this.root).filter((id) => !id.includes(".")).flatMap((id) => { const m = this.meta(id); return m?.deletedAt ? [m] : []; }).sort((a, b) => b.deletedAt! - a.deletedAt!); }
  /** 彻底删除满 30 天的 */
  purgeTrash(now: number = Date.now()): void { for (const m of this.listTrash()) if (now - m.deletedAt! >= TRASH_MS) this.files.removeTree(this.dir(m.id)); }
  emptyTrash(): void { for (const m of this.listTrash()) this.files.removeTree(this.dir(m.id)); }

  /** 拖动中的参数，防止中途被关闭 */
  saveDraft(id: string, params: Record<string, number>): void { this.writeAtomic(this.draft(id), JSON.stringify(params)); }
  loadDraft(id: string): Record<string, number> | null { return this.read(this.draft(id)) as Record<string, number> | null; }
  discardDraft(id: string): void { for (const p of [this.draft(id), `${this.draft(id)}.tmp`]) if (this.files.exists(p)) this.files.remove(p); }

  /** id 为空表示还没有生成出模型的新建对话，只保留一个 */
  loadChat(id: string): ChatData | null { return this.read(this.chatPath(id)) as ChatData | null; }
  saveChat(id: string, chat: ChatData): void { this.writeAtomic(this.chatPath(id), JSON.stringify(chat)); }
  clearNewChat(): void { for (const p of [this.chatPath(""), `${this.chatPath("")}.tmp`]) if (this.files.exists(p)) this.files.remove(p); }
  private chatPath(id: string): string { return id ? `${this.dir(id)}/chat.json` : `${this.root}/new-chat.json`; }

  /** 每个项目只留一张，文件名含版本号：换了内容，图片组件不会显示旧缓存 */
  saveThumbnail(id: string, revId: string, png: Uint8Array): void {
    const dir = `${this.dir(id)}/cache`;
    this.files.mkdir(dir);
    this.writeAtomic(`${dir}/${revId}.png`, png.slice().buffer);
    for (const f of this.files.list(dir)) if (f !== `${revId}.png`) this.files.remove(`${dir}/${f}`);
  }
  /** 没有时为空 */
  thumbnail(id: string, revId: string): string { const p = `${this.dir(id)}/cache/${revId}.png`; return this.files.exists(p) ? p : ""; }

  private dir(id: string): string { return `${this.root}/${id}`; }
  private draft(id: string): string { return `${this.dir(id)}/draft.json`; }
  private saveMeta(m: ProjectMeta): void { this.writeAtomic(`${this.dir(m.id)}/project.json`, JSON.stringify(m)); }
  private need(id: string): ProjectMeta { const m = this.meta(id); if (!m) throw new Error(`no such project: ${id}`); return m; }
  private revision(id: string, rev: string): Revision | null { const r = this.read(`${this.dir(id)}/revisions/${rev}.json`) as Revision | null; return r?.id === rev ? r : null; }
  private revisionIds(id: string): string[] {
    const dir = `${this.dir(id)}/revisions`;
    return this.files.exists(dir) ? [...new Set(this.files.list(dir).map((f) => f.replace(/\.json(\.tmp)?$/, "")))] : [];
  }
  private revisions(id: string): Revision[] { return this.revisionIds(id).map((r) => this.revision(id, r)).filter((r) => r !== null); }
  private seqOf(id: string, rev: string): number {
    if (!this.seqs.has(rev)) this.seqs.set(rev, this.revision(id, rev)?.seq ?? 0);
    return this.seqs.get(rev)!;
  }
  private latest(id: string): Revision | null { return this.revisions(id).sort((a, b) => b.createdAt - a.createdAt || b.seq - a.seq)[0] ?? null; }

  /** 损坏的文件按不存在处理。改名途中中断时正式文件可能已被删掉，此时 .tmp 是完整的 */
  private read(path: string): unknown {
    for (const p of [path, `${path}.tmp`]) {
      try { if (this.files.exists(p)) return JSON.parse(this.files.readText(p)); } catch { /* 看下一个 */ }
    }
    return null;
  }
  private writeAtomic(path: string, data: string | ArrayBuffer): void { this.files.write(`${path}.tmp`, data); this.files.rename(`${path}.tmp`, path); }
}

export function exportFileName(name: string, fallback: string, format: string): string {
  const safe = [...name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim().replace(/^\.+/, "")].slice(0, 80).join("");
  return `${safe || fallback}.${format}`;
}
