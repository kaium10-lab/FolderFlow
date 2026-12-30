@echo off
rem Double-click this file to share the folder it sits in.
rem Run install.bat once first, then you can copy this file into any
rem folder (Videos, Downloads, ...) and double-click it there.
setlocal
set "HERE=%~dp0"
set "SHARE_DIR=%HERE%"
if "%SHARE_DIR:~-1%"=="\" set "SHARE_DIR=%SHARE_DIR:~0,-1%"

set "APP=%HERE%server.py"
if exist "%APP%" goto have_app
set "APP=%LOCALAPPDATA%\Programs\FolderFlow\server.py"
if exist "%APP%" goto have_app

echo.
echo FolderFlow was not found next to this file or in the installed location.
echo Please run install.bat from the extracted FolderFlow zip first.
echo.
pause
exit /b 1

:have_app
where py >nul 2>&1 && goto run_py
where python >nul 2>&1 && goto run_python

echo.
echo FolderFlow needs Python 3.8 or newer, but Python was not found.
echo Install it from https://www.python.org/downloads/
echo IMPORTANT: tick "Add python.exe to PATH" during setup.
echo.
pause
exit /b 1

:run_py
py -3 "%APP%" "%SHARE_DIR%" %*
echo.
echo Server stopped. Press any key to close...
pause >nul
exit /b %ERRORLEVEL%

:run_python
python "%APP%" "%SHARE_DIR%" %*
echo.
echo Server stopped. Press any key to close...
pause >nul
exit /b %ERRORLEVEL%
