# 议事厅 · Parliament Chamber

一个可实时协作、表决并归档的议会工作流模拟程序。内置**议员终端**与**主席台（后台）终端**：主席台设置房间与密码、分配议题、主持表决并广播结果；议员以角色名和房间口令加入，在同一间议事厅里辩论、投票并查看记录。

无需数据库、无需构建步骤、零运行时 npm 依赖。Node.js 直接启动，浏览器打开即用，支持手机与电脑同时访问。

![议事厅入口](docs/screenshots/landing.png)

| 主席台 · 议题与表决 | 议员端 · 投票 | 结果广播 |
| --- | --- | --- |
| ![主席台](docs/screenshots/admin-agenda.png) | ![议员投票](docs/screenshots/member-vote.png) | ![结果广播](docs/screenshots/result-member.png) |

## 功能

### 主席台（后台端）

- **初始化与安全**：首次设置管理密码、房间口令与议会名称；管理密码只保存 scrypt 哈希。
- **议员名单**：议员加入后实时出现在主席台列表，显示在线 / 出席 / 已投票状态；可移出或恢复角色。
- **会议管理**：开始会议、结束会议；会议开始后在线议员自动签到，之后加入的议员也会自动签到。
- **议题分配**：提交议题（名称、说明、提案人、表决规则、法定人数、记名 / 无记名），列入当前议程或待审队列。
- **表决控制**：设置 2 / 5 / 10 分钟投票时长，实时查看投票人数与汇总；可手动结束或延长 1 分钟，截止时自动计票。
- **结果广播**：结束投票后计算结果，通过 SSE 实时推送到所有议员终端，并弹出结果公告。
- **发言秩序**：议员登记发言，主席台按队列“请下一位”，或清空队列。
- **广播通知**：向全体议员推送通知。
- **历史与导出**：会议结束后归档议题、结果、出席与操作日志；支持 JSON 与 CSV 导出。
- **房间设置**：修改房间名、开放 / 暂停加入、重设房间口令或管理密码。

### 议员（用户端）

- 以**角色名 + 房间口令**加入；同名角色会恢复原有议员档案。
- 查看当前议题、提案人、表决规则、法定人数与倒计时。
- 记名 / 无记名投票，截止前可更改选择；未出席或不在本次表决名单中时禁止投票。
- 申请发言、查看发言队列与当前发言人。
- 接收主席台通知与表决结果广播。
- 查看历次会议、自己的表决记录与出席统计。

### 议会规则

| 规则 | 通过条件 |
| --- | --- |
| 简单多数 | 赞成 > 反对，弃权不计入基数 |
| 绝对多数 | 赞成 > 全体出席议员的一半 |
| 三分之二多数 | 赞成 ≥ 全体出席议员的三分之二 |

- 出席名单在**开始投票时锁定**；投票开始后加入的议员可以旁听，但不计入本次表决。
- 若设置了法定人数且参与投票人数不足，表决结果为**无效**。
- 无记名表决不向议员端或主席台界面展示具体议员的选项，只公布汇总；完整数据仍可由主席台导出，用于内部审计。

## 快速开始

环境要求：**Node.js 20 或更高版本**（推荐 22 LTS）。没有第三方依赖，不需要 `npm install`。

```bash
npm start
```

打开 <http://localhost:3000>：

1. 点击“初始化主席台”，设置管理密码、房间口令与议会名称。
2. 把房间名和房间口令发给议员，让他们从“议员入口”加入。
3. 主席台点击“开始会议” → “提交议题” → “发起表决”。
4. 议员投票；主席台结束投票后，结果自动广播到所有终端。
5. 会议结束后，记录自动归档，可在“记录”页导出。

> 本机访问（`127.0.0.1` / `localhost`）可免初始化代码。部署到公网后，首次初始化必须输入服务器启动日志里的 6 位初始化代码，或环境变量 `SETUP_CODE` 中设置的代码。

同一局域网内的其他设备可以直接访问 `http://<运行服务的电脑 IP>:3000`（默认监听 `0.0.0.0`；如果系统防火墙拦截，请放行 3000 端口）。跨公网访问请按 [DEPLOY.md](DEPLOY.md) 部署到持久化平台。

### Windows 一键本地调试

如果只想在自己电脑上快速体验，双击 **`start-demo.cmd`**：会自动找到 Node、写入演示数据并打开浏览器。

- 演示管理密码：`admin12345`
- 演示房间口令：`room12345`
- 演示议员：`林知远` / `周明` / `顾清和`

从干净数据开始请双击 `start-debug.cmd`；重置数据运行 `reset-debug.cmd`。完整说明见 **[README-LOCAL.md](README-LOCAL.md)**，GitHub Desktop 导入步骤见 **[GITHUB-DESKTOP.md](GITHUB-DESKTOP.md)**。

开发模式（自动重载，修改源码后自动重启）：

```bash
npm run dev
```

## 部署到 GitHub

**重要：GitHub Pages 只能托管静态文件，不能运行这个程序。** 本项目的实时房间、密码校验、SSE 广播与数据持久化都需要 Node.js 服务端。推荐的方式是：

- **GitHub 负责代码托管与自动部署触发**；
- **Render / Railway / Fly.io / 自己的 VPS 负责运行 Node.js 服务**。

项目已经包含：

- `Dockerfile` 与 `docker-entrypoint.sh`：可部署到任何容器平台；
- `render.yaml`：Render Blueprint，含持久磁盘；
- `docker-compose.yml`：VPS 一键启动；
- `.github/workflows/ci.yml`：GitHub Actions 在 Node 20 / 22 / 24 上运行测试。

