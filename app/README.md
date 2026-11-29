# 《夜圃》· HarmonyOS 6 智能手表 ArkTS 源码原型

> 工程标识 `yepu` / `YEPU` ｜ bundleName `com.yepu.nightgarden`
> 环形向心塔防 · 6 弧道 × 2 环格 = 12 格 · 圆心芯灯 · 育苗环 · 蚀体自外向内渗透
> **零第三方素材、零图片文件、零音频文件、零字体文件**；全部角色 / 图标由 Canvas 路径运行时自绘。

---

## ⚠️ 0. 诚实声明（务必先读）

**本工程未经 HAP 编译验证、未经真机运行验证。**

本原型在**没有 DevEco Studio、没有 HarmonyOS SDK、没有手表真机**的环境中编写，
只完成了**源码级静态自检**（文件存在、import 路径一致、ArkTS 语法人工审查、
常量与 GDD 一致、零硬编码分辨率、零外部素材引用、术语统一）。

以下内容**一律标注为「需用户在 DevEco Studio / 真机验证」，绝不谎称编译通过**：

- 编译构建 / HAP 打包 / 签名 / 安装 / 冷启动；
- ArkUI Canvas 与 `@kit.*` 接口在本机 SDK 的**确切签名**（部分字段按官方通用模板整理）；
- 圆屏遮罩、`k_s` 实测、表冠 / 传感器遮挡、`density` 与 `44 vp` 换算；
- 振动权限与马达、音频（本工程不接入）、AOD / 系统级防烧屏能力；
- 真实帧率 / draw 数 / 电流 / 温升 / 发光面积占比 / 连续 3 局内存。

详见 `docs/architecture/03-performance-power-budget.md` §6（45 项 API 核对结论表）
与 §7（12 项真机待验证清单）。

---

## 1. 所需环境

| 项 | 版本 | 来源 |
| --- | --- | --- |
| DevEco Studio | **6.0.0.858**（Release） | 华为官方 `deveco-studio-new-features-600` |
| HarmonyOS SDK | **6.0.0(20) / API 20** | 华为官方 `overview-600` 版本概览 |
| `compileSdkVersion` | `"6.0.0(20)"` | 同上 |
| `compatibleSdkVersion` | `"6.0.0(20)"` | 同上 |
| `targetSdkVersion` | `"6.0.0(20)"` | 同上 |
| `modelVersion` | `6.0.0` | 同上 |
| 语言 / 模型 | ArkTS / **Stage 模型** | 官方包结构文档 |
| 设备类型 | `deviceTypes: ["wearable"]` | `entry/src/main/module.json5` |
| 构建工具 | hvigorw 6.0.6 / ohpm 5.3.2 | DevEco 6.0 配套 |

> 版本串以 IDE 菜单 `Help > About HarmonyOS SDK` 实测为准；若 IDE 生成的模板字段
> 与本工程略有差异，**以 DevEco Studio 6.0 新建工程模板为准**回填（见 §6 待复核项）。

---

## 2. 打开工程

1. 启动 DevEco Studio 6.0.0.858 → `File > Open`，选择本目录 **`app/`**（不是仓库根 `zh/`）。
2. 等待 `ohpm install` / Hvigor 同步完成（本工程 `dependencies` 为空，无三方依赖需下载）。
3. 在 `entry/src/main/module.json5` 确认 `deviceTypes` 含 `wearable`。
4. `Build > Build Hap(s)/APP(s) > Build Hap(s)` 编译；或连接手表 / 启动 Wearable 模拟器后 `Run`。
5. 首次启动应进入 `MAIN_MENU`（显示《夜圃》与「开始」），点按开局。

### 模块配置说明

| 文件 | 作用 |
| --- | --- |
| `AppScope/app.json5` | 应用级：`bundleName` / 版本 / `icon` / `label` / API 范围 |
| `AppScope/resources/base/element/string.json` | `app_name = 夜圃` |
| `entry/src/main/module.json5` | `entry` 模块、`EntryAbility`、`pages`、`ohos.permission.VIBRATE` |
| `entry/src/main/resources/base/element/string.json` | Ability 标签 / 权限 reason |
| `entry/src/main/resources/base/element/color.json` | `start_window_background = #05080E` |
| `entry/src/main/resources/base/profile/main_pages.json` | `src: ["pages/Index"]`（首项即首页，不带 `.ets`） |
| `build-profile.json5` | 工程级：SDK 版本、`products`、`modules`、`buildModeSet` |
| `hvigorfile.ts` | 工程级 `appTasks` |
| `oh-package.json5` | 工程元信息，依赖为空 |
| `entry/build-profile.json5` | 模块级 `apiType: stageMode` / `targets` |
| `entry/hvigorfile.ts` | 模块级 `hapTasks` |
| `entry/oh-package.json5` | 模块元信息，依赖为空 |
| `entry/src/main/ets/entryability/EntryAbility.ets` | UIAbility 生命周期 → `LifecycleBus` |
| `entry/src/main/ets/pages/Index.ets` | Canvas 壳 / onReady / onAreaChange / onTouch |
| `entry/src/main/ets/game/*.ts` | 全部游戏逻辑（见 §3） |

