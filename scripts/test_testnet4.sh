#!/usr/bin/env bash
# Run the relay's testnet4 tests: build a temporary workspace with the testnet4
# network config (networks/testnet4.gno.txt) and its test files.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GNO="${GNO:-gno}"
T="$(mktemp -d)"
mkdir -p "$T/p/btcspv" "$T/r/btcrelay"
touch "$T/gnowork.toml"
for f in "$ROOT"/gno/p/btcspv/*.gno "$ROOT"/gno/p/btcspv/gnomod.toml; do
  case "$f" in *_test.gno) ;; *) cp "$f" "$T/p/btcspv/" ;; esac
done
for f in "$ROOT"/gno/r/btcrelay/*.gno "$ROOT"/gno/r/btcrelay/gnomod.toml; do
  case "$f" in *_test.gno) ;; *) cp "$f" "$T/r/btcrelay/" ;; esac
done
cp "$ROOT/gno/r/btcrelay/networks/testnet4.gno.txt" "$T/r/btcrelay/network.gno"
cp "$ROOT/gno/r/btcrelay/networks/testnet4_test.gno.txt" "$T/r/btcrelay/testnet4_test.gno"
cp "$ROOT/gno/r/btcrelay/networks/fixtures_testnet4_test.gno.txt" "$T/r/btcrelay/fixtures_testnet4_test.gno"
cd "$T" && "$GNO" test -v ./r/btcrelay
