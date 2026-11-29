@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title 议事厅 · 本地调试

set "PORT=3000"
set "DEMO=0"

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--demo" (
  set "DEMO=1"
) else (
  set "PORT=%~1"
)
shift
goto parse_args
:args_done

set "NODE="
if exist "%UserProfile%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" set "NODE=%UserProfile%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE if exist "%LocalAppData%\Programs\nodejs\node.exe" set "NODE=%LocalAppData%\Programs\nodejs\node.exe"
if not defined NODE for /d %%D in ("%UserProfile%\.dsh\dsh-runtimes\*") do (
  if exist "%%~D\dependencies\node\bin\node.exe" set "NODE=%%~D\dependencies\node\bin\node.exe"
)
if not defined NODE (
  where node >nul 2>nul
  if not errorlevel 1 set "NODE=node"
)

if not defined NODE (
  echo.
  echo 未找到 Node.js。
  echo 请安装 Node.js 20 或更高版本：https://nodejs.org/zh-cn/download
  echo 安装后重新运行本文件。
  echo.
  start "" "https://nodejs.org/zh-cn/download"
  pause
  exit /b 1
)

"%NODE%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js 版本过低：需要 20 或更高版本。
  "%NODE%" --version
  pause
  exit /b 1
)

set "NODE_ENV=development"
set "DEV_MODE=1"
set "LOG_REQUESTS=1"
set "HOST=0.0.0.0"
set "DATA_DIR=%~dp0data"
set "TRUST_PROXY=0"

echo.
echo   ╔══════════════════════════════════════════╗
echo   ║            议事厅 · 本地调试             ║
echo   ╚══════════════════════════════════════════╝
echo.
"%NODE%" --version
echo   监听端口   %PORT%
echo   数据目录   %DATA_DIR%
echo   访问地址   http://localhost:%PORT%
echo   调试日志   已开启（终端会显示每个 HTTP 请求）
echo.

if "%DEMO%"=="1" (
  echo   正在准备演示数据...
  "%NODE%" scripts\seed-demo.js --if-empty
  if errorlevel 1 (
    echo.
    echo 演示数据初始化失败，请检查上面的错误。
    pause
    exit /b 1
  )
  echo.
  echo   演示账号见 README-LOCAL.md。若数据已存在，将沿用现有密码。
  echo.
)

echo   服务启动后按 Ctrl+C 停止。
echo   修改 public/ 或 src/ 下的文件会自动重启。
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1800; Start-Process 'http://localhost:%PORT%'"

"%NODE%" scripts\dev-runner.js

echo.
echo 服务已退出。
pause
