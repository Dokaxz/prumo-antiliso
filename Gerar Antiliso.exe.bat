@echo off
title Antiliso - gerar o Antiliso.exe
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Node.js nao foi encontrado neste computador.
  echo  Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)

if not exist node_modules\rcedit (
  echo.
  echo  Instalando o que falta. Isso leva 1 ou 2 minutos...
  echo.
  call npm install
  if errorlevel 1 (
    echo  Nao foi possivel instalar. Verifique sua internet e tente de novo.
    pause
    exit /b 1
  )
)

echo.
echo  Gerando o Antiliso.exe (leva uns segundos)...
echo.
node scripts\gerar-exe.mjs
if errorlevel 1 (
  echo.
  echo  Algo deu errado ao gerar o exe.
  pause
  exit /b 1
)
echo.
echo  Pronto! O arquivo Antiliso.exe esta nesta pasta.
echo  De dois cliques nele para abrir o app.
echo.
pause
