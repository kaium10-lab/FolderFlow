#!/usr/bin/env bash
# Build a portable FolderFlow zip for Android (Termux).
# Contains server.py, static/, termux-setup.sh and ANDROID-README.md.
#
# Result: dist/folderflow_<version>_android.zip
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
PKG="folderflow"
VERSION="$(sed -n 's/^VERSION = "\([^"]*\)".*/\1/p' "$ROOT/server.py" | head -n1)"

if [ -z "$VERSION" ]; then
  echo "error: could not detect VERSION from server.py" >&2
  exit 1
fi

TOP="${PKG}-${VERSION}-android"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/folderflow-android.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

DIR="$STAGE/$TOP"
install -d -m 755 "$DIR"
install -m 755 "$ROOT/server.py" "$DIR/server.py"
install -m 644 "$ROOT/LICENSE" "$DIR/LICENSE"
install -m 644 "$ROOT/README.md" "$DIR/README.md"
install -m 644 "$HERE/ANDROID-README.md" "$DIR/ANDROID-README.md"
install -m 755 "$HERE/termux-setup.sh" "$DIR/termux-setup.sh"
cp -r "$ROOT/static" "$DIR/static"
find "$DIR/static" -type d -exec chmod 755 {} +
find "$DIR/static" -type f -exec chmod 644 {} +

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/${PKG}_${VERSION}_android.zip"

python3 - "$STAGE" "$TOP" "$OUT" <<'PY'
import pathlib
import sys
import zipfile

stage, top, out = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
base = stage / top
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    for path in sorted(base.rglob("*")):
        if not path.is_file():
            continue
        arcname = (pathlib.PurePosixPath(top) / path.relative_to(base)).as_posix()
        zf.write(path, arcname)
PY

echo "Built: $OUT"
echo "On Android (Termux): extract the zip, then run:"
echo "  bash termux-setup.sh && flow"
