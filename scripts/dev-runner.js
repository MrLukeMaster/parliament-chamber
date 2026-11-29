#!/usr/bin/env node
'use strict';

/**
 * A tiny local development supervisor.
 *
 * Why not `node --watch`? Node's built-in watch mode spawns a child with
 * piped stdio, which some restricted environments block. This runner uses
 * stdio: "inherit" and restarts the server itself, so it also works in
 * sandboxes and IDEs that disallow pipes between child processes.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const watchers = [];
let child = null;
let restarting = false;
let shuttingDown = false;
let restartTimer = null;
let killTimer = null;

function startServer() {
  if (shuttingDown) return;
  child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  });

  child.on('error', (error) => {
    console.error('[dev] 无法启动服务：', error);
    process.exitCode = 1;
  });

  child.on('exit', (code, signal) => {
    if (killTimer) {
      clearTimeout(killTimer);
      killTimer = null;
    }
    child = null;
    if (shuttingDown) {
      process.exit(0);
      return;
    }
    if (restarting) {
      restarting = false;
      startServer();
      return;
    }
    if (signal) {
      console.error(`[dev] 服务被信号 ${signal} 终止。`);
    } else {
      console.error(`[dev] 服务已退出（code ${code}）。`);
    }
    process.exit(code || 0);
  });
}

function restart() {
  if (shuttingDown) return;
  if (restartTimer) clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    restartTimer = null;
    if (!child) {
      startServer();
      return;
    }
    console.log('\n[dev] 检测到文件变化，正在重启服务…\n');
    restarting = true;
    child.kill('SIGTERM');
    killTimer = setTimeout(() => {
      if (child) {
        console.warn('[dev] 服务未及时退出，强制结束。');
        child.kill('SIGKILL');
      }
    }, 3000);
  }, 180);
}

function onChange(_event, filename) {
  if (!filename) return;
  const name = String(filename);
  if (name.includes('node_modules') || name.endsWith('~') || name.endsWith('.swp')) return;
  restart();
}

function watchDirectory(directory) {
  try {
    watchers.push(fs.watch(directory, { recursive: true }, onChange));
    return true;
  } catch (error) {
    // Linux does not support recursive fs.watch. Watch each existing
    // subdirectory individually instead.
    if (error.code !== 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM') {
      console.warn(`[dev] 无法监听 ${directory}：${error.message}`);
      return false;
    }
    const walk = (dir) => {
      try {
        watchers.push(fs.watch(dir, onChange));
      } catch (watchError) {
        console.warn(`[dev] 无法监听 ${dir}：${watchError.message}`);
        return;
      }
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
      }
    };
    walk(directory);
    return true;
  }
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[dev] 收到 ${signal}，正在停止服务…`);
  for (const watcher of watchers) {
    try {
      watcher.close();
    } catch {
      // ignore
    }
  }
  if (child) {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (child) child.kill('SIGKILL');
      process.exit(0);
    }, 1500).unref();
  } else {
    process.exit(0);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

watchDirectory(path.join(root, 'src'));
watchDirectory(path.join(root, 'public'));
try {
  watchers.push(fs.watch(path.join(root, 'server.js'), onChange));
} catch (error) {
  console.warn(`[dev] 无法监听 server.js：${error.message}`);
}

console.log('[dev] 议会服务已启动。修改 src/、public/ 或 server.js 会自动重启。');
startServer();
