// 假的 window.xhs。文件系统落在 localStorage，刷新后还在；调用记在 __calls
(() => {
  const FS = "__fs:", calls = (window.__calls = []);
  const tool = {
    async getLaunchOptions() { return { miniToolEnv: { userDataPath: "/data" } }; },
    async getFileStorageInfo() { return { usedBytes: Number(localStorage.getItem("__used") || 0), limitBytes: 1e7, writeChunkMaxBytes: 1e6, readChunkMaxBytes: 1e6 }; },
    async mkdir() {},
    async writeFile({ filePath, data }) { if (localStorage.getItem("__full")) throw { errMsg: "writeFile:fail quota" }; localStorage.setItem(FS + filePath, data); },
    async statFile({ filePath }) { if (localStorage.getItem(FS + filePath) === null) throw { errMsg: "statFile:fail no file" }; return { size: 0 }; },
    async appendFile({ filePath, data }) { localStorage.setItem(FS + filePath, localStorage.getItem(FS + filePath) + data); },
    async readFile({ filePath }) { const data = localStorage.getItem(FS + filePath); if (data === null) throw new Error("no file"); return { data, eof: true }; },
    async unlink({ filePath }) { localStorage.removeItem(FS + filePath); },
    async writeTempFile({ data }) { calls.push(["writeTempFile", data.slice(0, 30)]); return { filePath: `tmp:${calls.length}` }; },
    async saveImageToPhotosAlbum(o) { calls.push(["save", o.filePath.slice(0, 30), o.filePath.length]); if (localStorage.getItem("__cancel")) throw { errMsg: "saveImageToPhotosAlbum:fail cancel" }; },
    async postNote(o) { calls.push(["post", o]); if (localStorage.getItem("__cancel")) throw { errMsg: "postNote:fail cancel" }; },
    async vibrateShort() {},
    async getWindowInfo() { return { safeArea: { top: 47, bottom: 810 }, screenHeight: 844, menuButtons: { capsule: { left: window.innerWidth - 95, top: 56, width: 87, height: 32, bottom: 88 } } }; },
  };
  const AI = {
    createModel: (model) => ({
      async generateText(req) {
        calls.push(["ai", model, req]);
        const queue = JSON.parse(localStorage.getItem("__ai") || "[]"), next = queue.shift();
        localStorage.setItem("__ai", JSON.stringify(queue));
        await new Promise((r) => setTimeout(r, 50));
        if (!next) throw { errMsg: "AI_NOT_ALLOWED" };
        if (next.hang) await new Promise(() => {});
        if (next.error) throw { errMsg: next.error };
        return { choices: [{ message: { content: next.text } }], request_id: "r" };
      },
    }),
  };
  window.xhs = { miniTool: tool, AI, launchOptions: { miniToolEnv: { userDataPath: "/data" } } };
})();
