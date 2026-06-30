@echo off
REM ====================================================================
REM  Double-click this to see every dream story, post, like and comment.
REM  Optional: drag-and-drop won't pass args; to filter, run from a
REM  terminal:  View-Dreams.bat <username>   or   View-Dreams.bat "<title>"
REM ====================================================================
cd /d "%~dp0backend\database"
node view.js %*
echo.
echo --------------------------------------------------------------------
echo  Done. Close this window when finished.
pause >nul
