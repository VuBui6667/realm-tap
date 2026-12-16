#!/usr/bin/env bash
# Deploy btcspv, btcrelay and (optionally) btcswap to Gno.land Onyx under the
# key's address namespace.
#
# Usage: scripts/deploy_onyx.sh KEY_NAME [GNOKEY_HOME]
#   gnokey prompts for the key password for each transaction.
#   Set GNOKEY_EMPTY_PASSWORD=1 if the key has no password.
#
# Packages and realms cannot be replaced once deployed, so new versions go to
# new paths. Environment:
#   SPV=btcspv            package path under gno.land/p/<addr>/
#   REALM=btcrelay        relay path under gno.land/r/<addr>/
#   SWAP=                 swap realm path under gno.land/r/<addr>/ (not deployed when empty)
#   WALL=                 Bitcoin wall realm path under gno.land/r/<addr>/ (not deployed when empty)
#   HUB=                  front-page realm path under gno.land/r/<addr>/ (needs SWAP, WALL, PAY, NAMES and GNOMES; not deployed when empty)
#   PAY=                  btcpay invoices realm path under gno.land/r/<addr>/ (not deployed when empty)
#   NAMES=                btcnames example realm path under gno.land/r/<addr>/ (needs PAY; not deployed when empty)
#   GNOMES=               btcgnomes (Sats Gnomes NFT) example realm path under gno.land/r/<addr>/ (needs PAY)
#   BCH_RELAY=            Bitcoin Cash relay realm path under gno.land/r/<addr>/, with its difficulty rule at
#                         gno.land/p/<addr>/$BCH_SPV (default bchspv). Not deployed when empty
#   NETWORK=mainnet       or testnet4: uses gno/r/btcrelay/networks/<NETWORK>.gno.txt
#                         (testnet4-gnoland: testnet4 with a small window, for Gno.land mainnet;
#                         mainnet-gnoland: real bitcoin with a window that fits Gno.land mainnet's deposit)
#   WALL_PAY_TO= GNOMES_PAY_TO=   Bitcoin addresses the wall and Sats Gnomes take payments at
#                         (default: the test address in their source). Required for real bitcoin,
#                         where each must be a bc1 address of its own: the two realms count amounts
#                         separately, so one payment to a shared address could settle both.
#   DRY_RUN=1             build the packages, print where, and stop before any transaction
#   GNOKEY, REMOTE, CHAINID
#   GAS_WANTED=300000000 GAS_FEE=300000ugnot   per package (the fee is charged in full)
#   GNOWEB=https://onyx.testnets.gno.land   gnoweb host for the links printed at the end
#   CHAIN_LABEL=Onyx      the Gno.land network named on the front page
#   BTC_MAINNET_RELAY=btcrelay/v2   Bitcoin mainnet relay the front page links ("" for none)
#
# Gno.land mainnet: REMOTE=https://rpc.gno.land:443 CHAINID=gnoland-1 GNOWEB=https://gno.land
#   CHAIN_LABEL="Gno.land mainnet" BTC_MAINNET_RELAY= NETWORK=testnet4-gnoland
# Test files are not deployed (they hold large fixtures and would cost storage deposit).
set -euo pipefail

KEY="${1:?key name required}"
HOME_DIR="${2:-}"
GNOKEY="${GNOKEY:-gnokey}"
REMOTE="${REMOTE:-https://rpc.onyx.testnets.gno.land:443}"
CHAINID="${CHAINID:-onyx-1}"
NETWORK="${NETWORK:-mainnet}"
GAS_WANTED="${GAS_WANTED:-300000000}"   # per addpkg; the fee must cover it at the chain's gas price
GAS_FEE="${GAS_FEE:-300000ugnot}"
GNOWEB="${GNOWEB:-https://onyx.testnets.gno.land}"
CHAIN_LABEL="${CHAIN_LABEL:-Onyx}"
BTC_MAINNET_RELAY="${BTC_MAINNET_RELAY-btcrelay/v2}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

home_args=()
[ -n "$HOME_DIR" ] && home_args=(-home "$HOME_DIR")

