# Cover-first redesign acceptance — 2026-09-20

## Build and automated checks

- TypeScript: `tsc --noEmit` passed.
- Jest: 26 suites / 75 tests passed. Includes source control independence, cache draft validation, preference choice/patch behavior, category editor, search with 0/3/100/1000 synthetic records, column changes and large-font single-column layout, failed/missing cover fallback and replacement-URI retry.
- Android release APK built and installed on `Veader_API_34` / `emulator-5554`. Uses the existing arm64 native libraries on the emulator; JS was rebuilt with Metro and Hermes. The Windows Reanimated CMake workaround reuses its unchanged, previously built native library.

## Device inspection

- Real library: three existing EPUB/MOBI/PDF works. At approximately 390×844dp and default font, continue-reading plus three complete cover/title/status entries fit above navigation.
- Library screen captured for light/dark × widths 320/390/768/1024dp × font scales 1/1.3/2 (24 combinations). Every capture retained the library navigation. Representative captures inspected for density, wrapping, cover proportions and safe areas. Large text intentionally reduces columns and increases scroll length.
- Inspected category cover previews, detail cover/position/chapter list, recent history and compact stats, grouped settings, global preferences and source forms. Checked native back from choices and nested reader/source choice panels.
- Final source form: with keyboard open, scrolling reaches the directory field and save button. No remote source was submitted.
- Concentrated corrections: compact settings group headings, detail button boundaries, small fallback covers, neutral inactive tags and text-scaled reader toolbar. Confirmed compact settings in both themes after rebuilding.
- Raw captures are local, ignored artifacts in `.tmp/refined-*.png`; reproducible static composition is `design-preview.html`.

## Limits

- The 1000-record check is an automated data/virtualization regression, not a device FPS or memory benchmark. The device contains three real works.
- iOS has not been built or visually validated on this Windows host.
- Existing reader/navigation/cache tests passed; this UI change does not constitute exhaustive new end-to-end verification of every format, gesture or network failure mode.

## Reader seek regression (2026-09-20)

- Slider preview uses its draft page. Android emits a final value-change event after sliding-complete; only the explicit sliding-start event enters dragging state, so that trailing event cannot suppress native scroll settlement.
- Programmatic seeks retain their target until a new seek or native drag. Late offsets cannot overwrite that target; nonanimated seeks also move the list explicitly.
- TypeScript passed; Jest: 27 suites / 80 tests. Added offset regressions for late/overlapping seeks and LTR/RTL/vertical double-page targets.
- Rebuilt and installed the release APK. Android RTL single-page EPUB: 37 -> seek 150 (stable) -> manual swipe 151 -> seek 43 (stable) -> leave/reopen 43. Simulator remains open. Other direction/spread cases have unit coverage, not new device coverage; iOS remains unverified.

## Library and statistics refinements (2026-09-20)

- Phone bookshelves and category grids now use two columns; 1.3 font scale retains two columns, 2.0 reduces density. Column-change/search regression tests passed.
- Four equal statistics metrics use a 2x2 fallback for large fonts. Recent reading uses the shared chart in a compact Monday-to-Sunday variant with weekly totals and a statistics entry.
- Book detail places its reading action beside the cover and metadata, with a full-width action at large fonts; duplicate author chips are removed. Page position is shown only when a saved page and page count are available, otherwise the chapter percentage is retained.
- TypeScript passed and all 27 Jest suites / 82 tests passed, including week boundaries and zero-filled days.
- Android inspection: default-size light bookshelf, recent chart, statistics and details; 320dp dark bookshelf/details; 2.0-font statistics and details. This exposed fixed chart-height whitespace and insufficient large-font Y-axis height; both corrected. Runtime images are ignored artifacts named `.tmp/adjust-*.png`.
- This was targeted validation of these changes, not a rerun of the entire earlier device matrix. iOS remains unverified.

## Natural-cover masonry and statistics labels (2026-09-20)

