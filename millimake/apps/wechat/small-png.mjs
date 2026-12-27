// 把引擎画的 32 位 PNG 改成最多 256 色的索引 PNG，体积约为原来的七分之一。只支持引擎的输出：8 位 RGBA、不隔行
import { crc32, deflateSync, inflateSync } from "node:zlib";

function pixels(png) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), idat = [];
  if (png[24] !== 8 || png[25] !== 6 || png[28]) throw new Error("需要 8 位 RGBA、不隔行的 PNG");
  for (let p = 8; p < png.length;) { const n = png.readUInt32BE(p); if (png.toString("latin1", p + 4, p + 8) === "IDAT") idat.push(png.subarray(p + 8, p + 8 + n)); p += n + 12; }
  const raw = inflateSync(Buffer.concat(idat)), row = w * 4, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) for (let x = 0, type = raw[y * (row + 1)]; x < row; x++) {
    const a = x < 4 ? 0 : out[y * row + x - 4], b = y ? out[(y - 1) * row + x] : 0, c = x < 4 || !y ? 0 : out[(y - 1) * row + x - 4];
    const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
    out[y * row + x] = raw[y * (row + 1) + 1 + x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][type];
  }
  return { w, h, out };
}
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type, "latin1"), data]), n = Buffer.alloc(4), crc = Buffer.alloc(4); n.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body)); return Buffer.concat([n, body, crc]); };

export function smallPng(bytes) {
  const png = Buffer.from(bytes), { w, h, out } = pixels(png);
  // 相近的颜色归为一组，取平均；组太多就分粗一点
  for (let shift = 2; ; shift++) {
    const groups = new Map(), index = Buffer.alloc((w + 1) * h);
    for (let i = 0; i < w * h; i++) {
      const [r, g, b, a] = out.subarray(i * 4, i * 4 + 4), key = a < 8 ? -1 : ((r >> shift) << 24 | (g >> shift) << 16 | (b >> shift) << 8 | a >> Math.max(shift, 5)) >>> 0;
      let q = groups.get(key);
      if (!q) groups.set(key, (q = { id: groups.size, n: 0, sum: [0, 0, 0, 0] }));
      q.n++; if (key !== -1) [r, g, b, a].forEach((v, k) => { q.sum[k] += v; });
      index[(w + 1) * Math.floor(i / w) + 1 + (i % w)] = q.id & 255;
    }
    if (groups.size > 256) continue;
    const colors = [...groups.values()].map((q) => q.sum.map((v) => Math.round(v / q.n))), head = Buffer.from(png.subarray(16, 29));
    head[9] = 3;
    return Buffer.concat([png.subarray(0, 8), chunk("IHDR", head), chunk("PLTE", Buffer.from(colors.flatMap((c) => c.slice(0, 3)))), chunk("tRNS", Buffer.from(colors.map((c) => c[3]))), chunk("IDAT", deflateSync(index, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
  }
}
