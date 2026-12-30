#!/bin/sh
# FolderFlow portable installer (for any Linux with python3 >= 3.8).
#
#   ./install.sh            install for the current user  (~/.local, no sudo)
#   sudo ./install.sh       install system-wide            (/usr/local)
#   ./install.sh --system   same as above (run it with sudo)
#
# Uninstall:
#   user:   rm -rf ~/.local/lib/folderflow ~/.local/bin/flow
#   system: sudo rm -rf /usr/local/lib/folderflow /usr/local/bin/flow
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)

if [ "${1:-}" = "--system" ] || [ "$(id -u)" -eq 0 ]; then
    PREFIX=/usr/local
else
    PREFIX="$HOME/.local"
fi

if [ ! -f "$HERE/server.py" ] || [ ! -d "$HERE/static" ]; then
    echo "install.sh: run this from inside the extracted folderflow folder" >&2
    exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
    echo "install.sh: python3 is required (install it with your package manager)" >&2
    exit 1
fi

LIBDIR="$PREFIX/lib/folderflow"
BINDIR="$PREFIX/bin"

mkdir -p "$LIBDIR" "$BINDIR"
rm -rf "$LIBDIR/static"
cp -a "$HERE/static" "$LIBDIR/static"
install -m 755 "$HERE/server.py" "$LIBDIR/server.py"
install -m 755 "$HERE/flow" "$BINDIR/flow"

# man page is an optional extra in the tarball
if [ -f "$HERE/flow.1" ]; then
    MANDIR="$PREFIX/share/man/man1"
    mkdir -p "$MANDIR"
    gzip -9cn "$HERE/flow.1" > "$MANDIR/flow.1.gz"
    chmod 644 "$MANDIR/flow.1.gz"
fi

echo "FolderFlow installed:"
echo "  command : $BINDIR/flow"
echo "  files   : $LIBDIR"
case ":$PATH:" in
    *":$BINDIR:"*) ;;
    *) echo "  NOTE: $BINDIR is not in your PATH yet — open a new terminal or add it to PATH." ;;
esac
echo
echo "Try it:  cd /any/folder && flow        (or: flow -p 9000)"