---

## 3. 源码结构（分层，依赖单向）

```
Index.ets / EntryAbility.ets          平台 API 唯一入口（UI 壳，不持有游戏状态）
        │
   game/game.ts                     GameController 门面（组装 / 生命周期编排）
        │
   ┌────┼─────────────────────────────────┐
   │    │                                 │
 input.ts   gameLoop.ts   render.ts   haptics.ts   lifecycle.ts
   │           │             │            │            │
   └───────────┴──────┬──────┴────────────┴────────────┘
                      │
   geometry.ts  state.ts  shapes.ts  units.ts  waves.ts  palette.ts  types.ts  overlay.ts
                      （L2 纯函数 / 纯数据表，零平台 API）
```

| 文件 | 职责 |
| --- | --- |
| `types.ts` | 全局接口 / 枚举 / `IDraw2D` 绘制原语抽象（ArkTS 显式类型，零 `any`） |
| `palette.ts` | `art/01 §3.1` 配色令牌、`LW_*` 线宽、帧预算 / 降级常量 |
| `geometry.ts` | **S0**：`R/O/Rs/P(u,θ)`、12 格中心、育苗环按钮、扇形命中、外接圆越界、`k_s` 覆写、密度诊断 |
| `shapes.ts` | **S8**：`drawD1…D4` / `drawE1…E4` + 底盘 / 核 / 纹理 / HUD 图标 / 光露菱形（纯函数） |
| `units.ts` | **S4**：MVP 4 守卫 + 4 蚀体数值表（逐项照抄 `02-units.md`）、造型映射、解锁节奏 |
| `waves.ts` | **S6**：5 波固定编排（逐行照抄 `03-economy-waves.md`，MVP 47 体） |
| `state.ts` | **S1/S7/S9**：状态机 / 完整重置 / 只读投影 `snapshot()` |
| `input.ts` | **S2/S9**：两次点按、150 ms 输入锁、单指优先、边缘抑触、3 s 撤销、长按语义 |
| `gameLoop.ts` | **唯一 tick**（帧内 9 步）+ 战斗 / 经济 / 波次 / 仲裁 + `FrameScheduler` + 降级三档 |
| `render.ts` | 静态层一次性 `ImageBitmap` 位图缓存（三级降级）+ 动态层 + 光露凝晶 + 事件层 + HUD + 波次预告 + 浮层 + 防烧屏 |
| `haptics.ts` | 振动最小封装（可整体关闭）+ 19 个事件 ID + `IAudioSynth` 空实现 |
| `lifecycle.ts` | 纯 ArkTS 单例信号桥（零平台 API 风险） |
| `overlay.ts` | 模态浮层按钮布局（圆形 / 圆弧，外接圆不越 `Rs`；`hotRho` 命中热区 + 显式 key 缓存） |
| `game.ts` | 组装门面 |

---

## 4. 可玩的最小闭环（MVP）

