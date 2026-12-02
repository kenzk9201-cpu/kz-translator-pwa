@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動 KZ翻譯 PWA 本機伺服器 (http://localhost:8765)...
python start_pwa.py 8765
pause
