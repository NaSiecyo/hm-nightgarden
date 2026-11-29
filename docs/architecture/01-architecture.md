# 《夜圃》主架构文档（Architecture）

| 项 | 值 |
| --- | --- |
| 文档编号 | 01-architecture ｜ 阶段 PH3-A |
| 负责人 | 程基岩（engineering-lead）｜ 主理人 游承峰（team-lead） |
| 状态 | **待 G1 复核 / 待 DevEco Studio 编译验证** |
| 工程标识 | `yepu` / `YEPU` ｜ bundleName `com.yepu.nightgarden` |
| 目标平台 | HarmonyOS 6 智能手表（Wearable），圆形表盘触控小屏 |
| 技术路线 | **ArkTS + ArkUI 原生，Canvas 运行时程序化自绘，零第三方引擎、零第三方素材** |
| 唯一权威 | `design/gdd/00-system-map.md` §1（术语 / ID / 常量）、§3（依赖排序）；`design/gdd/01-core-loop.md`（状态机 / EC-01…EC-14）；`design/gdd/02-units.md`（单位数值）；`design/gdd/03-economy-waves.md`（5 波编排）；`design/ux/01-round-screen-ux.md`（几何 / 触控） |
| 配套 | `02-adr.md`、`03-performance-power-budget.md`、`app/README.md` |

> **诚实声明（前置）**：本环境**没有 DevEco Studio、没有 HarmonyOS SDK、没有手表真机**。本架构文档与 `app/` 源码原型均**未经 HAP 编译验证、未经真机运行验证**。凡涉及平台 API 行为、功耗、圆屏遮罩、振动 / 音频权限的结论，均按「已查证官方文档 / 需真机验证」两级标注，见 §0 与 `03-performance-power-budget.md` 的 API 核对结论表。不得把「静态自检通过」表述为「编译通过」。

---

## 0. 官方 API 查证结论（动手写代码前完成）

> 查证方式：`WebSearch` / `WebFetch` 华为开发者联盟官方文档 + 官方 API 参考 + 官方论坛 / 官方教程。查证时间：2026-11-08。
> 逐项「API 名 / 来源 / 可用性 / 是否需真机验证」的完整表格见 `03-performance-power-budget.md` §6。本节只给架构决策所需的结论。

### 0.1 版本与工程结构（已确认）

| # | 事实 | 结论 | 来源 |
| --- | --- | --- | --- |
| V1 | HarmonyOS 6 = **API 20**，SDK 版本串 `6.0.0(20)`；配套 **DevEco Studio 6.0.0.858**（Command Line 6.0.0.858 / hvigorw 6.0.6 / ohpm 5.3.2） | ✅ 确认 | `developer.huawei.com/consumer/cn/doc/doccenter-release-notes/overview-600`；`deveco-studio-new-features-600` |
| V2 | `build-profile.json5` 推荐：`compileSdkVersion: "6.0.0(20)"`、`targetSdkVersion: "6.0.0(20)"`、`modelVersion: "6.0.0"`；`compatibleSdkVersion` 建议保持工程升级前值（新工程取 `5.0.5(17)` 或 `6.0.0(20)`） | ✅ 确认 | 同上 |
| V3 | **Stage 模型**工程结构：`AppScope/app.json5`（根对象 `app`）、`entry/src/main/module.json5`（根对象 `module`）、项目级 / 模块级 `build-profile.json5`、`hvigorfile.ts`、`oh-package.json5`、`entry/src/main/resources/base/profile/main_pages.json`（字段 `src: string[]`，路径不带 `.ets`） | ✅ 确认 | `harmonyos-guides/application-package-structure`；`application-package-structure-stage-V14`；官方包结构字段提炼 |
| V4 | 穿戴设备声明：`module.deviceTypes: ["wearable"]` | ✅ 确认 | 官方包结构文档 + 穿戴开发入门 |
| V5 | `module.json5` 关键字段：`name` / `type: "entry"` / `mainElement: "EntryAbility"` / `deviceTypes` / `pages: "$profile:main_pages"` / `abilities[].{name, srcEntry, skills, startWindowBackground}` / `requestPermissions[]` | ✅ 确认（字段清单按官方通用模板整理；**逐字模板以 DevEco Studio 6.0 新建工程生成结果为准**） | 同上 |
| V6 | `hvigorfile.ts`：项目根 `import { appTasks } from '@ohos/hvigor-ohos-plugin'`；模块级 `hapTasks` | ✅ 确认 | 官方包结构字段提炼 |

> ⚠️ 诚实标注：`WebFetch` 抓取官方「应用程序包结构」正文时被站点裁剪为「文档中心」四字，未能逐字比对；上表 V3/V5/V6 的字段清单来自官方 API 参考与 Stage 模型通用模板的交叉核对，**不是**对该页面正文的逐字引用。已在 `app/README.md` 列为「导入 IDE 后需以模板复核项」。

### 0.2 Canvas / 帧调度 / 尺寸 / 触觉（已确认）

| # | 事实 | 结论 | 来源 |
| --- | --- | --- | --- |
| C1 | `RenderingContextSettings(true)` → `new CanvasRenderingContext2D(settings)` → `Canvas(ctx).onReady(() => draw())`；**必须**在 `onReady` 之后首次绘制，`aboutToAppear` 时上下文未就绪 | ✅ 确认 | `harmonyos-guides/arkts-drawing-customization-on-canvas`；`ts-canvasrenderingcontext2d-V14`；官方涂鸦板教程 |
| C2 | Canvas 绘制坐标**默认单位 vp**；`Canvas`、`OffscreenCanvas`、`CanvasRenderingContext2D`、`OffscreenCanvasRenderingContext2D` 的接口参数无特别说明时单位均为 vp | ✅ 确认 | 官方 Canvas 指南（中文版「单位均为 vp」原句） |
| C3 | `new CanvasRenderingContext2D(settings, LengthMetricsUnit.PX)` 可切换为 px 单位模式（API 10+） | ✅ 确认，但**本工程不用**（见 ADR-002：统一 vp 空间） | `ts-canvasrenderingcontext2d-V14` |
| C4 | 离屏缓存：`new OffscreenCanvas(w, h)` → `getContext("2d", settings)` → `transferToImageBitmap(): ImageBitmap` → 主上下文 `transferFromImageBitmap(bitmap)`；也有 `drawImage(bitmap, 0, 0)` 形式 | ✅ 确认；**`Wearable 18+` 起支持**（API 20 覆盖） | 官方 Canvas 指南；`ts-components-offscreencanvas`（device.harmonyos.com）；`dev.to` ImageBitmap 实践 |
| C5 | ArkTS **没有** `requestAnimationFrame`。可选帧调度按优先级：`displaySync`（`import { displaySync } from '@kit.ArkGraphics2D'`，`create()` / `setExpectedFrameRateRange({expected,min,max})` / `on('frame', cb)` / `start()` / `stop()` / `off('frame')`，回调 `IntervalInfo.{timestamp, targetTimestamp}` 纳秒）→ `@ohos.animator`（`getUIContext().createAnimator(options)`，`onFrame`）→ `FrameCallback` + `UIContext.postFrameCallback` → `setTimeout/setInterval` 兜底 | ✅ displaySync / animator 官方确认；`FrameCallback` 仅见技术文章（**标注需 SDK 复核**）；`setTimeout` 兜底为纯 ArkTS 能力 | `js-apis-graphics-displaysync`；`arkts-animator`；官方「高负载场景分帧渲染」最佳实践 |
| C6 | 帧调度**必须**在页面隐藏 / 组件销毁 / 后台时 `stop()`，否则空转耗电 | ✅ 确认 | 同上 + ArkUI Canvas 重绘机制最佳实践 |
| C7 | 窗口尺寸：`window.getLastWindow(context)` → `getWindowProperties().windowRect`（**px**）/ `drawableRect` / `globalDisplayRect`；`on('windowSizeChange')` / `on('windowRectChange')`；`getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM)` | ✅ 确认 | `faqs-arkui-190`；`faqs-arkui-822`；`window-layout` |
| C8 | 单位换算：`getUIContext().px2vp()` / `vp2px()`；`display.getDefaultDisplaySync().densityPixels`；`@Env SystemProperties.WINDOW_SIZE`（vp）/ `WINDOW_SIZE_PX` | ✅ 确认 | 同上 |
| C9 | **窗口尺寸应在 `onPageShow` 取，而非 `aboutToAppear`**；组件自身尺寸可用 `.onAreaChange((old, new: Area) => ...)`（vp） | ✅ 确认 | `faqs-arkui-190`；官方涂鸦板教程 |
| C10 | 触摸：`Canvas(...).onTouch((event: TouchEvent) => ...)`；`event.type` ∈ `TouchType.Down/Up/Move/Cancel`；`event.touches[i].x/y` 为**相对组件左上角、单位 vp**；Canvas 内精灵命中判定用 `onTouch`（不要用 Gesture，GestureEvent 只有 offsetX/Y） | ✅ 确认 | `ts-universal-events-touch`；官方涂鸦板教程；鸿蒙游戏输入处理实践 |
| C11 | 振动：`import { vibrator } from '@kit.SensorServiceKit'`（旧路径 `@ohos.vibrator`）、`vibrator.startVibration({ type:'time', duration }, { id:0, usage:'unknown' })`、`stopVibration(...)`；权限 **`ohos.permission.VIBRATE`**（normal 级，`system_grant`，声明即授予，无需动态弹窗）；需 `try/catch BusinessError` 降级 | ✅ 确认 | `vibrator-guidelines`（device.harmonyos.com）；官方论坛 API 12+ 回复；振动开发实战 |
| C12 | 电量：`import { batteryInfo } from '@kit.BasicServicesKit'`，`batteryInfo.batterySOC`（同步，0–100）；**`Wearable 18+`** | ✅ 确认 | `js-apis-battery-info-V5` |
| C13 | 省电模式判定 `@ohos.powerMode` / `isPowerSaveMode()` 仅见技术文章，**未找到官方 API 参考页直接佐证** | ⚠️ 未完全确认 → 用最小封装隔离 + 默认关闭，标注**需真机 / SDK 复核** | 省电开发实战文章 |
| C14 | **AOD / 常亮 1-bit 显示**：未找到三方应用可用的 AOD 绘制 / 系统级 pixel-shift 防烧屏公开 API | ❌ 不可用（按「查不到就如实写明 + 降级」处理）：应用内实现「AOD 档」（5 fps、1-bit 近似、只画芯焰 + 波次 + 倒计时）由手动 / 失焦触发，**不声称接入系统 AOD**；防烧屏用应用层 60–120 s ±2 vp 微移 | 无官方三方 API；`art/04 §4.4 / §5.4` 明确要求核实 |
| C15 | 音频合成播放（`@ohos.multimedia.audio` / `AudioRenderer` 等）：**未核实具体签名，不臆造 API 名** | ❌ 主动不接入：MVP 采用 `art/04 §4.4` 首选路径「**纯振动 + 视觉反馈，静音可完整游玩**」；`haptics.ts` 只保留 `IAudioSynth` 空实现接口与 19 个事件 ID 的占位，零音频文件 | `art/04 §4.4` |
| C16 | 表冠 / 旋转输入：未找到可移植公开旋转事件 API | ⚠️ 需真机验证：MVP 暂停入口用**长按芯灯**（`ux/01 §6.1`），表冠降级为 P1 | — |
| C17 | 圆形遮罩形状 / 厂商安全区：无「返回圆形遮罩几何」的公开 API；只能取系统避让区矩形 | ⚠️ 部分可用：用 `getWindowAvoidArea` + **可配置 `k_s` 设备遮罩表覆写**（`00-system-map.md` M-02），真机白底全圆图复核（`SM-10`） | `window-layout`；QA `03-smoke-checklist.md` SM-K1/K4 |

