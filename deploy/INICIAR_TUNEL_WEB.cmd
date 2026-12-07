@echo off
setlocal
cd /d "%~dp0.."

echo [1/2] Iniciando portal Forsaken Hibrido en 127.0.0.1:4177...
powershell.exe -NoProfile -Command "try { $r=Invoke-RestMethod http://127.0.0.1:4177/api/public -TimeoutSec 2; if($r.content){exit 0}; exit 1 } catch { exit 1 }"
if errorlevel 1 (
  start "Portal Forsaken Hibrido" /min node.exe --env-file-if-exists=.env server.mjs
  timeout /t 2 /nobreak >nul
)

where cloudflared >nul 2>&1
if errorlevel 1 (
  echo.
  echo [AVISO] No se encontro 'cloudflared' instalado en Windows.
  echo Instalalo gratis con: winget install --id Cloudflare.cloudflared
  echo Consulta deploy\GUIA_PLAN_A_ONLINE.md para conectar tu dominio HTTPS.
  pause
  exit /b 1
)

if "%CF_TUNNEL_TOKEN%"=="" if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="CF_TUNNEL_TOKEN" set "CF_TUNNEL_TOKEN=%%B"
  )
)

echo [2/2] Abriendo Cloudflare Tunnel hacia http://127.0.0.1:4177...
if not "%CF_TUNNEL_TOKEN%"=="" (
  cloudflared tunnel run --token %CF_TUNNEL_TOKEN%
) else (
  echo Sin CF_TUNNEL_TOKEN en el entorno: iniciando tunel rapido de pruebas (URL temporal)...
  echo Para postbacks fijos de GTop100/TopG configura un Named Tunnel en Cloudflare Zero Trust.
  cloudflared tunnel --url http://127.0.0.1:4177
)
