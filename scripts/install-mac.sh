#!/bin/bash
# Installs (or updates) the latest Claude Switcher release on macOS.
#
#   curl -fsSL https://raw.githubusercontent.com/aeroxfr/claude-switcher-account/main/scripts/install-mac.sh | bash
#
# Files downloaded with curl are not quarantined by macOS, so the app opens
# without the Gatekeeper "cannot be verified" / "is damaged" warning that a
# browser download of an un-notarized app triggers.
set -euo pipefail

REPO="aeroxfr/claude-switcher-account"
APP_NAME="Claude Switcher"

fail() { echo "Error: $*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "this installer is for macOS only."

# Native architecture (hw.optional.arm64 is 1 on Apple silicon, even under Rosetta).
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = "1" ]; then
  ARCH="arm64"
else
  ARCH="x64"
fi

echo "Looking up the latest release..."
LATEST_URL=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest") \
  || fail "could not reach GitHub."
TAG="${LATEST_URL##*/}"
VERSION="${TAG#v}"
[ -n "$VERSION" ] && [ "$TAG" != "latest" ] || fail "no release found."

ASSET="Claude-Switcher-$VERSION-mac-$ARCH.zip"
URL="https://github.com/$REPO/releases/download/$TAG/$ASSET"

if [ -w /Applications ]; then
  DEST_DIR="/Applications"
else
  DEST_DIR="$HOME/Applications"
  mkdir -p "$DEST_DIR"
fi
DEST="$DEST_DIR/$APP_NAME.app"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "Downloading $ASSET..."
curl -fL --progress-bar -o "$TMP/$ASSET" "$URL" || fail "download failed ($URL)."

echo "Extracting..."
ditto -x -k "$TMP/$ASSET" "$TMP/out"
[ -d "$TMP/out/$APP_NAME.app" ] || fail "unexpected archive content."

# Quit a running copy before replacing it.
osascript -e "quit app \"$APP_NAME\"" >/dev/null 2>&1 || true
sleep 1

rm -rf "$DEST"
ditto "$TMP/out/$APP_NAME.app" "$DEST"
# Belt and braces: nothing should be quarantined, but clear it if it is.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

echo "Installed $APP_NAME $VERSION in $DEST_DIR."
open "$DEST"
