# FolderFlow — Local File Manager & Media Server

A clean, modern file-manager UI for browsing your local files, streaming
videos with instant seeking and downloading anything with one click.
Zero dependencies — pure Python standard library + vanilla HTML/CSS/JS.

![FolderFlow](static/favicon.svg)

## Install

### Download (GitHub Releases)

Grab the latest installer from the [Releases page](../../releases/latest):

| Platform | Installer |
| --- | --- |
| Ubuntu / Debian / Linux Mint | [`folderflow_1.0.1_all.deb`](../../releases/latest/download/folderflow_1.0.1_all.deb) |
| Any Linux (Arch, Fedora, openSUSE, …) | [`folderflow_1.0.1_anylinux.tar.gz`](../../releases/latest/download/folderflow_1.0.1_anylinux.tar.gz) |

Rebuild them anytime from the source tree with `./packaging/build-deb.sh`
and `./packaging/build-tarball.sh` (output goes to `dist/`).
A Windows zip can also be built from source with
`./packaging/build-windows.sh` — it is not published as a release asset yet.

### Debian / Ubuntu (.deb package)

```bash
sudo apt install ./folderflow_1.0.1_all.deb
```

After installing, open **any folder** in a terminal and run:

```bash
flow                  # share the current folder on http://localhost:8080
flow -p 9000          # same, on port 9000
flow ~/Videos -p 81   # share a specific folder on a specific port
flow --help           # all options
```

Open the printed **Local** address (`http://localhost:<port>/`) on this
computer, or the **Network** address (`http://<lan-ip>:<port>/`) from your
phone or another device on the same Wi-Fi. Press `Ctrl+C` to stop.

Uninstall with `sudo apt remove folderflow`.

### Run without installing

```bash
python3 server.py                       # current folder, port 8080
python3 server.py -p 9000               # current folder, port 9000
python3 server.py ~/Videos -p 81        # specific folder + port
```

`~/range_server.py` is kept as a shortcut: it launches the installed
`/usr/lib/folderflow/server.py` if present, otherwise this project's
`server.py`, sharing whatever folder you run it from.

## Install on another PC

Everything needed is attached to the [Releases page](../../releases/latest) —
download the installer there, or copy it from the `dist/` folder (after a
local build) with a USB drive / `scp`:

```bash
scp dist/folderflow_1.0.1_all.deb user@other-pc:~
```

### Option A — Ubuntu / Debian / Linux Mint (recommended, offline)

```bash
sudo apt install ./folderflow_1.0.1_all.deb
flow                  # from any folder
```

The `.deb` is `Architecture: all`, so it works on both amd64 and arm64.
If you only have `dpkg`, use `sudo dpkg -i ./folderflow_1.0.1_all.deb`
followed by `sudo apt -f install` if it asks for dependencies (only `python3`).

### Option B — any other Linux (Arch, Fedora, openSUSE, …) or no sudo

Download `folderflow_1.0.1_anylinux.tar.gz` from Releases and extract it:

```bash
tar -xzf folderflow_1.0.1_anylinux.tar.gz
cd folderflow-1.0.1

./install.sh            # per-user install → ~/.local/bin/flow (no sudo)
# or
sudo ./install.sh       # system-wide install → /usr/local/bin/flow
# or run it directly without installing:
./flow -p 9000
```

Only requirement: `python3` (version 3.8 or newer). No pip, no internet.

### Option C — Windows (from source, no release asset yet)

