// 唯一直接接触 Sculta 的文件；更换内核时只改这里
import { loadSculta, type ScultaEngine, type ScultaExportFormat, type ScultaInvariants, type ScultaObservation, type ScultaSession } from "sculta";
import type { Box, DrawingPayload, PartReport, Report } from "@millimake/protocol";
import { bakeParams, composeScript, parseHoles, parseParams, PRELUDE_LINES, type HoleDef, type ParamDef } from "./script.ts";

export type { HoleDef, ParamDef };
export type Vec3 = [number, number, number];
/** 引擎能直接生成的全部格式 */
export const EXPORT_FORMATS = ["3mf", "stl", "step", "obj", "glb", "gltf", "ply", "off", "usdz", "usda", "dae", "amf", "x3d", "wrl", "vox", "dxf"] as const;
export type Format = (typeof EXPORT_FORMATS)[number];
/** 不能按原尺寸读回：STEP 不在 WASM 内，VOX 是体素，DXF 是平面图 */
const UNVERIFIED: readonly Format[] = ["step", "vox", "dxf"];
export interface Metrics { size: Vec3; volume: number; watertight: boolean; triangles: number }
export interface EvalInput { script: string; params: Record<string, number>; holeComp: number; assets: Record<string, Uint8Array> }
export interface EvalOutput { metrics: Metrics; params: ParamDef[]; holes: HoleDef[]; /** 零件名，按字母顺序 */ parts: string[]; /** 各零件的外形范围 */ boxes: Record<string, Box>; /** 参数取当前值的完整脚本 */ source: string; warnings: string[]; glb: Uint8Array }
export type EngineErrorCode = "SCRIPT" | "NOT_WATERTIGHT" | "TOO_LARGE" | "EXPORT_MISMATCH" | "TRAP" | "TIMEOUT" | "GLYPH";

/** message 只用于日志和大模型修正，界面按 code 显示译文 */
export class EngineError extends Error {
  constructor(readonly code: EngineErrorCode, message: string) { super(message); this.name = "EngineError"; }
}

const MAX_BYTES = 32 * 1024 * 1024; // 引擎的导入上限
const MAX_TRIANGLES = 200_000; // 引擎解析 STL、OBJ、GLB 时的上限
const TOLERANCE_MM = 0.01;

function wrap(e: unknown): EngineError {
  if (e instanceof EngineError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  if (e instanceof WebAssembly.RuntimeError) return new EngineError("TRAP", msg);
  if (/exceeds max (face|triangle|vertex) budget/i.test(msg)) return new EngineError("TOO_LARGE", msg);
  return new EngineError(/invariant violation|imported surface is open/i.test(msg) ? "NOT_WATERTIGHT" : "SCRIPT", msg);
}

/** 报错中的行号扣掉自动加入的几行，与用户看到的代码一致 */
const userLines = (msg: string) => msg.replace(/\bline (\d+)/g, (all, n) => (+n > PRELUDE_LINES ? `line ${+n - PRELUDE_LINES}` : all));

const xml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function measure(obs: ScultaObservation): Metrics {
  const parts: ScultaInvariants[] = Object.values(obs.parts);
  if (parts.length === 0) throw new EngineError("SCRIPT", "script produced no parts");
  const edge = (pick: (p: ScultaInvariants) => number[], f: (...n: number[]) => number) => [0, 1, 2].map((i) => f(...parts.map((p) => pick(p)[i])));
  const lo = edge((p) => p.bbox_min, Math.min), hi = edge((p) => p.bbox_max, Math.max);
  const sum = (pick: (p: ScultaInvariants) => number) => parts.reduce((n, p) => n + pick(p), 0);
  return {
    size: hi.map((n, i) => n - lo[i]) as Vec3,
    volume: sum((p) => p.volume),
    watertight: parts.every((p) => p.watertight),
    triangles: sum((p) => p.tris),
  };
}

/** 二进制 STL 的面数写在文件头，不必先交给引擎解析。面数与长度不符时可能是文本 STL 或其他文件，交给引擎判断 */
function stlTriangles(bytes: Uint8Array): number {
  const n = bytes.length >= 84 ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true) : 0;
  return bytes.length === 84 + n * 50 ? n : 0;
}

