# 阿里云 ECS 部署指南

本项目推荐使用 **Docker Compose + Caddy（自动 HTTPS）** 部署到阿里云 ECS。  
Caddy 负责域名、HTTPS 和反向代理，应用容器只监听本机 `127.0.0.1:3000`，不直接暴露到公网。

> 先决条件：项目已经推送到 GitHub；阿里云 ECS 已创建并可通过 SSH 登录。  
> 推荐镜像：**Ubuntu 22.04 / 24.04 LTS**（本指南命令以 Ubuntu 为例）。

---

## 0. 先了解两件阿里云特有的事

### 1. 安全组

ECS 控制台 → 实例 → **安全组** → 入方向，添加：

| 端口 | 来源 | 用途 |
| --- | --- | --- |
| 22 | 你的固定公网 IP（推荐） | SSH |
| 80 | `0.0.0.0/0` | HTTP（Caddy 申请证书 / 跳转 HTTPS） |
| 443 | `0.0.0.0/0` | HTTPS |

**不要**把 3000 端口开放到公网。`docker-compose.prod.yml` 只把它绑定在 `127.0.0.1`，供 Caddy 访问。  
如果使用的是阿里云“轻量应用服务器”，请在它的**防火墙**面板做同样的放行。

### 2. 域名备案

如果 ECS 在中国大陆地域，并且你准备用**域名 + 80/443** 提供网站服务，通常需要先完成 **ICP 备案**；未备案的域名可能无法正常访问。请以阿里云最新备案要求为准。

- 有域名且已备案：推荐 `https://你的域名`
- 暂时没有域名/备案：只能临时用 `http://公网IP:3000` 测试，**不要长期这样使用**
- 不想备案：可选择中国香港或海外地域的服务器

---

## 1. 登录服务器并安装 Docker

```bash
ssh root@你的公网IP
```

更新系统：

```bash
apt update && apt upgrade -y
apt install -y ca-certificates curl git
```

安装 Docker 官方源：

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | tee /etc/apt/sources.list.d/docker.list > /dev/null

apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker --version
docker compose version
```

如果 `docker pull` 很慢，可以在阿里云“容器镜像服务 → 镜像工具 → 镜像加速器”获取专属地址，写入 `/etc/docker/daemon.json`：

```json
{
  "registry-mirrors": ["https://你的专属ID.mirror.aliyuncs.com"]
}
```

然后：

```bash
systemctl daemon-reload
systemctl restart docker
```

---

## 2. 拉取代码

```bash
mkdir -p /opt/parliament-chamber
cd /opt/parliament-chamber

git clone https://github.com/你的用户名/parliament-chamber.git .
```

> 如果仓库是私有的：推荐使用 **GitHub Deploy Key**，不要把自己的 Token 写进命令历史或仓库。  
> 也可以先在本地 GitHub Desktop 里发布为公开仓库，再在服务器上克隆。

确认文件存在：

```bash
ls
# 应能看到 Dockerfile、docker-compose.prod.yml、ALIYUN.md 等
```

> 如果服务器访问 GitHub 很慢，可以在本地 GitHub 页面选择 **Code → Download ZIP**，然后从本地电脑上传：
>
> ```bash
> scp parliament-chamber-main.zip root@你的公网IP:/opt/
> ```
>
> 服务器上：
>
> ```bash
> apt install -y unzip
> cd /opt
> unzip parliament-chamber-main.zip
> mv parliament-chamber-main parliament-chamber
> cd parliament-chamber
> ```
>
> 这种方式没有 `.git`，后续更新需要重新上传；能正常 `git clone` 时优先用 Git。

---

## 3. 配置生产环境变量

```bash
cd /opt/parliament-chamber
cp .env.example .env
openssl rand -base64 24
```

把生成的随机字符串填入 `.env` 的 `SETUP_CODE`：

```bash
nano .env
```

至少确认：

```dotenv
SETUP_CODE=刚才生成的随机字符串
DATA_DIR=/data
TRUST_PROXY=1
NODE_ENV=production
DEV_MODE=0
LOG_REQUESTS=0
```

然后：

```bash
chmod 600 .env
```

> `SETUP_CODE` 只在**第一次初始化**时使用。初始化完成后，即使保留它也不会再次要求输入。

---

## 4. 启动应用

```bash
cd /opt/parliament-chamber
docker compose -f docker-compose.prod.yml up -d --build
```

检查状态：

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=80 parliament
```