### 0.3 架构级结论

1. **统一 vp 坐标空间**（ADR-002）：Canvas 尺寸、离屏缓存尺寸、触摸坐标、全部几何量都在 **vp** 中计算。理由：C2 + C10 —— `onAreaChange` 给 vp、`onTouch` 给 vp、Canvas 绘制吃 vp，三者天然一致，**彻底规避 vp/px 换算踩坑**（多篇官方 / 社区文章列为头号事故源）。物理像素只在 C7/C8 的窗口查询与 `densityPixels` 密度诊断中出现，且集中在 `geometry.ts` 一处。
2. **帧调度默认用 `setTimeout` 递归链，不默认用 `displaySync`**（ADR-003）：displaySync API 已确认存在，但手表上 `setExpectedFrameRateRange` 的实际可达帧率、后台行为、与 Canvas 重绘的耦合均**需真机验证**；`setTimeout` 链是纯 ArkTS、零平台风险、可精确停/启/改档、天然事件驱动。代码用 `FrameScheduler` 接口封装，**一行切换**到 displaySync，切换点见 `gameLoop.ts` 注释。
3. **静态层离屏缓存用能力探测 + 三级降级**（C4）：`transferFromImageBitmap` → `drawImage` → 直接重绘，全部包 `try/catch`，任一环节失败都不白屏。
4. **所有不确定平台能力收敛到 3 个薄封装**：`haptics.ts`（振动 / 音频）、`gameLoop.ts`（帧调度）、`geometry.ts`（尺寸 / density / `k_s`）。游戏逻辑层零平台 API 依赖 → 可移植、可静态自检、QA 的 GATE-L1 纯函数单测可直接跑。

---

## 1. 架构总览

### 1.1 分层（自底向上，依赖单向）

```
┌──────────────────────────────────────────────────────────────────────────┐
│ L6 表现 / UI 壳（.ets）                                                   │
│   Index.ets          Canvas 声明 / onReady / onAreaChange / onTouch /      │
│                      onPageShow / onPageHide —— 不持有游戏状态             │
│   EntryAbility.ets   UIAbility 生命周期 → lifecycle.ts 信号桥             │
├──────────────────────────────────────────────────────────────────────────┤
│ L5 门面                                                                   │
│   game.ts (GameController)  组装 / 生命周期编排 / 单次输入→单帧反馈        │
├──────────────────────────────────────────────────────────────────────────┤
│ L4 输入 / 渲染（只读投影）                                                │
│   input.ts   点按命中 / 150ms 输入锁 / 单指优先 / 边缘抑触 / 长按撤销     │
│   render.ts  静态层离屏缓存 + 动态层逐帧 + HUD + 浮层 + 防烧屏微移       │
├──────────────────────────────────────────────────────────────────────────┤
│ L3 编排 / 战斗 / 经济                                                     │
│   gameLoop.ts  唯一 tick 源 + 帧内 9 步 + 降级三档 + 事件驱动停循环       │
│   state.ts     SessionState / Cell[12] / GuardInstance / EroderInstance    │
│   units.ts     守卫 / 蚀体数值表 + 造型映射 + 解锁节奏                    │
│   waves.ts     5 波固定编排 + spawn 限流队列                              │
├──────────────────────────────────────────────────────────────────────────┤
│ L2 几何 / 视觉基元（纯函数，零平台依赖）                                  │
│   geometry.ts  R/O/Rs/u/P(u,θ)/12 格/扇形命中/外接圆越界/密度诊断/k_s 表  │
│   palette.ts   配色令牌 / 线宽 / 发光层级常量                             │
│   shapes.ts    D1–D4 / E1–E4 / 底盘 / 核 / 纹理 / HUD 图标 / 光露菱形     │
│   types.ts     全局接口 / 枚举 / 联合类型（ArkTS 显式类型）                │
├──────────────────────────────────────────────────────────────────────────┤
│ L1 平台适配薄封装（唯一允许出现平台 API 的层）                           │
│   gameLoop.ts(FrameScheduler) / haptics.ts / geometry.ts(尺寸与 density)   │
│   lifecycle.ts  纯 ArkTS 单例信号桥（零平台 API）                         │
└──────────────────────────────────────────────────────────────────────────┘
```

**依赖铁律**：箭头只能向下。L3 不 import L4/L5/L6；`state.ts` 不 import `render.ts`；`units.ts` / `waves.ts` / `palette.ts` / `types.ts` 是纯数据表，不 import 任何运行时模块。L2 全部为**纯函数**（无副作用、无定时器、无全局可变状态），是 QA `GATE-L1` 的可测底座。

### 1.2 模块依赖矩阵（对齐 `00-system-map.md` §3.1 / §3.4）

| 系统 | 本工程落点 | 直接上游 | 直接下游 | 关键约束 |
| --- | --- | --- | --- | --- |
| S0 几何 | `geometry.ts` | — | 全部 | **唯一**知道 `W/H/R/O/k_s/Rs` 的模块；输出 12 格中心、按钮位置、`P(u,θ)`、扇区归属、外接圆判定 |
| S1 核心循环 | `gameLoop.ts` + `state.ts` | S0 | S2/S3/S6/S7/S10 | **唯一 tick 源**，Δt 全帧唯一；帧内 9 步顺序固定 |
| S2 输入 | `input.ts` | S0/S1 | S3/S9 | 两次点按、150 ms 输入锁、`u>0.90` 忽略、单指优先 |
| S3 经济 | `gameLoop.ts`（economy 段） | S1/S2 | S4/S9 | 产光 / 扣费 / 返还 / `L_max` 钳制走同一接口 |
| S4 单位 | `units.ts` | S0/S3 | S5/S6 | 数值表 + 造型 ID 映射，纯数据 |
| S5 战斗 | `gameLoop.ts`（combat 段） | S0/S4 | S6/S7 | 径向推进、PINNED 侵蚀、护甲 / 减速 / 击退 |
| S6 波次 | `waves.ts` | S1/S4/S5 | S7 | 固定 5 波，超限**延迟而非丢弃** |
| S7 胜负 | `gameLoop.ts`（arbitrate 段） | S5/S6 | S8 | **先 WIN 后 LOSE**（EC-12） |
| S8 渲染 | `render.ts` + `shapes.ts` | 全部（只读） | — | **纯只读表现层**，不持有 / 不回写游戏状态 |
| S9 撤销 | `input.ts` + `state.ts` | S2/S3 | S8 | 3 s 窗口、`floor(0.7·cost)`、与部署共用经济接口 |
| S10 功耗 | `lifecycle.ts` + `gameLoop.ts` | 横切 | S1/S8 | 失焦 / 灭屏冻结 tick 与渲染，无离线收益 |
| S11 触觉 / 音频 | `haptics.ts` | S8 事件 | — | 最小封装，可整体禁用；**静音可完整游玩** |

