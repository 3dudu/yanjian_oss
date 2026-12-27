export function dataUrl(bytes: Uint8Array, mime = "image/png"): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return `data:${mime};base64,${btoa(s)}`;
}
