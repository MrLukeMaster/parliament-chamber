# 部署与 GitHub 导入指南

> 使用阿里云 ECS 的用户请直接看 **[ALIYUN.md](ALIYUN.md)**，其中有安全组、备案、Docker、Caddy HTTPS、备份和更新的完整步骤。

本项目是**带服务端的实时 Web 应用**，不是纯静态页面。

> **GitHub Pages 不能运行它。** GitHub Pages 只提供静态文件托管，无法执行 Node.js、无法保存房间密码、无法建立 SSE 实时连接。  
> 正确做法：**代码放在 GitHub，服务部署到 Render / Railway / Fly.io / VPS**。GitHub 负责版本管理和自动部署触发。

---

## 一、把项目导入 GitHub

### 情况 A：当前目录已经有 `.git`（本项目已初始化）

如果拿到的项目里包含 `.git` 目录，说明已经有初始提交，直接添加远程仓库并推送：

```bash
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git branch -M main
git push -u origin main
```

推送前先在 GitHub 网页上创建一个**空仓库**（不要勾选 README / .gitignore / License，避免冲突）。

### 情况 B：没有 `.git`，但本机安装了 Git

```bash
cd parliament-chamber
git init
git add .
git commit -m "Initial commit: Parliament Chamber"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

第一次推送会要求登录。推荐使用 GitHub CLI：

```bash
gh auth login
gh repo create parliament-chamber --public --source=. --remote=origin --push
```

### 情况 C：没有 Git，也不想装

任选一种：

1. **GitHub Desktop**：创建空仓库 → 把项目文件夹拖进去 → Commit → Publish repository。
2. **网页上传**：GitHub 新建仓库 → “uploading an existing file” → 把项目文件拖入（注意保持 `public/js/`、`src/` 的目录结构；不要上传 `data/`）。
3. **ZIP**：在 GitHub 仓库页选择 “Add file → Upload files”，上传解压后的全部源码。ZIP 本身不会被自动解压，需要先解压。

### 不要上传的内容

`.gitignore` 已排除：

- `data/`：房间密码哈希、议员信息、投票记录；
- `.env`：部署密钥；
- `.shots/`、`.tmp/`、`.edge-*`：本地测试产物；
- `node_modules/`。

如果误提交过数据文件，请从 Git 历史中移除，并更换房间口令/管理密码。

---

## 二、推荐方案：GitHub + Render（持久磁盘）

Render 可以直接读取仓库里的 `render.yaml`，创建 Web 服务并挂载持久磁盘。**必须使用带磁盘的实例**；免费实例没有持久磁盘，重新部署会清空 `data/`。

### 步骤

1. 把代码推送到 GitHub（见上）。
2. 打开 [Render Dashboard](https://dashboard.render.com/) → **New → Blueprint**。
3. 连接 GitHub 账号，选择本项目仓库。Render 会自动识别 `render.yaml`。
4. 确认服务配置：
   - Runtime：Docker
   - Disk：`parliament-data` → 挂载到 `/data`（1 GB 足够）
   - 环境变量：`NODE_ENV=production`、`TRUST_PROXY=1`、`DATA_DIR=/data`
5. 强烈建议在 Render 控制台添加 `SETUP_CODE`（任意足够长的随机字符串）。如果不添加，Render 会在启动日志中生成一个 6 位初始化代码。
6. 点击 **Apply / Create**，等待构建完成。
7. 打开 Render 分配的 `https://<name>.onrender.com`：
   - 首次进入点击“初始化主席台”；
   - 输入 `SETUP_CODE`（或日志中的代码）；
   - 设置管理密码、房间口令与议会名称。
8. 把公网地址和房间口令发给议员，即可跨设备加入。

### 查看初始化代码

Render Dashboard → 服务 → **Logs**，启动日志中会出现：

```text
初始化代码 123456
```

设置 `SETUP_CODE` 后，日志不会打印代码本身，使用你设置的值即可。

### 更新

推送到 GitHub 的 `main` 分支后，Render 会自动重新部署。因为数据在 `/data` 持久磁盘上，重新部署不会丢失。

### 费用提示

Render 的持久磁盘需要付费实例（`render.yaml` 中使用 `starter`）。如果你使用免费实例，请只用于演示，并定期用主席台“记录 → 完整 JSON”导出备份。

---

## 三、Railway + Volume

