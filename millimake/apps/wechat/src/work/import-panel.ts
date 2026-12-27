import { openSettings, toast } from "../common/places.ts";
import { sizeText, t } from "../common/text.ts";
import { wxFiles } from "../project/files.ts";
import { askUnit, importError, importPlan, type Inspected, scaled, UNITS } from "../project/import.ts";
import { createProject } from "../project/session.ts";
import { at, type Methods, type Work } from "./state.ts";
declare const ENGINE_VERSION: string; // 构建时填入

/** 比这还小的零件多半是单位选错了 */
const SMALL_MM = 5;
/** 正在导入的文件；尺寸按毫米读出，选单位时再换算 */
let file: { name: string; bytes: Uint8Array; read: Inspected } | null = null;

export const importData = {
  importing: false, importName: "", importSize: "", importOk: true, importNote: "", askUnit: false, unit: "mm", saving: false,
  units: UNITS.map(({ id }) => ({ id, name: t(`import.unit_${id}`) })),
};
export const importMethods: Methods = {
  /** 读出尺寸，等用户确认单位后才建立项目 */
  async readImport(path: string, name: string) {
    file = null;
    this.title(name);
    this.setData({ hasModel: false, busy: "", importing: true, importName: name, importSize: "", importNote: t("import.reading"), importOk: true, askUnit: askUnit(name), unit: "mm", saving: false });
    try {
      const bytes = wxFiles().readBytes(path), read = await (at.work as Work).engine.importAsset(name, bytes, 1) as Inspected;
      if (at.closed) return;
      file = { name, bytes, read };
      this.showImport();
    } catch (e) {
      console.error(e);
      if (at.closed) return;
      this.setData({ importing: false });
      this.fail(importError(e));
    }
  },
  showImport() {
    const m = scaled(file!.read, UNITS.find((u) => u.id === this.data.unit)!.mm), importOk = Math.max(...m.size) >= SMALL_MM;
    this.setData({ importSize: sizeText(m), importOk, importNote: t(importOk ? "import.ok" : "import.small") });
  },
  pickUnit(e) { this.setData({ unit: e.currentTarget.dataset.id }); if (file) this.showImport(); },
  async finishImport() {
    if (!file || this.data.saving) return;
    this.setData({ saving: true });
    const w = at.work as Work, plan = importPlan(file.name, file.bytes, file.read, UNITS.find((u) => u.id === this.data.unit)!.mm);
    try { w.id = await createProject(w.engine, w.store, ENGINE_VERSION, plan.name, plan.script, openSettings().holeComp, undefined, plan.file); }
    catch (e) { console.error(e); this.setData({ saving: false }); return toast(t("error.save")); }
    file = null;
    this.setData({ importing: false, busy: t("work.loading") });
    await this.enter(w.id, true);
  },
};
