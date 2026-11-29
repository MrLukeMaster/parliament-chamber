'use strict';

const path = require('node:path');
const { createServer, APP_VERSION } = require('./src/app');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));

async function main() {
  const app = await createServer({
    dataDir: DATA_DIR,
    trustProxy: process.env.TRUST_PROXY === '1',
    setupCode: process.env.SETUP_CODE,
  });

  await app.listen(PORT, HOST);
  const configured = Boolean(app.store.get().room.passwordHash);
  const hostForDisplay = HOST === '0.0.0.0' ? 'localhost' : HOST;

  console.log('');
  console.log('  ╔══════════════════════════════════════════╗');
  console.log('  ║              议  事  厅                  ║');
  console.log('  ╚══════════════════════════════════════════╝');
  console.log(`  版本      ${APP_VERSION}`);
  console.log(`  访问      http://${hostForDisplay}:${PORT}`);
  console.log(`  数据目录  ${DATA_DIR}`);
  if (!configured) {
    console.log('  状态      尚未初始化');
    if (process.env.SETUP_CODE) {
      console.log('  初始化    使用环境变量 SETUP_CODE 中设置的初始化代码');
    } else if (process.env.NODE_ENV === 'production') {
      console.log(`  初始化代码 ${app.setupCode}`);
      console.log('            请在初始化页面输入该代码（仅显示在服务器日志中）');
    } else {
      console.log(`  初始化代码 ${app.setupCode}`);
      console.log('            本机访问可免代码初始化；远程访问需输入此代码');
    }
  } else {
    console.log('  状态      已初始化');
  }
  console.log('  停止      Ctrl+C');
  console.log('');

  let stopping = false;
  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    console.log(`\n[server] 收到 ${signal}，正在安全退出…`);
    try {
      await app.close();
      process.exit(0);
    } catch (error) {
      console.error('[server] 退出失败', error);
      process.exit(1);
    }
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[server] 启动失败：', error);
  process.exit(1);
});
