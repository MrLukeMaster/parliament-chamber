#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));

function main() {
  if (!fs.existsSync(dataDir)) {
    console.log('数据目录不存在，无需清理。');
    return;
  }
  const files = fs
    .readdirSync(dataDir)
    .filter((name) => name.startsWith('parliament.json'));
  if (!files.length) {
    console.log('没有找到议会数据文件，已经是干净状态。');
    return;
  }
  for (const name of files) {
    const target = path.join(dataDir, name);
    const resolved = path.resolve(target);
    if (!resolved.startsWith(`${dataDir}${path.sep}`)) {
      throw new Error(`拒绝删除数据目录之外的文件：${resolved}`);
    }
    fs.rmSync(resolved, { force: true });
    console.log(`已删除 ${name}`);
  }
  console.log('数据已重置。下次启动将重新进入初始化页面。');
}

main();
