<div align="center">
  <img src="./assets/app-icon-rounded.png" width="112" alt="朝夕应用图标" />

  # 朝夕

  一款本地优先的个人计划与时间管理应用，把长期目标、周期计划和每天的行动放进同一套清晰的时间视图中。

  [English](./README.md) | **简体中文**

  ![Version](https://img.shields.io/badge/version-0.36.0-007AFF)
  ![Platform](https://img.shields.io/badge/platform-macOS-111111)
  ![Architecture](https://img.shields.io/badge/architecture-Apple%20Silicon-555555)
  ![Tauri](https://img.shields.io/badge/Tauri-2.11-24C8DB)
  ![React](https://img.shields.io/badge/React-19.2-61DAFB)
</div>

![朝夕日历界面](./screenshots/long-term-goal-audit-01-calendar.png)

## 下载与安装

当前发布版本为 **0.36.0**，支持搭载 Apple Silicon（M 系列芯片）的 Mac。

### 系统要求

- macOS 13 Ventura 或更高版本
- Apple Silicon（arm64）
- 如需使用自动同步，请登录 Apple 账户并开启 iCloud Drive

### 安装步骤

1. 前往 [GitHub Releases](../../releases/latest)，下载名称类似 `朝夕_0.36.0_aarch64.dmg` 的安装包。
2. 双击打开 DMG。
3. 将「朝夕」拖入「Applications / 应用程序」文件夹。
4. 从「应用程序」中启动朝夕。

> [!IMPORTANT]
> 当前安装包使用免费的 Ad-hoc 签名，没有经过 Apple 公证。macOS 首次启动时可能提示无法验证开发者，这不代表安装包损坏。

如果首次启动被系统拦截：

1. 打开 Finder，进入「应用程序」。
2. 按住 <kbd>Control</kbd> 点击「朝夕」，或直接右键点击。
3. 选择「打开」，然后在确认窗口中再次点击「打开」。
4. 如果仍被拦截，前往「系统设置 → 隐私与安全性」，在安全提示旁点击「仍要打开」。

建议只从本项目的 GitHub Releases 页面下载安装包，并根据对应 Release 中提供的 SHA-256 校验值核对文件。

## 功能特性

- **多视图日历**：在周、月、年和列表视图之间切换；列表按所选月份整理有任务的日期，并可在未完成与全部任务之间切换。
- **农历显示**：月视图和周视图的每个日期旁标注农历日期、节气与传统节日（含除夕、闰月），数据覆盖 1900–2100 年，可在设置中开关。
- **周期计划**：分别管理周计划、月计划和年计划；点击周期标题可通过周历、月份网格或年份网格直接跳转，也可集中查看已有内容的周期。
- **长期目标**：记录不受截止日期约束的方向，并独立于日历和完成率统计。
- **每日任务**：为任务设置可选的具体时间和单个类别，按时间自动排序，并支持轻量编辑、完成、删除与拖动排序。
- **任务优先级**：为每日任务标记高、中、低优先级，旗标颜色一眼可辨；当天未定时间的任务按优先级排列，重复任务的新出现会继承规则的优先级。
- **重复任务**：每日任务可设置为每天、每个工作日、每周指定星期、每月同一天或每年同一月日；点击任务行中的重复标签可修改当前及以后的周期和结束日期，过去记录保持不变。每个出现都是独立任务，可单独编辑、改期或拆分为新的系列。月份缺少目标日时回退到当月最后一天，2 月 29 日在非闰年回退到 2 月 28 日。
- **待办**：通过全局快速捕获记下还没有日期的想法，先收集后安排；每周回顾中可把待办一键捞进下周的周计划，全局搜索随时找到它们。
- **任务类别**：随手创建“健身”“阅读”等类别，通过设置中的紧凑入口集中新建、重命名和管理。
- **整理视图**：集中处理今天与过期未完成的任务；支持批量安排到今天、明天或指定日期，批量删除（进最近删除，可恢复）。
- **逾期整理**：明确选择移动、完成、删除或保留过去未完成的任务，不会自动将任务滚动到今天。
- **每周回顾**：按周查看周计划和每日任务明细，记录亮点、反思和下周方向，并可把待办一键捞进下周的周计划。
- **任务统计**：按本周、本月、今年或全部时间查看每日任务完成趋势、完成率与类别完成次数。
- **macOS 任务提醒**：为带时间的每日任务注册本地通知；通知权限和已注册的通知 ID 仅保存在本机，不进入备份或 iCloud。
- **最近删除**：删除的每日任务、周期任务、长期目标、待办以及未来重复系列会进入最近删除，保留 7 天可恢复；超过 7 天后保留轻量 tombstone，避免旧设备把已删除内容带回来。类别不会进入最近删除。
- **快速捕获**：通过全局快捷键在任意应用上方唤起独立窗口，随时记录今天或待办。
- **全局搜索**：按标题和备注搜索每日任务、待办、周期计划和长期目标。
- **本地优先**：桌面端数据保存在本机 SQLite 数据库中，无需账号或云服务即可使用。
- **iCloud 自动同步**：可选择在多台使用同一 Apple 账户的 Mac 之间自动合并记录，离线时仍可正常使用。
- **安全备份**：支持版本化 JSON 导入与导出；导入前会自动保存当前数据的保护备份。备份与 iCloud 同步格式当前为 v3，兼容旧版本 v1/v2。
- **深浅色外观**：支持浅色、深色以及跟随系统主题。
- **强调色与皮肤**：六种强调色、三种整体皮肤，与深浅色主题自由组合。

## 技术栈

| 领域 | 技术 |
| --- | --- |
| 桌面框架 | Tauri 2 |
| 前端 | React 19、Vite 6 |
| 后端 | Rust |
| 本地存储 | SQLite（rusqlite） |
| 图标 | Tabler Icons |
| 测试 | Node.js Test Runner、Rust Test |

## 开始开发

### 环境要求

- macOS 13 或更高版本
- Node.js 18 或更高版本
- Rust 1.77.2 或更高版本
- Xcode Command Line Tools

### 安装依赖

```bash
npm install
```

### 启动 Web 开发环境

```bash
npm run dev
```

Web 模式适合快速调试界面，数据会保存在浏览器的 `localStorage` 中。

### 启动桌面应用

```bash
npm run desktop:dev
```

桌面模式会启动完整的 Tauri 应用，并使用本地 SQLite 数据库。

## 构建

构建前端静态资源：

```bash
npm run build
```

生成 macOS `.app` 和 `.dmg` 安装包：

```bash
npm run desktop:build
```

当前构建使用免费的 Ad-hoc 签名。构建产物会输出到：

```text
src-tauri/target/release/bundle/macos/朝夕.app
src-tauri/target/release/bundle/dmg/朝夕_<版本号>_aarch64.dmg
```

## 测试

运行前端数据逻辑测试：

```bash
npm test
```

运行 Rust 测试：

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

## 常用快捷键

| 快捷键 | 功能 | 作用域 |
| --- | --- | --- |
| <kbd>⌥</kbd> <kbd>⇧</kbd> <kbd>N</kbd> | 打开快速捕获 | 全局 |
| <kbd>⌘</kbd> <kbd>K</kbd> | 打开搜索 | 应用内 |
| <kbd>⌘</kbd> <kbd>1</kbd> – <kbd>⌘</kbd> <kbd>5</kbd> | 切换周 / 月 / 年 / 列表 / 整理视图 | 应用内 |
| <kbd>⌘</kbd> <kbd>N</kbd> | 聚焦任务输入框，新建任务 | 应用内 |
| <kbd>⌘</kbd> <kbd>T</kbd> | 回到今天 | 应用内 |
| <kbd>↑</kbd> / <kbd>↓</kbd> | 切换搜索结果 | 应用内 |
| <kbd>Enter</kbd> | 确认或保存 | 应用内 |
| <kbd>Esc</kbd> | 取消或关闭浮层 | 应用内 |

## 数据与隐私

朝夕采用本地优先的数据策略：

- 桌面端数据写入应用数据目录中的 `zhaoxi.sqlite3`。
- 数据库启用外键、WAL 日志和原子事务。
- 导出的备份是可迁移的版本化 JSON 文件，而不是数据库文件副本。
- 导入会先校验备份并请求确认，随后自动创建导入前保护备份。
- 项目不依赖自建账号系统，也不会将个人计划发送到项目方服务器。
- iCloud 自动同步默认关闭；开启后，同步快照保存在用户自己的 `iCloud Drive/朝夕/朝夕自动同步.json` 中。

建议定期通过「设置 → 数据」导出备份，并将备份保存在可靠的位置。换电脑时，可以选择开启 iCloud 自动同步，或手动导入先前导出的 JSON 备份。

## 项目结构

```text
.
├── assets/                 # 应用图标等静态资源
├── docs/plans/             # 产品与功能设计文档
├── screenshots/            # 界面截图
├── src/
│   ├── calendar/           # 日历视图（月/周/年/列表/整理）
│   ├── data/               # 数据模型、持久化与业务逻辑
│   ├── quick-capture/      # 快速捕获窗口
│   ├── search/             # 全局搜索
│   ├── tasks/              # 任务行与各类选择器组件
│   ├── views/              # 计划、回顾、统计、设置视图
│   ├── App.jsx             # 主应用界面
│   └── styles.css          # 全局样式
├── src-tauri/
│   ├── src/                # Tauri、SQLite 与备份逻辑
│   ├── capabilities/       # Tauri 权限配置
│   └── tauri.conf.json     # 桌面应用配置
├── package.json
└── vite.config.mjs
```

## 可用命令

以下命令均在项目根目录中运行。

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | 构建前端 |
| `npm run preview` | 预览前端构建产物 |
| `npm test` | 运行前端数据逻辑测试 |
| `npm run desktop:dev` | 启动 Tauri 开发模式 |
| `npm run desktop:build` | 构建 macOS 应用与安装包 |
| `npm run tauri -- <command>` | 调用 Tauri CLI |

## 项目状态

当前版本为 **0.36.0**，项目仍在持续开发中。数据结构、交互和打包配置可能随版本迭代而调整，升级前建议先导出备份。

当前 GitHub Release 提供 Apple Silicon 版本，暂不包含 Intel（x86_64）安装包。由于使用 Ad-hoc 签名，首次打开可能需要按上方步骤由用户手动确认。

## 许可证

本项目基于 [MIT 许可证](LICENSE) 开源。
