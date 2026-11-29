# 本地调试版

这个版本不需要 GitHub、Render 或任何云服务，直接在自己的电脑上运行。包含：

- 一键启动脚本（Windows / macOS / Linux）
- 演示数据（一届已归档会议、一届进行中会议、当前议题、发言队列）
- 自动重载（修改 `public/` 或 `src/` 下的文件后服务自动重启）
- HTTP 请求日志
- 一键重置本地数据
- 保留完整的 `README.md` / `DEPLOY.md`，之后仍然可以部署到公网
- GitHub Desktop 导入步骤见 [GITHUB-DESKTOP.md](GITHUB-DESKTOP.md)

---

## Windows 最快开始

### 1. 双击 `start-demo.cmd`

脚本会：

1. 查找 Node.js（`PATH` → `Program Files` → DSH 自带 Node）
2. 如果 `data/` 为空，写入演示数据
3. 启动本地服务
4. 自动打开 <http://localhost:3000>

如果 Windows 提示“Windows 已保护你的电脑”，点击“更多信息 → 仍要运行”。脚本只在本机启动 Node 服务。

### 2. 使用演示账号

| 入口 | 凭据 |
| --- | --- |
| 主席台 | 管理密码 `admin12345` |
| 议员端 | 房间口令 `room12345`，角色名 `林知远` / `周明` / `顾清和` |

演示数据已经包含：

- 第一届会议（已归档，含一次已通过的表决）
- 第二届会议（进行中）
- 当前议题《关于会议记录公开范围的决议》
- 待审议题《关于建立议事厅数字档案的动议》
- 当前发言人周明，顾清和在发言队列
- 一条主席台通知

主席台可以直接“结束投票 / 继续表决”，议员端可以直接加入并投票。

### 3. 停止

在启动窗口按 **Ctrl+C**。

---

## Windows 其他用法

### 从干净状态开始

双击 `start-debug.cmd`，不要用 `start-demo.cmd`。首次进入需要初始化主席台，设置自己的密码。

### 换端口

```bat
start-debug.cmd 3001
```

浏览器访问 <http://localhost:3001>。

### 重新体验演示数据

```bat
reset-debug.cmd
start-demo.cmd
```

`reset-debug.cmd` 会要求输入 `YES` 确认，然后删除本地 `data/parliament.json*`。

### 手动命令

```bat
npm run seed         :: 覆盖为演示数据
npm run seed:demo    :: 仅在数据为空时写入演示数据
npm run reset        :: 删除本地数据
npm run debug        :: 启动带自动重载的服务
```

没有安装 npm 也可以直接用 Node：

```bat
node scripts\seed-demo.js --if-empty
node scripts\dev-runner.js
```

---

## macOS / Linux

```bash
sh start-local.sh --demo
```

或者从干净状态开始：

```bash
sh start-local.sh
```

首次运行需要 Node.js 20+。没有 Node.js 时，从 <https://nodejs.org/zh-cn/download> 下载安装。

---

## 本地调试技巧

### 修改前端

前端是原生 ES Modules，没有构建步骤：

- `public/styles.css`：样式
- `public/js/app.js`：入口、路由、SSE、动作
- `public/js/admin.js`：主席台界面
- `public/js/member.js`：议员端界面
- `public/js/components.js`：共享组件
- `public/js/auth.js`：登录/初始化
- `public/js/api.js`：API 封装
- `public/js/util.js`：DOM 工具与图标

保存后刷新浏览器即可；`scripts/dev-runner.js` 会自动重启服务端。

### 修改后端

- `server.js`：启动入口
- `src/app.js`：HTTP API、SSE、静态资源
- `src/domain.js`：计票、角色名、密码哈希
- `src/store.js`：JSON 持久化
- `src/auth.js`：Cookie 与签名

每次保存后终端会显示重启日志。

### 查看请求日志

`start-debug.cmd` / `start-local.sh` 会设置 `LOG_REQUESTS=1`，终端会显示：

```text
[http] GET /api/admin/state 200 3ms
[http] POST /api/member/vote 200 12ms
```

### 查看/修改数据

本地数据在：

```text
data/parliament.json
data/parliament.json.bak
```

可以直接用编辑器打开查看结构。**不要手动修改正在运行的数据文件**，先按 Ctrl+C 停止服务。改坏了可以删除后重启，或运行 `reset-debug.cmd`。

### 运行测试

```bash
npm test
```

测试使用临时数据目录，不会碰你的本地演示数据。

### 在手机上调试

启动脚本默认监听 `0.0.0.0`。同一 Wi-Fi 下，手机访问：

```text
http://<运行服务的电脑 IP>:3000
```

Windows 首次启动可能弹出防火墙提示，选择允许“专用网络”。如果公司/校园网络隔离设备，可能无法互访。

### 想临时连接到其他设备

- 主席台和议员端可以分别用两台设备/两个浏览器窗口打开
- 同一个浏览器同时保留主席台和议员端登录态是允许的（两个 Cookie 独立）
- 用无痕窗口可以模拟“另一个议员”

---

## 常见问题

### 提示“未找到 Node.js”

安装 Node.js 20+：<https://nodejs.org/zh-cn/download>。  
如果这台电脑装有 DSH，启动脚本也会自动尝试 DSH 自带的 Node。

### 端口被占用

换端口：

```bat
start-debug.cmd 3001
```

或关闭占用 3000 端口的程序。

### 页面打开但没有数据

`start-debug.cmd` 默认不会写入演示数据。请用 `start-demo.cmd`，或在主席台完成初始化。

### 双击后窗口一闪而过

在文件资源管理器的地址栏输入 `cmd` 回车，然后运行：

```bat
start-debug.cmd
```

这样能看到完整错误信息。

### 演示口令可以用于公网吗？

不可以。`admin12345` / `room12345` 只用于本地演示。公网部署请重新初始化并使用强密码，参见 [DEPLOY.md](DEPLOY.md)。

---

## 之后要部署到公网

本地调试版和完整版使用同一套代码。调试满意后：

1. 按 [DEPLOY.md](DEPLOY.md) 把代码推送到 GitHub；
2. 在 Render / Railway / VPS 上挂载持久磁盘运行；
3. 不要使用演示口令，重新初始化管理密码和房间口令。

> GitHub Pages 不能运行这个程序的后端；GitHub 只负责托管代码。
