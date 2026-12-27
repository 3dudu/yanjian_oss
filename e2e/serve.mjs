// 按容器的限制托管 dist/：只许本包脚本，不许联网、不许 eval
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml" };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'";

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x"), file = join(dist, url.pathname === "/" ? "index.html" : url.pathname);
  try {
    const body = await readFile(file);
    // ?noworker：模拟 Worker 起不来的设备
    const csp = url.searchParams.has("noworker") ? `${CSP}; worker-src 'none'` : CSP;
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-security-policy": csp });
    res.end(body);
  } catch { res.writeHead(url.pathname === "/favicon.ico" ? 204 : 404); res.end(); }
}).listen(4599);
