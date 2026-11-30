@echo off
rem Liga os avisos do Claude Code no mordomo (respostas prontas, confirmacoes e perguntas no tablet).
cd /d "%~dp0"
node ferramentas\ligar-avisos-claude.mjs
echo.
pause
