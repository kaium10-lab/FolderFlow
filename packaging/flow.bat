@echo off
rem FolderFlow launcher (flow command for Windows).
rem After install.bat this file lives in %LOCALAPPDATA%\Programs\FolderFlow
rem and that folder is added to your user PATH, so "flow" works anywhere.
setlocal
set "APP_DIR=%~dp0"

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
py -3 "%APP_DIR%server.py" %*
exit /b %ERRORLEVEL%

:run_python
python "%APP_DIR%server.py" %*
exit /b %ERRORLEVEL%
