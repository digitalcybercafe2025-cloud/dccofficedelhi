@echo off
title Digital Cyber Cafe - Passport Photo Maker
echo Starting Digital Cyber Cafe Desktop App...
cd /d "%~dp0"
start "" "node_modules\electron\dist\electron.exe" --no-sandbox .
exit

