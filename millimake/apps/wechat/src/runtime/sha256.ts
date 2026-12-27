/** 小程序没有 crypto.subtle。初始值和常量是前几个质数的平方根、立方根的小数部分 */
const primes: number[] = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);
const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
const K = Int32Array.from(primes, (p) => frac(Math.cbrt(p))), H0 = Int32Array.from(primes.slice(0, 8), (p) => frac(Math.sqrt(p)));

export function sha256(bytes: Uint8Array): string {
  const h = H0.slice(), w = new Int32Array(64), whole = bytes.length & ~63;
  const tail = new Uint8Array(bytes.length - whole < 56 ? 64 : 128);
  tail.set(bytes.subarray(whole));
  tail[bytes.length - whole] = 0x80;
  const v = new DataView(tail.buffer);
  v.setUint32(tail.length - 8, Math.floor(bytes.length / 2 ** 29)); v.setUint32(tail.length - 4, bytes.length << 3);
  const block = (d: Uint8Array, at: number) => {
    for (let i = 0; i < 16; i++, at += 4) w[i] = (d[at] << 24) | (d[at + 1] << 16) | (d[at + 2] << 8) | d[at + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = (w[i - 16] + w[i - 7] + ((a >>> 7 | a << 25) ^ (a >>> 18 | a << 14) ^ a >>> 3) + ((b >>> 17 | b << 15) ^ (b >>> 19 | b << 13) ^ b >>> 10)) | 0;
    }
    let [a, b, c, d1, e, f, g, x] = h;
    for (let i = 0; i < 64; i++) {
      const t = (x + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const u = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      x = g; g = f; f = e; e = (d1 + t) | 0; d1 = c; c = b; b = a; a = (t + u) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d1; h[4] += e; h[5] += f; h[6] += g; h[7] += x;
  };
  for (let i = 0; i < whole; i += 64) block(bytes, i);
  for (let i = 0; i < tail.length; i += 64) block(tail, i);
  return Array.from(h, (n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}