/** 类型声明里没有 memory，但运行时有 */
type EngineWithMemory = ScultaEngine & { memory: WebAssembly.Memory };

export class EngineAdapter {
  private current: { session: ScultaSession; metrics: Metrics; parts: string[] } | null = null;
  private constructor(private readonly engine: EngineWithMemory) {}

  static async create(wasm: ArrayBuffer): Promise<EngineAdapter> {
    return new EngineAdapter((await loadSculta(wasm, { fresh: true })) as EngineWithMemory);
  }

  /** trial 只试算：不替换当前模型 */
  evaluate(input: EvalInput, opts: { trial?: boolean } = {}): EvalOutput {
    let session: ScultaSession | undefined;
    try {
      const code = composeScript(input.script, input.params, input.holeComp);
      session = this.engine.createSession();
      for (const [name, bytes] of Object.entries(input.assets)) session.insertAsset(name, bytes);
      const obs = session.eval(code, { strict: true });
      const metrics = measure(obs);
      const glb = session.exportSceneBytes("glb");
      const params = parseParams(input.script).map((p) => ({ ...p, value: input.params[p.name] ?? p.value }));
      if (opts.trial) {
        session.free();
      } else { // 全部成功后才替换，失败时保留上一个模型
        this.current?.session.free();
        this.current = { session, metrics, parts: Object.keys(obs.parts) };
      }
      return { metrics, params, holes: parseHoles(input.script, input.params), parts: Object.keys(obs.parts), boxes: Object.fromEntries(Object.entries(obs.parts).map(([n, p]) => [n, { min: p.bbox_min, max: p.bbox_max }])), source: bakeParams(input.script, input.params), warnings: obs.warnings, glb };
    } catch (e) {
      const err = wrap(e);
      if (err.code !== "TRAP") session?.free();
      throw new EngineError(err.code, userLines(err.message));
    }
  }

  export(format: Format): Uint8Array {
    if (!this.current) throw new EngineError("SCRIPT", "nothing to export");
    let bytes: Uint8Array;
    try { bytes = this.current.session.exportSceneBytes(format as ScultaExportFormat); } catch (e) { throw wrap(e); }
    if (UNVERIFIED.includes(format)) return bytes;
    const want = this.current.metrics.size, got = this.load(`check.${format}`, bytes, 1, { strict: false }).size;
    if (want.some((n, i) => Math.abs(n - got[i]) > TOLERANCE_MM)) {
      throw new EngineError("EXPORT_MISMATCH", `${format}: expected ${want}, read back ${got}`);
    }
    return bytes;
  }

  /** 所有零件中最薄处的厚度；取 1% 分位，避免尖角处的偶然值。测不出时为 null */
  minWall(): number | null {
    if (!this.current) throw new EngineError("SCRIPT", "nothing to analyze");
    const { session, parts } = this.current;
    try {
      const all = parts.map((p) => session.features(p).features.wall_thickness as { min: number; p01?: number } | null).filter((w) => w !== null);
      return all.length ? Math.min(...all.map((w) => w.p01 ?? w.min)) : null;
    } catch (e) { throw wrap(e); }
  }

  /** 工程图返回 SVG，其余返回 PNG */
  drawing(o: DrawingPayload): Uint8Array {
    if (!this.current) throw new EngineError("SCRIPT", "nothing to draw");
    const { session } = this.current;
    try {
      if (o.kind !== "blueprint") return session.exportViewPngBytes({ scene: true, view: o.view, mode: o.kind, size: o.size });
      let svg = session.exportSceneSvg();
      const l = o.labels;
      if (l) {
        const words: [RegExp, string][] = [
          [/FRONT \(X-Z\)/, l.front], [/RIGHT \(Y-Z\)/, l.right], [/TOP \(X-Y\)/, l.top], [/ISOMETRIC 3\/4/, l.iso], [/PART: [^<]*/, `${l.part}: ${(o.title ?? "").slice(0, 28)}`],
          [/SCULTA v[^<]*/, o.mark ?? ""], [/SIZE:/, `${l.size}:`], [/VOL: +/, `${l.volume}: `], [/MESH:/, `${l.mesh}:`], [/WATERTIGHT \(NM=0\)/, l.ok],
        ];
        for (const [from, to] of words) svg = svg.replace(from, () => xml(to));
      }
      return new TextEncoder().encode(svg);
    } catch (e) { throw wrap(e); }
  }