### 1.3 数据流（单帧）

```
[设备窗口尺寸 px] ──C7/C8──► geometry.configure(W,H,density,k_s)
                                    │ 产出 {R,O,Rs,cells[12],btnPos[n],P(u,θ)}
                                    ▼
[触摸 vp] ──onTouch C10──► input.hitTest(x,y) ──► InputCommand
                                    │（输入锁 / 边缘抑触 / 单指优先）
                                    ▼
                    ┌──── gameLoop.tick(Δt) ────┐   ← 唯一时间源（FrameScheduler）
                    │ 1 输入分发                 │
                    │ 2 部署 / 撤销结算          │
                    │ 3 光露产出                 │
                    │ 4 波次导演 (spawn 限流)    │
                    │ 5 守卫行为 (光环→减速→伤害)│
                    │ 6 蚀体推进 / 停驻侵蚀      │
                    │ 7 击退结算 + 返还          │
                    │ 8 胜负仲裁 (WIN→LOSE)      │
                    │ 9 渲染提交（只读快照）     │
                    └────────────┬───────────────┘
                                 ▼
              state.snapshot() ──► render.drawFrame(snapshot)
                                    │ 静态层：OffscreenCanvas 缓存（尺寸/波次/耐久变化时 rebuild）
                                    │ 动态层：守卫 / 蚀体 / 弹光 / 事件层 L3 / 粒子
                                    │ HUD：芯焰 / 光露 / 波次 + 波时细弧 + 防烧屏微移
                                    ▼
                            CanvasRenderingContext2D（vp 空间）
```

**关键**：`render` 只接收 `SessionSnapshot`（不可变值对象），不接收 `SessionState` 本体 → 编译期即可约束「S8 不回写状态」。

### 1.4 架构硬约束逐条落地（GDD `00 §3.4` / `01 §7.3`，team-lead PH3-A 补充指令 ⑤）

| # | GDD 约束 | 本工程落地 | 自检证据 |
| --- | --- | --- | --- |
| 1 | **S0 必须先于一切**：`R/O/Rs` 与 12 格坐标是 S0 输出，任何模块不得自行用基准像素做硬编码运算 | `geometry.ts` 唯一持有 `W/H/R/O/k_s/Rs`；`configure()` 在 BOOT 一次性生成并缓存 `cells[12]`；全仓零 `466/233/200` 字面量 | 全局扫描 0 命中 |
| 2 | **S1 的 tick 是唯一时间源**：产光 / 冷却 / 移速 / 波次 / 撤销窗口 / 输入锁全部由同一 tick 推进，**禁止各模块各自起定时器** | `GameLoop.tick(Δt)` 单参数；`FrameScheduler` 是唯一 `setTimeout` 持有者；`units/waves/state/input/render/haptics` 零定时器 | import / 语法扫描 |
| 3 | **S8 为纯只读表现层**：不持有游戏状态，只订阅只读字段 | `SessionState.snapshot()` 值投影；`render.drawFrame(s: SessionSnapshot)` 只吃投影、不 import `SessionState` | 依赖矩阵 |
| 4 | **S10 是横切关注点**：需平台生命周期钩子（失焦 / 灭屏 / 回前台）接入 S1 与 S8 | `LifecycleBus`（纯 ArkTS 单例）← `EntryAbility.onBackground/onForeground` + `Index.onPageHide/onPageShow` → `GameLoop.freeze()` 停帧 + Δt 冻结（无离线光露） | M-03 映射表 |
| 5 | **S3 与 S9 共享同一笔账**：撤销返还与部署扣费走同一经济接口 | `GameLoop.clampLight()` 单一实现；`placeAt()` / `undoAt()` / 波次奖励 / 击退返还全部经它 | 代码审查 |
| 6 | **`floor` / 浮点取整时机统一**（`01 §7.3` 第 5 条） | `Math.floor(K_UNDO · cost_paid)` 只在 `GameLoop.undoAt()` 一处；`clamp(L,0,L_max)` 只在 `clampLight()`；展示值 `Math.floor(s.L)` 在 render 层（不改逻辑值） | TS-06 复算 17/35/28 |

### 1.5 全局常量与状态机（唯一权威 GDD `00 §1.6` / `01 §2.1` / `02` / `03`）

| 常量 | 值 | 源码落点 |
| --- | --- | --- |
| `N_guard,max` / `N_enemy,max` / `N_fx,max` / `N_all,max` | **12 / 18 / 24 / 54** | `state.ts`（spawn 限流：`N_enemy+n ≤18 ∧ N_all+n ≤54`，超限**延迟不丢弃** EC-09） |
| `L_max` / `HP_core,0` / `L0` / `p_base` / `p_G01` / `L_wave` | **300 / 5 焰 / 75 / 0.5 / 2.0 / 10** | `state.ts` + `units.ts`（逐项照抄 GDD） |
| `k_undo` / `T_undo` / `T_inputlock` / `T_intermission` / `T_session` | **0.7 / 3s / 150ms / 3s / 120–240s（典型 180s）** | `state.ts` / `input.ts` / `waves.ts` |
| `d_min` / `k_s` / `Rs` / `Δr` / `FPS_target` | **44vp / 0.86（0.86–0.90）/ 0.86R / 0.58R / 30** | `palette.ts` / `geometry.ts` |
| 近黑背景 | **≥70% 全屏**（art v0.2 双指标；`L0 ≥88% A` + 呼吸带 26.04% 纯黑） | `render.ts` / §4 烧屏防护 |
| 状态机 | `BOOT → MAIN_MENU → RUNNING(IDLE / SELECTING / PLACING / WAVE_INTERMISSION；WAVE_ACTIVE 并行叠加) ⇄ PAUSED / RESULT(WIN|LOSE)` | `state.ts` 迁移表 `TRANSITIONS[]`；`WAVE_ACTIVE` 用布尔叠加，非法迁移拒绝（TS-07） |

单位 ID / 数值以 `gdd/02-units.md` 为唯一权威：`G01–G04` / `E01–E04` 为 MVP，`G05/G06/E05/E06` 为 P1 不注册。

### 1.6 ux §10.7 工程实现契约落地（team-lead PH3-A 补充指令 ②）

| 契约项 | 实现 |
| --- | --- |
| (a) `P_cell(i,ring)=P(u_ring, θ_i=LANE_PHASE_DEG+60i)`，`u_INNER=0.575` / `u_OUTER=0.765` | `Geometry.rebuildCells()` BOOT 一次性生成 12 格并缓存；与 `ux §4.2` 表复算误差 ≤0.06 px |
| (b) 极坐标扇形命中伪码：`dx=P.x−O.x, dy=O.y−P.y, θ=normalize(deg(atan2(dx,dy)))`；先半径带后扇区；`u>0.90` 忽略；`lane=floor(θ/60) mod 6` 边界归顺时针下一弧道；育苗环圆形热区；每步 44vp 校验 | `Geometry.unpolar()` + `hitTest()` 逐行照抄；`ring = u ≥ 0.67 ? OUTER : INNER`；零 AABB |
| (c) `k_s` 配置键 `screen.safeCircleK`，**BOOT 时生效一次、运行期不变**，允许 `[0.86,0.90]`，`k_s<0.86` **拒绝并上报**（否则改变 `Δr=0.58R` 与全部 `T_cross`） | `SAFE_CIRCLE_K_KEY` / `configure(...,ksAtBoot)` / `setKs()` 校验 + `getKsRejectReport()` 上报文本；`GameController.getDiagnostics()` 暴露 |
| (d) 与 art 包分工：`art/03 §4` 10 条裁切规则为**绘制侧权威**，本节为**命中判定与几何计算侧权威** | `geometry.withinSafeCircle()` 供 render 逐帧调用；`hitTest()` 不做绘制、render 不做命中 |
| §10.3 / §10.4 `44vp` 校验与逐级降级 | `d_vp = d_px/density` 恒等于 `0.20·R_vp`；不达标时 `resolveTouchDegrade()` 按 ①扩带宽 ②减按钮 ③**拒绝擅改 12 格结构** ④上报裁决 逐级返回 `TouchReport`，**绝不静默缩小目标** |

**弧道相位可配置（GAP-12 / R-01）**：`LANE_PHASE_DEG = 30` 为 `geometry.ts` 唯一推导点，下游经 `laneAxisDeg(lane)` 取值，全仓无第二处 `30+60·lane` 字面量。默认 30° 与 GDD 一致；真机确认握持死角后可调，但相位变更会牵动 12 格坐标与 5 波 spawn 表，**须 G1 裁决**。缓解项（不改几何）：`render.drawHud()` 对活跃来袭弧道在核心区外沿画一段**描边细弧**方位指示（非实心发光，遵守发光 ≤8% A 与防烧屏），使 `A1=90°` / `A4=270°` 被物理遮挡时仍可从圆心读出方位。

