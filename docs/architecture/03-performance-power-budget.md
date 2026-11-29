# 《夜圃》性能 / 功耗 / 省电方案与 API 核对结论表

| 项 | 值 |
| --- | --- |
| 文档编号 | 03-performance-power-budget ｜ 阶段 PH3-A ｜ 负责人 程基岩（engineering-lead） |
| 状态 | 待 G1 复核 · **代码级预算约束已落地，真机功耗实测全部 DEFERRED** |
| 权威依据 | `design/art/04-asset-spec-and-audio.md §4/§5`（预算数值 / 三档降级 / 防烧屏）、`design/art/01-art-bible.md §3/§4/§6`、`design/gdd/00-system-map.md §1.6`、`01-core-loop.md §8`、`03-economy-waves.md §7.2` |
| 配套 | `01-architecture.md §0`（官方 API 查证结论）、`02-adr.md` ADR-003 / ADR-006 |

> **诚实声明**：本环境无 DevEco Studio / HarmonyOS SDK / 手表真机 / 功耗计 / 截帧工具。本文件所有「预算如何被代码约束」均为**源码级静态约束**，可通过静态自检验证；所有「真机实测」（电流 / 温升 / 发光面积像素占比 / AOD / 烧屏 / 内存增长）均为 **DEFERRED**，不得以「预算已写入代码」冒充「实测达标」。

---

## 1. 硬预算总表与代码落点

> 数值全部来自 `art/04 §5.1` 与 `00 §1.6`，此处不新立数值，只给出**由哪段代码强制约束**。

| # | 预算项 | 上限 | 代码落点（强制机制） | 静态自检 | 真机 |
| --- | --- | --- | --- | --- | --- |
| P-01 | 帧率 | **≤30 fps**（非 60） | `gameLoop.ts` `FrameScheduler.setFps(30)`，`FPS_CAP = 30` 常量；`Δt_target = 1/30` | ✓ | ✗ |
| P-02 | 帧循环 | **事件驱动，无动画停循环** | `FrameScheduler`：`N_all===0 && !animating` → `stop()`；输入 / 事件走 `requestSingleFrame()` 唤醒；波间 / 静态态 `STATIC_REFRESH_MS = 500` | ✓ | ✗ |
| P-03 | 每帧 draw 调用 | **≤220** | `gameLoop.ts` `FrameBudget` 计数器：`IDraw2D` 每个原语方法入口 `budget.countDraw()`；超预算时跳过 L2 事件层（不影响语义，只砍装饰） | ✓ | ✗ |
| P-04 | 每帧路径点 | **≤1200** | `FrameBudget.countPathPoint(n)`：每个 `moveTo/lineTo/quadraticCurveTo/bezierCurveTo/arc` 累加；超预算时降级为「简化轮廓」 | ✓ | ✗ |
| P-05 | 同屏动态对象 | **≤20** | `state.ts` `N_all = guards + eroders + fx`；`waves.ts` spawn 限流 `N_enemy + n ≤ 18`、`N_all + n ≤ 54`；`render.ts` 动态层最多遍历 20。**art/04 v0.2 `N-03` 口径**：`≤20` 是渲染预算（仅统计带独立动画 / 发光的对象，静态守卫不占额），`N_all ≤54` 是玩法实体硬上限，二者分层不矛盾 | ✓ | ✗ |
| P-06 | 带 L3 高亮对象 | **≤4** | `render.ts` `l3Count` 计数器，第 5 个起不画 L3（状态仍用线型表达，语义不丢） | ✓ | ✗ |
| P-07 | 同屏粒子 | **≤40**，单粒 ≤`3·s` vp，寿命 **≤300 ms** | `state.ts` fx 数组 `MAX_FX = 24` / `MAX_PARTICLES = 40`；生成时 `if (fx.length >= MAX) return`；`ttl` 初值 ≤300 ms，由 tick 递减，到期回收 | ✓ | ✗ |
| P-08 | `globalAlpha` 叠加 | **≤3 层** | `CanvasDraw` 内 `alphaDepth` 计数，>3 直接忽略外层；辉光三件套固定 3 次 | ✓ | ✗ |
| P-09 | `shadowBlur` | **默认 0** | `CanvasDraw` 构造与每次 `save()` 后强制 `shadowBlur = 0`；全仓无 `shadowBlur` 正值赋值 | ✓ | ✗ |
| P-10 | 渐变 | 禁全屏 / 半径 >`0.25Rs` | 全仓无 `createLinearGradient/createRadialGradient` 调用；小面积辉光用多层描边 | ✓ | ✗ |
| P-11 | L2+L3 发光面积 | **≤8%** 安全圆（峰值 ≤12%） | `shapes.ts` 每个 `draw*` 声明 `ρ` 与发光层级；`render.ts` 用 `Σπρ² / (πRs²)` 解析上界估算，`glowAreaRatio` 超 0.08 时关闭外扩圈 | ✓（上界） | ✗ |
| P-12 | L0 深色面积 | **≥88%** 安全圆 | 背景 `fillRect` 全屏 `--bg-void #05080E`（低功耗档改 `#000000`）；禁大面积亮底 / 纯白 | ✓（结构） | ✗ |
| P-13 | 单动效时长 | **≤180 ms**（波次提示 ≤260 ms） | `state.ts` 所有 fx `ttl` 常量：`ANIM_MAX_MS = 180` / `WAVE_HINT_MS = 260`；`ease-out = 1-(1-t)²`，单向不回弹 | ✓ | ✗ |
| P-14 | 闪烁频率 | **≤3 Hz** | 全仓无 `setInterval` 型闪烁；闪烁只用 1–2 次、≤120 ms 的一次性 fx | ✓ | ✗ |
| P-15 | 位移上限 | **≤0.15·UNIT_RHO**；受击抖动 ≤0.04 | `shapes.ts` 的 `phase` 位移量全部乘以 ≤0.15 常量；禁全屏震屏 | ✓ | ✗ |
| P-16 | 静态层缓存 | 静态层只在变化时重绘 | `render.ts` `staticVersion`：尺寸 / `k_s` / 波次 / 耐久档变化时 `version++` 触发 `rebuild()`；否则一次 `blit` | ✓ | ✗ |
| P-17 | 后台 / 灭屏 | 停帧、停动画、无离线收益 | `lifecycle.ts` 信号 → `GameController.freeze()` → `scheduler.stop()` + tick 冻结（Δt 不推进） | ✓ | ✗ |
| P-18 | 单局时长 | **120–240 s** | `session_time > 240` → `EC-10` 强制收束；5 波 `24+26+28+30+42 = 150 s` + `4×3 s` 波间 ≈180 s | ✓ | ✗ |
| P-19 | 触控目标 | **≥44 vp** | `geometry.evaluateTouchTargets()`：`<44` 置 `layoutDegraded` + 降级建议，**不静默缩小** | 部分 | ✗ |
| P-20 | 零裁切 | `r_i + ρ_i ≤ Rs`（禁 AABB） | `geometry.withinSafeCircle()` + `render` 逐帧判定 + 越界回收（无 clamp） | ✓（算法） | ✗ |