| 功能 | 实现 |
| --- | --- |
| 4 守卫 | `G01` 露盏菌（产光）/ `G02` 孢灯苔（直射）/ `G03` 韧壳藓（阻挡）/ `G04` 凝霜茸（减速） |
| 4 蚀体 | `E01` 渗墨 / `E02` 甲蚀（对直射 −50%）/ `E03` 疾洇（高速）/ `E04` 絮群（3 体 / 组） |
| 5 波固定编排 | 24/26/28/30/42 s，波间 3 s，共 47 体，零随机项 |
| 光露经济 | `L0=75` / `p_base=0.5` / `G01 产率 2.0` / `L_max=300` / 波奖 `+10` / 击退返还 |
| 部署 | **两次点按**：点育苗环按钮 → 点合法环格；成本与 `CD_plant`、150 ms 输入锁 |
| 撤销 | 3 s 内长按已种守卫 → 返还 `floor(0.7·cost)`；超时显示 1 行说明卡 |
| 战斗 | 蚀体沿弧道径向向心推进；遇守卫 `PINNED` 停驻侵蚀；守卫自动攻击；护甲 / 减速 / 击退结算 |
| 胜负 | 芯焰归零判负 / 第 5 波清空判胜；**先 WIN 后 LOSE**（EC-12）；240 s 超时收束 |
| 暂停 / 重开 | 长按芯灯暂停（继续 / 重开 / 返回主菜单 / **设置**，PAUSED 中重开有二次确认）；结算页一键重开 |
| **玩家设置（R-01）** | 模态「设置」浮层：字号三档循环 / 动效开关 / 振动开关 / AOD 请求开关，主菜单与暂停双入口，返回精确回到来源态；合法迁移 `MAIN_MENU↔SETTINGS` / `PAUSED↔SETTINGS`，冻结模拟、无离线收益；AOD 走既有档位解析非绕过；`⑰-1…⑰-8` 8 条 PASS |
| 反馈 | 点按当帧同步重绘（≤100 ms 可见反馈）；视觉 + 触觉冗余；**静音可完整游玩** |
| 零裁切 | 外接圆 `r_i + ρ_i ≤ Rs`（禁用 AABB）；`u=0.86` 细线涟漪淡入、`u≤0.80` 展开体块（**G1 裁决 A2 / EC-15 / UX-E15**）；逐帧 `ρ=min(1.10q, Rs−r)` 插值、体块 `shrink` 等比收缩，任何一帧不越界；逻辑计时仍从 `0.86` 起，`Δr/T_cross/TTK/u_stop` 与全部波次数值不变 |
| 命中判定 | `ux §10.7(b)` 完整伪码：`dx=P.x−O.x, dy=O.y−P.y, θ=normalize(deg(atan2(dx,dy)))`；先半径带后扇区；`u>0.90` 边缘抑触；`lane=floor(θ/60) mod 6` 边界归顺时针下一弧道；育苗环圆形热区 |
| 可访问性 Standard | 文本 3 档 `k_text∈{1.00,1.15,1.30}` + `r_text+ρ_text≤Rs` 校验 + 130% 档自动隐藏「波次」（UX-E16）；`reduceMotion` 仅停四类动效**不改玩法数值/tick**；9 类事件视觉+触觉冗余；首次进入 5 组状态图例（每组 ≤6 字 / ≤3s / 点按消隐） |
| 弧道相位 / HUD 冗余 | `LANE_PHASE_DEG=30` 可配置常量（默认与 GDD 一致，真机确认死角后可调、须 G1 裁决）；圆心 HUD 对活跃来袭弧道画**描边细弧**方位指示，缓解 A1/A4 被表冠遮挡（不改几何 / 玩法） |
| **光露凝晶收取（F-A，v0.4 新增）** | G01「露盏菌」每 **6 s** 在自身盏心**原位**凝出一枚菱形结晶（TTL **5 s**、同屏上限 **6 枚**）；点按**该守卫所在环格**收取 `+5` 光露。结晶**不位移、不下落、非圆形、非黄色**（版权红线 B-05），短标 `'+5'` + `ICO.DEW` 的 `COLLECT` 态菱形收缩；纯增量奖励，`p_base=0.5` / `G01=2.0` 与 GDD 全部经济数值**不变**；PAUSED / 后台 `dt=0` 不产出、不自动收取（EC-08 无离线收益）；**AOD 档只冻结凝晶 ttl / 不产新晶 / 不自动结算入账；基础产光按实时 tick 照常增长**（R-01 修正口径，退出 AOD 后收取窗口完整） |
| **波次来袭预告（F-B，v0.4 新增）** | 每波开始 **1.8 s** 内，在外沿 `u≈0.83` 对该波 `t≤3` 的来袭弧道画低 alpha 细弧（`C.glowIce` 主线 + `C.lineStruct` 端点小三角，不填实心）；**避开握持死角 `θ∈[75°,105°]∪[255°,285°]`**（A1/A4 由核心区 `activeLanes` 短弧承接，信息不丢）；`cy−0.42R` 画「N波 M体」**≤6 字**短横幅（12 字为绝对上限，130% 档隐藏）；预告**非模态**、点按穿透照常生效；预告期间不叠画教学短句 |

---

## 5. 操作方式

| 手势 | 作用 |
| --- | --- |
| 点按育苗环按钮 | 选中 / 取消选中守卫（育苗环带内任意位置按角扇区兜底映射到最近按钮） |
| 点按合法环格（已选中） | 部署守卫 |
| **点按带结晶的守卫** | **收取凝晶**：点按该守卫所在环格，原位菱形结晶 `+5` 光露（不位移、不下落） |
| 点按空白 | 取消选中 |
| 长按已种守卫（3 s 内） | 撤销并返还 70% 光露 |
| 长按芯灯 | 暂停 |
| 长按波间任意处 | 跳过 3 s 喘息（**不额外奖励**） |
| 点按浮层按钮 | 开始 / 继续 / 重开 / 主菜单 / 确认 / 取消 / **设置**（均 ≤3 字，避免 130% 文本档被截断） |
| **点按「设置」**（主菜单 θ=150° / 暂停 θ=30°） | 进入设置浮层：点「字号」循环 100%→115%→130%、点「动效 / 振动 / 常亮」切换开关、点圆心「返回」精确回到进入前的界面；偏好跨局保留 |

全程**单指、无拖拽、无双击、无多指依赖**。

---

## 6. 已知需真机 / DevEco Studio 验证项清单