- Home uses the Expo 51 compatibility-listed FlashList 1.6.4 masonry implementation. Equal-width columns flow independently; BookCover natural mode adopts the decoded image ratio. Other cover contexts retain their existing dimensions; missing/error placeholders retain a title fallback.
- Statistics use edge-aligned outer metrics and centered inner metrics, with a two-column large-font fallback. Rankings fetch series title through the chapter relationship and render chapter titles separately, using chapter IDs as keys.
- TypeScript and 28 Jest suites / 84 tests passed. Coverage includes image-ratio changes when cells are recycled, missing covers, identical chapter names in different works, grid breakpoints and search with 0/3/100/1000 records.
- Android release built and installed, including the new FlashList native module. Its first build required fetching an uncached AndroidX dependency. The unchanged Reanimated native library was reused via the existing Windows build workaround.
- Device checks: three real books in light mode, unequal cover heights and independent columns after scroll, tab return, keyboard/search-empty and back, statistics right-edge alignment and book/chapter names. Also inspected 320dp dark mode and the single-column 2.0 font-scale layout. Restored normal size/font/light mode and left the emulator open.
- Screenshots: `.tmp/masonry-home.png`, `masonry-scroll.png`, `masonry-stats.png`, `masonry-small-dark.png`, `masonry-large-font.png`. No device-scale 1000-book FPS claim; iOS not built or tested.

## Centered metrics correction (2026-09-21)

- Replaced edge alignment with four equal-width cells, each with centered value and label; large text retains two equal-width centered columns.
- TypeScript passed. Rebuilt/installed Android APK and verified the four label centers at x=167/416/665/914px (249px intervals). Screenshot: `.tmp/stats-centered.png`.
- The Windows Ninja launch workaround reused unchanged SQLite and Reanimated native libraries. No business logic changed; the earlier full test results were not rerun for this style-only correction.

## Aligned home shelf (2026-09-25)

- Home returned to the virtualized FlashList row grid: two columns on phones, with column changes keyed for safe remounting. Its cover frames remain 2:3 and use `cover` fit, so source images keep their proportions while overflow is cropped. Other cover contexts keep `contain` fit.
- TypeScript and 29 Jest suites / 88 tests passed, including grid resizing, empty/search states, 0/3/100/1000 records and cover fitting.
- Android release APK was rebuilt and installed on the emulator. The first visible row has aligned cover/title/status positions with distinct source aspect ratios; the three appearance modes were also cycled on-device. iOS was not run.

## Back navigation alignment (2026-09-25)

- Back-enabled ScreenHeader pages use a dedicated 48dp action row, then the page title and optional subtitle below. The selected-category edit action remains opposite the back control. Detail and reader keep their own content compositions but use the same 16dp left inset for the return action; reader title and metadata now appear below it.
- TypeScript and 30 Jest suites / 89 tests passed. The Android release was rebuilt and installed. Emulator UI bounds for cache, sources, global reader settings, about, statistics, selected category, detail, and the reading overlay all placed the back action at the same phone position; titles were beneath the action row. Reader error state and iOS were not manually exercised.

## Centered reader menu heading (2026-09-25)

- Only the tap-opened reader menu returns to its compact horizontal toolbar: the back button stays at the 16dp left inset, and the book title plus author/direction are centered beside it. Reader error state and ordinary back-enabled pages keep their separate-row headers.
- TypeScript and 30 Jest suites / 89 tests passed. Android release rebuilt and installed; emulator UI bounds show the title/author block centered vertically with the back button, and the screenshot confirms horizontal centering.

## Veader information page (2026-09-25)

- Settings now has a single Veader entry instead of an About section; its page starts with a back-only header, a horizontally aligned book icon and Veader name, followed by version, author and the supplied GitHub URL. The former product description was removed.
- TypeScript and 30 Jest suites / 91 tests passed. Android release rebuilt and installed; emulator screenshot confirmed icon/title alignment and link text. Pressing GitHub opened Chrome, then Android back returned to the information page.

