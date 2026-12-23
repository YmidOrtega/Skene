#!/usr/bin/env bash
# El mismo código con rustc, para comparar: las cláusulas se quitan, que a rustc
# no le dicen nada.   compilar.sh <salida> [prisa]
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
python3 - > "$tmp/decision.rs" <<'P'
import re
s = open("decision/src/lib.rt").read()
s = re.sub(r"^(#!\[targets.*|ghost \{.*|#\[total\])\n", "", s, flags=re.M)
s = re.sub(r"^    (ensures|requires)[^{\n]*\{(.*\}\n|\n(        .*\n)+    \}\n)", "", s, flags=re.M)
print(s)
P
o=(--edition 2024 -C opt-level=3 -C codegen-units=1)
[ -n "${PRUEBAS:-}" ] || o+=(-C panic=abort)
rustc "${o[@]}" -C embed-bitcode --crate-type rlib --crate-name decision -o "$tmp/libdecision.rlib" "$tmp/decision.rs"
rustc "${o[@]}" ${2:+--cfg "feature=\"$2\""} --cfg 'feature="rust"' ${PRUEBAS:+--test} \
    -C lto=fat -C strip=symbols --extern "decision=$tmp/libdecision.rlib" -o "$1" src/main.rs