---

## 2. 分层详述

### 2.1 L2 · 几何（`geometry.ts`）— S0

**唯一权威常量**（GDD `00 §1.5` + `ux/01 §3.4`，不得另立一套）：

| 量 | 值 / 表达式 |
| --- | --- |
| `R` | `min(W,H)/2` |
| `O` | `(W/2, H/2)` |
| `k_s` | `0.86`（默认，**可配置**，设备遮罩表覆写；`SM-K1` 要求可上调至 `0.90`、不得下调） |
| `Rs` | `k_s·R` |
| `P(u,θ)` | `(O_x + u·R·sinθ, O_y − u·R·cosθ)`，θ 自 12 点起顺时针 |
| 核心区 | `u ≤ 0.28` |
| 育苗环 | 中心 `u = 0.38`，按钮半径见 §2.1.2 |
| 战场环带 | `u ∈ [0.48, 0.86]`；INNER `[0.48,0.67]`、OUTER `[0.67,0.86]` |
| 格心 | `u_INNER = 0.575`、`u_OUTER = 0.765` |
| 弧道 | 6 条，`A_i = [i·60°, (i+1)·60°)`，中轴 `θ_i = 30° + 60°·i` |
| 蚀体起点 / 芯灯 | `u = 0.86 → 0.28`，`Δr = 0.58R` |
| 呼吸带 | `0.86–1.00`，仅极淡装饰、可被裁切 |
| 边缘抑触 | `u > 0.90` 直接忽略 |

**符号冲突消解（QA GAP-01，阻断级；art v0.2 已双向闭环）**：GDD 的 `u` 是**无量纲归一化极径 `r/R`**；美术 v0.1 曾把有量纲的「单位局部绘制基准半径 `0.078·Rs`」也写作 `u`，同名不同义，直接按字面实现会算错全部坐标。**art v0.2 已把美术局部基准正式改名 `q`**（`q = 0.078·Rs ≈ 0.0671R`，`u` 专属 GDD 极径，`art/02 §0 / §1.1`、`art/04 §0` 明令禁止混用）。本工程：

- `u` **一律且仅**表示 `r/R`（无量纲）；
- 同一有量纲量在工程侧命名 **`UNIT_RHO_RATIO`**（`palette.ts`）/ `getUnitRho()`（`geometry.ts`），数值与美术 `q` 完全等价，只在 `shapes.ts` 的 `ctx.scale(UNIT_RHO, -UNIT_RHO)` 中出现；
- `geometry.ts` 文件头有醒目契约注释；全仓禁止裸 `u` 表示长度。

**零裁切硬规则（外接圆，禁用 AABB）**：

1. 任意元素 `r_i + ρ_i ≤ Rs`；`ρ` 为外接圆半径；旋转元素用旋转后包围宽高 `ρ = √((w/2)²+(h/2)²)`。
2. 文本水平排布，单行宽 `≤ 2√(Rs² − y²) − 8·s`（`s = R/233`）；超宽缩写 / 图形化，不压缩字号。
3. 蚀体 `u=0.86` 以 **`ρ=0` 细线涟漪淡入**（α 0→1 ≤200 ms），`u ≤ 0.80` 才展开体块 —— **G1 裁决 A2 / EC-15 / UX-E15**（已正式写入 GDD `00 §1.5`、`01 §5 EC-15`、`03 §4.1`、ux §3.3③/§4.1），玩法数值 `Δr / v / T_cross / TTK / u_stop / break_damage` 与全部波次数值**一律不变**。
   `render.drawEroders()` 逐帧实现「涟漪 `ρ: 0 → 1.10q` 插值不得越界」：`avail = Rs − r`、`ρ = min(1.10q, avail)`、`shrink = ρ/ρFull`，每帧过 `withinSafeCircle()`（外接圆，禁 AABB）；`avail ≤ 0`（含 `u=0.86` 出生与 OUTER 停驻）只画 `ρ=0` 涟漪 + 亮蚀缝，越界直接不绘制、不 clamp 贴边。
4. 粒子 / 分裂小滴生成点 `r ≤ 0.90·Rs`；**越界即回收，不 clamp 贴边**。
5. 出血带 `Rs < r ≤ 0.98R` 只允许纯底色 / ≤1 vp 极暗轨道弧。

**扇形命中判定（`hitTest`）实现要点**：

```
输入 (x,y) [vp]
dx = x − O_x ; dy = y − O_y
r  = √(dx²+dy²) ; u = r/R
若 u > 0.90 → EDGE_IGNORED（EC-05 / UX-E01）
θ  = (atan2(dx, −dy) 归一到 [0,360))   // 与 P(u,θ) 严格互逆
lane = floor(θ/60)  // 边界归顺时针下一弧道（UX-E11）
按 u 分带：
  u ≤ 0.28                       → CORE（长按 = 暂停）
  0.28 < u < 0.48（且距按钮中心 ≤ 热区半径） → NURSERY_BTN[j]
  0.48 ≤ u ≤ 0.86                → CELL{lane, ring: u<0.67?INNER:OUTER}
  其余                            → BLANK（取消选中 / 忽略）
```

育苗环按钮热区用**圆形距离**判定（按钮是圆周均布的圆），12 格用**极坐标扇形**（`|θ−θ_i| < 30°` 且 `u` 落在环格带），**全部禁用 AABB**（`art/03 §2 / §4 规则 1`）。

**参数化适配**：`configure(W,H,densityPxPerVp,ks,deviceMask?)` 重算 `R/O/Rs/cells[12]/btnPos[n]`；`k_s` 覆写后**只改几何，波次 / 经济 / 胜负逻辑完全不依赖像素**（`W-E11` / `SM-K2`）。非 1:1 画布 `R = min(W,H)/2`，多出区域填 `--bg-void`，不拉伸不裁切（`SM-R4`）。

**密度诊断（M-04 / SM-TT4，不静默缩小目标）**：`evaluateTouchTargets()` 计算按钮 / 环格热区的 vp 直径，若 `< 44 vp`，按 `ux/01 §10.4` 优先级给出**显式降级建议**并置 `layoutDegraded = true` 供 HUD / QA 读取；**绝不静默缩小触控目标**。`density` 真值未知，本工程把 `densityPxPerVp` 做成入口参数，默认 `1.0`（工作假设），真机注入实测值。

#### 2.1.2 育苗环按钮半径 —— **A-01 已由 G1 补充裁决①结案**

| 来源 | 值 | 状态 |
| --- | --- | --- |
| GDD `00 §1.5` / `02 §2.4 / §9.1`（已回填）/ `ux/01 §4.3` | 半径**恒 `0.10R`**，随解锁数 `n` 变化的只有角间距 `θ_j = j·360°/n` | ✅ **唯一有效口径** |
| `art/01 §9 N-01`、`art/02 §5.3`、`art/03 §3.4 / §4`、`art/04 §2.4`（v0.2 终版） | **G1 补充裁决①：恒 `0.10R`；`0.12R/0.095R` 口径作废**；三区连续性等式 `0.38±0.10 = 0.28/0.48` 证明这是唯一自洽值 | ✅ 结案 |
| PH3-A 任务书早期下发的「已定案几何」 | `0.12R`（4 钮）/ `0.095R`（6 钮） | ❌ **已作废**（被 G1 后续裁决推翻） |
| QA `SM-TT3` / `SM-HT1` | 动态半径判 FAIL；`0.12R` 外沿 `0.50R` 侵入战场内缘 `0.48R` → Blocker B-03 | ✅ 与裁决一致 |

**工程处理**：默认 `GDD_FIXED`（恒 `0.10R`），与 G1 补充裁决①、GDD 回填值、QA 判据三方一致。`BRIEF_DYNAMIC` 作为**已作废口径的兼容开关**保留但标记禁止启用。热区半径与绘制半径分离，上限钳制为 `(0.48R − 0.38R − gap)`，保证与战场热区不重叠。**无需再裁决，仅报备。**

### 2.2 L3 · 状态（`state.ts`）— S1/S7/S9

`SessionState` 持有 GDD `01 §3.2` 的全部运行时字段：顶层 `state`、子态 `sub_state`、`L`、`HP_core`、`wave_index`、`wave_time_left`、`intermission_left`、`session_time`、`spawn_cursor`、`selected_guard`、`cells[12]`、`guards[]`、`eroders[]`、`fx[]`、`N_all`。另含 `unlocked_guards[]`、`cooldown_left` per gid、`undo_stack`、`result`。

