@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%PATH%"
if not exist node_modules (
  echo 首次运行，正在安装依赖...
  call npm install
)
echo 正在启动预览服务 http://127.0.0.1:5173/
start "museum-heist-vite" cmd /k "npm run dev"
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173/"
