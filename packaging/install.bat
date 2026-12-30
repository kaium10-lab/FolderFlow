@echo off
rem FolderFlow installer for Windows (per-user, no admin rights needed).
rem Copies the app to %LOCALAPPDATA%\Programs\FolderFlow and adds it to
rem your user PATH, so the "flow" command works in any folder/terminal.
setlocal
set "SRC=%~dp0"
set "DEST=%LOCALAPPDATA%\Programs\FolderFlow"

if not exist "%SRC%server.py" goto missing
if /I "%DEST%\"=="%SRC%" goto already

echo Installing FolderFlow to "%DEST%" ...
if not exist "%DEST%" mkdir "%DEST%"
if not exist "%DEST%\static" mkdir "%DEST%\static"

copy /Y "%SRC%server.py" "%DEST%\server.py" >nul
if errorlevel 1 goto failed
xcopy /E /Y /Q "%SRC%static" "%DEST%\static\" >nul
if errorlevel 1 goto failed
copy /Y "%SRC%flow.bat" "%DEST%\flow.bat" >nul
if errorlevel 1 goto failed
copy /Y "%SRC%Share This Folder.bat" "%DEST%\Share This Folder.bat" >nul
copy /Y "%SRC%LICENSE" "%DEST%\LICENSE" >nul 2>&1

rem Add DEST to the user PATH (only once) so "flow" works everywhere.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$dest='%DEST%'; $p=[Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains $dest) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';' + $dest), 'User'); Write-Host 'Added FolderFlow to your PATH.' } else { Write-Host 'FolderFlow is already in your PATH.' }"
set "PATH=%PATH%;%DEST%"

echo.
echo FolderFlow installed successfully.
echo Open a NEW terminal window, then from any folder run:
echo     flow                 share this folder on http://localhost:8080
echo     flow -p 9000         share this folder on port 9000
echo.
echo Or copy "Share This Folder.bat" into any folder and double-click it.
echo.
pause
exit /b 0

:missing
echo.
echo error: server.py was not found next to install.bat.
echo Run this file from inside the extracted FolderFlow folder.
echo.
pause
exit /b 1

:already
echo.
echo FolderFlow is already installed in this location.
echo.
pause
exit /b 0

:failed
echo.
echo error: installation failed. Please check the messages above.
echo.
pause
exit /b 1
