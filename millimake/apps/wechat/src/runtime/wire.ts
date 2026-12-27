/** 二进制内容提到消息顶层再传：不确定微信能否正确复制嵌套在对象里的 ArrayBuffer */
export function pack(value: unknown, /** 已经单独传过的内容只写编号 */ sent?: (b: Uint8Array) => number | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let n = 0;
  const json = JSON.stringify(value, (_, v) => {
    if (!(v instanceof Uint8Array)) return v;
    const id = sent?.(v);
    if (id !== undefined) return { $sent: id };
    out[`b${n}`] = v.slice().buffer;
    return { $b: n++ };
  });
  return Object.assign(out, { json });
}
export function unpack(m: any, received?: Map<number, Uint8Array>): any {
  return JSON.parse(m.json, (_, v) => (!v || typeof v !== "object" ? v : "$b" in v ? new Uint8Array(m[`b${v.$b}`]) : "$sent" in v ? received?.get(v.$sent) : v));
}
