# 言件（小红书小工具）

参数化 3D 建模小工具：改尺寸、做操作、写代码、AI 对话、出图纸。

## 许可证

本仓库按 [GPL-3.0-or-later](LICENSE) 发布。

| 组成 | 许可证 | 来源 |
|---|---|---|
| Sculta 建模引擎（子模块 `millimake/engine/sculta`，构建时打 `millimake/engine/patches/` 里的补丁） | GPL-3.0-or-later | <https://github.com/wrong-nebula/sculta> |
| Noto Sans SC 字体子集（`millimake/engine/font`） | SIL OFL 1.1 | <https://github.com/notofonts/noto-cjk> |
| three.js 0.170.0 | MIT | <https://github.com/mrdoob/three.js> |
| Preact | MIT | <https://github.com/preactjs/preact> |

## 构建

需要 Node.js 22+ 和 `zip`。

```sh
git clone --recurse-submodules https://github.com/3dudu/yanjian_oss
cd <目录>
npm install
npm run build      # 生成 millimake_xhs.zip
npm run typecheck && npm test && npm run e2e   # e2e 需要本机装有 Chrome
```

## 从源码重新构建引擎

`millimake/apps/wechat/engine/sculta.wasm`（小工具使用）和 `millimake/web3d/public/engine/sculta.wasm`（构建时画示例图）由上面的子模块加补丁编译而来。需要 Rust（含 `wasm32-unknown-unknown`）：

```sh
millimake/engine/build-wasm.sh mvp
millimake/engine/build-wasm.sh
```

小红书容器没有 WebAssembly，`npm run build` 时用 binaryen 的 `wasm2js` 把引擎转成 JavaScript（见 `scripts/engine.mjs`）。