## Reader and component review (2026-12-27)

- Expo 51 Android release on Veader_API_34, 1080 × 2400. Checked shelf, categories, recent, settings, detail, dark cache and dark statistics. Restored system appearance after the check.
- Regression cases include restoring progress on rotation, rapid preference writes, stale scroll events, single and double page boundaries, rollback recovery and tap turns with missing Android animation callbacks. TypeScript with unused checks and 35 Jest suites (128 tests) passed.
- To reproduce the layout regression, switch RTL to vertical with the menu visible, dismiss settings, swipe up and select double pages. There should be a single viewport. Tap the lower third and check that the displayed spread and the menu advance together. Reset book preferences, then verify that the requested page survives the change.

- Sample from Android gfxinfo after resetting counters and tapping the left third six times at 520 ms intervals on a cached RTL EPUB, chapter 3 pages 1–7. Final release recorded 87 frames, median 12 ms, P95 29 ms and 9 janky frames. This sample measures frame production only. Device input latency, cold decoding and network performance require separate measurements.
- Confirmed a backward swipe from chapter 3 page 1 opened chapter 2 page 199. Seeking to page 66 and reopening restored page 66. The test session contributed to the emulator's reading statistics.

## Editorial redesign, Android 14

- Local development build based on beta.4. Android release, arm64-v8a, headless Veader_API_34. TypeScript including unused checks and Jest (36 suites, 141 tests) passed. Added preference serialization, default palette, selection, contrast, navigation size and source-label checks.
- Checked settings search routing, the separate appearance page, native switch input, source protocol menus and the centered editors. Saved the previous APK's screenshots before upgrading in place. Reviewed shelf, search, management, series detail, tag editor, categories, history, statistics, sources, cache, settings, reader, overlays and error/empty states. The local gallery includes captures from multiple design iterations and the previous beta. Some covers and timestamps changed as test books were opened.
- Confirmed both accent choices in light and dark, persisted appearance on cold restart, portrait at 1×, 1.3× and 2× font settings, narrow 320dp and landscape. Verified sample EPUB, PDF and MOBI entry. Checked rapid taps, slider seek, chapter boundaries and restoring chapter 2 at page 66. Test sessions add to local history.
- Interim redesign build, same 6 taps on cached volume 3 as beta.4. Android gfxinfo median 10 ms and P95 19 ms, 9/86 missed deadlines (10.47%). Beta.4 was 12 ms and 29 ms, 9/87 (10.34%). These short samples do not establish a sustained frame rate or a reduction in jank. A repeat before replacing the seek track recorded 15 ms median, 26 ms P95 and 10/85 janky frames (11.76%). With the new seek control the sample recorded 9 ms median, 27 ms P95 and 9/86 janky frames. The target below 5% remains open.
- Separate approximate wall-clock samples on the emulator used repeated screen-row checksums. Cached volume 2 page 66 first matched at 554 ms after tapping Continue in a warm process and 1183 ms after tapping in a fresh process. A long seek to that page matched at 311 ms. The next volume settled around 1292 ms including a 260 ms swipe. Screen polling itself adds overhead. These figures do not isolate decoding time or represent physical devices.
- Unverified on physical devices, iOS, remote servers and simultaneous two-finger input. Keep the existing manual pinch, rotate, remote failure and large-collection checks before distribution.

## Landscape and color pairs

- Android 14 project emulator, 2400 × 1080 at 420 dpi. Checked the rail, shelf, categories, recent reading, statistics, split detail, reader, chapter directory, menus and both settings layouts. Tested all six color pairs, a cold restart and light and dark mode. Verified a seek from page 66 to 84 and back, then rotated to portrait at page 66.
- Android resized the available layout when the keyboard opened. Confirmed the navigation rail hides while space is limited and returns after dismissal. Tested the shelf query fuji and settings query FTP.
- TypeScript with unused checks and Jest passed (36 suites, 142 tests). Verified the local Android APK signature.

## Android SMB reading and offline shelf