| # | 事项 | 类别 | 说明 |
| --- | --- | --- | --- |
| V-01 | **HAP 编译 / 安装 / 冷启动** | 编译 | 本环境无 SDK，未编译；需 `Build Hap(s)` + 手表运行 |
| V-02 | **`app.json5` 的 `icon` 资源** | 工程配置 | **PH6 第三批已闭环**：`app/AppScope/resources/base/media/app_icon.png` 已落盘（216×216、8-bit RGB PNG，底色 `#05080E` + 中性青 `#4FE3C1` 同心细环，无游戏 IP 元素），`"$media:app_icon"` 不再是悬空引用。该占位图标属 OS 启动器 chrome，不受 `art/01`「零游戏素材」红线约束；用户可用自有图标**同名替换**（无需改配置）。DevEco 资源编译器接受度仍属 B-1 DEFER，须实编译确认 |
| V-03 | 工程配置字段逐字模板 | 编译 | `app.json5` / `module.json5` / `build-profile.json5` 字段按官方通用模板整理，需以 DevEco 6.0 新建工程模板复核；`signingConfigs` 为空，需 IDE 自动签名或手工配置 |
| V-04 | `@kit.*` 接口确切签名 | 编译 | `vibrator.startVibration` / `batteryInfo` / `display` / `OffscreenCanvas.transferToImageBitmap` / `Canvas.getContext` 等均按官方文档书写，但**未在本机 SDK 编译验证** |
| V-05 | 圆屏遮罩 / 表冠 / 传感器 / `k_s` | 真机 | `Rs = 0.86R` 需白底全圆图实测（QA `SM-10` / `SM-K4`）。`k_s` 配置键 `screen.safeCircleK` 在 **BOOT** 由 `configureSafeCircleK()` 注入一次、运行期不变，允许 `[0.86,0.90]`；`<0.86` 拒绝并生成上报文本（`getDiagnostics()`），**不得下调**（会改 `Δr` 与全部 `T_cross`，M-02 / ux §10.7(c)） |
| V-06 | `density` 与 `44 vp` | 真机 | `Index.ets` 读 `display.getDefaultDisplaySync().densityPixels` 注入；真值未知（M-04 / `SM-TT4`）。契约 `d_vp = d_px/density` 与本工程 `d_vp = 0.20·R_vp` 恒等；不达标时 `resolveTouchDegrade()` 按 ux §10.4 ①扩带宽 ②减按钮 ③拒绝擅改 12 格结构 ④上报裁决 **逐级降级**，**绝不静默缩小目标** |
| V-07 | 振动权限 / 马达 / **音频 / 系统防烧屏** | 真机 / SDK | 振动 `@kit.SensorServiceKit` + `ohos.permission.VIBRATE`（包 `try/catch` 降级）；音频 `AudioRenderer` **未接入**（签名未核实，不臆造 API）；**系统级 pixel shift 是否存在须核实 —— 若系统已提供，应关闭本工程应用层 ±2 vp 微移，避免重复实现** |
| V-08 | AOD | 系统能力 | 未找到三方公开 API；本工程为**应用内近似**（5 fps / 1-bit / 只画芯焰+波次+倒计时），不声称接入系统 AOD |
| V-09 | `displaySync` 手表端帧率 | 真机 | 官方 API 已确认，但可达帧率 / 后台行为需实测；默认改用 `setTimeout` 递归链，`gameLoop.ts` 内注释标出一行切换点 |
| V-10 | 功耗 / 帧率 / draw 数 / 发光面积 / 内存 / **OffscreenCanvas 静态层缓存策略** | 仪器 | 代码级预算约束已落地（`FrameBudget` / `MAX_*` / 降级三档 / 三级降级 blit），但真实 30fps、发光 ≤8%A、深色 ≥88%A、电流 / 温升 / 连续 3 局内存需 Profiler + 功耗计 |
| V-11 | 像素级零裁切 / **12 环格扇区+环带双重命中** / 出生点涟漪插值 | 真机 / QA | 外接圆算法断言可静态验证；`§10.7(b)` 命中伪码、`u>0.90` 边缘抑触、边界归顺时针下一弧道、`u·R+ρ≤Rs` 逐帧判定与涟漪 `ρ:0→1.10q` 插值不得越界，需真机截帧与触控录制（QA SM 系列承接） |
| V-12 | **25–35 cm 视距 3 秒辨认** 5 种核形 / 8 状态 | 人因 | 已转 quality-lead；本工程仅在 README 标注依赖真机，`shapes.ts` 造型 + 4 组首次状态图例供辨认 |
| V-13 | 平衡数值 playtest 回填 | 设计 | 全部数值是 GDD 设计初值（M-01），需 PH4 实机验证后回填 |
| V-14 | 表冠旋转输入 | 真机 | 未找到可移植公开 API；MVP 暂停用长按芯灯，表冠降级为 P1 |
| V-15 | `powerMode.isPowerSaveMode()` / 亮度 / `@Watch` | SDK | 未完全确认，本工程不依赖；省电档由电量 / 静止 5 s / 手动注入触发 |
| V-16 | **弧道相位 `LANE_PHASE_DEG`** | 真机 | 默认 30° 与 GDD 一致；真机确认握持死角后可调，但会牵动 12 格坐标与 5 波 spawn 表，**须 G1 裁决**。本轮不改几何，仅以 HUD 描边细弧方位指示缓解（GAP-12 / R-01） |
| V-17 | 失焦 / 灭屏自动暂停且**无离线光露**、静止降 1 FPS / 停渲染的平台钩子实效 | 真机 | `LifecycleBus` + `freeze()` 静态可验（M-03）；真机需验证后台恢复不补算 Δt、不产离线光露（`AC-04`） |

### 6.1 art v0.2 回传 6 项需真机验证（逐项登记，team-lead 绘制实现依据 ⑤）

