import { openStore, toast } from "../common/places.ts";
import { t, whenText } from "../common/text.ts";
declare const wx: any, Page: any;

Page({
  data: { rows: [] as object[], none: false, t: { empty: t("me.trash_empty"), restore: t("common.restore"), keep: t("me.trash_keep"), clear: t("me.trash_clear") } },
  onShow() { this.refresh(); },
  refresh() { const rows = openStore().listTrash().map((m) => ({ id: m.id, name: m.name || t("projects.untitled"), when: whenText(m.deletedAt!) })); this.setData({ rows, none: !rows.length }); },
  change(f: () => void) { try { f(); } catch (e) { console.error(e); toast(t("error.save")); } this.refresh(); },
  restore(e: any) { this.change(() => openStore().restore(e.currentTarget.dataset.id)); },
  /** 微信的存储有上限，要能立即腾出空间 */
  async clear() {
    const r = await wx.showModal({ title: t("me.trash_clear"), content: t("me.trash_clear_text"), confirmText: t("common.delete"), confirmColor: "#C9302C", cancelText: t("common.cancel") });
    if (r.confirm) this.change(() => openStore().emptyTrash());
  },
});