There is no published Windows installer for now. To run FolderFlow on
Windows, clone the repo (or build the zip yourself with
`./packaging/build-windows.sh` on Linux/macOS). Requirement: Python
3.8+ from [python.org](https://www.python.org/downloads/) with
**"Add python.exe to PATH"** ticked during setup. No pip packages needed.

From a clone, after building/extracting the zip:

```bat
:: Option 1 (recommended): install the `flow` command (per-user, no admin)
install.bat
:: then open a NEW terminal and, from any folder:
flow                  share this folder on http://localhost:8080
flow -p 9000          share this folder on port 9000
flow C:\Videos -p 81  share a specific folder on a specific port

:: Option 2: no install - copy "Share This Folder.bat" into any folder
:: (after install.bat) and double-click it there to share that folder.

:: Option 3: run from the extracted folder without installing
flow.bat -p 9000
```

Uninstall with `uninstall.bat` from the extracted zip. On first run,
allow Python through the Windows Firewall prompt (Private network) if
you want to open FolderFlow from your phone on the same Wi-Fi.

### Option D — run from source (clone)

```bash
git clone https://github.com/kaium10-lab/FolderFlow.git
cd FolderFlow
python3 server.py -p 8080
```

Works on Linux, macOS and Windows (see the Windows zip above); the browser
UI is identical everywhere.

## Features

- **File manager layout** — sidebar folder tree, breadcrumbs, list & grid views,
  sortable columns, type filters, selection with bulk download.
- **Video streaming with Range support** — seek anywhere in a 3 GB+ video
  instantly; plays right inside a cinema-style modal.
- **One-click downloads** — every file has a download button, including inside
  the video player. The response uses `Content-Disposition: attachment` with
  proper UTF-8 filename handling, so large files download straight to disk and
  can be resumed by download managers.
- **Preview images & audio** — lightbox for images, sleek player card for audio.
- **Recursive search** — search the current folder and everything below it
  (press `/` to focus, `Esc` to clear).
- **Dark & light themes** — remembers your choice; follows system preference
  on first visit.
- **Responsive** — sidebar becomes a slide-out drawer on mobile.
- **Storage card** — live disk usage of the shared drive.
- **Safe** — path traversal is blocked; hidden dotfiles and symlinks pointing
  outside the shared root are never exposed.

## Project structure

```
project/
├── server.py            # HTTP server: JSON API, Range streaming, downloads
├── static/
│   ├── index.html       # App shell + inline SVG icon sprite
│   ├── styles.css       # Theme tokens, layout, components, responsive rules
│   ├── app.js           # Frontend logic (no build step, no framework)
│   └── favicon.svg
├── packaging/
│   ├── build-deb.sh     # Builds dist/folderflow_<version>_all.deb
│   ├── build-tarball.sh # Builds dist/folderflow_<version>_anylinux.tar.gz
│   ├── build-windows.sh # Builds dist/folderflow_<version>_windows.zip
│   ├── flow             # `flow` launcher script (Linux)
│   ├── flow.bat         # `flow` launcher (Windows)
│   ├── Share This Folder.bat
│   ├── install.bat      # Windows installer (per-user, adds flow to PATH)
│   ├── uninstall.bat    # Windows uninstaller
│   ├── WINDOWS-README.txt
│   ├── install.sh       # Portable installer used by the tarball
│   ├── flow.1           # Man page (man flow)
│   ├── control.in       # Debian control template
│   ├── copyright        # Debian copyright file
│   └── changelog.Debian
├── dist/                # Built packages (.deb + .tar.gz + Windows .zip)
└── README.md
```

### What the package installs

| Path | Contents |
| --- | --- |
| `/usr/bin/flow` | Command launcher |
| `/usr/lib/folderflow/server.py` | FolderFlow server |
| `/usr/lib/folderflow/static/` | Web UI assets |
| `/usr/share/man/man1/flow.1.gz` | `man flow` |
| `/usr/share/doc/folderflow/` | README, copyright, changelog |

## API (used by the UI)

| Endpoint | Purpose |
| --- | --- |
| `GET /api/info` | App name, shared folder, disk usage |
| `GET /api/list?path=/bp` | Entries in a folder (name, kind, size, mtime) |
| `GET /api/search?path=/&q=ep12` | Recursive search below `path` (max 200 results) |
| `GET /api/file/<path>` | Stream file — supports `Range: bytes=…` → `206 Partial Content` |
| `GET /api/file/<path>?download=1` | Same, with `Content-Disposition: attachment` |

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` | Focus search |
| `Esc` | Close player / clear search / close sidebar |

## Notes

- Browser support for a video/audio codec decides whether it streams in the
  built-in player. If a format cannot be played, FolderFlow shows a clear
  message with a **Download file** button.
- When bulk-downloading several files, Chrome may ask once for permission to
  allow multiple downloads.
