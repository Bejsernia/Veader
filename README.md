# Veader

Veader 是一个面向 Android / iOS 的本地优先漫画阅读器，目前处于开发分支阶段（`develop`）。项目使用 Expo、React Native、TypeScript 和 SQLite。

## 当前状态

当前版本已经可以在 Android 模拟器或真机上验证以下真实流程：

- 通过 Android 系统目录授权添加漫画源；一级子文件夹作为漫画系列，系列内的 EPUB / PDF / MOBI 文件作为章节。
- 使用持久化 SQLite 保存漫画源、系列、章节、阅读位置和封面设置。
- 保留原始漫画文件。Android 优先通过 ZIP 中央目录读取 EPUB 页表，按需提取图片。
- 书架、最近阅读、系列目录、开始阅读 / 继续阅读和真实阅读进度。
- 横屏使用左侧导航，作品信息与章节目录并排显示。阅读器支持在旋转屏幕后恢复当前页。
- 在「设置 → 外观与配色」中选择浅色、深色或跟随系统。六组双色圆的左半为主题色，右半为强调色。默认紫色配松石绿，旧版紫橙会迁移到灰橙，紫绿保持原样。
- 设置支持关键词搜索。短菜单在操作入口旁展开，较长的表单和章节目录在屏幕中央显示。
- EPUB 漫画分页阅读、点击区域翻页、左右/从上到下阅读方向、单页/双页/拆分双页、奇偶页顺序、阅读背景切换、自动白边裁切、进度拖动、音量键翻页和章节目录入口。
- Android 使用 `PdfRenderer` 在应用内逐页渲染 PDF。MOBI 按图片记录分页读取，支持含漫画图片的文件。
- Android 的 FTP / SMB2/3 漫画源可以真实扫描和下载；账号密码由 Android Keystore 加密保存，不写入 SQLite。
- Android 原生 SAF 扫描器，用于处理 Android 14 下的嵌套目录。

以下部分仍属于开发中：

- iOS 已加入系统文件夹选择桥接，仍需在 macOS / Xcode 上做安全作用域书签和 PDF 原生渲染的端到端验证。
- 自动白边裁切和 PDF 原生渲染目前是 Android 原生实现，iOS 会保留原图或使用系统回退路径。
- Android 的 SMB 扫描先保存目录和文件信息，再逐本补齐页表、作者和缩略封面。书架索引、阅读记录和封面保存在应用文档目录及 SQLite 中，独立于页面缓存。

## 阅读与缓存

- Android 的 SMB EPUB 通过 ZIP 中央目录和按需读取打开，仅将实际阅读和预取的图片写入页面缓存。已缓存的页表和图片可在离线时复用。未缓存的页面需要连接 NAS。
- Android 的 SMB MOBI 使用记录表和图片偏移量，Android 8 及以上的 SMB PDF 通过系统随机访问接口渲染。FTP 和旧版 Android 的 SMB PDF 仍按需下载完整文件。它们存放在 `remote-books`，单独计入远程源文件上限。

- 启动时从数据库恢复书架，导入和手动刷新时更新作者与封面。如果在应用外替换了漫画文件，请刷新漫画源以更新书架信息。
- 续读先等待进度写入完成，按章节 ID 查询最新位置。取得页数后直接请求目标页，目标页文件就绪后再安排附近页面和相邻章节预取。
- Android 优先直接读取本地文件及允许随机读取的系统授权文件。无法直接打开 ZIP 的提供方回退到流式扫描，需要翻页时暂存一份归档，最后一个使用者退出后释放。EPUB 图片先写入临时文件，再发布到正式路径。
- EPUB 页面按来源、文件版本和条目区分。无法取得可靠时间戳时，每次打开使用独立版本，避免沿用旧图片。文件大小及修改时间均未变化的替换无法自动识别。
- 页面缓存和远程源文件默认各 256 MB。已保存的自定义上限会保留。首次维护和手动调整限额会扫描磁盘，阅读中的自动维护只检查本次触碰的页面。访问时间保存在进程内，重启后以文件修改时间为基准。可见图片、附近预读页和正在使用的源文件受保护，因此可能暂时超出限额。
- 回归验证可运行 `npm run test:all`。设备上分别比较首次打开、退出重开、跨章续读和清空页面缓存后重开的首张图片显示时间。应单独记录来源类型、文件大小和恢复页码。

## 开发环境

- Node.js 18 或更高版本
- Android Studio、Android SDK、Android Emulator（Android 14 x86_64 推荐）
- iOS 开发需要 macOS 和 Xcode

Windows 开发时，项目可以使用仓库内的 `.tools` 目录提供的便携 JDK / Android SDK；该目录不会提交到 Git。

## 安装与运行

```bash
npm install
npm run typecheck
npm run start
```

Android：

```bash
npm run android
```

也可以在 Android Studio 中启动已创建的模拟器，再安装构建出的 APK。

## 构建 APK

```bash
npm run build:apk
```

生成文件为项目根目录下的 `Veader-0.1.0.apk`。APK、构建目录、模拟器截图和本地图书资源均被 Git 忽略，不应提交到仓库。

云端备用构建：

```bash
npm run build:apk:cloud
npm run build:aab
```

## 目录结构

```text
App.tsx                         薄入口，真正的应用壳在 src/app/AppShell.tsx
src/app/                        应用壳与导航类型
src/features/                   按界面划分的功能：library 书架、reader 阅读器界面、
                                settings 设置、sources 漫画源、categories 分类、stats 统计
src/reader/                     阅读器纯逻辑：控制器、翻页、预取、seek、章节边界（均有测试）
src/data/                       SQLite 数据层：database、migrations、各 repository、
                                缓存策略/管理、远程目录与下载
src/domain/                     模型、仓储接口与阅读器设置类型
src/content/ + src/content.ts   EPUB / PDF / MOBI 内容解析
src/epub-native.ts              EPUB 页表、会话及按需提取
src/library.ts                  历史遗留的库操作聚合层，新代码优先走 src/data/ 的 repository
src/cache.ts / src/protocols.ts 页面缓存；SMB / FTP 原生适配器接口
src/preferences.ts / palettes.ts 偏好设置与六组配色
src/platform/                   原生契约、音量键、系统栏
src/ui/                         设计系统（DESIGN.md 为规范，VALIDATION.md 为验证记录）
modules/veader-folder-picker/   iOS 系统文件夹选择桥接
android/app/src/main/java/...   SAF、PDF/裁切、FTP/SMB 和音量键原生模块
scripts/                        启动与 Android 构建脚本
.github/workflows/ci.yml        CI：push develop 或提 PR 时自动跑 npm run test:all
AGENTS.md / docs/STATE.md       多 AI 协作规则与项目交接本
```

## 漫画目录约定

选择一个总目录后，目录结构应类似：

```text
漫画总目录/
├─ 死亡笔记/
│  ├─ 卷01.epub
│  ├─ 卷02.epub
│  └─ 卷03.epub
└─ 鱼/
   ├─ 卷01.epub
   └─ 卷02.epub
```

应用不会自动移动或重命名源文件。删除漫画源会删除该源在应用数据库中的索引和阅读记录，但不会删除原始文件。

## Git 工作流

当前仓库使用开发分支 `develop`。功能完成并经过 Android 验证前，不将其视为正式发布版本；本地提交不会自动推送到远程仓库。改动走独立分支提 PR 合并，PR 与 push 到 `develop` 时 CI 会自动运行 `npm run test:all`（typecheck + 全量测试）。参与开发（包括 AI Agent）前请先读 `AGENTS.md` 与 `docs/STATE.md`。
