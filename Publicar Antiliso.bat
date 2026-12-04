@echo off
title Antiliso - publicar para usar no iPhone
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
echo  Preparando a versao para publicar...
call npx vite build --logLevel error
if errorlevel 1 (
  echo  Algo deu errado ao preparar o app.
  pause
  exit /b 1
)

echo.
echo  ===========================================================
echo   Pronto! A pasta "dist" com o app vai abrir agora.
echo.
echo   1. No site do Netlify que vai abrir, entre ou crie uma conta gratis.
echo   2. Arraste a pasta "dist" para a area de arrastar e soltar.
echo   3. Anote o endereco que aparecer (termina com .netlify.app).
echo   4. No iPhone, abra esse endereco no Safari, toque em
echo      Compartilhar e depois em "Adicionar a Tela de Inicio".
echo.
echo   Seus dados NAO vao para a internet: so o app vazio vai.
echo   Cada aparelho guarda os proprios dados.
echo.
echo   Para atualizar depois: rode este arquivo de novo e, no Netlify,
echo   arraste a pasta "dist" nova na aba Deploys do mesmo site.
echo  ===========================================================
echo.
explorer "%~dp0dist"
start "" "https://app.netlify.com/drop"
pause
