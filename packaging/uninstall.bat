@echo off
rem FolderFlow uninstaller for Windows.
rem Run this from the extracted zip folder (not from the installed folder).
setlocal
set "DEST=%LOCALAPPDATA%\Programs\FolderFlow"

if /I "%~dp0"=="%DEST%\" goto wrong_place
if not exist "%DEST%" goto not_installed

choice /M "Remove FolderFlow from %DEST%"
if errorlevel 2 goto cancelled

rmdir /S /Q "%DEST%"
if errorlevel 1 goto failed

rem Remove DEST from the user PATH again.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$dest='%DEST%'; $p=[Environment]::GetEnvironmentVariable('Path','User'); $parts=($p -split ';') | Where-Object { $_ -and $_ -ne $dest }; [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')"

echo.
echo FolderFlow has been removed.
echo Open a NEW terminal window so the PATH change takes effect.
echo.
pause
exit /b 0

:wrong_place
echo.
echo Please run uninstall.bat from the extracted FolderFlow zip folder,
echo not from inside the installed FolderFlow folder.
echo.
pause
exit /b 1

:not_installed
echo.
echo FolderFlow is not installed in %DEST%.
echo.
pause
exit /b 0

:cancelled
echo.
echo Cancelled. Nothing was removed.
echo.
pause
exit /b 0

:failed
echo.
echo error: could not remove %DEST%.
echo Close any running FolderFlow server first, then try again.
echo.
pause
exit /b 1
