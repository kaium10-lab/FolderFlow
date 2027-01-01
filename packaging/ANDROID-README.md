# FolderFlow on Android (via Termux)

FolderFlow runs on Android using **Termux** — a terminal emulator and Linux
environment for Android. No root, no Play Store account needed.

## What you need

- An Android phone/tablet
- **Termux** app (install from [F-Droid](https://f-droid.org/packages/com.termux/) — recommended, or Google Play)
- Python 3.8+ (installed automatically by the setup below)
- Wi-Fi (to access FolderFlow from your phone's browser or other devices)

## Install

1. Open Termux and update packages:
   ```bash
   pkg update && pkg upgrade
   ```

2. Install git and python:
   ```bash
   pkg install git python
   ```

3. Clone FolderFlow:
   ```bash
   git clone https://github.com/kaium10-lab/FolderFlow.git
   cd FolderFlow
   ```

4. Run the Termux setup:
   ```bash
   bash packaging/termux-setup.sh
   ```

## Use

From any folder in Termux:

```bash
flow                 # share current folder on http://localhost:8080
flow -p 9000         # share current folder on port 9000
flow ~/Videos        # share your Videos folder
flow ~/Videos -p 81  # specific folder + port
```

Open **http://localhost:8080/** in your phone's browser (Chrome, Firefox,
etc.). You can browse folders, stream videos with instant seeking, preview
images/audio, search, and download files — exactly like on a PC.

### Share across your Wi-Fi

Termux prints a **Network** address like `http://192.168.0.222:8080/`.
Open that address from your laptop, tablet, or another phone on the same
Wi-Fi to access the same folder remotely.

### Stop the server

Press `Ctrl+C` in Termux to stop FolderFlow.

### Uninstall

```bash
rm -rf ~/FolderFlow $PREFIX/lib/folderflow $PREFIX/bin/flow
```

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `flow: command not found` | Open a **new** Termux session, or run `export PATH="$PATH:$PREFIX/bin"` |
| `python3: command not found` | Run `pkg install python` first |
| `folderflow/server.py: No such file` | Run `bash termux-setup.sh` from inside the extracted FolderFlow folder |
| Port 8080 busy / in use | Use `flow -p 9000` or another port |
| Can't open from phone browser | Make sure you're using `http://localhost:8080/` (not `http://127.0.0.1` if Chrome redirects) |
| Server stops when Termux closes | Keep Termux open in the background; press `Ctrl+C` to stop manually |
| Can't access from PC on same Wi-Fi | Termux prints a Network address like `http://192.168.x.x:8080/` — open that from your PC |

## Notes

- The first time you share on Wi-Fi, Android may ask for permission — allow
  it for your local network.
- Termux keeps running only while the app is open; close Termux (or press
  Ctrl+C) to stop the server and save battery.
- Large video files (3 GB+) stream fine — seek anywhere using the built-in
  player (HTTP Range support).