- The Android 14 emulator indexed 21 remote series alongside three local series. The shelf and recent reading were available after restarting with airplane mode enabled. A previously cached EPUB page was readable offline. Network access was restored afterward.
- The original whole-file path took about 50.6 seconds to display a 382-page EPUB. Reopening after the 256 MB source limit evicted the archive took over 50 seconds. With range reads, the same volume opened at page 2 in about 8.3 seconds during indexing. A cached reopen was observed at 4.9 seconds and a later build at 7.25 seconds. These are approximate tap-to-screenshot times and include emulator and capture overhead.
- Verified EPUB page changes and a jump to page 231, plus rendering a 101-page SMB PDF through page 4. The remote source cache reported 0 KB. The index and thumbnails are stored independently of the page cache. SMB MOBI needs a live sample for end-to-end testing.
- TypeScript and Jest passed (37 suites, 146 tests). APK signature verified. The project emulator was left open.

## 2026-12-29 · Bangumi matching form

- React Native component tests covered light and dark themes at 320, 390, 768 and 1024 dp with font scales 1, 1.3 and 2. All 24 combinations exposed the prefilled title, a single optional author label and the search action. These tests do not measure native line wrapping.
- Android 14 emulator, current display settings, release APK. UI Automator confirmed "书名、Bangumi 链接或 ID", "作者（可选）" and the existing #316522 association. No change to the stored manual match. Other native configurations were not visually inspected.

## 2026-12-29 · Offline copies

Remote details passed 24 component combinations (light/dark, 320/390/768/1024 dp, font scales 1/1.3/2) for long titles, no cover and independent reading and download actions. Android 14 UI Automator confirmed a 12 MB SMB PDF download on the library device. The separate fixture device paused FTP at 1,050,016 bytes, resumed with REST, verified both SHA-256 checksums, opened both 8-page PDFs with the server stopped and retained both after clearing page cache. Native layout was sampled at default density and scale only.

## 2026-12-29 · Shelf controls and reading ruler

Checked light/dark × 320/390/768/1024 dp × 1/1.3/2 in component tests for the filter, long title, missing artwork and independent actions. Reader tests cover slow movement, acceleration, cancellation, duplicate release, RTL, LTR, vertical and both double-page layouts. Release build on Android 14 emulator showed portrait and landscape shelves in dark mode and light tablet detail at 220 dpi / 1.3. Slow drag 1→3, fast 3→8, swipe to volume 2 page 1. Frame-by-frame motion and every native matrix combination remain unverified.

## 2026-12-29 · Volume shelf

- React Native tests cover both themes × 320/390/768/1024 dp × font scales 1/1.3/2. Assertions cover status, mode switch, row data, full accessibility label, press and long press. An additional regression test keeps the chosen volume across transient width changes. These tests do not measure native glyph bounds.
- Emulator 5562, Android 14 release, 1080×2400 at 420 dpi, emulation renderer. 81 series / 1,602 entries including two offline eight-page PDFs and 1,600 index-only fixtures. The FTP server stayed off. Missing artwork, series thumbnails, Latin rotation and vertical Chinese were sampled visually. At 320 dp and 2× text in light mode the section title wrapped and both buttons remained visible. Long press reached the correct series settings. Tapping adjacent spines restored Sample_01 page 8 and Sample_02 page 1. Relaunch retained the mode.
- Measurements below are individual runs with a warm filesystem and a cold app process. Android launch and warm return use am start -W. Shelf is the first visible sample of the populated continue panel, not a synchronization barrier for every thumbnail. PDF times include input and screen sampling overhead. Swipe from volume 1 page 8 to volume 2 page 1. gfxinfo reset then six 330 ms swipes, meminfo after settling. T7 native rendering measurements precede the final rotation-anchor change.

