#!/bin/sh
# Installs the standby relay on this Mac: copies what it needs to ~/.realm-tap/standby and runs it
# every 5 minutes with launchd while the Mac is awake. A copy, because macOS does not let launchd
# jobs read ~/Documents, where a checkout often sits. Run it again after changing the bot.
# Usage: scripts/install_standby.sh    Remove: scripts/install_standby.sh remove
set -e
LABEL=land.gno.realmtap.standby
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DIR="$HOME/.realm-tap/standby"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "$1" = remove ]; then
  rm -f "$PLIST"
  echo "The standby relay no longer runs. Its files are still in $DIR."
  exit 0
fi
cd "$(dirname "$0")/.."
mkdir -p "$DIR/scripts" "$DIR/bin" "$HOME/Library/LaunchAgents"
cp scripts/relay_bot.py scripts/relay_standby.sh "$DIR/scripts/"
cp "${GNOKEY:-bin/gnokey}" "$DIR/bin/gnokey"
sed "s|DIR/|$DIR/|g" "scripts/launchd/$LABEL.plist" > "$PLIST"
n=0 # launchd needs a moment to let go of the job it just stopped
until launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null; do
  n=$((n + 1)); [ $n -lt 10 ] || { echo "launchd did not take the job" >&2; exit 1; }
  sleep 1
done
echo "The standby relay runs every 5 minutes. Log: $DIR/standby.log"