| # | 事项 | 对应 V 项 |
| --- | --- | --- |
| ① | ArkUI Canvas 坐标 / DPI 换算（`density`、vp↔px、`d_vp ≥ 44`、设备遮罩表与 `k_s` 覆写） | V-05 / V-06 |
| ② | 30 fps / 发光 ≤8% A / 深色 ≥88% A 真机功耗实测 + OffscreenCanvas 静态层缓存策略 | V-10 |
| ③ | HarmonyOS 6 音频（`AudioRenderer`）、振动服务、**系统级防烧屏 pixel shift 是否存在**（若系统已提供则不要重复实现） | V-07 |
| ④ | 12 环格扇区 + 环带双重命中判定、`u>0.90` 边缘抑触、扇区边界归顺时针下一弧道 | V-11 |
| ⑤ | 出生点逐帧 `u·R + ρ ≤ Rs` 外接圆判定，涟漪 `ρ = 0 → 1.10q` 插值不得越界 | V-11 |
| ⑥ | 25–35 cm 视距 3 秒辨认（已转 QA，仅标注依赖真机） | V-12 |

---

## 7. 设计侧已识别冲突（**不自行改写他人文档，交 team-lead 裁决**）

| # | 冲突 | 本工程处理 |
| --- | --- | --- |
| **A-01** ✅**已结案** | 育苗环按钮半径（早期任务书 `0.12R`/`0.095R` 动态 ↔ GDD 恒 `0.10R`） | **G1 补充裁决①**（`art/01 §9 N-01`、`art/02 §5.3`、`art/03 §3.4`、`art/04 §2.4` v0.2 终版）明确恒 `0.10R`，动态口径**作废**；`gdd/02 §2.4 / §9.1` 已回填。本工程常规路径 `nurseryDrawRadius()` 恒返回 `0.10R`，**主流程不实现动态半径**；动态能力仅存在于 ux §10.4 的 44vp 降级流程 `resolveTouchDegrade()`（`b=min(0.12R,c−a,m−c)`，须上报）。**无需再裁决** |
| **A-02** ✅**已闭环** | 符号 `u` 双定义（QA `GAP-01` 阻断级） | art v0.2 已把美术局部基准改名 **`q`**（`q = 0.078·Rs ≈ 0.0671R`），`u` 专属 GDD 极径；本工程主名 **`Q_RATIO` / `getQ()`**（兼容别名 `UNIT_RHO_RATIO` / `getUnitRho()`），`geometry.ts` 只用 `u`、`shapes.ts` 只用 `q`，**禁止用裸 u 表示长度或缩放基准** |
| **A-03** | 握持死角与 GDD 弧道中轴 `A1=90° / A4=270°` 相位（QA `GAP-12`），波 1 用 `A4`、波 2 用 `A1` | `art/03 v0.2 §4 规则 6` 已缓和为「该外沿带**禁止新增信息**，已有元素保留」；本工程**不改几何**（G1 已钉死 6 弧道相位），`LANE_PHASE_DEG=30` 提为可配置常量供真机后调整（须 G1），并加 HUD 活跃来袭弧道**描边细弧**方位冗余指示；死角实际角度待真机实测（V-16） |
| **A-04** | 术语「墨蚀」↔ GDD 唯一权威「蚀体」 | 全仓统一用 **「蚀体」**；「墨蚀」仅作美术侧视觉概念出现在注释，不作单位名 |
| **A-05** | 触觉是否 MVP 强制（QA `GAP-11`） | 实现振动且**可整体关闭**；每个事件视觉反馈独立充分 → 同时满足「可选」与「有冗余」 |
| **A-06** | EC 编号：早期任务书 EC-01…13 ↔ 最新 `01-core-loop.md §5` 实为 **15 项**（新增 EC-15 出生点零裁切） | 按 15 项全覆盖实现（含 EC-14 芯焰负值钳制、EC-15 逐帧 `r+ρ≤Rs` 涟漪插值） |
| **A-10** | UX 边缘情况扩为 **16 项**（UX-E15 涟漪淡入 / UX-E16 130% 文本溢出）+ ux §9.3 Standard 细则 | 全落地：3 档文本缩放 + 外接圆校验 + 130% 自动隐藏「波次」；`reduceMotion` 仅停渲染动效不改玩法数值/tick；9 类事件视觉+触觉冗余；首次进入 4 组状态图例（≤3s / 点按消隐，不阻塞教学短句） |
| **A-08** | `art/03 §2–§3` 的 3 分路 / 9 槽 / 顶部弧冠 HUD ↔ GDD S0 | 严格按 **GDD S0**（6 弧道 × 2 环格 / 圆心 HUD / 育苗环）；`art/03 §4` 的 10 条裁切规则继续有效 |
| **A-09** | 外格拦停 × G1 裁决 A2 的交互缺口：`u_stop(OUTER)=0.860 = Rs`，A2 又要求 `u=0.86` 只画 `ρ=0` 涟漪 | 不改玩法数值；`render.ts` 画「涟漪 + 亮蚀缝折线」保证可辨。真机若读不清，需 team-lead 提请 G1 裁决是否内移停驻点（会改玩法半径） |

详见 `docs/architecture/01-architecture.md §8`。

---

## 8. 架构决策记录