**预算约束的实现原则**：不是「写完再测」，而是**写进数据结构与绘制入口** —— `FrameBudget` 在 `CanvasDraw` 每个原语处计数，`MAX_*` 常量在 `state.ts` 生成点拦截，降级档在 `render.ts` 的开关表集中定义。这样即使真机未测，代码结构本身已保证上限不被突破。

---

## 2. 分层渲染（省电核心）

对齐 `art/04 §5.2`，三层分离：

```
[L0 静态层 · OffscreenCanvas 缓存]
   ENV.GRID 极坐标栅格 / ENV.TRACK 环带 / 12 格空槽 / 核心区底板 / 弧道分隔
   触发 rebuild：尺寸变化 / k_s 覆写 / 波次切换 / 芯焰耐久档变化 / 文本档变化
   平时：一次 blit（transferFromImageBitmap → drawImage → drawStaticDirect 三级降级）
[L1 动态层]   守卫 / 蚀体 / 弹光 / 槽位状态 / 育苗环按钮状态   ← 逐帧 ≤30fps
[L2 事件层]   L3 高亮 / 粒子 / 环波 / 文本浮层 / 波次脉冲      ← 仅事件期间叠加，事件结束即清空
```

- 静态层缓存是**最大的一笔功耗节省**：常驻像素不逐帧重算（P-16）。
- 省电档进一步：敌人用 3 帧简化轮廓（跳过拖尾丝与蚀缝细节）、关闭呼吸。
- AOD 档：**不绘制单位、不绘制战场**，只画 `HUD.CORE`（芯焰）+ 波次 + 倒计时，1-bit 近似（只有 `--text-1` 与 `--bg-void` 两色），整体 ±2 vp 位移。
- `reduceMotion=true`：关闭呼吸 / 粒子 / 位移 / 抖动，**保留状态线型变化**（虚线 / 斜线 / 缺口 / 段数）—— 因为每个 L3 动效都有静态等价表达，`art/04 §5.3` 的「静态兜底原则」成立，动画关闭后游戏仍可完整游玩。

---

## 3. 降级三档 + 1 个可访问性开关（完整映射表）

> 来源 `art/04 §5.3`，逐项落到 `gameLoop.ts` 的 `QualityProfile` 与 `render.ts` 的开关表。

| 档 | 触发条件（代码） | fps | L3 | 粒子上限 | 发光 | 呼吸 | 敌人轮廓 | 绘制内容 | 振动 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **NORMAL**（正常） | `batterySOC > 30` 且非 AOD 且非静止 5 s | **30** | 开（≤4 处） | 40 | 三件套（暗底 + 亮线 + 1 圈外扩 α.30） | 开（≤0.3 Hz，幅度 ≤6%） | 完整路径 | 全部 | 开（可关） |
| **POWER_SAVE**（省电） | `batterySOC ≤ 30` / 环境光暗 / 静止 ≥5 s / 系统省电模式（**封装 + 默认关闭，见 C13**） | **20** | **关** | 20 | **纯色描边**（去外扩圈） | **关** | 3 帧简化轮廓 | 全部 | 仅核心事件 |
| **AOD**（常亮，应用内近似） | 手动 / 失焦后保持显示 / 系统 AOD 信号（**无三方 API，C14**） | **5**（或仅事件触发） | 关 | **0** | **1-bit 亮/灭**（仅 `--text-1` / `--bg-void`） | 关 | **不绘制单位** | 只画 `HUD.CORE` + 波次 + 倒计时；整体 2 vp 位移 | 关 |
| **reduceMotion**（开关，正交叠加） | 用户开关 | 事件触发 | 关 | **0** | 不变 | 关 | 不变 | 不变 | 不变 |

