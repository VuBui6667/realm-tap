#!/usr/bin/env bash
# Gives an agent desk's session key (never the owner's) to this repository's GitHub Actions, as the
# secrets that .github/workflows/desk.yml reads: DESK_KEY_ARMOR and DESK_KEY_PASSPHRASE.
#
# Usage: desk/to_github.sh          needs gh, logged in with access to the repository's secrets
#        desk/to_github.sh testnet  the key of the desk that sells for testnet bitcoin on Gno.land mainnet
#                                   (desk-testnet), as DESK_TESTNET_KEY_ARMOR and DESK_TESTNET_KEY_PASSPHRASE
# Environment: GNOKEY=gnokey  DESK_HOME=~/.realm-tap/desk  DESK_KEY=desk
set -euo pipefail
umask 077
GNOKEY="${GNOKEY:-gnokey}"
case "${1:-}" in
  "") key=desk secret=DESK_KEY ;;
  testnet) key=desk-testnet secret=DESK_TESTNET_KEY ;;
  *) echo "usage: $0 [testnet]" >&2; exit 2 ;;
esac
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

passphrase="$(openssl rand -hex 24)"
# the key's own (empty) password, then the armor's new passphrase (twice)
printf '\n%s\n%s\n' "$passphrase" "$passphrase" | "$GNOKEY" export -insecure-password-stdin \
  -home "${DESK_HOME:-$HOME/.realm-tap/desk}" -key "${DESK_KEY:-$key}" -output-path "$tmp/desk.armor" > /dev/null
gh secret set "${secret}_ARMOR" < "$tmp/desk.armor"
printf '%s' "$passphrase" | gh secret set "${secret}_PASSPHRASE"
echo "Done. Start it: gh workflow run desk.yml"
