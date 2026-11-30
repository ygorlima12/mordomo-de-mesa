@echo off
rem Faz o mordomo subir sozinho, sem janela, sempre que voce entrar no Windows.
set "ALVO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\mordomo.vbs"
> "%ALVO%" echo Set s = CreateObject("WScript.Shell")
>> "%ALVO%" echo s.Run """%~dp0iniciar-mordomo.bat""", 0, False
if exist "%ALVO%" (
  echo Pronto. O mordomo vai iniciar junto com o Windows.
  wscript "%ALVO%"
  echo Ele tambem ja foi iniciado agora, em segundo plano.
) else (
  echo Nao consegui criar o atalho de inicializacao.
)
pause
