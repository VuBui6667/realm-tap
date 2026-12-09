#!/bin/sh
# One pass of the standby relay: a second bot, with its own key, that relays a block only when it
# has waited 30 minutes for the primary bot (GitHub Actions). Run it every few minutes from any
# machine, e.g. with launchd (scripts/launchd/land.gno.realmtap.standby.plist) or cron.
# Usage: scripts/relay_standby.sh [gnokey key name, default realmtap-standby]
cd "$(dirname "$0")/.." || exit 1
NS=g1wfpq2adp2wyrylesqrqyxjnav5jjzcphf9clma
KEY=${1:-realmtap-standby}
GNOKEY=${GNOKEY:-bin/gnokey}
ADDR=$("$GNOKEY" list | sed -n "s/.*$KEY (local) - addr: \([a-z0-9]*\).*/\1/p")
for net in testnet4 mainnet; do
  if [ "$net" = testnet4 ]; then path="gno.land/r/$NS/testnet4/btcrelay/v2"; else path="gno.land/r/$NS/btcrelay/v2"; fi
  python3 -I scripts/relay_bot.py --once --standby "${STANDBY_MINUTES:-30}" --network "$net" \
    --gnokey "$GNOKEY" --key "$KEY" --address "$ADDR" --pkgpath "$path"
done
