# AGENTS.md — Veader 多 AI 协作规则

本文件供 Codex、Gemini/Antigravity、Muse 等所有 Agent 共同遵守。开工前先读本文件和 `docs/STATE.md`，再按任务读相关代码；不要把整个仓库塞进上下文。

## 项目一句话

Veader 是本地优先的 Android/iOS 漫画阅读器：Expo 51 + React Native 0.74 + TypeScript + SQLite，支持本地目录（SAF）、EPUB/PDF/MOBI、FTP/SMB 远程源。默认分支 `develop`，当前版本 0.1.0，Android 优先、iOS 未端到端验证。

## 目录地图（先定位，再读文件）

- `App.tsx`：薄入口（34 行），真正的壳在 `src/app/AppShell.tsx`，导航类型在 `src/app/navigation.ts`
- `src/features/`：按界面分功能 —— `library/` 书架、`reader/` 阅读器界面（`ReaderScreens.tsx` 最大，改前先搜索定位）、`settings/`、`sources/`、`categories/`、`stats/`
- `src/reader/`：阅读器纯逻辑（控制器、翻页、预取、seek、章节边界），都有对应测试
- `src/data/`：SQLite 数据层（database、migrations、各 repository、缓存策略/管理、远程目录/下载）
- `src/domain/`：模型与仓储接口、阅读器设置类型
- `src/content/` + `src/content.ts` + `src/epub-native.ts`：EPUB/PDF/MOBI 内容解析与按需提取
- `src/library.ts`：历史遗留的库操作聚合层（620 行），新代码优先走 `src/data/` 的 repository，不要继续往这里堆
- `src/cache.ts`、`src/protocols.ts`、`src/preferences.ts`、`src/palettes.ts`：页面缓存、SMB/FTP 适配、偏好、配色
- `src/platform/`：原生契约（nativeContracts）、音量键、系统栏
- `src/ui/`：设计系统。改 UI 前必读 `src/ui/DESIGN.md`；验证记录在 `src/ui/VALIDATION.md`
- `android/`：原生模块（SAF 扫描、PdfRenderer、白边裁切、FTP/SMB、音量键）
- `modules/veader-folder-picker/`：iOS 文件夹选择桥接
- `scripts/`：Expo 启动与 Android 构建脚本（Windows PowerShell）

## 常用命令

```bash
npm install
npm run typecheck        # tsc --noEmit
npm test                 # jest --runInBand
npm run test:reader      # 阅读器逻辑
npm run test:database    # src/data + src/domain
npm run test:content     # src/content + src/platform
npm run test:all         # typecheck + 全量测试，提交前必跑
npm run start            # Expo 开发服务器
npm run android          # expo run:android
npm run build:apk        # Windows 本地构建 APK
```

## 工作规则

1. **先搜索定位、只读相关文件**，不要通读大文件；日志只贴关键行。上下文很贵。
2. 一次只做一个任务；同一批文件同一时间只有一个 AI 修改。并行用独立分支：`codex/<task>`、`gemini/<task>`、`muse/<task>`，合并走 PR，不直接推 `develop`。
3. 改逻辑必须同步改/加测试；声称完成前实际运行相关测试并报告命令与结果。UI 改动按 `src/ui/DESIGN.md` 的矩阵验证（明暗 × 320/390/768/1024dp × 字号 1/1.3/2），结果追加到 `src/ui/VALIDATION.md`。
4. 不推倒重写。`src/library.ts` 等大文件只做渐进拆分，先有测试覆盖再动。
5. 保持 Expo 51 / RN 0.74 架构，除非任务明确要求升级；升级需单独分支并全量回归（原生模块多，风险高）。
6. 原始漫画文件只读：不移动、不重命名、不删除用户源文件；删除漫画源只删数据库索引。凭据只进 Android Keystore，不进 SQLite、不进 Git。
7. 不提交 APK、构建产物、截图、本地图书、`.tools/`。
8. 收工更新 `docs/STATE.md`：做了什么、改了哪些文件、测试结果、还剩什么、踩的坑。重要结论写进文档，不留在聊天里。

## 完成标准

- [ ] 任务验收逐条满足
- [ ] `npm run test:all` 通过（或说明为何只跑子集）
- [ ] UI 改动完成 DESIGN.md 矩阵验证并记录
- [ ] `docs/STATE.md` 已更新
- [ ] 提交信息说明做了什么和为什么
