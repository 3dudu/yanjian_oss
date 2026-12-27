/** 只供显示的 GLB：去掉曲面说明等附加信息，法线改为 16 位；顶点坐标原样保留。不能用于导出 */
export function slim(glb: Uint8Array): Uint8Array {
  const view = new DataView(glb.buffer, glb.byteOffset), n = view.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))), bin = glb.subarray(28 + n);
  const normals = new Set<number>();
  for (const m of g.meshes) { delete m.extras; for (const p of m.primitives) { delete p.extras; if (p.attributes.NORMAL !== undefined) normals.add(g.accessors[p.attributes.NORMAL].bufferView); } }
  const parts: Uint8Array[] = [];
  let at = 0;
  g.bufferViews.forEach((v: any, i: number) => {
    let data = bin.slice(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    if (normals.has(i)) {
      const f = new Float32Array(data.buffer), out = new Int16Array(f.length / 3 * 4); // 每个顶点 8 字节，满足 4 字节对齐
      for (let k = 0; k < f.length / 3; k++) for (let c = 0; c < 3; c++) out[k * 4 + c] = Math.round(f[k * 3 + c] * 32767);
      data = new Uint8Array(out.buffer);
      v.byteStride = 8;
    }
    v.byteOffset = at; v.byteLength = data.length;
    parts.push(data); at += (data.length + 3) & ~3;
  });
  for (const a of g.accessors) if (normals.has(a.bufferView)) { a.componentType = 5122; a.normalized = true; delete a.min; delete a.max; }
  g.buffers = [{ byteLength: at }];
  for (const k of ["extensionsUsed", "extensionsRequired"]) g[k] = [...(g[k] ?? []), "KHR_mesh_quantization"];
  let json = JSON.stringify(g);
  const head0 = new TextEncoder().encode(json).length;
  json += " ".repeat((4 - (head0 % 4)) % 4);
  const head = new TextEncoder().encode(json), out = new Uint8Array(28 + head.length + at), o = new DataView(out.buffer);
  [0x46546c67, 2, out.length, head.length, 0x4e4f534a].forEach((x, i) => o.setUint32(i * 4, x, true));
  out.set(head, 20);
  o.setUint32(20 + head.length, at, true); o.setUint32(24 + head.length, 0x004e4942, true);
  let p = 28 + head.length;
  for (const d of parts) { out.set(d, p); p += (d.length + 3) & ~3; }
  return out;
}
