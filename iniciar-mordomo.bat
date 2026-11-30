@echo off
rem Sobe o mordomo neste computador. Na primeira vez instala e compila o app.
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist dist\index.html call npm run build
node server.mjs
