#!/usr/bin/env bash
# 从固定提交构建 Sculta WASM。产物为 GPL-3.0，改为宽松许可前不得对外分发。
#   build-wasm.sh       正式版（SIMD），鸿蒙、Android、iOS 和后端使用
#   build-wasm.sh mvp   只用基础指令的版本，仅微信小程序使用：微信 iOS 的 WASM 环境跑正式版会闪退或算错
set -euo pipefail
variant="${1:-simd}"
case "$variant" in simd|mvp) ;; *) echo "用法：build-wasm.sh [mvp]" >&2; exit 1 ;; esac
root="$(cd "$(dirname "$0")/.." && pwd)"
src="$root/engine/sculta"
out="$root/web3d/public/engine"
want=9e02c2abf1d303bf18645a70657614dcfc574c85 # v0.5.0

command -v cargo >/dev/null || PATH="$HOME/.cargo/bin:$PATH"
if ! command -v cargo >/dev/null; then
  echo "未找到 Rust。请先安装：curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal -t wasm32-unknown-unknown" >&2
  exit 1
fi
[ -f "$src/Cargo.toml" ] || { echo "缺少引擎源码。请运行：git submodule update --init" >&2; exit 1; }
commit="$(git -C "$src" rev-parse HEAD)"
[ "$commit" = "$want" ] || { echo "引擎提交为 ${commit}，应为 ${want}" >&2; exit 1; }

cd "$src"
[ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "engine/sculta 有未提交的改动，请先还原" >&2; exit 1; }
# 补丁只在构建期间生效，结束后还原子模块
trap 'git -C "$src" checkout -q -- .' EXIT
for p in "$root"/engine/patches/*.patch; do git apply "$p"; done
if [ "$variant" = mvp ]; then
  out="$root/apps/wechat/engine"; target="$root/engine/target/mvp"; mkdir -p "$out"
  RUSTFLAGS="--remap-path-prefix=$HOME=/home" CARGO_TARGET_DIR="$target" \
    cargo build --locked --profile wasm-release --target wasm32-unknown-unknown -p sculta-wasm
  cp "$target/wasm32-unknown-unknown/wasm-release/sculta_wasm.wasm" "$out/raw.wasm"
  if command -v npx >/dev/null; then "$root/engine/lower-mvp.sh"; else echo "没有 node，稍后请运行 engine/lower-mvp.sh"; fi
  exit 0
fi
RUSTFLAGS="--remap-path-prefix=$HOME=/home -C target-feature=+simd128" CARGO_TARGET_DIR="$root/engine/target" \
  cargo build --locked --profile wasm-release --target wasm32-unknown-unknown -p sculta-wasm
mkdir -p "$out"
cp "$root/engine/target/wasm32-unknown-unknown/wasm-release/sculta_wasm.wasm" "$out/sculta.wasm"
cp "$root/engine/font/cn.ttf" "$root/engine/font/cn.txt" "$out/"
version="$(sed -n '/^\[workspace.package\]/,/^\[/s/^version = "\(.*\)"/\1/p' Cargo.toml)"
sha="$(shasum -a 256 "$out/sculta.wasm" | cut -d' ' -f1)"
printf '{ "version": "%s", "commit": "%s", "sha256": "%s" }\n' "$version" "$commit" "$sha" > "$out/engine.json"
echo "已构建 ${version}（$(wc -c < "$out/sculta.wasm" | tr -d ' ') 字节）"
