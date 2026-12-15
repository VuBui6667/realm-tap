#!/usr/bin/env bash
# Gives the agent desk's session key (never the owner's) to this repository's GitHub Actions, as the
# secrets DESK_KEY_ARMOR and DESK_KEY_PASSPHRASE that .github/workflows/desk.yml reads.
#
# Usage: desk/to_github.sh          needs gh, logged in with access to the repository's secrets
# Environment: GNOKEY=gnokey  DESK_HOME=~/.realm-tap/desk  DESK_KEY=desk
set -euo pipefail
umask 077
GNOKEY="${GNOKEY:-gnokey}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

passphrase="$(openssl rand -hex 24)"
# the key's own (empty) password, then the armor's new passphrase (twice)
printf '\n%s\n%s\n' "$passphrase" "$passphrase" | "$GNOKEY" export -insecure-password-stdin \
  -home "${DESK_HOME:-$HOME/.realm-tap/desk}" -key "${DESK_KEY:-desk}" -output-path "$tmp/desk.armor" > /dev/null
gh secret set DESK_KEY_ARMOR < "$tmp/desk.armor"
printf '%s' "$passphrase" | gh secret set DESK_KEY_PASSPHRASE
echo "Done. Start it: gh workflow run desk.yml"