- `reset()` 完整重置 `L=75 / HP_core=5 / wave_index=1 / session_time=0 / 12 格全空 / 冷却清空 / 撤销栈清空`（`AC-01` / `SM-E2E-12`）。
- `snapshot(): SessionSnapshot` 返回**只读值投影**（GDD `01 §3.3`）供 `render.ts`；不含可变引用。
- 顶层状态迁移 `BOOT → MAIN_MENU → RUNNING ⇄ PAUSED / RESULT`；`RUNNING` 子态 `IDLE / SELECTING / PLACING / WAVE_ACTIVE / WAVE_INTERMISSION`，其中 `WAVE_ACTIVE` 可**并行叠加** `IDLE/SELECTING/PLACING`（`01 §2.1`）。非法迁移被拒绝且不改状态（`TS-07`）。
- 所有计时（产光、冷却、移速、波次、撤销窗口、输入锁）由**同一 tick Δt 推进**，禁止任何模块自起定时器（`00 §3.4` / `TS-05`）。`PAUSED` 时 Δt 不推进 → 无离线收益（`EC-08` / `AC-04`）。

### 2.3 L3 · 战斗（`gameLoop.ts` combat 段）— S5

严格按 `01 §2.3` 帧内 9 步 + `02 §5.4` 结算顺序：

```
1 输入分发 → 2 部署/撤销 → 3 光露产出 → 4 波次导演 → 5 守卫行为
  → 6 蚀体推进 → 7 击退结算 → 8 胜负仲裁 → 9 渲染提交
```

- 步骤 5 内部顺序固定：① 光环修正 → ② 减速修正 `v_eff = v·(1−s_slow)` → ③ 逐守卫按 `f_atk` 结算伤害（先护甲、再扣 HP）→ 击退判定。`02 §5.4` 要求修正先于伤害，否则一帧延迟会使 TTK 论证失效。
- 蚀体 `ADVANCING → PINNED → ERODING`；`u_stop = u_cell + 0.095`；停驻时**不移动但仍可被打**；侵蚀 DPS 叠加；守卫被蚀穿后同帧恢复所有停驻蚀体推进（`U-E01` / `EC-13`）。
- 护甲：`E02` 对直射（`G02`）减伤 50%；`G04` 减速不受护甲影响；`G03` 零输出高 HP 拦停。
- 击退返还 `r`（`E01`=5 / `E02`=10 / `E03`=6 / `E04`=3 每体），`clamp(L, 0, 300)`。
- 突破：`u ≤ 0.28` → `HP_core −= break_damage`，移除；`HP_core` 展示值钳制 ≥0（`EC-14`）。
- 仲裁**先 WIN 后 LOSE**（`EC-12` / `W-E05`）；超时 `session_time > 240 s` 按 `EC-10` 收束（`HP_core>0` → WIN + 「超时收束」标注）。
- spawn 限流：`N_enemy + n ≤ 18` 且 `N_all + n ≤ 54`，否则**延迟到后续 tick，不丢弃**（`EC-09` / `E-8`）。

### 2.4 L3 · 单位与波次（`units.ts` / `waves.ts`）— S4/S6

- `units.ts` 是**纯数据表**：MVP 4 守卫 `G01–G04` / 4 蚀体 `E01–E04`，数值逐项照抄 `02 §3.1 / §4.1`（零改写），并显式给出 **GDD 单位 ID ↔ 冻结造型 ID** 映射：

  | GDD ID | 名称 | 职能 | 造型 ID | draw* 例程 | 主色 |
  | --- | --- | --- | --- | --- | --- |
  | `G01` | 露盏菌 | 产光 `PROD` | `D1` | `drawD1` | `#4FE3C1` |
  | `G02` | 孢灯苔 | 直射 `SHOT` | `D2` | `drawD2` | `#5BB8FF` |
  | `G03` | 韧壳藓 | 阻挡 `BLOCK` | `D4` | `drawD4` | `#4FE3C1` |
  | `G04` | 凝霜茸 | 减速 `SLOW` | `D3` | `drawD3` | `#5BB8FF` |
  | `E01` | 渗墨 | 渗 `SEEP` | `E1` | `drawE1` | `#2A1A38` + `#FF5E9A` |
  | `E02` | 甲蚀 | 甲 `ARMOR` | `E2` | `drawE2` | 同上 |
  | `E03` | 疾洇 | 疾 `SWIFT` | `E3` | `drawE3` | 同上 |
  | `E04` | 絮群 | 群 `SWARM` | `E4` | `drawE4` | 同上 |

  > 映射依据 `art/02 §9.1` 建议映射表（GDD 单位名 / 职能 ↔ 造型 ID）。**`D*/E*` 造型 ID 与 `draw*` 例程名冻结不变**，GDD 改名不改代码 —— 这正是美术包刻意留的解耦点。注意 `G03↔D4`、`G04↔D3` 是**交叉映射**，必须用表查询，禁止按序号硬推。
  > v0.2 收敛方向已落实：`D4` 用**圆角盾形核 + 同心生长纹**替代方核 / `TX-MESH`（消解 GDD「无方形网格」冲突）；`D1` 产光用**盏心菱形核涨落 + HUD 数值跳动**，取消下落产出物（符合 GDD `G01`「光露在原位数值增长」且更省电）；`E4` 子圆 **3 个**对齐 GDD「3 只 / 组」。

- `waves.ts` 是**纯数据表**：5 波固定编排逐行照抄 `03 §4.2–4.6`，spawn 事件 `{t, lane, eroderId, count}`，MVP **47 体**、波时长 `24/26/28/30/42 s`、波间 `3 s`、`L_wave=+10`。波 5 中标注 P1 的 `E06 / E05` 行**不进入 MVP 表**。零随机项（`M-06` / `WA-01`）。解锁节奏 `波1=2 / 波2=3 / 波3=4 / 波4=4 / 波5=4` 按钮。

### 2.5 L4 · 渲染（`render.ts` + `shapes.ts`）— S8

**三层分离**（`art/04 §5.2`）：

| 层 | 内容 | 刷新时机 |
| --- | --- | --- |
| L0 静态层（`OffscreenCanvas` 缓存） | `ENV.GRID` 极坐标栅格、`ENV.TRACK` 环带、`ENV.SLOT` 12 格空槽、核心区底板、弧道分隔 | 仅「尺寸变化 / `k_s` 覆写 / 波次切换 / 耐久档变化」时 `rebuild()`；平时一次 `blit` |
| L1 动态层 | 守卫 / 蚀体 / 弹光 / 槽位状态 / 育苗环按钮状态 | 逐帧（≤30 fps） |
| L2 事件层 | L3 高亮 / 粒子 / 环波 / 文本浮层 | 仅事件期间叠加，事件结束即清空 |

- `blit` 三级降级：`transferFromImageBitmap` → `drawImage(bitmap,0,0)` → `drawStaticDirect(ctx)`，全部 `try/catch`，任一失败都不白屏（C4）。
- 全部 `draw*` 为**纯函数** `draw<ID>(ctx, cx, cy, k, state, phase, rot?)`：不读全局可变状态、不加载资源、不起定时器（`art/04 §1.2`）。单位局部坐标 `+y 向上`，用 `ctx.save(); translate; scale(UNIT_RHO, −UNIT_RHO); …; restore()`；**文字一律在 `restore()` 之后绘制**，避免翻转倒置。
- 辉光用「暗底描边 + 亮线 + 可选 1 圈半透明外扩」三件套，`shadowBlur = 0`，`globalAlpha` ≤3 层，禁全屏渐变（C / `art/01 §4`）。
- 状态四重编码：形状 / 线型 + 纹理 + 明度 + 颜色（颜色第 4 重冗余）；冷却用 `TX-HATCH` 斜线 + 虚线轮廓，选中用外圈，告警用顶部小三角 —— **灰度 / 单色下仍可辨**（`art/02 §1.6` / `art/05 A3 #4`）。
- HUD 圆心 `u ≤ 0.28`：芯焰 5 段环 + 短数字、光露短数字、波次 `n/5`、波时细弧（**非横贯长条**）。常驻文字 `#E6F0FF`（禁 `#FFFFFF`），HUD 每 60–120 s 在 ±2 vp 内循环微移防烧屏（`art/04 §5.4`）。
- 逐帧对动态元素做 `r_i + ρ_i ≤ Rs` 判定，越界直接回收（不绘制、不 clamp）。

### 2.6 L4 · 输入（`input.ts`）— S2/S9

- 两次点按完成部署：点育苗环按钮 → `SELECTING`（≤100 ms 辉光 + 合法空格微亮）→ 点合法空格 → `PLACING`（≤1 tick）→ `IDLE`。**全程无拖拽 / 无双击 / 无多指依赖**。
- 误触防护（`ux/01 §6.3`）：`d_min ≥ 44 vp`；落子后 **150 ms 输入锁**（`T_inputlock`）；多指只处理第一指；`u > 0.90` 忽略；`u > 1.00` 忽略；浮层出现时底层不可点；非法操作零代价（不扣费、保持选中）。
- 长按撤销（S9 硬约束）：3 s 内长按已种守卫 → 返还 `floor(0.7·cost_paid)`、格位空出；超时改为 1 行说明卡（`EC-06`）。撤销与部署**共用同一经济接口**，防双扣 / 漏返。
- 长按芯灯 → `PAUSED`；波间长按 → 跳过喘息（**不额外奖励**，`W-E02`）。
- 输入锁 / 撤销窗口 / 冷却全部读**同一 tick Δt**，不用独立定时器。