**档位切换规则**：
- 档位由 `GameController.resolveProfile()` 集中判定，优先级 `AOD > POWER_SAVE > NORMAL`；`reduceMotion` 作为正交布尔叠加（不改变 fps 档，只关动效）。
- 切换**不改变任何玩法状态**（光露 / 芯焰 / 波次 / 蚀体位置 / 冷却 / 撤销窗口），只改绘制与 fps → 满足 `art/04 §5.3`「切换无语义丢失」与 `SM-K2` 的「几何覆写不改玩法」精神。
- `batteryInfo.batterySOC`（C12，Wearable 18+，官方确认）为唯一已确认的自动触发源；`powerMode.isPowerSaveMode()` 与「环境光暗」用**薄封装 + 默认关闭 + 需 SDK/真机复核注释**，绝不臆造 API。
- 所有档位切换记入 `QA` 可读取的 `profileLog`（供 `PP` 系列验收）。

---

## 4. OLED 烧屏防护（`art/04 §5.4` 逐项落点）

| 措施 | 代码落点 | 参数 | 真机验证 |
| --- | --- | --- | --- |
| **像素微移** | `render.ts` `hudShift()`：以 `session_time` 为准每 **60–120 s** 在 **±2 vp**（≤0.01R）内循环位移，作用于常驻 HUD 整体（不含战场单位） | `HUD_SHIFT_PERIOD_MS = 90000`、`HUD_SHIFT_PX = 2` | ✗ |
| **描边优先** | 常驻元素用线框 / 分段环而非实心填充：芯焰 5 段环、波时细弧、育苗环按钮轮廓 | — | ✗ |
| **禁纯白** | `palette.ts` 只有 `#E6F0FF`（`--text-1`）/ `#F0E9FF`（`--dew`），**无 `#FFFFFF`**；静态扫描可验 | — | ✓（静态） |
| **相位轮转** | 芯焰分段环段相位随 `session_time` 缓慢轮转；部署冷却环虚线相位持续变化（只改 `setLineDash` 偏移，不重绘路径） | — | ✗ |
| **AOD 反色 / 区域轮换** | AOD 档每分钟轮换亮 / 灭区域 + 整体 2 vp 位移 | — | ✗ |
| **系统能力** | 未找到公开三方 pixel-shift API（C14）→ **不声称启用**；保留 `burnInGuard` 接口供真机阶段接入 | — | ✗ |
| **近黑即熄灭** | **G1 补充裁决②（art/03 v0.2 §3.3 / art/04 §5.4）**：不设专用留白扇区、不虚构空扇区；呼吸带 `u∈[0.86,1.00]` 占全盘 26.04% 保持纯 `--bg-void` 零信息零装饰（省电档改纯黑 `#000000`），近黑按「≥70% 全屏 + 发光 ≤8%A」双指标逐帧校验 | — | ✗ |

---

## 5. 音效 / 触觉的实现路径（零音频文件）

对齐 `art/04 §4.4` 的**首选路径**：

| 项 | 落地 |
| --- | --- |
| 主方案 | **纯振动 + 视觉反馈，静音可完整游玩**。`haptics.ts` 用已确认的 `vibrator.startVibration({type:'time',duration},{id:0,usage:'unknown'})`（C11），权限 `ohos.permission.VIBRATE`（normal / system_grant，声明即授予），`try/catch` 静默降级 |
| 19 个事件 | `haptics.ts` 定义 `SfxEvent` 枚举（19 个 ID，名称与 `art/04 §4.2` 一致）+ 每个事件的 `duration` / `priority` / **视觉冗余标记** / **触觉冗余标记**；`emit()` 同时触发视觉 fx 与振动 |
| 并发上限 | ≤2，按优先级抢占（`CORE_DAMAGE > RESULT > CORE_LOW > PLACE/SPAWN/WAVE_CLEAR > HIT/FIRE > UI > 其余`）；`activeCount` 计数 |
| 音频合成 | **未实现**：`IAudioSynth` 空实现接口 + 注释「`AudioRenderer` 具体签名未核实，不臆造 API；P1 若补齐须走 `art/04 §4.4` 次选路径并真机验证」。零 `.wav/.mp3/.ogg` 文件 |
| 视觉 / 触觉冗余 | 每个事件都有视觉 fx（槽位 L3 / 灰闪 / 裂纹段 / 碎滴 / 分段环 −1 等）与触觉档（短 30 / 中 60 / 长 120 / 双短 ms）；**音频永不是唯一通道**（`art/05 A3 #13`） |
| 静音 / 勿扰 | `setEnabled(false)` 关闭全部触觉；视觉反馈独立充分 → 完全静音可通关（`AV-SIL1`） |
| 低功耗 / AOD | 触觉关闭；仅保留 `CORE_DAMAGE / GAME_OVER / VICTORY` 的**视觉**冗余 |

> ⚠️ 与 `art/04 §4.2` 的差异（已登记 A-05 / E-05）：19 个 one-shot **合成波形本身未实现**，仅实现其事件编排、视觉与触觉冗余。这是「查不到 API 就如实写明 + 降级」的直接结果，需 team-lead / 用户决定是否在 P1 补齐。

---

## 6. 官方 API 核对结论表（**逐项：API 名 / 来源 / 可用性 / 需真机验证标记**）

> 查证方式：`WebSearch` + `WebFetch` 华为开发者联盟官方文档 / API 参考 / 官方论坛 / 官方教程，查证日期 2026-11-08。
> 可用性标记：✅ **已确认**（有官方 API 参考页 / 指南原文佐证）｜⚠️ **部分确认**（仅社区 / 技术文章，或正文被裁剪）｜❌ **未找到 / 不可用**（按任务书要求给降级方案，不臆造）。

### 6.1 版本与工程配置

