# AGENTS.md — 所有 AI 共同遵守的项目规则

> 本文件是 OpenAI/Codex、Google/Gemini（及 Claude 等其他 Agent）的共同规则。
> 只写“代码里看不出来、且会改变 AI 行为”的内容；保持简短，过期就删。

## 项目

- 项目名：Veader
- 一句话目标：让持有本地或 NAS 漫画文件的读者快速打开书架、续读和跨章翻页。
- 类型：移动端漫画阅读器。
- 技术栈：TypeScript 5.3、React 18.2、React Native 0.74.5、Expo SDK 51、Hermes、expo-sqlite、Reanimated 3、FlashList、Android Kotlin。
- 运行环境：Windows 本地 Android 构建使用 JDK 17、SDK 34 和 PowerShell。iOS 端到端验证待确认。

## 开工前必读

1. `docs/STATUS.md` — 当前进度、下一步、阻塞项
2. `docs/SPEC.md` — 需求与验收标准（只读与当前任务相关的部分）
3. `docs/DECISIONS.md` — 已定决策，不要无理由推翻
4. 当前任务条目（`docs/TASKS.md` 或对应 Issue）

读完先用三句话复述：目标、计划改哪些文件、如何验收。信息不足时先提问，不要猜关键需求。

## 常用命令

```powershell
npm install
npm run start
npm run android
npm run test:reader
npm run test:database
npm run test:content
npm run test:all
npm run build:apk
```

先用 `.tools/android-sdk/platform-tools/adb.exe devices` 确认设备。Android 调试保持模拟器窗口可见，使用 `adb install -r Veader-0.1.0.apk` 覆盖安装。性能比较使用相同设备、分辨率、渲染器、书籍、页码和缓存状态。用 `adb shell am start -W -n com.veader.reader/.MainActivity` 测 Android 首帧，用 `adb shell dumpsys gfxinfo com.veader.reader` 查帧耗时。分别记录冷启动、热返回、书架可用、首张漫画和跨章画面。

## 目录约定

- `App.tsx`、`src/app/`：应用入口、导航和启动。界面在 `src/features/`，公共主题、组件和动效在 `src/ui/`。
- `src/reader/`、`src/content/`、`src/epub-native.ts`：翻页、预读、内容会话和 EPUB 索引。
- `src/data/`、`src/library.ts`、`src/cache.ts`：SQLite、漫画源、进度、缓存和租约。
- `android/app/src/main/java/com/veader/reader/`：Android 原生桥接。Windows 打包入口为 `scripts/build-android.ps1`。
- 测试随源码放置为 `*.test.ts` 或 `*.test.tsx`。本地运行结果保存在已忽略的 `.tmp/`。
- `docs/research/`：调研简报，结论必须带来源链接或文献标识
- `docs/reviews/`：交叉审查记录
- `data/raw/`：原始数据，只读，禁止修改和提交大文件
- `results/`：由脚本生成的结果；禁止手工改数字

## 工作规则

1. 一次只做一个任务；改动范围最小化，不顺手重构无关代码。
2. 同一批文件同一时间只有一个 AI 写入；并行任务用独立分支/worktree，分支名 `codex/<task>`、`gemini/<task>`。
3. 改代码必须同步补/改测试；声称“完成”前必须实际运行相关测试并报告命令与结果。
4. 不编造引用、数据、API 或文件路径；不确定就标注“待核实”并说明核实方法。
5. 重要结论写入文档或代码，不留在聊天里。决策变化更新 `docs/DECISIONS.md`。
6. 收工时更新 `docs/STATUS.md`，并按 `docs/HANDOFF.md` 格式写交接。
7. 遇到规格冲突：停下来列出冲突和选项，等人裁决，不要自行选边。

8. 需求、范围和验收变更先更新 `docs/SPEC.md`。技术取舍追加 `docs/DECISIONS.md`，状态、证据与未完成项同步更新 `docs/STATUS.md`、`docs/TASKS.md` 和 `docs/HANDOFF.md`。保留旧决策。无代码、提交或实测依据的结论写“待确认”，附核验方法。
9. `docs/` 当前由 Git 忽略。交接时提供本地文档路径。提交前检查暂存区，混合改动按补丁暂存。发布、推送和合并须有对应授权。
10. 控制 token 与截图开销：默认优先用单测、`uiautomator dump`、`logcat`、`dumpsys gfxinfo/meminfo`、`am start -W` 等文本证据验证；仅在视觉/布局/美学/动效验收或文本无法定位时才截图，集中在最终关键节点一次看清，避免在调试循环里反复截全屏图来回比对。
11. 每次完成代码任务收工时，必须重新打包本地 APK（`npm run build:apk`）并校验产物路径、字节数与签名（APK 不提交 Git）；纯文档任务可跳过。

## 禁区

- 禁止修改：`data/raw/`、`book/` 原始漫画和用户的模拟器数据。禁止清数据、卸载应用、重置模拟器或擅自清缓存。禁止把封面、元数据或历史纳入页面缓存预算
- 禁止提交：`.env`、密钥、token、可识别个人数据、大体积原始数据、APK、签名文件、模拟器镜像和截图
- 禁止把未发表内容、私有代码发往未批准的第三方中转服务
- 禁止删除或覆盖他人未提交的改动；发现工作区不干净先报告

## 完成标准（Definition of Done）

- [ ] 验收标准逐条满足（对照 `docs/SPEC.md`）
- [ ] 相关测试已运行且通过（附命令与结果）
- [ ] 本地 APK 已重新打包（`npm run build:apk`，不提交 Git）并记录体积与签名校验结果
- [ ] 文档/状态已更新（`STATUS.md`，必要时 `DECISIONS.md`）
- [ ] 交接已写（`HANDOFF.md`）
- [ ] 改动已提交 Git，提交信息说明“做了什么 + 为什么”