### 2.7 L1 · 平台适配（`haptics.ts` / `lifecycle.ts` / `FrameScheduler`）

- `haptics.ts`：振动用 C11 的 `vibrator.startVibration`，`try/catch BusinessError` 静默降级；权限在 `module.json5` 声明 `ohos.permission.VIBRATE`（normal 级）。音效**只保留 19 个事件 ID 与 `IAudioSynth` 空实现**（C15），零音频文件；每个事件必有**视觉 + 触觉**冗余，音频永不是唯一通道（`art/05 A3 #13`）。整体可一键关闭 → **静音 / 勿扰完整可玩**。
- `lifecycle.ts`：纯 ArkTS 模块级单例信号桥（零平台 API 风险）。`EntryAbility.onBackground/onForeground` 与 `Index.onPageHide/onPageShow` 都向它发信号；`GameController` 注册回调 → 自动 `PAUSED`、冻结 tick 与渲染（`EC-08`）。文档中注明 `@StorageLink + @Watch` / `emitter` 是可选增强，但**需 IDE / SDK 复核**，本工程不依赖。
- `FrameScheduler`：`setTimeout` 递归链，支持 `setFps()` / `start()` / `stop()` / `requestSingleFrame()`（事件唤醒单帧）。**无动画时停循环**；波间 / 静态态 500 ms 静态刷新（`art/04 §5.1`）；三档 `30 / 20 / 5 fps`；`reduceMotion` 开关。切换 displaySync 的位置在 `gameLoop.ts` 显式注释（C5）。

---

## 3. 状态机（对齐 `01-core-loop.md §2.1 / §2.2`）

```
[启动] ─► BOOT ─► MAIN_MENU ──「开始守夜」──► RUNNING ◄────「继续」
                      ▲                        │  ▲
                      │           失焦/灭屏/   │  │
                      │           长按芯灯     ▼  │
                      │                    PAUSED ┘
                      │                        │「重开」→ RUNNING(reset)
                      │                        └「返回主菜单」→ MAIN_MENU
                      │   HP_core ≤ 0 ──► RESULT(LOSE)
                      │   第5波清空且 HP>0 ─► RESULT(WIN)
                      └──────「返回」──────────┘  └─「重开」─► RUNNING(reset)

RUNNING 子态：
  IDLE ─选守卫─► SELECTING ─点合法空格─► PLACING ─(≤1 tick)─► IDLE
    ▲                │                                        │
    │                └─ 再点同按钮 / 点空白 ─► IDLE（取消）     │
    └─── 长按已种守卫(≤3s) ─► 撤销返还 floor(0.7·cost) ────────┘
  [并行] WAVE_ACTIVE ──(cursor 完成 ∧ N_enemy=0)──► WAVE_INTERMISSION(3s) ─► 下一波
```

- 暂停浮层：继续 / 重开 / 返回主菜单；`PAUSED` 中「重开 / 返回主菜单」按 `ux/01 §6.4` 需**二次确认**（会丢进度），默认焦点「取消」；`RESULT` 中重开 / 返回**无需二次确认**。
- `RESULT` 字段：结果 / 到达波次 / 剩余芯焰 / 光露结余 / 一键重开 / 返回主菜单；**不展示**克制矩阵、数值表、溢出丢弃量、难度系数（`03 §6.3`）。

---

## 4. 线程与帧调度

| 项 | 决策 |
| --- | --- |
| 线程 | **单线程（UI 主线程）**。ArkUI 声明式 UI + Canvas 绘制 + 全部游戏逻辑在同一 UI 线程；不引入 Worker / TaskPool（手表小屏、逻辑量小，跨线程序列化成本 > 收益，且 `state` 不可共享） |
| 时间源 | **唯一 `tick(Δt)`**，由 `FrameScheduler` 驱动；Δt 由 `setTimeout` 实际间隔夹取到 `[0, 0.55] s`（500 ms 静态刷新须完整推进波间倒计时；后台恢复的巨跳由 `freeze()/resume()` 重置 `lastMs` 处理，W-E06），`Δt_target = 1/30 s`。全部 9 步读同一 Δt |
| 帧率 | 正常 **30 fps**（硬上限，非 60）/ 省电 **20 fps** / AOD 档 **5 fps**；`N_all = 0` 且无动画 → **停循环**，波间改 500 ms 静态刷新（2 fps） |
| 停止条件 | `PAUSED` / 后台 / 灭屏 / Canvas 不可见 / `aboutToDisappear` → `scheduler.stop()` + 释放静态层缓存引用（C6；`01-test-strategy.md` D-10 内存审查点） |
| 输入反馈 | 点按在**当帧**产生可见反馈（辉光 / 灰闪 / 数字变化），`≤100 ms`（`01 §6.4`）；输入经 `GameController.onPointer()` → `GameLoop.pump()` 同步 `tick(0)`（只处理命令 + 重绘，不推进模拟），不依赖下一轮定时 |
| 生命周期 | `onPageShow` 取窗口尺寸并 `start()`；`onPageHide` / `onBackground` → `freeze()`；`onForeground` → 保持 `PAUSED` 等用户「继续」，**不自动恢复、不补算离线 Δt、无离线光露**（EC-08 / M-03） |
| 定点 / 取整 | 光露、HP 全用 `number`（双精度）累积，**只在展示与返还处取整**：`L_refund = Math.floor(k_undo · cost_paid)` 统一在 `gameLoop.ts` 一处实现，`k_undo·25=17.5→17`（`TS-06` / `01 §7.3` 第 5 条）。禁止各处各自 `round` |

---

## 5. 参数化适配策略

| 变化源 | 唯一入口 | 影响面 | 不影响 |
| --- | --- | --- | --- |
| 窗口尺寸 `W/H` | `geometry.configure(W,H,density,ksAtBoot)`（BOOT 一次） | `R/O/Rs`、12 格坐标、按钮位置、字号 / 线宽、离屏缓存尺寸 | 波次表、单位数值、经济公式、胜负逻辑 |
| `k_s` 设备遮罩覆写 | `SAFE_CIRCLE_K_KEY` + `configure(...,ksAtBoot)` / `setKs()`（校验 `0.86 ≤ ks ≤ 0.90`，BOOT 时生效、运行期不变；`<0.86` 拒绝并 `getKsRejectReport()` 上报） | 全部几何按 `u·R` 重算 | 同上（`EC-11` / `W-E11` / `SM-K2` / ux §10.7(c)） |
| `density`（px/vp） | `Index.readDeviceParams()` → `configure(...,density,...)` | `evaluateTouchTargets()` 的 `d_vp = d_px/density` 诊断、`resolveTouchDegrade()` 逐级降级 + 上报 | 逻辑坐标（始终 vp）；**绝不静默缩小目标 / 擅改 12 格结构** |
| 解锁数 `n` | `geometry.nurseryButtons(n)` | **仅**按钮角间距 `θ_j = j·360°/n`；半径恒 `0.10R` | 按钮半径、已有守卫 / 格位 / 已选 `gid`（按 ID 保持，`UX-E05`） |
| 文本档 `{1.00,1.15,1.30}` | `state.setTextScale(v)` 就近钳制 3 档 | 字号；`safeText()` 外接圆 `r+ρ≤Rs` 校验；**130% 档自动隐藏「波次」**（UX-E16） | 玩法数值 / tick / 布局半径 |
| `reduceMotion` | `GameLoop.setReduceMotion(on)` | 仅渲染层停四类动效（呼吸 / 落子 / 命中 / 击退），改静态帧切换 | **玩法数值 / tick / Δt / 胜负判定**（ux §9.3(b)） |
| 首次状态图例 | `state.startRun()` → `legendLeft=3s`；点按 / 计时消隐 | 圆形浮层 4 组形状→含义（≤32 字） | 开局教学短句（消隐后再显示） |
| 弧道相位 | `LANE_PHASE_DEG = 30`（geometry 唯一推导点），`laneAxisDeg(lane)` | θ_i、12 格中轴、来袭方位短弧 | 5 波 spawn 表 / 12 格结构（变更须 G1 裁决） |
| 分辨率 | 全部比例量用 `u`；物理下限用相对量（`f ≥ 0.06R` / `12vp`；文本边距 `0.034R`） | 字号 / 线宽 / 热区 ≥ `44 vp` | 比例 / 角度 / 面积占比 |
| 非 1:1 画布 | `R = min(W,H)/2` | 多出区域填 `--bg-void` | 不拉伸 / 不裁切 / 不重新布局 |

**禁用硬编码**：全仓零 `466` / `233` / `200` 字面量（美术侧 `s = R/233` 基准缩放改写为纯相对量 `0.034R` 与 `12 vp`）；其余模块一律用 `u` 或 `u·R`。`CLAUDE.md` 不存在（已确认），技术偏好以本任务书与本文档为准。

---

## 6. 模块清单与职责（`app/entry/src/main/ets/`）

