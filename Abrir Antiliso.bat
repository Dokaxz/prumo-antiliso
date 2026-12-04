@echo off
title Antiliso - Financas pessoais
cd /d "%~dp0"

rem Se o Antiliso ja estiver aberto, so abre o navegador.
netstat -ano | findstr /R /C:":4173 .*LISTENING" >nul
if not errorlevel 1 (
  start "" http://localhost:4173
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Node.js nao foi encontrado neste computador.
  echo  Instale a versao LTS em https://nodejs.org e abra este arquivo de novo.
  echo.
  pause
  exit /b 1
)

if not exist node_modules\qrcode (
  echo.
  echo  Instalando o Antiliso. Isso leva 1 ou 2 minutos...
  echo.
  call npm install
  if errorlevel 1 (
    echo  Nao foi possivel instalar. Verifique sua internet e tente de novo.
    pause
    exit /b 1
  )
)

echo.
echo  Preparando o Antiliso...
call npx vite build --logLevel error
if errorlevel 1 (
  echo  Algo deu errado ao preparar o app.
  pause
  exit /b 1
)

node scripts\abrir.mjs
if errorlevel 1 pause