本机健康检查：

```bash
curl http://127.0.0.1:3000/api/health
```

应返回类似：

```json
{"ok":true,"configured":false,"uptime":12,"version":"1.0.0","devMode":false}
```

此时容器已经运行，但还没有公网 HTTPS，下一步配置 Caddy。

---

## 5. 配置域名和 HTTPS（Caddy）

### 5.1 DNS

在阿里云 DNS（或你的域名服务商）添加 A 记录：

```text
parliament.example.com  →  ECS 公网 IP
```

等待 DNS 生效：

```bash
ping parliament.example.com
```

### 5.2 安装 Caddy

```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl

curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg

curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | tee /etc/apt/sources.list.d/caddy-stable.list

apt update
apt install -y caddy
```

### 5.3 配置反向代理

```bash
cd /opt/parliament-chamber
cp deploy/Caddyfile /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile
```

把 `parliament.example.com` 改成你的真实域名，例如：

```caddyfile
parliament.example.com {
	reverse_proxy 127.0.0.1:3000 {
		# 不缓冲 SSE，保证投票/结果实时推送
		flush_interval -1
	}
}
```

然后：

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
systemctl status caddy --no-pager
journalctl -u caddy -f
```

Caddy 会自动申请 Let's Encrypt 证书。确认 80/443 已放行、DNS 已生效。  
如果 80/443 已被系统预装的 Nginx/Apache 占用，请先停用它，或改用下面的 Nginx 方案。

### 5.4 打开网站

访问：

```text
https://parliament.example.com
```

首次进入点击“初始化主席台”：

- 初始化代码：`.env` 里的 `SETUP_CODE`
- 管理密码：新设置的强密码（至少 8 位）
- 房间口令：新设置的强密码（至少 6 位，建议更长）

**不要使用演示口令 `admin12345` / `room12345`。**

---

## 6. 用另一台设备测试

1. 手机关闭 Wi-Fi，使用移动网络。
2. 打开 `https://parliament.example.com`。
3. 以议员身份加入，确认主席台能看到该议员。
4. 开始会议、提交议题、发起表决。
5. 确认手机端收到“投票中”和“结果广播”。

这一步验证的是公网访问、HTTPS、SSE 实时连接和 Cookie 都正常。

---

## 7. 数据持久化与备份

`docker-compose.prod.yml` 使用命名卷：

```text
parliament_parliament-data
```

挂载到容器的 `/data`，实际数据文件是：

```text
/data/parliament.json
/data/parliament.json.bak
```

查看卷：

```bash
docker volume ls | grep parliament
```

### 备份

```bash
cd /opt/parliament-chamber
mkdir -p backups
docker compose -f docker-compose.prod.yml exec -T parliament \
  tar czf - -C /data . \
  > "backups/parliament-$(date +%F-%H%M).tar.gz"
```

同时建议在主席台 **记录 → 完整 JSON** 导出一份。

### 恢复（谨慎操作）

```bash
cd /opt/parliament-chamber

# 停止应用
docker compose -f docker-compose.prod.yml stop parliament

# 清空卷并解压备份（把文件名换成你的备份）
docker run --rm \
  -v parliament_parliament-data:/data \
  -v "$PWD/backups":/backup \
  alpine sh -c "rm -rf /data/* && tar xzf /backup/parliament-YYYY-MM-DD-HHMM.tar.gz -C /data"

docker compose -f docker-compose.prod.yml start parliament
```

**不要执行** `docker compose down -v`，那会删除数据卷。

---

## 8. 更新代码