| 文件 | 职责 | 平台 API | 纯函数 | 可静态自检 |
| --- | --- | --- | --- | --- |
| `game/types.ts` | 全局接口 / 枚举 / 联合类型（ArkTS 显式类型，零 `any`） | ✗ | ✓ | ✓ |
| `game/palette.ts` | `art/01 §3.1` 配色令牌、`LW_*` 线宽、发光层级常量 | ✗ | ✓ | ✓ |
| `game/geometry.ts` | S0 几何 / 12 格 / 扇形命中 / 外接圆 / `k_s` 表 / 密度诊断 | 仅尺寸 / density 查询 | ✓（除 configure） | ✓ |
| `game/shapes.ts` | D1–D4 / E1–E4 / 底盘 / 核 / 5 种纹理 / HUD 图标 / 光露菱形 `draw*` | ✗ | ✓ | ✓ |
| `game/units.ts` | MVP 4+4 数值表 + 造型映射 + 解锁节奏 | ✗ | ✓ | ✓ |
| `game/waves.ts` | 5 波固定编排 + spawn 事件表 | ✗ | ✓ | ✓ |
| `game/state.ts` | `SessionState` / reset / snapshot / 状态迁移 | ✗ | ✓ | ✓ |
| `game/haptics.ts` | 振动最小封装 + `IAudioSynth` 空实现 + 19 事件 ID | ✓（vibrator） | ✗ | 部分 |
| `game/lifecycle.ts` | 纯 ArkTS 单例信号桥（前后台） | ✗ | ✓ | ✓ |
| `game/input.ts` | 命中分发 / 输入锁 / 撤销 / 长按语义 | ✗ | ✓ | ✓ |
| `game/gameLoop.ts` | 唯一 tick / 帧内 9 步 / 战斗 / 经济 / 仲裁 / `FrameScheduler` / 降级三档 | ✓（setTimeout） | 部分 | ✓ |
| `game/render.ts` | 静态层缓存 + 动态层 + HUD + 浮层 + 防烧屏 | ✓（OffscreenCanvas） | ✗ | 部分 |
| `game/game.ts` | `GameController` 门面，组装全部系统 | ✗ | ✗ | ✓ |
| `entryability/EntryAbility.ets` | UIAbility，`loadContent('pages/Index')` + 前后台信号 | ✓ | ✗ | ✗ |
| `pages/Index.ets` | Canvas 壳 / onReady / onAreaChange / onTouch / 页面生命周期 | ✓ | ✗ | ✗ |

### ADR 指引（详见 `02-adr.md`）

| ADR | 约束本工程的位置 |
| --- | --- |
| ADR-001 原生 ArkTS+Canvas | 全部 `.ets/.ts`，零引擎依赖；`oh-package.json5` 无第三方依赖 |
| ADR-002 极坐标归一化 + 统一 vp | `geometry.ts` 全部；`render.ts` 绘制；`input.ts` 命中 |
| ADR-003 事件驱动帧调度 | `gameLoop.ts` `FrameScheduler`；`lifecycle.ts` |
| ADR-004 程序化自绘 | `shapes.ts` / `palette.ts`；零素材文件 |
| ADR-005 单一 tick + 只读表现层 | `state.ts` / `gameLoop.ts` / `render.ts` 边界 |
| ADR-006 平台能力最小封装 | `haptics.ts` / `geometry.ts` / `FrameScheduler` 三处收敛 |

---

## 7. 需求 / 验收追踪（对齐 QA `01-test-strategy.md`）

| QA 门 / 用例 | 本架构落点 | 可静态自检 |
| --- | --- | --- |
| `TS-01` 术语 / ID / 常量一致性 | `types.ts` / `units.ts` / `palette.ts` 单一数据源；术语统一 GDD | ✓ |
| `TS-02` 公式三段式复算 | `geometry.P(u,θ)`、T_cross / TTK / T_pin 在 `units.ts` 注释中给出可复算常量 | ✓ |
| `TS-03` 5 波固定编排 | `waves.ts` 逐行照抄 `03 §4` | ✓ |
| `TS-04` 原创性 / 零外部素材 | `shapes.ts` 纯 Canvas 路径；全仓零 `.png/.svg/.wav/.ttf` | ✓ |
| `TS-05` 单一 tick / 9 步顺序 | `gameLoop.tick()` 显式 1→9，Δt 单参数 | ✓ |
| `TS-06` 边界 / 钳制 / `floor` | `gameLoop` 统一取整点 + `clamp` | ✓ |
| `TS-07` 状态机迁移矩阵 | `state.ts` 迁移表 + 非法迁移拒绝 | ✓ |
| `TS-08` 克制 / 主导策略 | `units.ts` 数值表可复算 | ✓ |
| `TS-09` 参数化 / 零硬编码 | `geometry.configure` + 全仓常量扫描 | ✓ |
| `TS-10` 外接圆零裁切 | `geometry.withinSafeCircle()` + `render` 逐帧判定 | ✓（算法级） |
| `SM-07 / SM-SP1` G1 裁决 A2 淡入 | `render.ts` `u>0.80` 前只画 `ρ=0` 涟漪 | ✓ |
| `SM-08 / SM-RC1` 越界即回收 | `geometry` + `render` 回收分支，无 clamp | ✓ |
| `SM-K1 / K2` `k_s` 覆写 | `geometry.setKs` 校验 + 逻辑不依赖像素 | ✓ |
| `SM-HT1/2/3` 热区不重叠 | 热区 / 绘制半径分离 + 扇区判定 | ✓ |
| `SM-TT4` 44 vp 密度校正 | `geometry.evaluateTouchTargets()` 显式诊断，不静默缩小 | 部分（需真机 density） |
| `SM-E2E-*` 最短路径 | `GameController` 完整可玩闭环 | ✗（需真机） |
| `PP-*` 真机功耗 | 代码级预算约束 + 降级三档实现 | ✗（需真机） |

---

## 8. 已识别冲突 / 待裁决项（**不自行改写他人文档**）

| # | 事项 | 工程处理 | 需谁裁决 |
| --- | --- | --- | --- |
| **A-01** | 育苗环按钮半径（QA `GAP-02`） | **已结案**：G1 补充裁决①（`art/01 §9 N-01` / `art/02 §5.3` / `art/03 §3.4` / `art/04 §2.4` v0.2 终版）+ GDD `02 §2.4 / §9.1` 已回填，统一恒 `0.10R`，`0.12R/0.095R` 作废。本工程默认值与三方一致；见 §2.1.2 | 仅报备，**无需裁决** |
| **A-02** | **符号 `u` 双定义**（QA `GAP-01` 阻断级） | **已双向消解**：art v0.2 把美术局部基准改名 `q`（`q = 0.078·Rs ≈ 0.0671R`，`u` 专属 GDD 极径）；本工程把同一量命名 `UNIT_RHO_RATIO`（`palette.ts`）/ `getUnitRho()`（`geometry.ts`），语义与 `q` 完全等价 | 已消解，报备 |
| **A-03** | **握持死角**（QA `GAP-12` / `SM-06`）与 GDD 弧道中轴 `A1=90° / A4=270°` 相位冲突（波 1 用 `A4`、波 2 用 `A1`） | `art/03 v0.2 §4 规则 6` 已把口径缓和成「3 点 / 9 点方向 `u>0.80` 外沿带**禁止新增信息**，已有元素按外接圆校验保留、不新增」→ 蚀体是既有元素，可保留；本工程**不改几何**（G1 已钉死 6 弧道相位），浮层按钮避开 90°/270° 区域，不新增 HUD 信息到该带；死角实际角度仍需真机实测 | **team-lead**（真机实测后是否需 HUD 侧冗余） |
| **A-04** | **术语「墨蚀」**：任务书自检清单写「墨蚀」，GDD `00 §1.2` 唯一权威为「蚀体」且明令禁同义异名 | 全仓统一用 **「蚀体」**（GDD 唯一权威）；「墨蚀」仅作美术侧视觉概念（墨色侵蚀）在渲染注释中出现，不作单位名 | 报备（按任务书「术语以 gdd/00 §1 为准」执行） |
| **A-05** | **触觉是否 MVP 强制**（QA `GAP-11`）：GDD S11 标 P1「可选」，`art/04 §4.2` / `art/05 #13` 要求每事件视觉+触觉冗余 | 实现振动封装且**可整体关闭**；每个事件视觉反馈独立充分，触觉为增强 → 同时满足「可选」与「有冗余」 | 报备 |
| **A-06** | **EC 编号**：早期任务书写 EC-01…EC-13；最新 `01-core-loop.md §5` 实为 **15 项 EC-01…EC-15**（新增 EC-15 出生点零裁切，QA `AC-15` 已同步） | 按 **15 项全覆盖**实现（含 EC-14 芯焰负值钳制、EC-15 逐帧 `r+ρ≤Rs` 涟漪插值） | 报备 |
| **A-10** | UX 边缘情况已扩为 **16 项**（新增 UX-E15 涟漪淡入 / UX-E16 130% 文本溢出）；可访问性 Standard 细则 §9.3 | 全落地：EC-15/UX-E15 逐帧插值；UX-E16 130% 档自动隐藏「波次」+ `textWithinSafeCircle()` 校验；`k_text∈{1.00,1.15,1.30}` 钳制；`reduceMotion` 仅停渲染动效**不改玩法数值/tick**；9 类事件视觉+触觉冗余；首次进入 4 组状态图例（≤3s / 点按消隐，不阻塞教学短句） | 报备 |
| **A-07** | **`app.json5` 的 `icon` 必填** vs 用户「零图片文件」红线 | **PH6 第三批已闭环**：保留标准 `"icon": "$media:app_icon"` 引用，并落盘 `app/AppScope/resources/base/media/app_icon.png` 占位系统启动图标（216×216、8-bit RGB、`#05080E` 底 + `#4FE3C1` 同心环，无游戏 IP）。该图标属 OS 启动器 chrome，**不受「零游戏素材」红线约束**（红线约束游戏内可见素材，游戏内仍 100% Canvas 自绘）；用户可同名替换自有图标。DevEco 资源编译器接受度属 B-1 DEFER | 已闭环（用户可同名替换；编译待验） |
| **A-08** | `art/03` v0.1 §2–§3 的 3 分路 / 9 槽 / 顶部弧冠 HUD 与 GDD S0 冲突（QA `GAP-03`） | **已由 art v0.2 终版闭环**：`art/03 v0.2` 已重写为 GDD S0 的 6 弧道 × 2 环格 / 圆心 HUD / 育苗环，并明确「不设侧向留白扇区、6 弧道铺满 360°」。本工程渲染已按此落地（完整 60° 扇区、呼吸带纯底色）；`art/03 §4` 的零裁切规则继续有效 | 已闭环，报备 |
| **A-09** | **外格拦停 × G1 裁决 A2 的交互缺口**（已大幅缓解）：`02 §5.1` 定义 OUTER 格停驻点 `u_stop = 0.765 + 0.095 = 0.860`，恰等于 `Rs = 0.86R`；而 EC-15 要求 `u=0.86` 处以 `ρ=0` 细线涟漪淡入。玩家在 OUTER 格布防时，蚀体停在 `r=Rs`、`avail=0` → 完整体块无法展开 | **本轮已按 EC-15 第⑤条实现逐帧插值缓解**：`ρ = min(1.10q, Rs−r)`、`shrink=ρ/ρFull`，`avail≤0` 时画「涟漪 + 亮蚀缝折线」保证可辨「此处正在侵蚀」；推进到内圈后体块按 `shrink` 平滑展开，**始终满足 `r+ρ≤Rs`**。不改任何玩法数值。剩余仅「真机 25–35cm 视距下该涟漪是否足够可读」的验证项（V-14 / QA 承接）；若读不清再由 team-lead 提请 G1 考虑「外格停驻点内移 ≤0.02R」——**会改玩法半径，须 G1 裁决** | **team-lead**（仅真机可读性复核） |