| # | API / 字段 | 来源 | 可用性 | 需真机 / IDE 验证 | 本工程用法 |
| --- | --- | --- | --- | --- | --- |
| A-01 | HarmonyOS 6 = **API 20**，SDK `6.0.0(20)` | `developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-600` | ✅ | IDE 版本菜单复核 | 文档标注 |
| A-02 | **DevEco Studio 6.0.0.858**（Command Line 6.0.0.858 / hvigorw 6.0.6 / ohpm 5.3.2） | `deveco-studio-new-features-600` | ✅ | — | README 环境要求 |
| A-03 | `compileSdkVersion: "6.0.0(20)"`、`targetSdkVersion: "6.0.0(20)"`、`modelVersion: "6.0.0"`、`compatibleSdkVersion` | 同 A-01 / A-02 | ✅ | IDE 生成模板复核 | `build-profile.json5` |
| A-04 | `AppScope/app.json5` 根对象 `app`：`bundleName / vendor / versionCode / versionName / icon / label / minAPIVersion / targetAPIVersion / apiReleaseType / debug` | `harmonyos-guides/application-package-structure` + 官方字段提炼（WebFetch 正文被站点裁剪为「文档中心」，字段按官方通用模板交叉核对） | ⚠️ | **需以 DevEco Studio 6.0 新建工程生成模板逐字复核** | 已按标准字段写入 |
| A-05 | `entry/src/main/module.json5` 根对象 `module`：`name / type:"entry" / mainElement / deviceTypes / deliveryWithInstall / installationFree / pages / abilities[] / requestPermissions[]` | 同上 | ⚠️ | 同上 | 已按标准字段写入 |
| A-06 | `abilities[].{name, srcEntry, exported, skills[{actions,entities}], startWindowBackground, startWindowIcon}`；`skills` 用 `action.system.home` / `ohos.want.action.home` | 同上 + 官方分层图标指南 | ✅/⚠️ | IDE 复核 | 已写入；`startWindowIcon` 因零图片红线**不引用** |
| A-07 | `requestPermissions[].{name, reason, usedScene:{abilities,when}}` | 官方字段提炼 | ✅ | — | 振动权限 |
| A-08 | `deviceTypes: ["wearable"]` | 官方包结构文档 + 穿戴开发入门 | ✅ | 真机分发验证 | 已写入 |
| A-09 | `main_pages.json`：`{ "src": ["pages/Index"] }`（不带 `.ets`） | 官方字段提炼 + 官方 Hello HarmonyOS 教程 | ✅ | IDE 复核 | 已写入 |
| A-10 | `hvigorfile.ts`：根 `import { appTasks } from '@ohos/hvigor-ohos-plugin'` → `export default { system: appTasks, plugins: [] }`；模块级 `hapTasks` | 官方字段提炼 | ✅ | IDE 复核 | 已写入 |
| A-11 | `build-profile.json5`：`app.signingConfigs[] / app.products[] / app.buildModeSet[] / modules[]`；模块级 `apiType:"stageMode" / buildOption / targets` | 官方字段提炼 | ⚠️ | IDE 复核（**签名材料留空，需用户自行配置**） | 已写入（无签名材料） |
| A-12 | `oh-package.json5`：`name / version / description / main / author / license / dependencies / devDependencies` | 官方字段提炼 | ✅ | — | 已写入，依赖为空 |
| A-13 | 分层图标：`app_layered_image.json` 的 `{"layered-image":{"background":"$media:background","foreground":"$media:foreground"}}`；**前景层必须是 PNG** | `device.harmonyos.com/.../harmonyos-guides/layered-image`；`ide-apply-generated-icon` | ✅ | — | **PH6 第三批已闭环（A-07）**：落盘 `app_icon.png` 占位系统启动图标（OS chrome，非游戏素材，可同名替换）；游戏内素材仍零位图、100% Canvas 自绘；DevEco 资源编译器接受度 DEFER（B-1） |

### 6.2 Canvas / 离屏 / 帧调度

