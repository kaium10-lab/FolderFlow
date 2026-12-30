#!/usr/bin/env bash
# Build a portable FolderFlow zip for Windows.
# No Wine, no installer compiler needed: .bat launchers + Python stdlib app.
#
# Result: dist/folderflow_<version>_windows.zip
# Contents (folderflow-<version>\):
#   server.py, static\, flow.bat, Share This Folder.bat,
#   install.bat, uninstall.bat, WINDOWS-README.txt, README.md, LICENSE
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"
PKG="folderflow"
VERSION="$(sed -n 's/^VERSION = "\([^"]*\)".*/\1/p' "$ROOT/server.py" | head -n1)"

if [ -z "$VERSION" ]; then
  echo "error: could not detect VERSION from server.py" >&2
  exit 1
fi

TOP="${PKG}-${VERSION}"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/folderflow-win.XXXXXX")"
trap 'rm -rf "$STAGE"' EXIT

DIR="$STAGE/$TOP"
install -d -m 755 "$DIR"
install -m 755 "$ROOT/server.py" "$DIR/server.py"
install -m 644 "$ROOT/LICENSE" "$DIR/LICENSE"
install -m 644 "$ROOT/README.md" "$DIR/README.md"
install -m 644 "$HERE/WINDOWS-README.txt" "$DIR/WINDOWS-README.txt"
install -m 644 "$HERE/flow.bat" "$DIR/flow.bat"
install -m 644 "$HERE/Share This Folder.bat" "$DIR/Share This Folder.bat"
install -m 644 "$HERE/install.bat" "$DIR/install.bat"
install -m 644 "$HERE/uninstall.bat" "$DIR/uninstall.bat"
cp -r "$ROOT/static" "$DIR/static"
find "$DIR/static" -type d -exec chmod 755 {} +
find "$DIR/static" -type f -exec chmod 644 {} +

mkdir -p "$ROOT/dist"
OUT="$ROOT/dist/${PKG}_${VERSION}_windows.zip"

# Zip with forward slashes (Windows Explorer handles this fine) and CRLF
# line endings in .bat files, which cmd.exe requires.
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
        data = path.read_bytes()
        if path.suffix.lower() == ".bat":
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        zf.writestr(arcname, data)
PY

echo "Built: $OUT"
echo "On Windows: extract the zip, then double-click install.bat"
