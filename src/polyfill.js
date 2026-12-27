// Chrome 61 缺的几个运行时接口
if (typeof globalThis === "undefined") self.globalThis = self;
if (!Object.fromEntries) Object.fromEntries = (list) => Array.from(list).reduce((o, [k, v]) => ((o[k] = v), o), {});
if (!Array.prototype.flatMap) Object.defineProperty(Array.prototype, "flatMap", { configurable: true, writable: true, value(f, self) { return [].concat(...this.map(f, self)); } });
if (!String.prototype.matchAll) Object.defineProperty(String.prototype, "matchAll", { configurable: true, writable: true, value(re) { const r = new RegExp(re.source, re.flags), out = []; let m; while ((m = r.exec(this))) { out.push(m); if (!m[0]) r.lastIndex++; } return out; } });
if (!Promise.prototype.finally) Object.defineProperty(Promise.prototype, "finally", { configurable: true, writable: true, value(f) { return this.then((v) => Promise.resolve(f()).then(() => v), (e) => Promise.resolve(f()).then(() => { throw e; })); } });
if (typeof window !== "undefined" && !window.ResizeObserver) window.ResizeObserver = class { constructor(f) { this.f = f; } observe() { window.addEventListener("resize", () => this.f()); setTimeout(this.f, 0); } disconnect() {} };
if (!String.prototype.trimEnd) Object.defineProperty(String.prototype, "trimEnd", { configurable: true, writable: true, value() { return this.replace(/\s+$/, ""); } });
if (typeof Element !== "undefined" && !Element.prototype.replaceChildren) Element.prototype.replaceChildren = function (...nodes) { while (this.firstChild) this.removeChild(this.firstChild); this.append(...nodes); };
if (typeof Blob !== "undefined" && !Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer = function () { return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = () => fail(r.error); r.readAsArrayBuffer(this); }); };
