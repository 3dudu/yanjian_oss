#!/usr/bin/env bash
# 把 Rust 编出的 WASM 降到基础指令，供微信小程序使用。需要 node；流水线里在测试任务中执行（引擎任务的镜像没有 node）
set -euo pipefail
dir="$(cd "$(dirname "$0")/.." && pwd)/apps/wechat/engine"
[ -f "$dir/raw.wasm" ] || { echo "缺少 $dir/raw.wasm。请运行 engine/build-wasm.sh mvp" >&2; exit 1; }
cd "$dir" # 不在 engine/sculta 里运行，避免 npx 读到它的配置
opt=(npx --yes -p binaryen@123.0.0 wasm-opt)
"${opt[@]}" --mvp-features --enable-sign-ext --enable-nontrapping-float-to-int --enable-bulk-memory --enable-bulk-memory-opt --enable-mutable-globals --enable-multivalue --enable-reference-types \
  --signext-lowering --llvm-nontrapping-fptoint-lowering --llvm-memory-copy-fill-lowering raw.wasm -o low.wasm
"${opt[@]}" --mvp-features --enable-mutable-globals -O1 low.wasm -o sculta.wasm
rm low.wasm
echo "已生成小程序用的引擎（$(wc -c < sculta.wasm | tr -d ' ') 字节）"
