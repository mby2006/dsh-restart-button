<p align="center">
  <img src="icon.svg" alt="dsh-restart-button" width="96">
</p>

<h1 align="center">dsh-restart-button</h1>

<p align="center">
  <em>DSH Web UI plugin · 重启按钮 —— 在左栏导航列表里加一个「重启」入口，确认后把 DeepSeek Harness 整个重启掉。</em>
</p>

<p align="center">
  <a href="https://github.com/mby2006/dsh-restart-button"><img src="https://img.shields.io/github/stars/mby2006/dsh-restart-button?logo=github&label=Stars" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/dsh-plugin-purple" alt="DSH plugin">
  <img src="https://img.shields.io/badge/Desktop%20%7C%20Web-both-0078D6" alt="Desktop and Web">
  <br>
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node-%E2%89%A518-339933?logo=nodedotjs&logoColor=fff" alt="Node">
  <img src="https://img.shields.io/badge/React-UI-61DAFB?logo=react&logoColor=000" alt="React">
</p>

为 [DeepSeek Harness](https://www.deepseek.com/harness/) 打造的**重启按钮插件**：点左栏「重启」，主区域换成一张确认卡片 —— 说明会发生什么，然后只有两个按钮：**立即重启** 与 **取消并返回**。

确认之后插件自己把应用拉起来：**桌面版**结束 Electron 主进程并重新启动应用二进制，整窗回来约 10 秒；**网页版（`dsh web`）** 让 Host 走启动器的有界退出，等旧进程真正消失后再用**同一条命令行**在后台重开，页面轮询到新进程后自动刷新自己。

取消则回到会话，**不碰任何数据**。

---

## 界面预览

> 「重启」出现在左栏导航列表（与「插件」「自动化任务」同列），点开后主区域只有一张居中的确认卡片。

| 区域 | 说明 |
|---|---|
| 左栏入口 | `sidebar.panellist[restart]`，`order: 90`，图标是一个环形箭头 |
| 卡片眉标 | 同一个图标 + `DeepSeek Harness` |
| 卡片正文 | 标题「重启 DeepSeek Harness？」+ 一段说明（任务会中断、桌面版约 10 秒、网页版自动重连） |
| 操作区 | 右对齐两个按钮：`取消并返回`（次要）、`立即重启`（危险色，默认聚焦） |
| 重启中 | 主按钮禁用并显示旋转指示 + 「正在重启…」，两个按钮同时禁用 |
| 出错 | 正文下方插一行红字 `重启失败：{message}`，`role="alert"` |

---

## 核心思路

重启最难的地方不是「退出」，而是**新进程必须活得比旧进程久**。触发重启的那个进程自己马上就没了，所以不能由它来拉起新实例。

插件的做法是**先脱钩再动手**：请求进来时先 spawn 一个 `detached` 的辅助进程（stdio 全丢、`unref`），由它在外面等旧进程消失、再启动新实例。Host 该退就退，辅助进程不受影响。

辅助进程是同一份 Node 运行时的 `-e` 内联脚本，按 `kind` 分两条路走：

| 项 | `kind = desktop` | `kind = process` |
|---|---|---|
| 谁被结束 | Electron 主进程（`process.ppid`） | Host 自己（`process.pid`），走 `appExit(0)` 优雅退出 |
| 结束方式 | Windows `taskkill /PID <pid> /F`，其它平台 `SIGTERM` | 不杀，等它自己退 |
| 等待上限 | 10 秒轮询 + 600 ms 缓冲 | 30 秒轮询 + 200 ms 缓冲 |
| 重启谁 | 应用二进制 `process.execPath`，无参数 | `process.execPath` + `process.argv.slice(1)`（原样命令行） |
| 环境变量 | **删掉 `ELECTRON_RUN_AS_NODE`**，否则应用会变成无头 Node 进程回来 | 继承 |

> 辅助进程自己是在 `ELECTRON_RUN_AS_NODE=1` 下跑的，所以启动应用前必须把这一项从环境里抹掉 —— 这是最容易踩且症状最难懂的一处。

---

## 两条重启路径

同一份代码，按运行环境挑一条：

| 运行环境 | 判定依据 | 重启对象 | 结果 |
|---|---|---|---|
| **桌面版** | 有 IPC 通道（`process.connected` + `process.send`）且命中 `dsh-desktop-host` / `DSH_DESKTOP_NODE_EXECUTABLE` / `DeepSeek Harness.exe` 之一 | 整个应用 | 窗口关闭后重新打开，约 10 秒 |
| **独立 `dsh web`** | 上面都不成立 | 当前 Host 进程 | 后台服务重开，页面自动重连 |

判定函数是 `index.js` 里的 `isDesktopHost()`：

```js
if (process.connected !== true || typeof process.send !== 'function') return false
return (process.argv[1] ?? '').includes('dsh-desktop-host')
  || process.env.DSH_DESKTOP_NODE_EXECUTABLE !== undefined
  || process.execPath.toLowerCase().endsWith('deepseek harness.exe')
```

两条路径互不相干：桌面版重启的是应用本身，独立版只重启 Host。

---

## 插件能力

- **一个入口**：注册进左栏全局面板列表 `sidebar.panellist`，与「插件」「自动化任务」同列。
- **先确认再动手**：不点「立即重启」什么都不会发生；「取消并返回」回到会话。
- **两种宿主都覆盖**：桌面版重启整个应用，独立 `dsh web` 重启后台服务。
- **自动重连**：页面轮询 `/__dsh_restart/state`，看到 `pid` 变了就 `location.reload()`，用户不需要手动刷新。
- **幂等**：已经排过一次重启后再次 POST，返回 `202 { already: true }`，不会拉起两个新实例。
- **收紧的出口**：两个路由都只接受同源请求，见下一节。
- **中英双语**：界面文案走 DSH 的 locale 服务（`restartButton` 命名空间），插件商店页的标题与描述来自 `locale/*.json`。

---

## 安全边界

`/__dsh_restart/restart` 是一个能重启进程的接口，所以它**不是**「谁 POST 都行」：

```text
必须带 x-dsh-restart: 1        ──> 自定义头，跨站表单 / 简单请求发不出来
并且 Origin 与 Host 一致        ──> 或是 sec-fetch-site: same-origin
否则                           ──> 403 { ok: false, error: "forbidden" }
```

方法不对也直接挡掉：`state` 只收 `GET` / `HEAD`，`restart` 只收 `POST`，其余返回 `405` 并带 `allow` 头。所有响应都是 `cache-control: no-store`。

---

## 安装

**从 GitHub 安装**：

```sh
dsh plugin --profile desktop add github:mby2006/dsh-restart-button
```

安装后**重启应用**，左栏出现「重启」。

**本地开发**用软链接，改代码不需要重新安装：

```jsonc
// ~/.dsh/profiles/desktop/package.json
{
  "dependencies": {
    "dsh-restart-button": "link:.../plugins/restart-button"
  },
  "dsh": { "profile": { "bundles": ["dsh-restart-button"] } }
}
```

生效方式：

| 改了什么 | 怎么生效 |
|---|---|
| `client.js`、`locale/*.json` | 刷新页面（Ctrl+R） |
| `index.js`（Host 半边） | 必须重启应用 —— 正好用这个按钮 |

---

## 使用

点左栏「重启」→ 卡片出现 → 点「立即重启」。按钮随即变成「正在重启…」并开始轮询：

```text
POST /__dsh_restart/restart   ──> 排入重启，立刻应答
        └─> 每 800 ms GET /__dsh_restart/state，最长等 120 秒
              ├─> pid 变了   ──> window.location.reload()
              └─> 请求失败   ──> Host 正在重启中，继续等
```

Host 侧协议：

| 路由 | 方法 | 含义 |
|---|---|---|
| `/__dsh_restart/state` | `GET` / `HEAD` | `{ pid, scheduled, mode }`，轮询用 |
| `/__dsh_restart/restart` | `POST` | 排入重启并立刻应答；已排过则 `202 { already: true }` |

`mode` 是 `desktop-app` 或 `process`，等于告诉页面这次重启的是哪个层级。

---

## 目录结构

```
dsh-restart-button/
├── index.js            【Host】两条路由 + isDesktopHost 判定 + 拉起重启辅助进程
├── client.js           【界面】左栏入口 + 确认卡片 + 轮询重连
├── icon.svg            左栏与商店页图标
├── locale/
│   ├── zh.json         商店页标题 / 描述
│   └── en.json         同上（英文）
├── cordis.patch.yml    插件注册（id: restart-button，name: dsh-restart-button）
├── README.md           本文件
└── package.json
```

> 包名 `dsh-restart-button`，插件 id 仍是 `restart-button`。本地开发目录可以叫 `restart-button`，与包名不一致不影响加载 —— `cordis.patch.yml` 的 `name` 才是解析依据。

没有运行时用户文件：插件不落盘任何东西，状态只有一个进程内的 `scheduled` 布尔值。

---

## 工作原理

**桌面版：**

```text
点「立即重启」
  └─> POST /__dsh_restart/restart
        └─> spawnHelper('desktop', process.ppid, process.execPath, [], cwd)
              └─> 脱钩辅助进程已启动，Host 应答 200 后【不退】
                    └─> 辅助进程等 400 ms
                          ├─> taskkill /PID <ppid> /F  （非 Windows 用 SIGTERM）
                          ├─> 轮询直到主进程消失（最多 10 秒）+ 600 ms
                          └─> 去掉 ELECTRON_RUN_AS_NODE，detached 启动应用二进制
```

**独立 `dsh web`：**

```text
点「立即重启」
  └─> POST /__dsh_restart/restart
        └─> spawnHelper('process', process.pid, process.execPath, argv.slice(1), cwd)
              └─> 应答 200
                    └─> 250 ms 后 appExit(0)（拿不到就 process.exit(0)）
                          └─> 辅助进程轮询直到旧 pid 消失（最多 30 秒）+ 200 ms
                                └─> 用同一条命令行在后台启动新 Host
```

**页面重连：**

```text
pid 变了？ ──是──> window.location.reload()
    │否
    └─> 每 800 ms 问一次 /state；请求抛错说明 Host 正在重启，继续等
        超过 120 秒 ──> 兜底强制刷新一次
```

---

## 说明

- **确认会中断正在运行的任务、当前轮次和后台作业**。会话日志按事件追加，已完成的记录都在，但进行中的工作会丢。
- **桌面版是强制重启**：当前窗口直接消失，没有优雅退出流程。
- **独立版重启后脱离原终端**：新进程在后台运行，原来的控制台不再有输出。
- **它是一个导航行，不是按钮**：选中会把主栏切成确认页；取消回到会话。
- **不改任何东西**：不碰 profile 文件、设置和凭据。
- **不落盘**：插件没有任何运行时文件，卸载即干净。
- **卸载**：从「插件」里移除 bundle，导航行、面板与两条路由一起消失。
