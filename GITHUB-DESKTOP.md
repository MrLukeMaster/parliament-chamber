# 用 GitHub Desktop 导入并运行

本项目的初始提交已经创建好，分支为 `main`，可以直接用 GitHub Desktop 添加，不需要重新初始化 Git。

---

## 一、导入到 GitHub Desktop

1. 打开 **GitHub Desktop**。
2. 菜单栏选择 **File → Add local repository…**（快捷键 `Ctrl+O`）。
3. 选择本项目的**根目录**：

   ```text
   I:\Harness\Of Walls and Men
   ```

   如果是解压 ZIP 后操作，请选择解压出来的 `parliament-chamber` 文件夹；该文件夹里应当能看到 `.git` 目录。

4. 点击 **Add Repository**。
5. GitHub Desktop 会打开这个仓库，并显示：
   - Current branch: `main`
   - No local changes
6. 点击顶部的 **Publish repository**：
   - Name：`parliament-chamber`
   - 取消勾选 “Keep this code private” 即为公开仓库
   - 点击 **Publish repository**

完成后，代码就在你的 GitHub 账号下了。

> 如果 GitHub Desktop 提示 “This directory does not appear to be a Git repository”，说明选错了目录。请选择包含 `.git` 的那一层（本项目根目录），不要选它的上级目录。

---

## 二、运行程序

GitHub Desktop 只负责 Git，不会运行 Node 程序。运行仍然使用项目里的启动脚本。

### 最快方式

1. GitHub Desktop 菜单 **Repository → Show in Explorer**。
2. 双击 **`start-demo.cmd`**。
3. 浏览器自动打开 <http://localhost:3000>。

演示账号：

| 入口 | 凭据 |
| --- | --- |
| 主席台 | 管理密码 `admin12345` |
| 议员端 | 房间口令 `room12345` |
| 演示议员 | `林知远` / `周明` / `顾清和` |

### 从干净数据开始

双击 **`start-debug.cmd`**，首次进入自行初始化主席台密码和房间口令。

### 重置本地数据

双击 **`reset-debug.cmd`**，输入 `YES` 确认。

更多本地调试说明见 [README-LOCAL.md](README-LOCAL.md)。

---

## 三、导入后的日常流程

```text
修改代码
   ↓
GitHub Desktop 左侧会显示改动
   ↓
填写 Summary（提交说明）→ Commit to main
   ↓
Push origin
   ↓
GitHub 上出现新提交
```

如果只是本地运行，不提交也可以；启动脚本使用工作区里的当前文件。

---

## 四、之后部署到公网

GitHub Desktop 只负责把代码推到 GitHub。要让别人通过公网访问，还需要把仓库部署到 Render / Railway / VPS：

- 参见 [DEPLOY.md](DEPLOY.md)
- 云端必须挂载持久磁盘到 `/data`
- 公网初始化时使用新的强密码，不要使用演示口令
- GitHub Pages 不能运行本项目后端

---

## 五、常见问题

### GitHub Desktop 里能看到仓库，但没有 “Publish repository”

说明这个目录已经配置了远程仓库。查看 **Repository → Repository settings → Remote**。

### Publish 时提示仓库已存在

换一个仓库名，例如 `parliament-chamber-demo`，或先在 GitHub 上删除同名空仓库。

### 双击 `.cmd` 后窗口一闪而过

在文件资源管理器地址栏输入 `cmd` 回车，再运行：

```bat
start-debug.cmd
```

这样可以看到完整错误信息。

### 没有安装 Node.js

启动脚本会自动查找系统 Node、Program Files 中的 Node，以及本机 DSH 自带的 Node。如果都没有，会提示从 <https://nodejs.org/zh-cn/download> 安装 Node.js 20+。