完整步骤见 **[DEPLOY.md](DEPLOY.md)**，包括 GitHub 导入、Render 持久磁盘、Railway、Docker/VPS、环境变量和常见问题。  
如果使用**阿里云 ECS**，请直接看 **[ALIYUN.md](ALIYUN.md)**（含安全组、备案、Docker、Caddy HTTPS、备份和更新）。

### 把本地代码导入 GitHub

如果当前目录已经带有 Git 仓库（`.git`），只需：

```bash
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

如果还没有 Git 仓库：

```bash
git init
git add .
git commit -m "Initial commit: Parliament Chamber"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

没有安装 Git 时，也可以用 GitHub Desktop，或在 GitHub 网页上创建空仓库后上传 ZIP 解压后的文件。**不要上传 `data/` 目录**：里面有房间密码哈希、议员信息与投票记录。

## 数据与持久化

- 运行数据默认保存在 `data/parliament.json`，每次写入都会保留 `parliament.json.bak`；采用临时文件 + 原子重命名，避免写入一半的损坏文件。
- 数据目录由环境变量 `DATA_DIR` 控制。**云端部署必须挂载持久磁盘**，否则重新部署/重启后数据会丢失。
- 主席台“记录”页与“设置”页可以导出完整 JSON、议题结果 CSV 和议员 CSV。
- `data/` 已在 `.gitignore` 中排除，不要提交到 GitHub。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | 数据目录；云端指向 `/data` 等持久磁盘 |
| `SETUP_CODE` | 自动生成 | 首次初始化代码；公网部署强烈建议设置 |
| `TRUST_PROXY` | `0` | 位于反向代理后设为 `1`，以读取真实 IP 并设置 Secure Cookie |
| `NODE_ENV` | 未设置 | 设为 `production` 时使用生产日志提示 |
| `DEV_MODE` | `0` | 本地调试设为 `1`，页面显示“本地调试”标记 |
| `LOG_REQUESTS` | `0` | 设为 `1` 时在终端打印每个 HTTP 请求 |

## 安全说明

- 管理密码与房间口令均以 **scrypt** 加盐哈希保存，无法从数据文件还原。
- 登录态使用 HttpOnly、SameSite=Lax 的签名 Cookie；管理会话 12 小时，议员会话 7 天。
- 所有写操作要求自定义请求头，配合 SameSite Cookie 缓解 CSRF；接口设置 CSP、`X-Frame-Options`、`nosniff` 等安全响应头。
- 登录、加入与初始化接口有基于 IP 的速率限制。
- 首次远程初始化需要服务器日志中的初始化代码，避免公网部署被他人抢先设置管理员。
- 议员身份由**共享房间口令 + 角色名**确定，适合同一房间内的模拟议事；它不是面向敌对环境的匿名电子投票系统。正式选举/表决场景请增加每人独立账号、二次认证、密钥管理与独立审计。

## 技术架构

```text
浏览器（议员端 / 主席台端）
   │  fetch JSON API + EventSource(SSE)
   ▼
Node.js HTTP 服务（零依赖）
   ├─ 认证：scrypt 哈希 + HMAC 签名 Cookie
   ├─ 领域逻辑：会议 / 议题 / 表决 / 发言 / 归档
   ├─ 实时：SSE 广播完整状态快照
   └─ 持久化：原子写入 JSON + .bak 备份
```

- 服务端：Node.js 原生 `http`、`crypto`、`fs`；无 Express / 数据库 / 构建工具。
- 前端：原生 ES Modules、DOM 渲染、CSS 设计系统；无框架、无外部字体与 CDN。
- 实时：Server-Sent Events；浏览器自动重连。
- 密码：`crypto.scrypt`（N=16384, r=8, p=1）；会话：HMAC-SHA256 签名的 HttpOnly Cookie。

## 测试

```bash
npm test
```

测试覆盖：初始化与登录、议员加入、主席台名单、议题提交、投票、结果计算、结果广播状态、法定人数不足、自动截止、踢出/恢复、数据持久化与未授权访问。

## 项目结构

```text
.
├── server.js                 # 启动入口
├── src/
│   ├── app.js                # HTTP API、SSE、静态文件、路由与状态快照
│   ├── auth.js               # 签名 Cookie、口令哈希辅助
│   ├── domain.js             # 角色名校验、计票规则、文本清洗
│   └── store.js              # JSON 原子持久化与备份
├── public/
│   ├── index.html
│   ├── styles.css
│   └── js/                   # 原生 ES Module 前端
├── scripts/
│   ├── dev-runner.js         # 本地自动重启
│   ├── seed-demo.js          # 本地演示数据
│   └── reset-data.js         # 本地数据重置
├── test/                     # Node 内置测试
├── start-debug.cmd           # Windows 干净启动
├── start-demo.cmd            # Windows 演示数据启动
├── start-local.sh            # macOS / Linux 启动
├── reset-debug.cmd           # Windows 数据重置
├── README-LOCAL.md           # 本地调试说明
├── Dockerfile
├── docker-compose.yml
├── docker-compose.prod.yml   # 阿里云/生产环境
├── deploy/                   # Caddy / Nginx 反向代理示例
├── render.yaml
├── DEPLOY.md
├── ALIYUN.md                 # 阿里云 ECS 部署指南
└── data/                     # 运行时数据（已 gitignore）
```

## 许可

[MIT](LICENSE)
