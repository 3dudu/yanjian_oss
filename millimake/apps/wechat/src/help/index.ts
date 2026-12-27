import { toast } from "../common/places.ts";
import { t } from "../common/text.ts";
import { search, type HelpData } from "./search.ts";
declare const wx: any, Page: any, require: any, getCurrentPages: any;

// 由 help-pages.mjs 生成，不打进这个文件
const data: HelpData = require("./data.js");
/** 微信最多同时打开 10 页 */
const MAX_DEPTH = 9;
const row = (id: string) => ({ id, title: data.pages[id].title });

Page({
  data: { home: false, query: "", found: [] as object[], none: false, title: "", blocks: [] as object[], cards: [] as object[], groups: [] as object[], t: { search: t("help.search"), none: t("help.none"), try: t("help.try") } },
  onLoad({ id }: { id?: string }) {
    if (id && !data.pages[id]) toast(t("help.missing"));
    const p = id && data.pages[id];
    if (p) return this.setData({ title: p.title, blocks: p.blocks.map((b) => ({ ...b, code: "" })) });
    const groups: { name: string; ops: object[] }[] = [];
    for (const op of data.ops) {
      const { title, section } = data.pages[`op-${op}`], last = groups[groups.length - 1];
      const tile = { id: `op-${op}`, img: op, title };
      if (last?.name === section) last.ops.push(tile); else groups.push({ name: section, ops: [tile] });
    }
    this.setData({ home: true, groups, cards: (["start", "language", "reference"] as const).map((k) => ({ k, name: data.pages[data.nav[k][0]].section, rows: data.nav[k].map(row) })) });
  },
  type(e: any) {
    const query = e.detail.value.trim(), found = search(data, query);
    this.setData({ query, found, none: !!query && !found.length });
  },
  go(e: any) {
    const url = `/help/index?id=${e.currentTarget.dataset.id}`;
    if (getCurrentPages().length >= MAX_DEPTH) wx.redirectTo({ url }); else wx.navigateTo({ url });
  },
  fold(e: any) { const k = `blocks[${e.currentTarget.dataset.i}].open`; this.setData({ [k]: !this.data.blocks[e.currentTarget.dataset.i].open }); },
  /** 用示例代码新建项目。工作区同时只能有一个，已经打开时先关掉 */
  tryIt(e: any) {
    const p = getCurrentPages(), page = data.pages[p[p.length - 1].options.id], { name, code } = page.blocks[e.currentTarget.dataset.i];
    try { wx.setStorageSync("try", { name, code }); } catch (err) { console.error(err); return toast(t("error.save")); }
    const url = "/work/index?try=1", fail = (err: any) => { console.error(err); toast(t("work.download_failed")); };
    if (p.some((x: any) => x.route === "work/index") || p.length >= MAX_DEPTH) wx.reLaunch({ url, fail }); else wx.navigateTo({ url, fail });
  },
});