```bash
cd /opt/parliament-chamber
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

数据卷会保留。更新前建议先做一次备份。

---

## 9. 安全加固

- 阿里云安全组只开放 `22 / 80 / 443`；SSH 来源尽量限制为自己的 IP。
- 使用 SSH 密钥登录，关闭密码登录：

  ```bash
  nano /etc/ssh/sshd_config
  # PasswordAuthentication no
  systemctl reload ssh
  ```

- `.env` 权限设为 `600`，不要提交到 Git。
- 使用强管理密码和强房间口令；不要使用演示口令。
- 开启 ECS 自动快照 / 定期手动快照。
- 保持 Docker、系统、Caddy 更新。
- 这是模拟议事工具，不是具备法律效力或敌对环境安全性的正式电子投票系统。

---

## 10. 没有域名时临时测试

仅用于临时验证，不建议长期使用：

1. 修改 `docker-compose.prod.yml`：
   - `ports` 改为 `"3000:3000"`
   - `TRUST_PROXY` 改为 `"0"`
2. 阿里云安全组临时放行 3000（来源建议只填你的 IP）。
3. 重新启动：

   ```bash
   docker compose -f docker-compose.prod.yml up -d
   ```

4. 访问：

   ```text
   http://ECS公网IP:3000
   ```

5. 测试完成后改回 `127.0.0.1:3000` 和 `TRUST_PROXY=1`，并关闭 3000 安全组规则。

这种模式没有 HTTPS，Cookie 不会带 Secure 标记，只适合短时间内部测试。

---

## 11. 使用 Nginx（可选）

如果服务器上已经运行 Nginx：

```bash
cp deploy/nginx-parliament.conf /etc/nginx/conf.d/parliament.conf
nano /etc/nginx/conf.d/parliament.conf
```

- 把 `server_name` 改成你的域名；
- 配置中已经关闭 `proxy_buffering`，这是 SSE 实时更新所必需的；
- 用 Certbot 配置 HTTPS：

  ```bash
  apt install -y certbot python3-certbot-nginx
  certbot --nginx -d parliament.example.com
  ```

---

## 12. 故障排查

### 502 Bad Gateway

```bash
docker compose -f docker-compose.prod.yml ps
curl http://127.0.0.1:3000/api/health
docker compose -f docker-compose.prod.yml logs --tail=100 parliament
journalctl -u caddy --no-pager -n 100
```

### 页面能打开，但议员加入后主席台不更新

通常是反向代理缓冲了 SSE：

- 用 Caddy，或
- Nginx 确认 `proxy_buffering off;`、`proxy_read_timeout 3600s;`
- 浏览器 F12 → Network → `events` 是否保持连接

### 初始化代码不对

- 检查 `.env` 中的 `SETUP_CODE`；
- 修改 `.env` 后需要重新创建容器：

  ```bash
  docker compose -f docker-compose.prod.yml up -d --force-recreate
  ```

### 重新部署后数据没了

- 确认使用的是 `docker-compose.prod.yml`，并使用命名卷；
- 不要 `down -v`；
- `docker volume ls | grep parliament` 检查卷是否存在。

### 域名打不开

- DNS 是否解析到 ECS 公网 IP；
- 安全组是否放行 80/443；
- 中国大陆地域域名是否完成备案；
- Caddy 日志是否有证书申请失败。

### 3000 端口从公网访问不了

这是**预期行为**。生产配置只绑定 `127.0.0.1:3000`，由 Caddy 对外提供 80/443。不要为了省事把 3000 开放到全网。

---

## 最短执行清单

```bash
# 1. 安全组：22 / 80 / 443
# 2. 安装 Docker
# 3. 克隆代码
cd /opt/parliament-chamber
git clone https://github.com/你的用户名/parliament-chamber.git .

# 4. 配置 .env
cp .env.example .env
# 设置 SETUP_CODE，保存后 chmod 600 .env

# 5. 启动
docker compose -f docker-compose.prod.yml up -d --build
curl http://127.0.0.1:3000/api/health

# 6. Caddy + DNS
cp deploy/Caddyfile /etc/caddy/Caddyfile
# 改成你的域名
systemctl reload caddy

# 7. 打开 https://你的域名 完成初始化
# 8. 手机 4G 测试加入、投票、结果广播
```
