#!/usr/bin/env bash
# Set the Bitcoin address a realm's source takes payments at (its PayTo constant).
# Usage: scripts/set_pay_to.sh FILE ADDRESS
set -euo pipefail
FILE="${1:?source file required}"
ADDRESS="${2:?Bitcoin address required}"
[[ "$ADDRESS" =~ ^(bc1|tb1)[a-z0-9]{11,87}$ ]] || { echo "not a native segwit or taproot address: $ADDRESS" >&2; exit 1; }
sed -i.bak -E "s/^([[:space:]]*PayTo[[:space:]]*= \")[a-z0-9]+(\")/\1$ADDRESS\2/" "$FILE"
rm "$FILE.bak"
[ "$(grep -cE "^[[:space:]]*PayTo[[:space:]]*= \"$ADDRESS\"" "$FILE")" = 1 ] || { echo "could not set PayTo in $FILE" >&2; exit 1; }
