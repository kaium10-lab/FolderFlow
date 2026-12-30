FolderFlow for Windows - Quick Start
=====================================

FolderFlow turns any folder into a clean web file manager. Browse files,
stream videos with instant seeking, preview images/audio, search, and
download files (also from your phone on the same Wi-Fi).

Requirement: Python 3.8 or newer
---------------------------------
Install Python from https://www.python.org/downloads/
IMPORTANT: tick "Add python.exe to PATH" during setup.
(No pip packages are needed - FolderFlow is a single stdlib-only file.)

Option 1 - Install (recommended): the `flow` command everywhere
----------------------------------------------------------------
1. Extract this zip anywhere.
2. Double-click install.bat
   (installs to %LOCALAPPDATA%\Programs\FolderFlow and adds it to PATH).
3. Open a NEW terminal (Command Prompt or PowerShell).
4. From any folder, run:
       flow                  share this folder on http://localhost:8080
       flow -p 9000          share this folder on port 9000
       flow C:\Videos -p 81  share a specific folder on a specific port
5. Open the printed address in your browser. Ctrl+C stops the server.

Option 2 - No install: double-click sharing
-------------------------------------------
1. Copy "Share This Folder.bat" into the folder you want to share
   (for example your Videos folder). Run install.bat once first so the
   server files are found no matter where you put this shortcut file.
2. Double-click it. The folder is shared on http://localhost:8080.
   Close the window (or press Ctrl+C) to stop.

Option 3 - Run without installing at all
----------------------------------------
1. Extract this zip anywhere.
2. Open a terminal in the extracted folder and run:
       flow.bat                  share the extracted folder (port 8080)
       flow.bat -p 9000          same, on port 9000
       flow.bat C:\Videos        share another folder
   Or just run:  python server.py -p 8080

Notes
-----
- The first time you run FolderFlow, Windows Firewall may ask for
  permission. Allow it on "Private" networks if you want to open
  FolderFlow from your phone/other devices on the same Wi-Fi.
- If double-clicking `python` opens the Microsoft Store instead of
  running FolderFlow: open Settings > Apps > Advanced app settings >
  App execution aliases and turn OFF the python.exe / python3.exe
  Store stubs, then make sure "Add python.exe to PATH" was ticked.
- Uninstall: run uninstall.bat from the extracted zip folder.
- Full documentation (English): README.md in this folder.
