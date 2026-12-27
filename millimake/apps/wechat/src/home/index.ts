import samples from "../../../../protocol/samples.json";
import { askConsent, deviceId } from "../common/consent.ts";
import { ask, choose, openStore, toast } from "../common/places.ts";
import { sizeText, t, whenText } from "../common/text.ts";
import { AiClient, wxHttp } from "../project/ai-client.ts";
import { startChat } from "../project/chat.ts";
import { IMPORT_MAX, IMPORT_TYPES, importable } from "../project/import.ts";
import { SPACE_WARN_MB, usedMB } from "../project/files.ts";
import type { ProjectStore } from "../project/store.ts";
declare const wx: any, Page: any;

let store: ProjectStore, opening = false;
const nameOf = (name: string) => name || t("projects.untitled");

Page({
  data: {
    loaded: false, /** 模板里的 projects.length 在开发者工具中取不到值，单独给出 */ any: false, projects: [] as object[],
    samples: Object.keys(samples).map((id) => ({ id, name: t(`sample.${id}`) })),
    space: "", text: "", /** 还没有生成出模型的新建对话 */ unfinished: "", query: "", noMatch: "",
    t: { pending: t("projects.new_pending"), resume: t("projects.new_continue"), discard: t("projects.new_discard"), placeholder: t("projects.new_placeholder"), generate: t("projects.generate"), notice: t("chat.notice"), search: t("projects.search"), projects: t("projects.title"), samples: t("projects.from_sample"), empty: t("projects.empty_samples"), more: t("common.more"), import: t("import.title") },
  },
  onShow() { opening = false; this.refresh(); this.checkSpace(); },

  /** 所有改动都在这里兜底：存储写失败时提示，列表总是以磁盘为准 */
  change(f: () => void) {
    try { f(); } catch (e) { console.error(e); toast(t("error.save")); }
    this.refresh();
  },
  refresh() {
    try {
      if (!store) { store = openStore(); store.purgeTrash(); }
      const all = store.list().map(({ meta, rev, thumb }) => ({ id: meta.id, name: nameOf(meta.name), size: sizeText(rev.metrics), when: whenText(meta.updatedAt), thumb }));
      const q = this.data.query.trim().toLowerCase(), projects = q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all;
      this.setData({ projects, any: all.length > 0, noMatch: q && !projects.length ? t("projects.no_match", { query: this.data.query.trim() }) : "", loaded: true, unfinished: store.loadChat("")?.messages.find((m) => m.role === "user")?.text ?? "" });
    } catch (e) { console.error(e); toast(t("error.save")); }
  },

  /** 微信给每个小程序的本地文件上限为 200 MB，写满后什么都存不了，提前说明 */
  checkSpace() {
    wx.getFileSystemManager().stat({
      path: wx.env.USER_DATA_PATH, recursive: true, fail: () => {},
      success: ({ stats }: any) => { const mb = usedMB(stats); this.setData({ space: mb >= SPACE_WARN_MB ? t("projects.space_low", { used: Math.round(mb) }) : "" }); },
    });
  },
  async generate() {
    const text = this.data.text.trim();
    if (!text || opening || !await askConsent()) return;
    try { store.saveChat("", startChat(text)); } catch (e) { console.error(e); return toast(t("error.save")); }
    this.setData({ text: "" });
    this.resume();
  },
  resume() { this.go("chat=new"); },
  discard() {
    const job = store.loadChat("")?.pending;
    if (job) new AiClient(wxHttp(deviceId)).cancel(job.jobId);
    this.change(() => store.clearNewChat());
  },
  search(e: any) { this.data.query = e.detail.value; this.refresh(); },

  open(e: any) { this.go(`id=${e.currentTarget.dataset.id}`); },
  /** 微信只能从聊天里选文件，先说明一次 */
  async pickFile() {
    try {
      if (!wx.getStorageSync("importHint")) {
        const r = await wx.showModal({ title: t("import.title"), content: t("import.from_chat"), confirmText: t("import.choose"), cancelText: t("common.cancel") });
        if (!r.confirm) return;
        wx.setStorageSync("importHint", 1);
      }
      const { tempFiles: [f] } = await wx.chooseMessageFile({ count: 1, type: "file", extension: IMPORT_TYPES });
      if (!importable(f.name)) return toast(t("error.unreadable"));
      if (f.size > IMPORT_MAX) return toast(t("error.too_large"));
      this.go(`import=${encodeURIComponent(f.path)}&name=${encodeURIComponent(f.name)}`);
    } catch (e: any) { if (!/cancel/i.test(e?.errMsg ?? "")) { console.error(e); toast(t("import.pick_failed")); } }
  },
  create(e: any) { this.go(`sample=${e.currentTarget.dataset.id}`); },
  go(query: string) {
    if (opening) return;
    opening = true;
    wx.navigateTo({ url: `/work/index?${query}`, fail: (e: any) => { console.error(e); opening = false; toast(t("work.download_failed")); } });
  },

  async more(e: any) {
    const { id, name } = e.currentTarget.dataset;
    const pick = await choose([t("common.rename"), t("projects.copy"), t("common.delete")]);
    if (pick === 0) {
      const next = await ask(t("projects.name"), name);
      if (next && next !== name) this.change(() => store.rename(id, next));
    } else if (pick === 1) {
      this.change(() => store.duplicate(id, t("projects.copy_name", { name }), Date.now()));
    } else if (pick === 2) {
      this.change(() => { store.trash(id); toast(t("projects.deleted")); });
    }
  },
});
