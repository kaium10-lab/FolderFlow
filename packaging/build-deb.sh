#!/usr/bin/env bash
# Build the FolderFlow .deb package (architecture: all).
#
#   ./packaging/build-deb.sh
#   sudo apt install ./dist/folderflow_<version>_all.deb
#
# Result: dist/folderflow_<version>_all.deb
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
PKG="folderflow"
ARCH="all"
VERSION="$(sed -n 's/^VERSION = "\([^"]*\)".*/\1/p' "$ROOT/server.py" | head -n1)"

if [ -z "$VERSION" ]; then
  echo "error: could not detect VERSION from server.py" >&2
  exit 1
fi

DIST="$ROOT/dist"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/folderflow-deb.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

APP="$STAGE/usr/lib/folderflow"
DOC="$STAGE/usr/share/doc/$PKG"

# --- application files -----------------------------------------------------
install -d -m 755 "$APP" "$STAGE/usr/bin" "$STAGE/usr/share/man/man1" "$DOC" "$STAGE/DEBIAN"
install -m 755 "$ROOT/server.py" "$APP/server.py"
cp -r "$ROOT/static" "$APP/static"
find "$APP/static" -type d -exec chmod 755 {} +
find "$APP/static" -type f -exec chmod 644 {} +

# --- command launcher ------------------------------------------------------
install -m 755 "$HERE/flow" "$STAGE/usr/bin/flow"

# --- documentation ---------------------------------------------------------
gzip -9cn "$HERE/flow.1" > "$STAGE/usr/share/man/man1/flow.1.gz"
chmod 644 "$STAGE/usr/share/man/man1/flow.1.gz"
install -m 644 "$ROOT/README.md" "$DOC/README.md"
install -m 644 "$HERE/copyright" "$DOC/copyright"
gzip -9cn "$HERE/changelog.Debian" > "$DOC/changelog.Debian.gz"
chmod 644 "$DOC/changelog.Debian.gz"

# normalise directory permissions (mktemp starts as 0700)
find "$STAGE" -type d -exec chmod 755 {} +

# --- package metadata ------------------------------------------------------
INSTALLED_SIZE="$(du -sk "$STAGE/usr" | cut -f1)"
sed -e "s/@VERSION@/$VERSION/" -e "s/@SIZE@/$INSTALLED_SIZE/" "$HERE/control.in" > "$STAGE/DEBIAN/control"
chmod 644 "$STAGE/DEBIAN/control"

( cd "$STAGE" && find usr -type f -exec md5sum {} + | sort -k2 > DEBIAN/md5sums )
chmod 644 "$STAGE/DEBIAN/md5sums"

# --- build -----------------------------------------------------------------
mkdir -p "$DIST"
OUT="$DIST/${PKG}_${VERSION}_${ARCH}.deb"
dpkg-deb --root-owner-group --build "$STAGE" "$OUT" >/dev/null

echo "Built: $OUT"
echo "Install with:"
echo "  sudo apt install \"$OUT\""
