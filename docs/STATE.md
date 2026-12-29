# STATE — Veader 当前状态（交接本）

> 每个 AI 会话结束时更新本页；新会话读完 `AGENTS.md` + 本页即可开工，不需要聊天记录。
> 历史验证细节见 `src/ui/VALIDATION.md`，本页只保留当前状态。

- 最后更新：2026-12-29（Muse 对齐 README 目录结构，基于 develop @ df4093b）
- 分支：`develop`（默认分支），版本 0.1.0
- 协作分工：Codex 主力开发；Gemini/Antigravity 审查与建议；Muse 项目协调、产品/交互设计、第三方审查与开发

## 已实现（据 README 与代码核对）

- Android 本地目录源（SAF 授权，一级子目录=系列，EPUB/PDF/MOBI=章节），SQLite 持久化源/系列/章节/进度/封面
- 书架、分类、最近阅读（含周图表与统计）、系列详情、继续阅读与真实进度
- 阅读器：分页、点击区域翻页、左右/上下方向、单页/双页/拆分双页、奇偶页顺序、背景切换、自动白边裁切（Android 原生）、进度拖动、音量键翻页、旋转恢复页码、横屏导航栏与并排目录
- 格式：EPUB 按 ZIP 中央目录按需提取图片；PDF 用 Android PdfRenderer 逐页渲染；MOBI 按图片记录分页
- 远程源：Android FTP / SMB2/3 真实扫描与按需下载，凭据存 Android Keystore；刷新只索引目录
- 外观：浅色/深色/跟随系统，六组双色配色，设置关键词搜索
- 缓存：页面缓存默认 512 MB，远程源文件默认 2048 MB，可见页与预读页受保护
- 测试：36 个 Jest 套件、约 142 个用例（2026-12-27 记录），`npm run test:all` = typecheck + 全量测试

## 已知未完成 / 未验证

- iOS：只有文件夹选择桥接，安全作用域书签与 PDF 原生渲染未在 macOS/Xcode 端到端验证；白边裁切为 Android 原生，iOS 回退原图
- 真机未系统验证（目前以 Android 14 模拟器为主）；远程服务器失败模式、双指捏合、超大书库性能未测
- 阅读器帧率目标（jank < 5%）未达成，模拟器样本约 10%（见 VALIDATION.md）
- CI 已接入：push develop / PR 时自动跑 npm run test:all

## 下一步候选（待 Bryce 拍板排序）

1. 真机验证清单：大图内存、翻页帧率、远程源断网恢复、SAF 权限失效
2. `src/library.ts` 渐进拆分到 `src/data/` repository（先补测试）
3. Expo 51 升级评估（单独分支，先列原生模块兼容清单）

## 交接记录

### 2026-12-29 Muse 对齐 README 目录结构

- 做了什么：README「目录结构」按实际 `src/app|features|reader|data|domain|content|platform|ui` 分层重写，补 CI 与 AGENTS.md/STATE.md 入口；「Git 工作流」补 PR + CI 说明
- 改了哪些文件：`README.md`、本文件；未改代码
- 测试：文档改动，由 PR 上的 CI 跑 `test:all` 验证

### 2026-12-29 Codex 提交 CI workflow（Muse 因 App 权限无法创建 workflow 文件），PR 合并后 CI 生效

- 新增 `.github/workflows/ci.yml` 并更新本文件。Muse 已在本地验证 `npm ci` 和 `npm run test:all`，36 个套件、142 个用例全部通过。

### 2026-12-29 Muse 接入

- 做了什么：核对仓库结构与 README/DESIGN/VALIDATION，新增 `AGENTS.md`、本文件与 `docs/reviews/2026-12-29-muse-first-review.md`
- 改了哪些文件：仅新增上述 3 个文档，未改代码
- 测试：文档改动，未跑 `test:all`
- 还剩什么：等 Bryce 确认下一步候选排序；Gemini 首轮只读审查尚未运行
