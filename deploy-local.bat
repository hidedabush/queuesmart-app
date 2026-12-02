@echo off
REM Puts QueueSmart online from this laptop: database, server + website, a
REM public Cloudflare address, and Expo for the phones. Docker Desktop must be
REM open. Close this window (or press Ctrl+C) to take it offline again.
REM Details: scripts\deploy.mjs and README.md, "Deploy for the demo".

cd /d "%~dp0"
call npm run deploy -- %*
pause
