/** 在二维画布上画引擎生成的三视图。微信在部分手机上不能把 SVG 当图片画进画布，所以自己画；只支持引擎用到的图形 */
type Attrs = Record<string, string>;
const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"' };
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot);/g, (e) => ENTITY[e]);

export function svgSize(svg: string): { width: number; height: number } {
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) throw new Error("not a blueprint");
  return { width: +m[1], height: +m[2] };
}

export function drawBlueprint(p: any, svg: string): void {
  const stack: Attrs[] = [{ fill: "#000", stroke: "none", "stroke-width": "1", "font-size": "13" }];
  const body = svg.replace(/<defs>[\s\S]*?<\/defs>/, "");
  let last = "", open = false;
  const flush = () => { if (open) p.stroke(); open = false; };
  for (const [, close, tag, text, inner = ""] of body.matchAll(/<(\/?)(\w+)([^>]*)>([^<]*)/g)) {
    if (close) { if (tag === "g") stack.pop(); continue; }
    const own: Attrs = {};
    for (const [, k, v] of text.matchAll(/([\w-]+)="([^"]*)"/g)) own[k] = v;
    const a: Attrs = { ...stack[stack.length - 1], ...own }, n = (k: string) => Number(a[k] ?? 0);
    if (tag === "g") { stack.push(a); continue; }
    if (tag !== "line" && tag !== "rect" && tag !== "text") continue;
    const style = [a.stroke, a["stroke-width"], a["stroke-dasharray"], a["stroke-linecap"], a["stroke-opacity"]].join();
    if (tag !== "line" || style !== last) flush();
    if (style !== last) {
      last = style;
      p.strokeStyle = a.stroke; p.lineWidth = n("stroke-width"); p.lineCap = a["stroke-linecap"] ?? "butt";
      p.setLineDash(a["stroke-dasharray"] ? a["stroke-dasharray"].split(/[ ,]+/).map(Number) : []);
    }
    if (tag === "line") {
      if (a.stroke === "none") continue;
      if (a["stroke-opacity"]) { p.globalAlpha = n("stroke-opacity"); p.beginPath(); p.moveTo(n("x1"), n("y1")); p.lineTo(n("x2"), n("y2")); p.stroke(); p.globalAlpha = 1; continue; }
      if (!open) p.beginPath();
      open = true;
      p.moveTo(n("x1"), n("y1")); p.lineTo(n("x2"), n("y2"));
      if (a["marker-start"] || a["marker-end"]) {
        flush();
        const turn = Math.atan2(n("y2") - n("y1"), n("x2") - n("x1"));
        if (a["marker-start"]) arrow(p, n("x1"), n("y1"), turn + Math.PI, n("stroke-width"));
        if (a["marker-end"]) arrow(p, n("x2"), n("y2"), turn, n("stroke-width"));
      }
    } else if (tag === "rect") {
      if (a.fill !== "none") { p.fillStyle = a.fill; p.fillRect(n("x"), n("y"), n("width"), n("height")); }
      if (a.stroke !== "none") p.strokeRect(n("x"), n("y"), n("width"), n("height"));
    } else if (inner && a.fill !== "none") {
      p.fillStyle = a.fill;
      p.font = `${a["font-weight"] === "700" || a["font-weight"] === "bold" ? "bold " : ""}${n("font-size")}px monospace`;
      p.textAlign = a["text-anchor"] === "middle" ? "center" : a["text-anchor"] === "end" ? "right" : "left";
      p.fillText(unescape(inner), n("x"), n("y"));
    }
  }
  flush();
}
/** 与引擎 SVG 里的箭头标记相同：10×10 的格子缩到 6 倍线宽，中心对准端点 */
function arrow(p: any, x: number, y: number, turn: number, width: number): void {
  const k = 0.6 * width, at = (u: number, v: number): [number, number] => [x + k * ((u - 5) * Math.cos(turn) - (v - 5) * Math.sin(turn)), y + k * ((u - 5) * Math.sin(turn) + (v - 5) * Math.cos(turn))];
  p.fillStyle = "#2563eb";
  p.beginPath(); p.moveTo(...at(0, 1)); p.lineTo(...at(10, 5)); p.lineTo(...at(0, 9)); p.closePath(); p.fill();
}