ADDR="$("$GNOKEY" list ${home_args[@]+"${home_args[@]}"} | sed -n "s/.* $KEY (local) - addr: \(g1[a-z0-9]*\).*/\1/p" | head -1)"
[ -n "$ADDR" ] || { echo "key $KEY not found" >&2; exit 1; }
P_PATH="gno.land/p/$ADDR/${SPV:-btcspv}"
R_PATH="gno.land/r/$ADDR/${REALM:-btcrelay}"
S_PATH=""
[ -n "${SWAP:-}" ] && S_PATH="gno.land/r/$ADDR/$SWAP"
W_PATH=""
[ -n "${WALL:-}" ] && W_PATH="gno.land/r/$ADDR/$WALL"
H_PATH=""
[ -n "${HUB:-}" ] && H_PATH="gno.land/r/$ADDR/$HUB"
PAY_PATH=""
[ -n "${PAY:-}" ] && PAY_PATH="gno.land/r/$ADDR/$PAY"
N_PATH=""
[ -n "${NAMES:-}" ] && N_PATH="gno.land/r/$ADDR/$NAMES"
G_PATH=""
[ -n "${GNOMES:-}" ] && G_PATH="gno.land/r/$ADDR/$GNOMES"
BS_PATH="gno.land/p/$ADDR/${BCH_SPV:-bchspv}"
BR_PATH=""
[ -n "${BCH_RELAY:-}" ] && BR_PATH="gno.land/r/$ADDR/$BCH_RELAY"
case "$NETWORK" in
  mainnet*)
    # Real bitcoin: never let a realm go up with a test address, or with none that can be paid.
    [ -z "$N_PATH" ] || { echo "btcnames has no address for real bitcoin; leave NAMES empty" >&2; exit 1; }
    [ -z "$W_PATH" ] || [[ "${WALL_PAY_TO:-}" == bc1* ]] || { echo "WALL on real bitcoin needs WALL_PAY_TO=bc1..." >&2; exit 1; }
    [ -z "$G_PATH" ] || [[ "${GNOMES_PAY_TO:-}" == bc1* ]] || { echo "GNOMES on real bitcoin needs GNOMES_PAY_TO=bc1..." >&2; exit 1; }
    if [ -n "$W_PATH" ] && [ -n "$G_PATH" ] && [ "$WALL_PAY_TO" = "$GNOMES_PAY_TO" ]; then
      echo "WALL_PAY_TO and GNOMES_PAY_TO must be two different addresses" >&2; exit 1
    fi ;;
  *)
    for a in "${WALL_PAY_TO:-}" "${GNOMES_PAY_TO:-}"; do
      [[ "$a" != bc1* ]] || { echo "$a is a real bitcoin address, but NETWORK is $NETWORK" >&2; exit 1; }
    done ;;
esac
echo "Deploying as $ADDR for bitcoin $NETWORK"
echo "  $P_PATH"
echo "  $R_PATH"
[ -n "$S_PATH" ] && echo "  $S_PATH"
[ -n "$BR_PATH" ] && echo "  $BS_PATH" && echo "  $BR_PATH"

