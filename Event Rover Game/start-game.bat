@echo off
rem Starts Pegasus Mission Control in Chrome, fullscreen kiosk mode, with sound allowed.
rem Double-click this file. Exit the game with Alt+F4.
rem Pass "window" as argument (start-game.bat window) to open it in a normal window instead.
rem
rem A separate Chrome profile is used so the flags always work, even when Chrome is already open.
rem The leaderboard is stored in that profile, so always start the game with this file.

set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" (
  echo Chrome not found. Install Google Chrome or edit the path in this file.
  pause
  exit /b 1
)

set "MODE=--kiosk"
if /i "%~1"=="window" set "MODE=--new-window"

start "" "%CHROME%" --user-data-dir="%LocalAppData%\PegasusMissionControl" --no-first-run --autoplay-policy=no-user-gesture-required %MODE% "%~dp0index.html"