1. GitHub 推送代码。
2. [Railway](https://railway.app/) → **New Project → Deploy from GitHub repo**，选择仓库。
3. Railway 会自动检测 `Dockerfile`；如果没有，手动选择 Dockerfile 构建。
4. 在服务 **Variables** 中添加：
   - `NODE_ENV=production`
   - `DATA_DIR=/data`
   - `TRUST_PROXY=1`
   - `SETUP_CODE=<你自己的随机代码>`（推荐）
5. 在 **Volumes** 中添加一个卷，挂载路径填 `/data`。
6. 在 **Settings → Networking** 中生成公开域名。
7. 打开域名完成初始化。

> 卷必须挂载到 `/data`，否则容器重启会丢数据。Railway 的卷挂载权限由入口脚本自动修复。

---

## 四、Docker / VPS

适合已经有服务器的用户。需要安装 Docker 与 Docker Compose。

```bash
git clone https://github.com/<你的用户名>/<仓库名>.git
cd <仓库名>
```

编辑 `docker-compose.yml`，设置 `SETUP_CODE`（取消注释并改成随机值），然后：

```bash
docker compose up -d --build
docker compose logs -f
```

默认访问 `http://服务器IP:3000`。数据在命名卷 `parliament-data` 中，容器重建不会丢失。

### 生产建议

- 用 Caddy / Nginx 反向代理并启用 HTTPS；例如 Caddy：

  ```caddyfile
  parliament.example.com {
      reverse_proxy 127.0.0.1:3000
  }
  ```

- 反向代理后设置 `TRUST_PROXY=1`（`docker-compose.yml` 中默认是 `0`，请按部署拓扑调整）。
- 确保代理不会缓冲 SSE。Nginx 需要：

  ```nginx
  proxy_buffering off;
  proxy_cache off;
  proxy_read_timeout 3600s;
  ```

  Caddy 默认支持 SSE。
- 只暴露 80/443，不要直接暴露 3000 端口到公网。
- 定期备份数据卷：

  ```bash
  mkdir -p backups
  docker compose exec -T parliament tar czf - -C /data . \
    > "backups/parliament-$(date +%F).tar.gz"
  ```

---

## 五、GitHub Codespaces（临时演示）

没有服务器、只想快速演示时，可以用 Codespaces：

1. GitHub 仓库 → **Code → Codespaces → Create codespace**。
2. 终端运行：

   ```bash
   npm start
   ```

3. 在 **Ports** 面板把 3000 端口设为 Public，复制转发地址。
4. 其他设备通过该地址访问。

注意：Codespace 停止/删除后数据可能丢失，地址也会变化；不适合正式长期使用。

---

## 六、环境变量

| 变量 | 示例 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 服务端口 |
| `HOST` | `0.0.0.0` | 云端必须监听 `0.0.0.0` |
| `DATA_DIR` | `/data` | 持久化目录，必须指向已挂载磁盘 |
| `SETUP_CODE` | `a-long-random-string` | 首次初始化代码；公网强烈建议设置 |
| `TRUST_PROXY` | `1` | 位于 Render/Railway/Nginx/Caddy 后设为 1 |
| `NODE_ENV` | `production` | 生产环境提示 |

---

## 七、数据备份与恢复

### 备份

- 主席台 → **记录** → “完整 JSON” / “结果 CSV” / “议员 CSV”；
- 或直接备份 `DATA_DIR` 下的 `parliament.json` 与 `parliament.json.bak`；
- 容器部署可参考上面的 `tar` 命令备份卷。

### 恢复

1. 停止服务；
2. 把备份的 `parliament.json` 放回 `DATA_DIR`；
3. 启动服务。

服务采用临时文件 + 原子重命名写入，并保留上一版 `.bak`；若主文件损坏，启动时会尝试从 `.bak` 恢复，并把损坏文件另存为 `parliament.json.corrupt-<时间戳>`。

---

## 八、常见问题

### 初始化页面要求输入代码，但我没看到

- 查看部署平台日志中的 `初始化代码`；
- 或设置环境变量 `SETUP_CODE` 后重新部署；
- 本机 `localhost` 访问不需要代码。

### 部署后可以打开页面，但一刷新数据就没了

- 没有挂载持久磁盘，或 `DATA_DIR` 没有指向挂载路径；
- 确认 `DATA_DIR=/data`，并在平台确认卷已挂载到 `/data`。

### 议员加入后主席台列表不更新

- 检查是否有反向代理缓冲 SSE；关闭 `proxy_buffering`；
- 检查浏览器地址是否为 HTTPS，Cookie 是否被拦截；
- 查看浏览器开发者工具 Network → `events` 是否保持连接。

### 管理密码/房间口令忘了

- 管理密码无法找回，只能停止服务后编辑 `data/parliament.json` 中的 `admin.passwordHash` 字段（不推荐手动改）；
- 房间口令可以由已登录的主席台在“设置 → 重设房间口令”中修改；
- 最稳妥的方式是提前导出备份。

### 想让议员通过二维码加入

把公网地址和房间口令制作成二维码即可。项目本身不生成二维码，避免引入外部依赖。

### 能部署到 GitHub Pages 吗？

不能。GitHub Pages 没有后端、没有持久化、没有 SSE。请不要把 `public/` 单独发布到 Pages 后期待完整功能；页面能打开，但无法加入房间或投票。

---

## 九、上线检查清单

- [ ] 代码已推送到 GitHub；
- [ ] 服务平台已配置持久磁盘并挂载到 `/data`；
- [ ] `DATA_DIR=/data`；
- [ ] `TRUST_PROXY=1`（在反向代理后）；
- [ ] 已设置 `SETUP_CODE`，或已从日志取得初始化代码；
- [ ] 已用 HTTPS 访问并完成初始化；
- [ ] 用两台设备分别以主席台/议员身份测试加入、议题、投票、结果广播；
- [ ] 已测试“记录 → 完整 JSON”导出；
- [ ] 已把房间口令通过安全渠道发给议员；
- [ ] 已了解这是模拟议事工具，不适用于需要法律效力或敌对环境安全的正式选举。
