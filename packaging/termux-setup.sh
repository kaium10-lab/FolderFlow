#!/bin/bash
# FolderFlow Termux setup (Android)
# Run this inside Termux (install Termux from F-Droid: https://f-droid.org/packages/com.termux/)
#
#   pkg install git python
#   git clone https://github.com/kaium10-lab/FolderFlow.git
#   cd FolderFlow
#   bash packaging/termux-setup.sh
#   flow -p 8080
#
# Then open http://localhost:8080/ in your Android browser (Chrome/Firefox).
# To access from another device on the same Wi-Fi, use your phone's LAN IP
# (Termux prints it as "Network : http://192.168.x.x:8080/").
set -eu

echo "FolderFlow Termux Setup"
echo "======================="

# Termux prefix (usually /data/data/com.termux/files/usr)
PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
echo "Using PREFIX: $PREFIX"

# Ensure python is available
if ! command -v python3 >/dev/null 2>&1; then
    echo "python3 not found — installing via pkg..."
    pkg update -y && pkg install -y python
fi

# Verify python version
PY_VER=$(python3 -c 'import sys; print(sys.version_info[:2])')
echo "Python found: $PY_VER"

# Resolve the directory where this script lives (works whether run from
# packaging/ or from the extracted zip root).
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Make flow command available
INSTALL_DIR="$PREFIX/bin"
mkdir -p "$INSTALL_DIR"

# Copy app files next to the launcher so flow works from any folder
APP_DIR="$PREFIX/lib/folderflow"
mkdir -p "$APP_DIR"
rm -rf "$APP_DIR/static"
cp -a "$SCRIPT_DIR/server.py" "$APP_DIR/server.py"
cp -a "$SCRIPT_DIR/static" "$APP_DIR/static"
chmod -R u=rwX,go=rX "$APP_DIR"

# Create flow launcher for Termux (hardcode PREFIX so it works in new sessions)
cat > "$INSTALL_DIR/flow" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
# FolderFlow launcher for Termux
PREFIX="${PREFIX}"
exec python3 "\$PREFIX/lib/folderflow/server.py" "\$@"
EOF
chmod 755 "$INSTALL_DIR/flow"

echo ""
echo "FolderFlow installed for Termux."
echo "Run from any folder:"
echo "  flow           share current folder on http://localhost:8080"
echo "  flow -p 9000   share current folder on port 9000"
echo "  flow ~/Videos  share a specific folder"
echo ""
echo "Open http://localhost:8080/ in your browser."
echo "To share on your Wi-Fi, open the Network address printed in Termux."
EOF
