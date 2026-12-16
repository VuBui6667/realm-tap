#!/usr/bin/env bash
# Test the deployment that takes real bitcoin, built the way scripts/deploy_onyx.sh builds it: the
# relay's mainnet-gnoland config, and a Bitcoin mainnet address in Sats Gnomes. Real headers and a
# real 3,000-sat payment go through relay, btcpay and btcgnomes. Then the same realms run on a relay
# that keeps only 24 blocks, where a pruned window must not read as expired.
#
# Usage: GNOROOT=/path/to/gno scripts/test_real_bitcoin.sh    (GNO: the gno binary, default gno)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GNO="${GNO:-gno}"
FIXTURES="$ROOT/gno/r/btcgnomes/real_bitcoin_fixtures_test.gno.txt"
PAY_TO="$(sed -n 's/.*realPayTo *= "\(bc1[a-z0-9]*\)".*/\1/p' "$FIXTURES")"
[ -n "$PAY_TO" ] || { echo "no realPayTo in $FIXTURES" >&2; exit 1; }

workspace() { # test file: a workspace with the non-test code, the config and that test
  local t f pkg
  t="$(mktemp -d)"
  touch "$t/gnowork.toml"
  for pkg in p/btcspv r/btcrelay r/btcpay r/btcgnomes; do
    mkdir -p "$t/$pkg"
    for f in "$ROOT/gno/$pkg"/*.gno "$ROOT/gno/$pkg/gnomod.toml"; do
      case "$f" in *_test.gno) ;; *) cp "$f" "$t/$pkg/" ;; esac
    done
  done
  cp "$ROOT/gno/r/btcrelay/networks/mainnet-gnoland.gno.txt" "$t/r/btcrelay/network.gno"
  "$ROOT/scripts/set_pay_to.sh" "$t/r/btcgnomes/gnomes.gno" "$PAY_TO"
  cp "$FIXTURES" "$t/r/btcgnomes/real_bitcoin_fixtures_test.gno"
  cp "$ROOT/gno/r/btcgnomes/$1.gno.txt" "$t/r/btcgnomes/$1.gno"
  echo "$t"
}

T="$(workspace real_bitcoin_test)"
(cd "$T" && "$GNO" test -v ./r/btcgnomes)
rm -rf "$T"

T="$(workspace pruned_window_test)"
sed -i.bak 's/^\(	keepWindow = \)72 /\124 /' "$T/r/btcrelay/network.gno" && rm "$T/r/btcrelay/network.gno.bak"
grep -q '^	keepWindow = 24 ' "$T/r/btcrelay/network.gno" || { echo "could not shrink the relay's window" >&2; exit 1; }
(cd "$T" && "$GNO" test -v ./r/btcgnomes)
rm -rf "$T"