| ADR | 决策 |
| --- | --- |
| 001 | 原生 ArkTS + ArkUI Canvas 自绘，不引入第三方引擎 |
| 002 | 极坐标归一化 `u = r/R` + **统一 vp 坐标空间** + 外接圆零裁切 |
| 003 | 事件驱动帧调度 + 单一 tick 源（默认 `setTimeout` 递归链，`displaySync` 可一行切换） |
| 004 | 运行时程序化自绘素材，零图片 / 字体 / 音频文件 |
| 005 | 单一 tick + 纯只读表现层（`snapshot()` 值投影） |
| 006 | 平台能力收敛到最小可替换封装，不确定 API 一律隔离 + 降级 + 标注 |

见 `docs/architecture/02-adr.md`（每条含背景 / 决策 / 备选 / 后果 / 验证方式）。

---

## 9. 自检结果（源码级，非编译验证）

| 项 | 结果 |
| --- | --- |
| 文件存在 / 目录结构 | ✅ 全部落盘 |
| 模块 import 路径一致 | ✅ 全部相对路径 `./xxx`，无循环依赖 |
| ArkTS 显式类型（零 `any`） | ✅ 人工审查；`IDraw2D` 抽象规避 Canvas 具体签名差异 |
| 几何常量与 GDD 一致 | ✅ `k_s=0.86` / `u_INNER=0.575` / `u_OUTER=0.765` / `θ_i=30+60i` / `Δr=0.58R` |
| 配色与 `art/01 §3.1` 一致 | ✅ 18 个令牌照抄，无 `#FFFFFF`、无绿色系主色 |
| 单位 ID 与造型映射（**art v0.2 终版回归复核**） | ✅ `art/02 §7.2` 12 行映射表逐行核对：`G01→drawD1` / `G02→drawD2` / **`G03→drawD4`** / **`G04→drawD3`** / `E01→drawE1` / `E02→drawE2` / `E03→drawE3` / `E04→drawE4`，与 `units.ts` 完全一致（含交叉映射，禁止按数字后缀推导）；`D4` 圆角盾形核 + 同心生长纹、`E4` 3 子圆、`D1` 取消上浮产出物、`TX-MESH` 退役、`q` 符号消歧均已落实；`Uxx` 仅作文档锚点不进源码 |
| G1 补充裁决①② 落地 | ✅ 按钮恒 `0.10R`（A-01 结案）；不设侧向留白扇区 / 6° 暗隙，6 弧道各 60° 完整扇区，呼吸带纯底色，近黑改双指标计量 |
| **零 `233` / `466` / `200` 硬编码** | ✅ 源码中无具体分辨率常量；`art/03` 的 `s = R/233` 基准缩放改写为纯相对量（见 `geometry.ts` 头注释） |
| **零外部素材引用** | ✅ 无 `.png/.svg/.jpg/.webp/.wav/.mp3/.ogg/.ttf`；全部 Canvas 路径自绘；字体仅系统 HarmonyOS Sans |
| 术语统一 | ✅ 《夜圃》/ 光露 / 芯灯·芯焰 / 育苗环 / 弧道 / 环格 / **蚀体** / 守卫 |
| 5 波编排与 GDD 一致 | ✅ 逐波 4/6/11/10/16 = **47 体**、24/26/28/30/42 s 合计 **150 s**、单局预算 **180 s**、无随机项 |
| 几何复算（TS-02 / SM-R1） | ✅ `P(u,θ)` 在 A0/A1/A4 格与 `ux/01 §4.2` 表误差 ≤0.06 px；`T_cross` E01=10.55 / E02=16.57 / E03=5.80 / E04=9.67 s；`TTK(G02 vs E02)=20.00 s > 16.57 s`；`T_pin(G03 vs E02)=18.33 s` |
| 经济复算（TS-06） | ✅ `floor(0.7×25)=17` / `floor(0.7×50)=35` / `floor(0.7×40)=28`；`clamp(L,0,300)` 单一实现 |
| 帧内 9 步 / 单一 tick | ✅ 无旁路定时器（定时器只在 `FrameScheduler`）；修正 pass 先于伤害 pass（02 §5.4）；`floor` 取整与 `clamp` 各只有一处（GDD §7.3 第 5 条） |
| ux §10.7 工程实现契约 | ✅ (a) 12 格 BOOT 缓存；(b) `atan2(dx,dy)` 命中伪码逐行照抄、`u>0.90` 忽略、`floor(θ/60) mod 6` 边界归下一弧道、圆形热区；(c) `k_s` BOOT 生效、范围 `[0.86,0.90]`、`<0.86` 拒绝并上报；(d) 绘制侧 / 命中侧分工 |
| ux §10.3/§10.4 44vp | ✅ `d_vp=d_px/density` 恒等 `0.20·R_vp`；不达标逐级降级（①扩带宽 ②减按钮 ③**拒绝擅改 12 格结构** ④上报），绝不静默缩小目标 |
| ux §9.3 Standard | ✅ 文本 3 档 + `r_text+ρ_text≤Rs` 校验 + 130% 自动隐藏「波次」（UX-E16）；`reduceMotion` 不改玩法数值/tick；9 类事件视觉+触觉冗余；首次状态图例（UX-E15/E16 全覆盖） |
| EC-15 / UX-E15 零裁切 | ✅ 出生点逐帧 `avail=Rs−r`、`ρ=min(1.10q,avail)`、`shrink=ρ/ρFull`；`avail≤0` 只画 `ρ=0` 涟漪；逻辑计时仍从 `u=0.86`，`Δr/T_cross/TTK/u_stop` 与全部波次数值不变 |
| 弧道相位与 HUD 冗余 | ✅ `LANE_PHASE_DEG=30` 唯一推导点，`laneAxisDeg()` 供全部下游（全仓无第二处 `30+60·lane`）；HUD 活跃来袭弧道描边细弧方位指示（不改几何 / 玩法） |
| import / 符号解析 | ✅ 16 模块全部相对路径可解析、全部具名导入符号存在、零未使用导入 |
| ArkTS 语法 | ✅ 人工审查 + 脚本：零 `any`/`unknown`/`var`、括号平衡、显式类型、`IDraw2D` 抽象规避 Canvas 签名差异 |
| **v0.4 BUG-01…10 逐条修复** | ✅ ①抬手 `changedTouches` 优先 + 缓存回退 + `timestamp` 回退 `Date.now()`；②`hotRadius` 与绘制半径解耦 `max(0.10R, 0.135R)` + 育苗环带角扇区兜底 + `OverlayButton.hotRho` 最近圆心裁决 + `hitTest` 的 `R/Rs≤0` 保护；③部署成功清 `selectedGid`（被拒保持选中）；④停驻 `e.u = min(e.u, uStop)` 不向外瞬移；⑤四个同心圆各自 `beginPath/arc/stroke`；⑥SPAWN 判据改 `withinSafeCircle(p, 0)`；⑦静止降档仅在无活跃威胁（蚀体/特效/凝晶全空）时生效 + 安静帧 `QUIET_FPS=15`；⑧静态层一次性 `transferToImageBitmap` 位图缓存 + 三级降级 + 缓存键精简为 `W\|H\|ks\|profile` + `onResize()/release()` 释放 + `drawFrame` 的 `R≤0` 保护；⑨`nurseryButtons` / `overlayButtons` 按显式 key 复用数组；⑩浮层抬手只认按下按钮（`hotRho` + `TAP_SLOP_VP`） |
| **v0.4 F-A / F-B / F-C** | ✅ 光露凝晶收取（`DEW_*` 常量 + `DewInstance` + `COLLECT_DEW` + `PRODUCE/COLLECT` + `FxKind.DEW` + HUD「凝晶 ×N」）/ 波次来袭预告（非模态、点按穿透）/ 浮层短文案与 130% 档隐藏次要项；**帧内 9 步顺序、`snapshot()` 只读语义、单一经济接口、零裁切 `r+ρ≤Rs` 全部保持** |
| **v0.4 主理人收尾 4 项修正** | ✅ ① `haptics.durationOf(SfxEvent.COLLECT)` 补短 30 ms（`PRODUCE` 按规格保持 0），补齐视觉 + 触觉冗余；② 凝晶外接半径由误用的 `0.9q` 改为真实 `ρ_c = 0.42·k_c·q = 0.2604q`、绘制锚点精确为 `(0.34 + 0.42·k_c)q = 0.6004q`、ttl 细弧按本帧 `avail` 钳制（修 OUTER 格最坏帧 `r+ρ≈0.865R > Rs=0.86R` 导致的误判漏绘）；③ `shapes.drawDew` 增可选 `lwScale`（默认 1.0，**几何路径零改动**），凝晶调用传 `1/k_c` 补偿线宽至物理下限；④ 预告弧跳过握持死角带、配色改 `C.glowIce` 主线 + `C.lineStruct` 端点三角（弃用 `C.erosion` 亮缝色与 `C.warn`）、横幅缩短至 ≤6 字且 130% 档隐藏 |
| **v0.4 自检额外修复（2 项，超出收尾清单）** | ✅ ① `shapes.ts` / `units.ts` 头部注释含 `D*/E*` 序列，其中 `*/` 会**提前终止块注释**导致编译级语法错误 → 改为 `D* / E*`；② `drawFx` 的 `'+5'` 短标原锚在凝晶上方（OUTER 格 `u≈0.82`，`r+ρ_text` 逼近 `Rs`）→ 按 `art/06 §2.2 / §4.2` 改锚核心区光露读数旁 `u≤0.28` 并改用 `safeText` 外接圆校验。`node --experimental-transform-types --check` 现 **14 / 14** `game/*.ts` 全通过（仅纯语法抽查，**非编译验证**） |
| **v0.4 收尾 II · 4 项一致性收敛** | ✅ ① `geometry.evaluateTouchTargets()` 诊断口径改按「放大后 `hotRadius` + 角扇区兜底」的**有效热区直径**判定（`TouchReport` 增 `effectiveHotDiameterVp`，`btnDiameterVp` 保留为绘制直径仅供对比），466 / 390 手表 `layoutDegraded=false`、`degradeReport=''`，不再永久误报降级；判据随 `R` 线性缩放，确实过小的屏仍如实报 degraded；`resolveTouchDegrade()` 仍**只上报、不自动改 12 格结构**。② AOD 档**只冻结凝晶生命周期**（R-01 修正口径，覆盖收尾 II 初版口径）：`advanceTimers` 跳过 dew `ttl` 递减；`step3Economy` 仅用 `if (s.profile !== QualityProfile.AOD)` 包住 `dewTimer` 累加 / `addDew()` / `emit PRODUCE`，**基础产光 `produce` 累加与 `s.L = clampLight(...)` 在 AOD 下照常执行**（AOD 是 RUNNING 实时 tick、非 PAUSED，不产生 EC-08 离线收益；`03 §2.3` / P3 经济闭环）。净效果：已有凝晶 `ttl` 冻结、不产新晶、不自动结算入账、`L` 按实时 tick 正常增长；退出 AOD 从原 `ttl` 继续，收取窗口完整；PAUSED / 后台 `dt=0` 语义不变。③ R-02 术语统一：`art/06 §7.2` 列明的 v0.1 占位旧称全仓改为「凝晶 / 光露凝晶」；HUD「凝晶 ×N」、波 1 教学「先产光 · 收凝晶」、说明卡「露盏菌·原位凝晶」；资源名「光露」与 `DEW_*` 常量名不变。④ R-04 图例扩为 **5 组、每组 ≤6 字（合计 27 字）**，补「凝晶 · 点格收取」，提示行缩为「点按继续」（4 字，不计 32 字配额），6 行 y 等距重排（最大 `|y|=0.33R`）逐行过 `safeText`，130% 档按 UX-E16 隐藏次要项「光露 · 数字短标」 |
| **v0.4 术语 / 红线复核** | ✅ 全仓仅用《夜圃》/ 光露 / 守卫 / 蚀体 / 芯焰 / 育苗环 / 弧道 / 环格 / 凝晶；零 `植物/僵尸/阳光/PVZ` 等词；零新增第三方依赖 / 图片 / 字体 / 音频 / 未核实 `@kit` API |
| 编译 / 真机 | ❌ **未验证**（见 §0 / §6 / §6.1） |

