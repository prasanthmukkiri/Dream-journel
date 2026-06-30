@echo off
REM Double-click to open ALL your dream stories in your web browser.
cd /d "%~dp0backend\database"
node export-stories.js
start "" "%~dp0My-Dream-Stories.html"