  /** 零件清单、特征与质量检查 */
  report(): Report {
    if (!this.current) throw new EngineError("SCRIPT", "nothing to inspect");
    const { session, parts } = this.current;
    try {
      const lint = session.lint({ profile: "print" });
      return {
        parts: parts.map((name): PartReport => {
          const v = session.invariants(name), f = session.features(name).features, wall = f.wall_thickness as { min: number; p01?: number } | null;
          const bores: PartReport["bores"] = [];
          for (const c of f.cylinders) {
            const same = bores.find((b) => b.kind === c.kind && Math.abs(b.diameter - c.diameter) < 0.01 && Math.abs(b.depth - c.height) < 0.01);
            if (same) same.count++; else bores.push({ kind: c.kind, diameter: c.diameter, depth: c.height, center: c.center, count: 1 });
          }
          return {
            name, size: v.size, volume: v.volume, area: v.surface_area, triangles: v.tris, vertices: v.verts, genus: v.genus, components: v.components,
            watertight: v.watertight, symmetry: f.symmetry, minWall: wall ? wall.p01 ?? wall.min : null, planes: f.planes.length, bores,
          };
        }),
        findings: lint.findings.map(({ severity, code, part, message }) => ({ severity, code, part, message })),
        contacts: lint.contacts.filter((c) => c.kind !== "Disjoint").map((c) => ({ a: c.a, b: c.b, kind: c.kind, distance: c.min_distance })),
      };
    } catch (e) { throw wrap(e); }
  }

  /** 语言手册；topic 为空时返回核心部分 */
  spec(topic: string): string {
    try { return topic ? this.engine.specTopic(topic) : this.engine.spec(); } catch (e) { throw wrap(e); }
  }

  /** WASM 已占用的内存，用于发现泄漏 */
  heapBytes(): number { return this.engine.memory.buffer.byteLength; }

  /** 引擎自带的软件渲染，供没有 WebGL 的环境显示 */
  preview(size: number): Uint8Array {
    if (!this.current) throw new EngineError("SCRIPT", "nothing to render");
    try {
      return this.current.session.exportViewPngBytes({ scene: true, size, view: "iso", transparent: true, labels: false });
    } catch (e) { throw wrap(e); }
  }

  /** union 为 true 表示文件含互相重叠的外壳，脚本中要写成 load(…, union=true) */
  inspectAsset(name: string, bytes: Uint8Array, scaleToMm: number): Metrics & { union: boolean } {
    if (bytes.length > MAX_BYTES) throw new EngineError("TOO_LARGE", `${bytes.length} bytes`);
    if (/\.stl$/i.test(name) && stlTriangles(bytes) > MAX_TRIANGLES) throw new EngineError("TOO_LARGE", `${stlTriangles(bytes)} triangles`);
    let metrics: Metrics, union = false;
    try {
      metrics = this.load(name, bytes, scaleToMm);
    } catch (e) {
      if (!(e instanceof EngineError) || !/shells? .*overlap|components overlap|self-intersecting multi-shell/i.test(e.message)) throw e;
      union = true;
      metrics = this.load(name, bytes, scaleToMm, { union });
    }
    if (metrics.triangles > MAX_TRIANGLES) throw new EngineError("TOO_LARGE", `${metrics.triangles} triangles`);
    return { ...metrics, union };
  }

  /** strict 为 false 时只量尺寸：装配体的零件可以互相重叠，不算破损 */
  private load(name: string, bytes: Uint8Array, scale: number, { union = false, strict = true } = {}): Metrics {
    const key = `asset${/\.\w+$/.exec(name)?.[0].toLowerCase() ?? ""}`;
    let session: ScultaSession | undefined;
    try {
      session = this.engine.createSession();
      session.insertAsset(key, bytes);
      const metrics = measure(session.eval(`units("mm")\nm = load("${key}"${union ? ", union=true" : ""}) | scale(${scale}, ${scale}, ${scale})`, { strict }));
      session.free();
      return metrics;
    } catch (e) {
      const err = wrap(e);
      if (err.code !== "TRAP") session?.free();
      throw err;
    }
  }
}
