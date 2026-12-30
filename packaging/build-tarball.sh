#!/usr/bin/env bash
# Build a portable FolderFlow tarball that works on any Linux with python3 >= 3.8.
# No root, no dpkg, no internet needed.
#
# Result: dist/folderflow_<version>_anylinux.tar.gz
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
PKG="folderflow"
VERSION="$(sed -n 's/^VERSION = "\([^"]*\)".*/\1/p' "$ROOT/server.py" | head -n1)"

if [ -z "$VERSION" ]; then
  echo "error: could not detect VERSION from server.py" >&2
  exit 1
fi

STAGE="$(mktemp -d "${TMPDIR:-/tmp}/folderflow-tar.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

DIR="$STAGE/${PKG}-${VERSION}"
install -d -m 755 "$DIR"
install -m 755 "$ROOT/server.py" "$DIR/server.py"
install -m 755 "$HERE/flow" "$DIR/flow"
install -m 755 "$HERE/install.sh" "$DIR/install.sh"
install -m 644 "$HERE/flow.1" "$DIR/flow.1"
install -m 644 "$ROOT/README.md" "$DIR/README.md"
cp -r "$ROOT/static" "$DIR/static"
find "$DIR/static" -type d -exec chmod 755 {} +
find "$DIR/static" -type f -exec chmod 644 {} +

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/${PKG}_${VERSION}_anylinux.tar.gz"
tar -C "$STAGE" -czf "$OUT" "${PKG}-${VERSION}"

echo "Built: $OUT"
echo "On the other PC:"
echo "  tar -xzf $(basename "$OUT") && cd ${PKG}-${VERSION} && ./install.sh"