---

## 9. 本环境无法验证项清单（诚实声明）

| # | 事项 | 缺失条件 | 替代的自检手段 |
| --- | --- | --- | --- |
| E-01 | HAP 编译 / 安装 / 冷启动 | 无 DevEco Studio、无 HarmonyOS SDK | 配置文件字段交叉核对 + ArkTS 语法人工审查 + import 路径一致性脚本 |
| E-02 | 真机圆形遮罩 / 表冠 / 传感器遮挡 / `k_s` 实测 | 无手表真机 | `k_s` 可配置 + 注入式遮罩表 + 5 分辨率参数化几何断言 |
| E-03 | `density` 与 `44 vp` 换算 | 设备 density 未知 | `densityPxPerVp` 入口参数 + 显式降级诊断（不静默缩小） |
| E-04 | 振动 / 权限真机生效 | 无 SDK / 真机 | `try/catch` 降级 + 视觉冗余完整；仅静态确认权限名与 API 签名 |
| E-05 | 音频合成 / `AudioRenderer` | API 未核实 | 主动不接入（C15）；零音频文件，静音可完整游玩 |
| E-06 | AOD / 系统级防烧屏 API | 未找到三方 API | 应用内 AOD 档 + 应用层 ±2 vp 微移，不声称接入系统 |
| E-07 | displaySync 在手表上的实际可达帧率 / 后台行为 | 无真机 | 默认 `setTimeout` 链；displaySync 作为一行可切换增强，切换后需实测 |
| E-08 | 真机功耗 / 电流 / 温升 / 发光面积 ≤8% / 深色 ≥88% | 无功耗计 / 截帧 | 代码级预算约束（draw 计数 / 路径点计数 / 对象数上限 / 降级三档）+ 面积上界解析计算 |
| E-09 | 像素级零裁切 / 色觉模拟 / 30 cm 3 秒辨认 | 无截帧 / 受试者 | 外接圆算法断言 + 四重编码静态完备性审计 |
| E-10 | 触控手感 / ≤100 ms 反馈 / 长按阈值 | 无真机 | 反馈在当帧同步产生（无异步资源），逻辑层可注入虚拟时钟验证 |
| E-11 | 平衡数值 playtest 回填（M-01 / E-01…E-05） | 无玩家 / 实机 | 数值表逐项照抄 GDD，标注「设计初值，待 PH4 回填」 |
| E-12 | 连续 3 局内存增长 | 无运行时 | 静态审查静态层缓存释放点 + 对象生命周期 |

---

## 10. 控制清单（程序员可立即执行的一页规则）

1. **几何**：任何坐标必须来自 `geometry.P(u,θ)` 或 `geometry` 导出的格心 / 按钮位置；**禁止**在其它文件出现 `466 / 233 / 200` 或裸像素运算。
2. **符号**：`u` 只表示 `r/R`（无量纲）；单位局部半径叫 `UNIT_RHO_RATIO`（vp，有量纲）。
3. **零裁切**：任何绘制元素先过 `r_i + ρ_i ≤ Rs`（外接圆，禁 AABB）；越界**回收**不贴边；文本水平且宽度过 `2√(Rs²−y²)−8s`。
4. **时间**：唯一 `tick(Δt)`；禁止在 `units/waves/state/input/render/haptics` 里出现 `setTimeout/setInterval/setInterval` 或任何定时器。9 步顺序不可调换。
5. **只读**：`render.ts` 只吃 `SessionSnapshot` 值投影；不得回写 `state`。
6. **状态**：`PAUSED` 冻结一切（含撤销窗口）；恢复不补算 Δt、不产离线光露。
7. **仲裁**：先 `WIN` 后 `LOSE`；`HP_core` 展示值钳制 ≥0；超时 240 s 收束。
8. **spawn**：超限**延迟**不丢弃，游标暂停推进。
9. **输入**：两次点按；150 ms 输入锁；`u>0.90` 忽略；单指优先；非法操作零代价；≥44 vp。
10. **绘制**：`shadowBlur=0`、`globalAlpha ≤3` 层、禁全屏渐变、禁 `#FFFFFF`、单动效 ≤180 ms、闪烁 ≤3 Hz、粒子 ≤40 且寿命 ≤300 ms。
11. **素材**：零 `.png/.svg/.jpg/.wav/.mp3/.ogg/.ttf`；全部 Canvas 路径自绘；字体只用系统 HarmonyOS Sans。
12. **术语**：《夜圃》/ 光露 / 芯灯·芯焰 / 育苗环 / 弧道 / 环格 / **蚀体** / 守卫；禁止「阳光 / 能量 / 露珠 / 敌人 / 怪物 / 僵尸 / 植物 / 炮塔」等同义异名。
13. **平台 API**：只允许出现在 `geometry.ts`（尺寸 / density）、`gameLoop.ts`（帧调度）、`haptics.ts`（振动）、`*.ets`（UI / 生命周期）四处；不确定能力一律包 `try/catch` + 降级 + 「需真机验证」注释。
14. **取整**：`Math.floor(0.7·cost)` 只在 `gameLoop.ts` 一处；`clamp(L,0,300)` 只在经济接口一处。
15. **高影响动作**：禁止 git commit、禁止删除文件、禁止改写 `design/` / `tests/` / `production/` 与他人文档；发布 / 上线 / 回填须用户人工审批。

---

### 变更记录
| 版本 | 阶段 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1 | PH3-A | 首版：官方 API 查证结论 + 六层架构 + 状态机 / 帧调度 / 参数化适配 + 8 项待裁决 + 12 项无法验证 + 控制清单 | 程基岩（engineering-lead） |
| v0.2 | PH3-A 收尾 | art v0.2 终版回归：A-01 按钮半径由 G1 补充裁决①结案（恒 `0.10R`）、A-02 符号 `q` 双向闭环、A-03 死角口径缓和、A-08 几何冲突闭环；新增 §8 A-09（外格拦停 × A2 交互缺口） | 程基岩（engineering-lead） |
| v0.3 | PH3-A 终版 | ux §9.3/§10.7 工程实现契约与 M-02/03/04/C-04 全量对齐：新增 §1.4 架构硬约束 / §1.5 全局常量与状态机 / §1.6 命中契约；相位可配置 + HUD 方位冗余；EC-15 逐帧外接圆插值；A-06 更新为 15 项、新增 A-10 | 程基岩（engineering-lead） |