| # | API | 来源 | 可用性 | 需真机验证 | 本工程用法 |
| --- | --- | --- | --- | --- | --- |
| B-01 | `new RenderingContextSettings(true)`（抗锯齿） | `harmonyos-guides/arkts-drawing-customization-on-canvas`；`ts-canvasrenderingcontext2d-V14` | ✅ | — | `Index.ets` |
| B-02 | `new CanvasRenderingContext2D(settings)`；`Canvas(ctx).width('100%').height('100%').onReady(() => draw())` | 同上；官方涂鸦板教程 | ✅ | 必须 `onReady` 后绘制 | `Index.ets` |
| B-03 | Canvas / OffscreenCanvas 接口参数**默认单位 vp** | 官方 Canvas 指南中文版原句「单位均为 vp」 | ✅ | — | ADR-002 统一 vp 空间 |
| B-04 | `new CanvasRenderingContext2D(settings, LengthMetricsUnit.PX)` 切换 px 模式（API 10+） | `ts-canvasrenderingcontext2d-V14` | ✅ | — | **不用**（ADR-002 否决） |
| B-05 | 绘制原语 `beginPath / moveTo / lineTo / arc / bezierCurveTo / quadraticCurveTo / closePath / fill / stroke / fillRect / clearRect / fillText / save / restore / translate / scale / rotate / setLineDash / clip` | 官方 Canvas 指南 + 官方涂鸦板 / K 线图教程 | ✅ | 个别方法（如 `ellipse`）不依赖，用 `arc+scale` 替代 | `CanvasDraw` 适配器 |
| B-06 | `new OffscreenCanvas(w,h)`、`getContext("2d", settings): OffscreenCanvasRenderingContext2D`、`transferToImageBitmap(): ImageBitmap` | `harmonyos-guides/arkts-drawing-customization-on-canvas`；`ts-components-offscreencanvas` | ✅ | — | 静态层缓存 |
| B-07 | `OffscreenCanvas.transferToImageBitmap` 支持 **Wearable 18+** | `device.harmonyos.com/.../ts-components-offscreencanvas`（设备支持列 `Wearable18+`） | ✅ | 真机确认离屏缓存行为 | 静态层缓存 |
| B-08 | `ctx.transferFromImageBitmap(bitmap)` / `ctx.drawImage(bitmap,0,0)` | 官方 Canvas 指南；`dev.to` ImageBitmap 实践 | ✅ | 真机确认叠加语义 | 三级降级 blit |
| B-09 | `.onAreaChange((oldValue: Area, newValue: Area) => ...)` 拿组件实际尺寸（vp） | 官方涂鸦板教程；ArkUI 渲染管线文章 | ✅ | — | `Index.ets` 取 W/H |
| B-10 | `.onTouch((event: TouchEvent) => ...)`；`event.type` ∈ `TouchType.Down/Up/Move/Cancel`；`event.touches[].x/y`（vp，相对组件）；`event.touches[].id` | `ts-universal-events-touch`；官方涂鸦板教程 | ✅ | 真机手感 / ≤100 ms | `input.ts` 单指优先 |
| B-11 | **`requestAnimationFrame` 不存在** | 官方 animator 指南 + 社区问答 | ✅（确认不存在） | — | ADR-003 改用 `FrameScheduler` |
| B-12 | `import { displaySync } from '@kit.ArkGraphics2D'`；`displaySync.create()`、`setExpectedFrameRateRange({expected,min,max})`、`on('frame', (info: IntervalInfo) => ...)`、`start()`、`stop()`、`off('frame')` | `js-apis-graphics-displaysync(-V13)`；官方「高负载场景分帧渲染」最佳实践 | ✅ | **需真机验证**：手表端可达帧率 / 后台行为 / 与 Canvas 重绘耦合；`start()` 需正确 UIContext（`runScopedTask`） | **不设为默认**；`gameLoop.ts` 注释标出一行切换点 |
| B-13 | `getUIContext().createAnimator(options)` → `AnimatorResult.onFrame / play / pause / cancel`（`@kit.ArkUI`） | `harmonyos-guides/arkts-animator` | ✅ | — | 备选，未用 |
| B-14 | `FrameCallback` + `UIContext.postFrameCallback` | 仅技术文章（鸿蒙渲染管线实践） | ⚠️ | **需 SDK 复核** | 未用 |
| B-15 | `setTimeout / clearTimeout`（纯 ArkTS） | 语言能力 | ✅ | — | **默认 `FrameScheduler`**（零平台风险） |
| B-16 | 页面隐藏 / 销毁 / 后台必须 `stop()` 帧回调 | 官方分帧渲染最佳实践 + ArkUI 重绘机制文章 | ✅ | 真机功耗 | `lifecycle.ts` → `stop()` |

### 6.3 尺寸 / 密度 / 圆屏适配

| # | API | 来源 | 可用性 | 需真机验证 | 本工程用法 |
| --- | --- | --- | --- | --- | --- |
| C-01 | `window.getLastWindow(context)` → `getWindowProperties().windowRect`（**px**）/ `drawableRect` / `globalDisplayRect` | `faqs-arkui-190`；`faqs-arkui-822`；`window-layout` | ✅ | — | `geometry.configure` |
| C-02 | `win.on('windowSizeChange', (size: window.Size) => ...)`（px）；`on('windowRectChange')`；`on('rectChangeInGlobalDisplay')` | `window-layout`；窗口尺寸实战 | ✅ | 真机旋转 / 尺寸变化 | 尺寸变化重算 |
| C-03 | `win.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM)` → `topRect / bottomRect` | `faqs-arkui-822` | ✅ | 真机避让区 | 圆屏遮罩参考 |
| C-04 | `getUIContext().px2vp(px)` / `vp2px(vp)` | `faqs-arkui-822` | ✅ | — | 尺寸归一 |
| C-05 | `display.getDefaultDisplaySync().densityPixels` | 窗口尺寸实战；单位换算文章 | ✅ | **真机 density 值未知（M-04 / D-03）** | `densityPxPerVp` 入口参数 |
| C-06 | `@Env` / `SystemProperties.WINDOW_SIZE`（vp）/ `WINDOW_SIZE_PX` | `window-layout` | ✅ | — | 备选，未用 |
| C-07 | **窗口尺寸应在 `onPageShow` 取，而非 `aboutToAppear`** | `faqs-arkui-190` 官方原句 | ✅ | — | `Index.onPageShow` |
| C-08 | 圆形遮罩形状 / 表冠 / 传感器几何查询 | **未找到公开 API** | ❌ | **需真机白底全圆图（SM-10 / SM-K4）** | 降级：`k_s` 可配置 + 设备遮罩表覆写 + `getWindowAvoidArea` |
| C-09 | 表冠 / 旋转输入事件 | **未找到可移植公开 API** | ❌ | **需真机（C16）** | 降级：长按芯灯暂停（P1 表冠） |
| C-10 | 非 1:1 画布 / `R = min(W,H)/2` | 项目自定义（GDD S0） | — | 真机 | 多出区域填 `--bg-void`，不拉伸 |

### 6.4 振动 / 音频 / 电量 / 省电 / AOD / 防烧屏

