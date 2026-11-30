@echo off
rem Remove o inicio automatico e encerra o mordomo que estiver rodando.
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\mordomo.vbs" 2>nul
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":4173" ^| findstr "LISTENING"') do taskkill /PID %%p /F >nul 2>&1
echo Inicio automatico removido e mordomo encerrado.
pause