BUILD="$(mktemp -d)"
copy_pkg() { # src dst: copy non-test .gno files and gnomod.toml
  mkdir -p "$2"
  for f in "$1"/*.gno "$1"/gnomod.toml; do
    case "$f" in *_test.gno) ;; *) cp "$f" "$2/" ;; esac
  done
}
copy_pkg "$ROOT/gno/p/btcspv" "$BUILD/btcspv"
copy_pkg "$ROOT/gno/r/btcrelay" "$BUILD/btcrelay"
if [ "$NETWORK" != "mainnet" ]; then
  cfg="$ROOT/gno/r/btcrelay/networks/$NETWORK.gno.txt"
  [ -f "$cfg" ] || { echo "no relay config for network $NETWORK" >&2; exit 1; }
  cp "$cfg" "$BUILD/btcrelay/network.gno"
fi
[ -n "$S_PATH" ] && copy_pkg "$ROOT/gno/r/btcswap" "$BUILD/btcswap"
[ -n "$W_PATH" ] && copy_pkg "$ROOT/gno/r/btcwall" "$BUILD/btcwall"
[ -n "$H_PATH" ] && copy_pkg "$ROOT/gno/r/realmtap" "$BUILD/realmtap"
[ -n "$PAY_PATH" ] && copy_pkg "$ROOT/gno/r/btcpay" "$BUILD/btcpay"
[ -n "$N_PATH" ] && copy_pkg "$ROOT/gno/r/btcnames" "$BUILD/btcnames"
[ -n "$G_PATH" ] && copy_pkg "$ROOT/gno/r/btcgnomes" "$BUILD/btcgnomes"
if [ -n "$BR_PATH" ]; then
  copy_pkg "$ROOT/gno/p/bchspv" "$BUILD/bchspv"
  copy_pkg "$ROOT/gno/r/bchrelay" "$BUILD/bchrelay"
fi
[ -n "$W_PATH" ] && [ -n "${WALL_PAY_TO:-}" ] && "$ROOT/scripts/set_pay_to.sh" "$BUILD/btcwall/wall.gno" "$WALL_PAY_TO"
[ -n "$G_PATH" ] && [ -n "${GNOMES_PAY_TO:-}" ] && "$ROOT/scripts/set_pay_to.sh" "$BUILD/btcgnomes/gnomes.gno" "$GNOMES_PAY_TO"
for f in "$BUILD"/*/*; do
  sed -i.bak -e "s#gno.land/p/realmtap/btcspv#$P_PATH#g" \
    -e "s#gno.land/r/realmtap/btcrelay#$R_PATH#g" \
    -e "s#gno.land/p/realmtap/bchspv#$BS_PATH#g" \
    -e "s#gno.land/r/realmtap/bchrelay#${BR_PATH:-gno.land/r/realmtap/bchrelay}#g" \
    -e "s#gno.land/r/realmtap/btcswap#${S_PATH:-gno.land/r/realmtap/btcswap}#g" \
    -e "s#gno.land/r/realmtap/btcwall#${W_PATH:-gno.land/r/realmtap/btcwall}#g" \
    -e "s#gno.land/r/realmtap/realmtap#${H_PATH:-gno.land/r/realmtap/realmtap}#g" \
    -e "s#gno.land/r/realmtap/btcpay#${PAY_PATH:-gno.land/r/realmtap/btcpay}#g" \
    -e "s#gno.land/r/realmtap/btcnames#${N_PATH:-gno.land/r/realmtap/btcnames}#g" \
    -e "s#gno.land/r/realmtap/btcgnomes#${G_PATH:-gno.land/r/realmtap/btcgnomes}#g" "$f"
done
if [ -n "$H_PATH" ]; then
  sed -i.bak -e "s#chainLabel      = \"Onyx\"#chainLabel      = \"$CHAIN_LABEL\"#" \
    -e "s#btcMainnetRelay = \"btcrelay/v2\"#btcMainnetRelay = \"$BTC_MAINNET_RELAY\"#" "$BUILD/realmtap/home.gno"
  grep -q "chainLabel      = \"$CHAIN_LABEL\"" "$BUILD/realmtap/home.gno" || { echo "could not set CHAIN_LABEL" >&2; exit 1; }
fi
for f in "$BUILD"/*/*.bak; do [ -e "$f" ] && rm "$f"; done

if [ "${DRY_RUN:-}" = "1" ]; then
  echo "Dry run: packages are in $BUILD"
  exit 0
fi

pw_args=()
if [ "${GNOKEY_EMPTY_PASSWORD:-}" = "1" ]; then
  pw_args=(-insecure-password-stdin)
fi

deploy() {
  # A transaction signed right after the previous one can carry a stale
  # account sequence ("unauthorized"); retry a few times after a pause.
  local out attempt
  for attempt in 1 2 3; do
    out="$(deploy_once "$@" 2>&1)" || true
    echo "$out" | grep -vE '^\s+[0-9]+\s' | grep -E '^== |OK!|GAS USED|STORAGE DELTA|TX HASH|HEIGHT|Data: [a-z]' || true
    [[ "$out" == *"OK!"* ]] && return 0
    [[ "$out" == *"nauthorized"* ]] || return 1
    sleep 8
  done
  return 1
}

deploy_once() {
  local dir="$1" path="$2"
  echo "== addpkg $path"
  if [ ${#pw_args[@]} -gt 0 ]; then
    echo "" | "$GNOKEY" maketx addpkg -pkgdir "$dir" -pkgpath "$path" \
      -gas-wanted "$GAS_WANTED" -gas-fee "$GAS_FEE" -max-deposit 30000000ugnot \
      -broadcast -chainid "$CHAINID" -remote "$REMOTE" ${home_args[@]+"${home_args[@]}"} "${pw_args[@]}" "$KEY"
  else
    "$GNOKEY" maketx addpkg -pkgdir "$dir" -pkgpath "$path" \
      -gas-wanted "$GAS_WANTED" -gas-fee "$GAS_FEE" -max-deposit 30000000ugnot \
      -broadcast -chainid "$CHAINID" -remote "$REMOTE" ${home_args[@]+"${home_args[@]}"} "$KEY"
  fi
}

exists() {
  local out
  out="$("$GNOKEY" query vm/qfile -data "$1" -remote "$REMOTE" 2>/dev/null || true)"
  [[ "$out" == *"data: "*".gno"* ]]
}

# Skip a package that is already on chain (makes the script re-runnable).
# Wait a few blocks between transactions so the account sequence is current.
exists "$P_PATH" && echo "== $P_PATH already deployed" || { deploy "$BUILD/btcspv" "$P_PATH"; sleep 6; }
exists "$R_PATH" && echo "== $R_PATH already deployed" || { deploy "$BUILD/btcrelay" "$R_PATH"; sleep 6; }
if [ -n "$BR_PATH" ]; then
  exists "$BS_PATH" && echo "== $BS_PATH already deployed" || { deploy "$BUILD/bchspv" "$BS_PATH"; sleep 6; }
  exists "$BR_PATH" && echo "== $BR_PATH already deployed" || { deploy "$BUILD/bchrelay" "$BR_PATH"; sleep 6; }
fi
if [ -n "$S_PATH" ]; then
  exists "$S_PATH" && echo "== $S_PATH already deployed" || { deploy "$BUILD/btcswap" "$S_PATH"; sleep 6; }
fi
if [ -n "$W_PATH" ]; then
  exists "$W_PATH" && echo "== $W_PATH already deployed" || { deploy "$BUILD/btcwall" "$W_PATH"; sleep 6; }
fi
if [ -n "$PAY_PATH" ]; then
  exists "$PAY_PATH" && echo "== $PAY_PATH already deployed" || { deploy "$BUILD/btcpay" "$PAY_PATH"; sleep 6; }
fi
if [ -n "$N_PATH" ]; then
  exists "$N_PATH" && echo "== $N_PATH already deployed" || { deploy "$BUILD/btcnames" "$N_PATH"; sleep 6; }
fi
if [ -n "$G_PATH" ]; then
  exists "$G_PATH" && echo "== $G_PATH already deployed" || { deploy "$BUILD/btcgnomes" "$G_PATH"; sleep 6; }
fi
# The front page reads every realm above, so it goes last.
if [ -n "$H_PATH" ]; then
  exists "$H_PATH" && echo "== $H_PATH already deployed" || { deploy "$BUILD/realmtap" "$H_PATH"; sleep 6; }
fi
echo "Done. Relay: $GNOWEB/r/$ADDR/${REALM:-btcrelay}"
[ -n "$BR_PATH" ] && echo "      Bitcoin Cash relay: $GNOWEB/r/$ADDR/$BCH_RELAY"
[ -n "$S_PATH" ] && echo "      Swap:  $GNOWEB/r/$ADDR/$SWAP"
[ -n "$W_PATH" ] && echo "      Wall:  $GNOWEB/r/$ADDR/$WALL"
[ -n "$H_PATH" ] && echo "      Home:  $GNOWEB/r/$ADDR/$HUB"
[ -n "$PAY_PATH" ] && echo "      Pay:   $GNOWEB/r/$ADDR/$PAY"
[ -n "$N_PATH" ] && echo "      Names: $GNOWEB/r/$ADDR/$NAMES"
[ -n "$G_PATH" ] && echo "      Gnomes: $GNOWEB/r/$ADDR/$GNOMES"
exit 0