| # | API | 来源 | 可用性 | 需真机验证 | 本工程用法 |
| --- | --- | --- | --- | --- | --- |
| D-01 | `import { vibrator } from '@kit.SensorServiceKit'`（旧 `@ohos.vibrator`）；`vibrator.startVibration({type:'time', duration}, {id:0, usage:'unknown'}): Promise<void>`；`stopVibration(mode)` | `device.harmonyos.com/.../harmonyos-guides/vibrator-guidelines`；官方论坛 API12+ 回复；振动开发实战 | ✅ | **权限真机生效 / 马达存在性** | `haptics.ts` |
| D-02 | 权限 **`ohos.permission.VIBRATE`**（normal / `system_grant`，声明即授予，未声明抛 `BusinessError 201`） | 官方论坛回复；振动开发实战 | ✅ | 真机权限生效 | `module.json5` |
| D-03 | `import { batteryInfo } from '@kit.BasicServicesKit'`；`batteryInfo.batterySOC`（同步，0–100，**Wearable 18+**） | `js-apis-battery-info-V5` | ✅ | 真机读数 / 模拟器可能不真实 | 省电档自动触发 |
| D-04 | `powerMode.isPowerSaveMode()`（`@ohos.powerMode`） | 仅技术文章（省电开发实战） | ⚠️ | **需 SDK / 真机复核 API 名与可用性** | 薄封装 + 默认关闭 + 注释标注 |
| D-05 | `AudioRenderer` / `@ohos.multimedia.audio` 合成 PCM 播放 | `art/04 §4.4` 明确要求 engineering-lead 实测确认；**本次未核实签名** | ❌ | **需 SDK / 真机（E-05）** | **不接入**；`IAudioSynth` 空实现，零音频文件 |
| D-06 | **AOD / 常亮 1-bit 显示**三方应用绘制 API | **未找到公开三方 API** | ❌ | **需系统级 / 真机（E-06）** | 应用内 AOD 档近似（5 fps / 1-bit / 只画 3 项），不声称接入系统 |
| D-07 | 系统级 pixel-shift / 防烧屏 API | **未找到公开三方 API**（`art/04 §5.4` 列为待核） | ❌ | **需系统级 / 真机** | 应用层 ±2 vp 微移 + 相位轮转 + 描边优先 |
| D-08 | 环境光 / 亮度传感器（省电档「环境光暗」触发） | 未核实 | ⚠️ | 需 SDK 复核 | 不接入，靠电量 / 静止触发 |
| D-09 | `UIAbility` 生命周期 `onCreate / onWindowStageCreate / onForeground / onBackground / onDestroy`；`windowStage.loadContent('pages/Index', callback)` | 官方 Hello HarmonyOS 教程 + Stage 模型文档 | ✅ | IDE 复核 | `EntryAbility.ets` |
| D-10 | `@Entry @Component struct` 的 `onPageShow() / onPageHide() / aboutToAppear() / aboutToDisappear()` | `faqs-arkui-190`；ArkUI 生命周期（官方涂鸦板 / animator 指南） | ✅ | — | `Index.ets` |
| D-11 | `AppStorage` / `@StorageLink` + `@Watch` / `emitter` 做前后台信号 | 未逐项核实签名 | ⚠️ | 需 SDK 复核 | **不依赖**；用纯 ArkTS `lifecycle.ts` 单例桥 |

### 6.5 查证结论汇总

| 可用性 | 数量 | 说明 |
| --- | --- | --- |
| ✅ 已确认（有官方 API 参考 / 指南佐证） | **31** | 版本、工程结构大部、Canvas、OffscreenCanvas、onTouch、window、vibrator、batteryInfo、displaySync、UIAbility/页面生命周期 |
| ⚠️ 部分确认（模板 / 社区 / 正文被裁剪） | **8** | app.json5 / module.json5 逐字模板、build-profile 签名、`FrameCallback`、`powerMode`、亮度、`AppStorage/@Watch/emitter` |
| ❌ 未找到 / 不可用（已给降级） | **6** | AOD 三方绘制 API、系统防烧屏 API、圆形遮罩几何查询、表冠旋转事件、`AudioRenderer` 签名、分层图标 PNG 与零图片红线冲突 |

> **知识缺口（回问主理人）**：① `powerMode` / 亮度传感器 / `AppStorage+@Watch+emitter` 的确切签名需 DevEco Studio 6.0 SDK 内查；② AOD / 系统防烧屏是否有 Wearable 专属系统能力需真机 / 厂商文档；③ `density` 真值决定 `44 vp` 是否达标（M-04）。以上均**不臆造**，已用最小封装隔离或降级。

---

## 7. 待用户 / team-lead 在真机阶段决策与验证的清单

