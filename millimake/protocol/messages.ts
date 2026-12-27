/** 桥接协议 v1。各端实现以 fixtures/ 为准做一致性测试。 */
export type MessageType =
  | "open" | "evaluate" | "setParams" | "export" | "importAsset" | "setView" | "resetView" | "snapshot" | "analyze" | "facing" | "drawing" | "report" | "spec" | "composeOp" | "chat" | "bench" // 原生 → 3D
  | "ready" | "evaluated" | "crashed"; // 3D → 原生
export interface Envelope { v: 1; id: string; type: string; payload: object; ok?: boolean; error?: { code: string; message: string } }
/** open / evaluate：assets 的内容按顺序拼接在帧体中 */
export interface ModelPayload { script: string; params: Record<string, number>; holeComp: number; assets: { name: string; size: number }[]; /** 只用于 open：保持当前视角 */ keepView?: boolean }

export interface Box { min: number[]; max: number[] }
/** 把功能清单（ops.json）中的一项加到脚本末尾 */
export interface OpRequest {
  op: string; script: string;
  /** 要修改的零件及其外形；新建零件时省略 */
  part: string; box?: Box;
  /** 全部零件的外形；新零件默认放在旁边。没有零件时省略 */
  scene?: Box;
  /** 合并时的另一个零件；keep 为 true 时保留它 */
  other?: string; keep?: boolean;
  choices: Record<string, string>; text?: string;
  /** 用户改过的滑杆，按清单中的参数名 */
  values: Record<string, number>;
  /** 参数在当前语言下的名称，写进脚本注释。其中的 {k} 换成序号：同一功能第一次使用时为空，之后为“ 2”“ 3” */
  labels: Record<string, string>;
}
export interface OpResult { script: string; params: { name: string; label: string; value: number; min: number; max: number; step: number; unit: string }[]; /** 被修改或新建的零件 */ part: string }

/** setView：完整的显示状态。3D 模块不自带文案，标注模板由原生端传入，{n} 为数值 */
export interface ViewPayload {
  theme: "light" | "dark";
  tool: "none" | "measure" | "section";
  /** 实体、实体加网格线、只有网格线、半透明 */
  style: "solid" | "mesh" | "wire" | "xray";
  /** 剖切深度，0..1：从 cut 指定的一侧往里切掉的比例 */
  section: number;
  /** 切掉哪一侧（度）。azimuth 从正面起逆时针：0 正面、90 右、180 背面、270 左；tilt 为仰角：90 顶面、-90 底面。省略时为正面 */
  cut?: CutAngles;
  /** 被原生控件遮挡的边距（CSS 像素），模型会避开 */
  insets: { top: number; right: number; bottom: number; left: number };
  labels: { w: string; d: string; h: string };
  locale: string;
  /** 用外框标出的零件 */
  highlight?: string;
}

/** facing 的回复也用它：当前视线所对的一侧 */
export interface CutAngles { azimuth: number; tilt: number }

export type StandardView = "iso" | "front" | "back" | "left" | "right" | "top" | "bottom";

/** 图纸。blueprint 为带尺寸的三视图；其余由引擎渲染 */
export interface DrawingPayload {
  kind: "blueprint" | "shaded" | "section" | "wire" | "scale";
  view: "quad" | "front" | "back" | "left" | "right" | "top" | "iso";
  /** 图片宽度（像素） */
  size: number;
  format?: "png" | "svg";
  /** 以下只用于 blueprint：标题栏文字由原生端按语言传入 */
  title?: string;
  mark?: string;
  labels?: { front: string; right: string; top: string; iso: string; part: string; size: string; volume: string; mesh: string; ok: string };
}

export interface PartReport {
  name: string; size: number[]; volume: number; area: number; triangles: number; vertices: number; genus: number; components: number;
  watertight: boolean; symmetry: boolean[]; minWall: number | null; planes: number;
  /** 圆柱特征：bore 为孔，boss 为凸台；尺寸相同的合并计数 */
  bores: { kind: string; diameter: number; depth: number; center: number[]; count: number }[];
}
export interface Report {
  parts: PartReport[];
  findings: { severity: string; code: string; part: string; message: string }[];
  contacts: { a: string; b: string; kind: string; distance: number }[];
}

const utf8 = new TextEncoder();

/** 带文件时为 [4 字节小端头长度][JSON 头][文件内容]，否则为 JSON 字符串 */
export function encodeFrame(msg: Envelope, body?: Uint8Array): string | ArrayBuffer {
  const json = JSON.stringify(msg);
  if (!body) return json;
  const head = utf8.encode(json), out = new Uint8Array(4 + head.length + body.length);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  out.set(body, 4 + head.length);
  return out.buffer;
}

export function decodeFrame(data: string | ArrayBuffer): { msg: Envelope; body?: Uint8Array } {
  if (typeof data === "string") return { msg: parse(data) };
  const len = data.byteLength >= 4 ? new DataView(data).getUint32(0, true) : Infinity;
  if (4 + len > data.byteLength) throw new Error("malformed frame");
  return { msg: parse(new TextDecoder().decode(new Uint8Array(data, 4, len))), body: new Uint8Array(data, 4 + len) };
}

function parse(json: string): Envelope {
  let m: Partial<Envelope> | null;
  try { m = JSON.parse(json); } catch { throw new Error("malformed message"); }
  if (m?.v !== undefined && m.v !== 1) throw new Error(`unsupported protocol version: ${m.v}`);
  if (m?.v !== 1 || typeof m.id !== "string" || typeof m.type !== "string" || typeof m.payload !== "object" || m.payload === null) throw new Error("malformed message");
  return m as Envelope;
}
