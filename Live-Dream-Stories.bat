@echo off
REM Double-click to open a LIVE, self-updating page of every dream story.
REM It updates by itself every 4 seconds — new posts appear automatically.
REM Keep the small server window open while you use it; close it to stop.
cd /d "%~dp0backend\database"
start "Live Dream Stories - keep open" cmd /c node live-stories.js
timeout /t 2 >nul
start "" "http://localhost:4545"