| # | 事项 | 关联 | 本环境状态 |
| --- | --- | --- | --- |
| V-01 | DevEco Studio 6.0.0.858 编译 HAP、生成工程模板逐字复核配置字段 | A-04/A-05/A-11 | ✗ 不可验 |
| V-02 | 应用启动图标（分层图标 PNG）与「零图片文件」红线的取舍 | A-07 / A-13 | 待裁决 |
| V-03 | `Rs=0.86R` 真机白底全圆遮罩图、表冠 / 传感器死角角度、`k_s` 最终值 | C-08 / `SM-10/K4` | ✗ 不可验 |
| V-04 | `density` 实测 → `44 vp` 触控目标是否达标、是否触发降级 | C-05 / `SM-TT4` | ✗ 不可验 |
| V-05 | 振动权限真机生效、马达档位手感 | D-01/D-02 | ✗ 不可验 |
| V-06 | `powerMode` / 亮度传感器 / `AppStorage+@Watch` 签名复核 | D-04/D-11 | ✗ 不可验 |
| V-07 | `AudioRenderer` 签名核实 → 是否 P1 补齐 19 个合成音效 | D-05 / A-05 | 待裁决 |
| V-08 | AOD / 系统防烧屏能力核实 → 是否接入系统级能力 | D-06/D-07 | 待裁决 |
| V-09 | `displaySync` 手表端可达帧率 → 是否把默认 `FrameScheduler` 切换为 VSync 对齐 | B-12 | ✗ 不可验 |
| V-10 | 帧率 / draw / 路径点 / 电流 / 温升 / 发光面积 ≤8% / 深色 ≥88% / 三档切换 / 连续 3 局内存 | `PP` 系列 / §1 | ✗ 不可验 |
| V-11 | 灰度 + 三型色觉模拟辨认、静音通关、30 cm 3 秒辨认 5 核形 | `AV` / `CP` 系列 | ✗ 不可验 |
| V-12 | 平衡数值 playtest 回填（M-01 / E-01…E-05 / U-01 / U-02） | `TS-12` | ✗ 不可验 |
| V-13 | **弧道相位 `LANE_PHASE_DEG`**：默认 30° 与 GDD 一致；真机确认握持死角（3 点 / 9 点 `u>0.80` 外沿带）后是否调整相位 —— 变更会牵动 12 格坐标、5 波 spawn 表与全部编排，**须 G1 裁决** | GAP-12 / R-01 | ✗ 不可验 |
| V-14 | 25–35 cm 视距 3 秒辨认 5 种核形 / 8 状态（已转 quality-lead，本工程只标注依赖真机） | `art/05 A4` / `AX` | ✗ 不可验（QA 承接） |

### 7.1 设计侧 M 系列风险 → API 核对 / 验证映射（team-lead PH3-A 补充指令）

| 风险 ID | 事项 | 本工程落点 | 核对结论 | 真机 / SDK 状态 |
| --- | --- | --- | --- | --- |
| **M-02** | `k_s` 可配置 + 设备遮罩表覆写（可上调 0.90R、**不得下调**） | `geometry.SAFE_CIRCLE_K_KEY` / `configure(W,H,density,ksAtBoot)` / `setKs()` 校验 `[0.86,0.90]`，BOOT 时生效一次、运行期不变；`k_s<0.86` 拒绝并生成 `getKsRejectReport()` 上报文本 | §6 C-08 ✅ 部分可用（无「返回圆形遮罩几何」公开 API，用 `getWindowAvoidArea` + 遮罩表覆写） | ✗ 白底全圆图实测 V-03 |
| **M-03** | 30 FPS 与「静止降 1 FPS / 停渲染」的平台生命周期钩子（失焦/灭屏自动暂停且**无离线光露**） | `FrameScheduler` + `LifecycleBus`（纯 ArkTS 单例，不依赖未核实的 `@Watch`/`emitter`）；`EntryAbility.onBackground/onForeground` 与 `Index.onPageHide/onPageShow` → `GameLoop.freeze()` 停帧 + tick 冻结；`Δt` 不推进 ⇒ `L` 不变 | §6 D-09/D-10 ✅ 已确认；D-11 ⚠️ 备选信号桥未用 | ✗ 真机功耗 / 帧率 V-10；**无离线光露**由 AC-04 静态可验 |
| **M-04** | 设备 `density` 与 vp↔px 换算、`44 vp` 实机达标性 | `Index.readDeviceParams()` 读 `display.getDefaultDisplaySync().densityPixels` 注入；`geometry.evaluateTouchTargets()` 用契约 `d_vp = d_px/density`（本工程坐标即 vp，`d_vp=0.20·R_vp` 恒等）；不达标走 §10.4 逐级降级 + 上报，**绝不静默缩小** | §6 C-04/C-05 ✅ 已确认 | ✗ `density` 真值 / `d_vp≥44` V-04 |
| **C-04** | bundleName 前缀按 HarmonyOS 规范、主名《夜圃》/ `yepu` 一致 | `com.yepu.nightgarden`（反域名，含工程标识 `yepu`）；`app_name = 夜圃`，Ability 标签 = 夜圃；工程名 / oh-package name = `yepu` | §6 A-04 ✅ 字段确认（逐字模板需 IDE 复核 V-01） | ✗ 打包 / 上架命名校验 |

### 7.2 art v0.2 回传 6 项「需真机验证」逐项登记（team-lead 绘制实现依据 ⑤）

