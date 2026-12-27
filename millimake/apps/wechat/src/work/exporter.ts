import type { Format } from "../../../../web3d/src/engine/adapter.ts";
import type { Files } from "../project/files.ts";
import { errorKey, type Session } from "../project/session.ts";

/**
 * 微信只允许点击时立刻发送文件，来不及现算，所以选好格式就先把文件写好。
 * 模型或格式变了，之前写好的就作废。
 */
export class Exporter {
  /** 写好的文件；没有时为空 */
  path = "";
  error = "";
  private job = 0;
  constructor(private readonly session: Session, private readonly files: Files, private readonly dir: string, private readonly onChange: () => void) {}

  async prepare(format: Format, fileName: string): Promise<void> {
    const job = ++this.job, version = this.session.version;
    this.path = this.error = "";
    this.onChange();
    try {
      const bytes = await this.session.export(format);
      if (job !== this.job) return;
      if (version !== this.session.version) throw new Error("model changed while exporting");
      if (this.files.exists(this.dir)) this.files.removeTree(this.dir);
      this.files.mkdir(this.dir);
      const path = `${this.dir}/${fileName}`;
      try { this.files.write(path, bytes.slice().buffer); } catch (e) { throw Object.assign(new Error(String(e)), { code: "SAVE" }); }
      this.path = path;
    } catch (e) {
      if (job !== this.job) return;
      console.warn("export failed", e);
      this.error = (e as { code?: string }).code === "SAVE" ? "error.save" : errorKey(e);
    }
    this.onChange();
  }
  cancel(): void { this.job++; this.path = this.error = ""; }
}