| Build | Cold ms | Shelf sample ms | Hot ms | PDF page 1 ms | Across chapters ms | P95 ms | Janky frames | PSS KiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| T6 covers | 430 | 2828 | 44 | 1578 | 1890 | 17 | 1/187 | 176376 |
| T7 covers | 416 | 2968 | 32 | 1391 | 1297 | 24 | 2/190 | 180117 |
| T7 spines | 411 | 2375 | 53 | 1922 | 1328 | 36 | 3/192 | 192542 |

The initial layered implementation reached 46 ms P95 and 220591 KiB. Android custom drawing reduced the number of views. Two further scroll passes measured 29/29 ms and 193945/191333 KiB. Spines remain heavier than covers. These short emulator samples cannot establish long-term memory stability or predict hardware performance. No iOS device was tested.

The final build kept Sample Book 10 volume 17 in view in landscape and restored it at the left edge on rotating back. Final scroll P95 36 ms, 3/190 janky frames and PSS 193732 KiB. PSS after 2/4/6 mode switches was 197571/194947/198839 KiB. On the original 24-series device, long press on 伊藤润二爱藏版 volume 2 showed the right file and opened the 11-entry detail with the Bangumi volume titles. Restored cover mode without opening a chapter.

## 2026-12-29 · Original device, real library and printed spines

Android 14 emulator 5560 only, 1080×2400 at 420 dpi, same software renderer, same 24-series shelf (21 NAS and 3 local), release APK. The five local samples matched SHA-256 of the original PDFs/EPUBs/MOBIs under book/. Search for sample returned death-note ×3, one-piece and fuji. Each series opened the correct long-press menu. NAS 銀魂 volume 2 resolved to the correct file. The five local spines fit on one row, so no separate local scroll estimate is meaningful. No reading positions were intentionally changed. No synthetic library was used.

Reset gfxinfo per pass, then three 330 ms swipes in each direction. Each pair of columns reports P95 in ms for each pass and total missed deadlines. Sequence C S S C C S, reversed for the second final block. Results include all slow runs.

| Build / condition | Cover P95 | Spine P95 | Cover jank | Spine jank |
| --- | --- | --- | --- | --- |
| Original | 36, 42, 32 | 46, 40, 44 | 23/449 | 49/425 |
| Row renderer, first design | 32, 28, 31 | 29, 22, 21 | 11/463 | 7/449 |
| Final, slowdown began mid-run | 31, 113, 129 | 26, 20, 113 | 116/279 | 65/375 |
| Final, reversed | 150, 113, 129 | 101, 113, 105 | 155/190 | 168/204 |
| Final, window activated | 101, 121 | 105, 101 | 113/139 | 122/147 |
| Final, app restarted | 117 | 113 | 59/73 | 56/74 |

The Android Settings list also measured 44/58 janky frames and 200 ms P95 during the slow period. The cause is unconfirmed. The final modes were comparable in paired slow tests, but stable absolute smoothness remains unverified. Cold app launch 728 ms initially, 3254 ms during the slowdown. Post-restart PSS 200142 KiB cover and 225067 KiB spine. No emulator restart or system tuning. Component tests covered both themes × 320/390/768/1024 dp × 1/1.3/2 for row data, labels and controls. Native layout and printed color sampled at the existing phone settings only. No iOS run.

## 2026-12-29 · Original spine and default binding

Android 14 emulator 5560, existing 24 works. Visually checked default title, number, series colors and imprint for Gintama. Long press → 原版书脊 → 从本卷查找书衣 examined eight boundary pages in the 208-page NAS volume 1. No match. The local 44-page Fuji PDF exposed a narrow afterword on page 44. Verified that it required confirmation and dismissed it without saving. The continue position stayed on Gintama 71. None of the 18 local source books had a wide jacket in the inspected page/image dimensions.

Component tests ran at 320/390/768/1024 dp, light/dark, font scales 1/1.3/2 with a mocked jacket, crop adjustment and explicit confirmation. Tests cover isolation by series and chapter, missing images, invalid pages, release and cancellation. No true jacket was available for an on-device positive save test. Automatic fold detection and iOS editing are not included.
