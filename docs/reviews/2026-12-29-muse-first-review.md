# Muse 首轮审查 — 2026-12-29（基于 develop @ 10f310f）

角色：项目协调 + 产品/交互 + 第三方审查。本轮只读代码与文档，未改业务代码。

## 项目理解

Veader 是本地优先漫画阅读器，Android 优先：SAF 本地目录 + FTP/SMB 远程源，EPUB/PDF/MOBI 三格式，SQLite 存书架与进度。设计语言已成型（cover-first、六组配色、完整 DESIGN.md 与逐次 VALIDATION 记录），测试覆盖扎实（36 套件/约 142 用例）。这不是原型，是接近可日常使用的 0.1.0。

## 做得好的（保持）

- 文档质量罕见地好：README 写清缓存/续读语义与已知限制，VALIDATION.md 记录每次设备验证的范围与未验证项
- 阅读器纯逻辑（src/reader/）与界面分离且全有测试；数据层 repository 化进行中
- 原始文件只读、凭据进 Keystore、缓存限额与受保护页等边界想得很细

## 问题清单

### P1 应该修

1. **无 CI**：仓库没有 `.github/workflows`，`test:all` 全靠手动。三个 AI 并行改代码时，没有自动门禁很容易把 develop 改红。建议第一个 PR 就加 Actions 跑 typecheck + jest。
2. **README 目录结构过期**：仍描述 App.tsx 为主界面、src/library.ts 为数据库层；实际已是 src/app|features|data|domain|reader|ui 分层，App.tsx 只有 34 行。新 AI/新贡献者会被误导，也浪费上下文。
3. **Expo 51 / RN 0.74 老化**：DESIGN.md 写明保持 Expo 51，这是自觉选择，但需有退出计划：依赖安全更新、Android 新版本适配、原生模块（SAF/PdfRenderer/SMB）升级兼容都要提前评估。建议单独开升级评估分支，不要和功能开发混。

### P2 可选

4. **大文件**：ReaderScreens.tsx 952 行、LibraryScreens 649、SettingsScreens 636、library.ts 620。不是错误，但多 AI 并行时冲突概率高；按子组件/子域渐进拆，先补测试。
5. **library.ts 与 data/ 双轨**：repository 仍回头 import library.ts 的函数，边界未收口。定一个方向：新功能只走 repository，library.ts 只减不增（已写进 AGENTS.md）。
6. **VALIDATION.md 过长**：编年史式追加，信息全但检索贵。保留它作档案，当前状态抽到 docs/STATE.md（本轮已建）。

## 产品/体验建议（按价值×成本排序，待 Bryce 选）

1. **真机验证周**：模拟器结论不能替代真机。大图内存、翻页帧率、SAF 权限失效、远程源断网恢复，在主力机上跑一轮并记录——这是发布前最值的投入。
2. **书架搜索与排序打磨**：已有搜索回归测试；可加按最近阅读/标题/更新时间排序与筛选记忆，成本低、日常感知强。
3. **阅读进度可视化一致性**：DESIGN.md 已区分章节位置与完成百分比，检查所有入口（书架卡、详情、最近）口径一致。
4. **远程源离线体验**：已下载章节的离线可用标识、下载队列与失败重试入口，避免用户在无网时才发现看不了。
5. **iOS 去留决策**：要么排期做 macOS 验证，要么在 README 明确 Android-only 现状，避免双平台承诺悬空。

## 建议的下一步顺序

CI → README 对齐 → 真机验证清单 → 按验证结果排功能。Gemini 首轮审查建议聚焦产品体验与竞品对比（Mihon/Kobo 阅读工作流），与本报告互补，不要重复查工程问题。
