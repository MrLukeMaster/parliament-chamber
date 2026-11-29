#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")"

PORT="${PORT:-3000}"
DEMO=0
for arg in "$@"; do
  case "$arg" in
    --demo) DEMO=1 ;;
    *) PORT="$arg" ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "未找到 Node.js。请安装 Node.js 20 或更高版本：https://nodejs.org/zh-cn/download" >&2
  exit 1
fi

if ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)"; then
  echo "Node.js 版本过低：需要 20 或更高版本。" >&2
  node --version >&2
  exit 1
fi

export NODE_ENV=development
export DEV_MODE=1
export LOG_REQUESTS=1
export HOST=0.0.0.0
export DATA_DIR="$(pwd)/data"
export TRUST_PROXY=0
export PORT

echo ""
echo "  ╔══════════════════════════════════════════╗"
echo "  ║            议事厅 · 本地调试             ║"
echo "  ╚══════════════════════════════════════════╝"
echo ""
node --version
echo "  监听端口   $PORT"
echo "  数据目录   $DATA_DIR"
echo "  访问地址   http://localhost:$PORT"
echo "  调试日志   已开启"
echo ""

if [ "$DEMO" = "1" ]; then
  echo "  正在准备演示数据..."
  node scripts/seed-demo.js --if-empty
  echo ""
  echo "  演示账号见 README-LOCAL.md。若数据已存在，将沿用现有密码。"
  echo ""
fi

echo "  服务启动后按 Ctrl+C 停止。"
echo "  修改 public/ 或 src/ 下的文件会自动重启。"
echo ""

(
  sleep 2
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:$PORT" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "http://localhost:$PORT" >/dev/null 2>&1 || true
  fi
) &

exec node scripts/dev-runner.js
