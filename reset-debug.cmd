@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

dir /b "data\parliament.json*" >nul 2>nul
if errorlevel 1 (
  echo 没有找到 data\parliament.json，已经是干净状态。
  pause
  exit /b 0
)

echo.
echo 这将删除本地议会数据：
echo   data\parliament.json
echo   data\parliament.json.bak
echo.
set /p "CONFIRM=输入 YES 确认删除： "
if /I not "%CONFIRM%"=="YES" (
  echo 已取消。
  pause
  exit /b 0
)

del /q "data\parliament.json" 2>nul
del /q "data\parliament.json.bak" 2>nul
del /q "data\parliament.json.tmp" 2>nul
del /q "data\parliament.json.corrupt-*" 2>nul

echo.
echo 已重置。下次启动会重新进入初始化页面。
pause