---

## 10. 高影响动作

本工程**未执行** git commit、未删除任何文件、未改写 `design/` / `tests/` / `production/` 与他人文档。
编译、签名、安装、上架、数值回填、发布签字均需用户人工审批。

---

*文档版本 v0.4（BUG-01…10 + F-A 光露凝晶收取 / F-B 波次来袭预告 / F-C 小屏收尾 + 主理人收尾 4 项 + **收尾 II 一致性收敛 4 项**；**§0 诚实声明保留 —— 本环境无 DevEco SDK / 真机，仍属源码级静态自检，未编译验证**）· PH3-A · 程基岩（engineering-lead）*

---

## PH6 收尾（2026-11-29）

本轮在不改 balance 数值、不改 tick 九步顺序、不改既有 BUG-01…BUG-11 修复的前提下，完成
7 项诉求领域的收口：补发 CORE_LOW / CD_READY / FIRE_SINGLE / SLOW 四个反馈事件（BUG-13），
修复守卫消失后凝晶残留（BUG-12），封闭 `u=0.90` 的 1 ULP 边界误判（QA-OBS-01），
并按视觉/触觉审计落地省电档与小屏可访问性优化（ART-02/03/04/05/07/08/09、AUDIO-F01/F02/F03；
AUDIO-F04 编译风险与 ART-11 如实登记为 DEFER）。
其后补齐两处首构建配置阻断（RISK-CFG-01 启动器占位图标 / RISK-CFG-02 混淆规则文件），
并按用户「修复缺陷1」的授权实现 **R-01 玩家设置入口**（`TopState.SETTINGS` 模态浮层：
字号三档 / 动效 / 振动 / AOD 请求四开关 + 精确返回来源态，主菜单与暂停双入口）。
高对比模式、触觉强度三档、设置跨进程持久化仍 DEFER（需用户/G1 拍板，不臆造 API）。

**可复现逻辑门（本环境已实跑）**：
`node --experimental-transform-types tests/harness/run-logic-tests.mjs`
→ **逻辑 103 PASS + 静态探针 16 PASS = 119 PASS / 0 FAIL / 0 SKIP，exit 0**（原始输出见 `tests/harness/.last-run.txt`）。

**交付文档**（构建/运行步骤、变更明细、风险与待裁决项）：

- `docs/release/01-delivery-manifest.md` — 可运行工程文件清单与 DevEco 6.0.0.858 + SDK 6.0.0(20) 构建/运行步骤、逻辑门命令
- `docs/release/02-change-log.md` — 7 领域「既有 × 本轮修复」变更日志（含 file:line 指针）
- `docs/release/03-known-risks-and-decisions.md` — 全部 DEFER、CONCERNS 判定、需用户/G1 拍板项

> **提醒**：119 PASS 只覆盖 headless 逻辑层与文本探针，**不是编译通过、不是真机通过**。
> **编译、签名、安装、真机烟雾与功耗验证仍是用户的一步**（见 §0、§6 与 `docs/release/03` 的 B-1）。
> 发布门维持 **CONCERNS**，烟雾门 **BLOCKED**；发布签字须用户人工审批。本轮未执行 git commit。