| # | 事项 | 本工程对应实现 / 约束 | 状态 |
| --- | --- | --- | --- |
| ① | **ArkUI Canvas 坐标 / DPI 换算**：`density`、vp↔px、`d_vp ≥ 44` 校验、设备遮罩表与 `k_s` 覆写 | 统一 vp 坐标空间（ADR-002）；`getDefaultDisplaySync().densityPixels`；`evaluateTouchTargets()` / `SAFE_CIRCLE_K_KEY` / `setKs()` | ✗ 真机 V-03/V-04 |
| ② | **30 fps / 发光 ≤8% A / 深色 ≥88% A 真机功耗实测，OffscreenCanvas 静态层缓存策略** | `FrameScheduler` 30/20/5 fps；`FrameBudget`；`Renderer.rebuildStatic()` 版本号缓存 + 三级降级 blit（`transferFromImageBitmap` → `drawImage` → 直接重绘） | ✗ Profiler + 功耗计 V-10 |
| ③ | **HarmonyOS 6 音频（`@ohos.multimedia.audio` / `AudioRenderer`）、振动服务、系统级防烧屏 pixel shift 是否存在** | 音频未接入（`IAudioSynth` 空实现，签名未核实不臆造）；振动 `@kit.SensorServiceKit` + `ohos.permission.VIBRATE`；防烧屏为**应用层** ±2 vp 微移。**若系统已提供 pixel shift，应关闭本工程应用层微移，避免重复实现** | ✗ SDK / 系统能力核实 V-05/V-07/V-08 |
| ④ | **12 环格扇区 + 环带双重命中判定**、`u>0.90` 边缘抑触、扇区边界归顺时针下一弧道 | `geometry.hitTest()` 按 ux §10.7(b) 完整伪码；`lane = floor(θ/60) mod 6`；`ring = u≥0.67?OUTER:INNER`；育苗环圆形热区；零 AABB | ✗ 真机触控 V-04 / QA SM 系列 |
| ⑤ | **出生点逐帧 `u·R + ρ ≤ Rs` 外接圆判定**，涟漪 `ρ=0 → 1.10q` 插值不得越界 | `render.drawEroders()`：`avail = Rs − r`，`ρ = min(1.10q, avail)`，`shrink = ρ/ρFull`；`avail≤0 或 u>0.80` 只画 `ρ=0` 细线涟漪；每帧 `withinSafeCircle()` 校验、越界不绘制 | ✗ 真机截帧 V-10 / QA SM-SP1 |
| ⑥ | **25–35 cm 视距 3 秒辨认**（已转 QA） | `shapes.ts` 造型 + 4 组状态图例（ux §9.3(d)）；README 标注依赖真机 | ✗ QA 承接 V-14 |

> 补充：`art/04 v0.2 N-03` 口径分层 —— `N_all ≤ 54` 为**实体池上限**（含静态守卫、玩法层），
> `≤20` 为**逐帧带动画 / 发光对象数**（渲染预算层）；三区面积比 核心 **10.60%** /
> 育苗环 **20.55%** / 战场 **68.85%**（合计 100% A，G1 补充裁决② 双指标计量）。

---

### 6.6 art v0.2 终版回归核对（PH3-A 收尾补记）

> 本工程初版依据 `art/01–05` v0.1 编写；收尾时检测到 art 包已升级至 **v0.2（G1 裁决落地）终版**，逐项回归核对如下：

| 项 | v0.2 结论 | 本工程处理 | 一致性 |
| --- | --- | --- | --- |
| 帧预算 §5.1 全部数值 | **G1 明令保持不变** | 20 项预算落点、30/20/5 fps、220 draw / 1200 路径点 / 20 动态 / 40 粒子 / 8% 发光 / 88% 深色全部不变 | ✅ |
| 配色令牌 §3.1（18 个 HEX） | 主色值不变 | `palette.ts` 逐项照抄 | ✅ |
| 造型映射 12 行 `Uxx` 表（M-07） | `G03→drawD4` / `G04→drawD3` 交叉；`E5→U12`；禁止按数字后缀推导 | `units.ts` 显式映射表 + `shapes.ts` 冻结 `draw*` 例程名 | ✅ |
| `D4` 圆角盾形核 + `TX-RING`；`TX-MESH` 退役 | A3 裁决 | `drawNucleus('shield')` 全曲线圆角盾 + 同心生长纹 | ✅ |
| `D1` 取消上浮产出物（A4） | 光露原位数值增长 | `drawD1` 无下落物，仅盏心核涨落 + HUD 数值跳动 | ✅ |
| `E4` 3 子圆 / 组 | 对齐 GDD 3 只 | `drawE4` 3 子圆、HIT 递减 3→2→1；spawn `count=3` 三体分别结算 | ✅ |
| 符号消歧 `q = 0.078·Rs ≈ 0.0671R`，`u` 专属极径 | 禁止混用 | `UNIT_RHO_RATIO` / `getUnitRho()` 数值与 `q` 等价 | ✅ |
| G1 补充裁决① 按钮恒 `0.10R` | `0.12R/0.095R` 作废 | 默认 `GDD_FIXED`；`BRIEF_DYNAMIC` 标为作废口径 | ✅ |
| G1 补充裁决② 不设留白扇区、双指标计量 | 6 弧道铺满 360°、呼吸带纯底色零装饰 | `render.ts` 改完整 60° 扇区、去除 0.98R 装饰弧；近黑改双指标表述 | ✅ |
| G1 补充裁决③ A3 深色口径闭环 | 不改、无需用户拍板 | 预算表保持不变 | ✅ |
| `N-03`：`≤20` 渲染预算 vs `N_all≤54` 玩法上限 | 分层不矛盾 | P-05 补口径说明 | ✅ |

**结论**：v0.2 终版未改变任何硬预算与主色值；本工程仅需 3 处对齐（按钮半径口径标注、留白/暗扇区绘制、符号注释），均已修正。**无新增待裁决项。**

### 变更记录
| 版本 | 阶段 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1 | PH3-A | 首版：20 项预算代码落点 + 分层渲染 + 三档降级 + 烧屏防护 + 45 项 API 核对结论表 + 12 项真机待验证清单 | 程基岩（engineering-lead） |
| v0.2 | PH3-A 收尾 | art v0.2 终版回归核对：按钮 `0.10R` 结案、留白双指标、完整 60° 扇区、符号 `q` 对齐、`N-03` 口径；硬预算与主色值确认不变 | 程基岩（engineering-lead） |
| v0.3 | PH3-A 终版 | 新增 §7.1 M 系列风险→API 核对映射（M-02/03/04 + C-04）、§7.2 art v0.2 六项需真机验证逐项登记、V-13/V-14、N-03 与三区面积比、LANE_PHASE_DEG | 程基岩（engineering-lead） |
