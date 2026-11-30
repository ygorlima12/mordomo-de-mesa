@echo off
rem Desliga os avisos do Claude Code no mordomo.
cd /d "%~dp0"
node ferramentas\ligar-avisos-claude.mjs --desligar
echo.
pause
