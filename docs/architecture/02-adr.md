# 《夜圃》架构决策记录（ADR）

| 项 | 值 |
| --- | --- |
| 文档编号 | 02-adr ｜ 阶段 PH3-A ｜ 负责人 程基岩（engineering-lead） |
| 状态 | 建议稿，待 G1 / team-lead / 用户审批 |
| 适用 | HarmonyOS 6（API 20）· Wearable · ArkTS + ArkUI 原生 |
| 权威依据 | `design/gdd/00-system-map.md` §1/§3、`01-core-loop.md`、`design/art/01–05`、`design/ux/01`；`01-architecture.md` §0 官方 API 查证结论 |

> ADR 格式：**背景 → 决策 → 备选方案 → 后果（正 / 负 / 中性）→ 验证方式 → 关联需求 ID**。
> 所有决策必须与钉定的引擎版本（HarmonyOS 6 / API 20 / DevEco Studio 6.0.0.858）兼容；存疑处显式标记「需真机 / SDK 验证」，不臆造 API。

---

## ADR-001 · 采用原生 ArkTS + ArkUI Canvas 自绘，不引入第三方引擎 / 跨端框架

**状态**：已接受（用户已拍板）｜**关联**：R1 零裁切 / R3 功耗 / R4 零素材；`00 §1.1`；`art/01 §0`

### 背景
- HarmonyOS 6 智能手表（Wearable）圆形小屏，工作假设 466×466，但**禁止硬编码任何分辨率**。
- 用户硬约束：零第三方素材、零图片文件、Canvas 运行时程序化自绘；30 fps 上限、事件驱动、深底省电、AOD 降级。
- 官方查证（`01-architecture.md` §0.1/§0.2）：ArkUI 原生 `Canvas` + `CanvasRenderingContext2D` + `OffscreenCanvas` 在 **Wearable 18+** 可用（API 20 覆盖），`displaySync` / `vibrator` / `batteryInfo` 均有官方 API 参考页。

### 决策
采用 **ArkTS + ArkUI 声明式 UI 壳 + 单一 `Canvas` 组件自绘**。`oh-package.json5` 不含任何第三方运行依赖；`deviceTypes: ["wearable"]`；全部游戏画面由 `shapes.ts` 的 `draw*` 纯函数生成 Canvas 路径。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| Godot 4 / Unity / Unreal 5 导出到 HarmonyOS | 无官方 Wearable 导出链；引擎运行时自带资源 / 字体 / 图片，直接违反「零第三方素材、零图片文件」；引擎默认渲染管线与 30 fps 事件驱动 / AOD 1-bit 降级无法细粒度控制；包体与功耗不可接受 |
| Flutter / React Native / ArkUI-X 等跨端框架 | 额外运行时与素材依赖；Canvas 细粒度控制反而更绕；手表端生态与官方 API 支持不如原生 |
| 纯 ArkUI 声明式组件（无 Canvas）拼 UI | 12 个弧形扇格、径向向心动画、极坐标扇形命中、程序化自绘单位全部无法用标准组件表达；且组件树逐帧刷新成本高 |
| WebView + HTML5 Canvas | 引入 Web 运行时、无法保证 30 fps / AOD / 振动 API 直连，且与「原生」要求相悖 |

### 后果
- ✅ 正：零素材、零额外依赖、包体最小；可直接用 `displaySync` / `vibrator` / `batteryInfo`；绘制与帧率完全可控；S8 表现层可做成纯只读。
- ✅ 正：全部绘制是 ArkTS 纯函数 → QA `GATE-L1` 可在无真机环境做规格级复算。
- ❌ 负：无引擎的可视化编辑器 / 场景树 / 资源管线，一切靠代码；美术调整需改 `shapes.ts` 参数。
- ❌ 负：ArkTS 是 TypeScript 严格子集（禁 `any`/动态对象 / 解构等），需显式类型，代码量上升 → 以 `types.ts` 集中定义类型、`IDraw2D` 抽象收敛平台 API 来缓解（见 ADR-006）。
- ⚠️ 中性：`app.json5` 的 `icon` 字段按官方模板必填且分层图标需 PNG 前景 → 登记为 A-07。**PH6 第三批已闭环**：落盘 216×216 占位 PNG 启动图标（OS chrome，非游戏素材，可同名替换），游戏内仍零位图、100% Canvas 自绘；DevEco 资源编译器接受度 DEFER。

### 验证方式
- 静态：`oh-package.json5` 依赖为空；全仓扫描 `.png/.svg/.jpg/.wav/.mp3/.ogg/.ttf` 零命中；`module.json5` `deviceTypes` 含 `wearable`。
- 编译 / 真机（**本环境不可执行**）：DevEco Studio 6.0.0.858 打开 `app/` → Build HAP → 手表安装冷启动无崩溃（`SM-E2E-01`）。

---

## ADR-002 · 采用「极坐标归一化几何 `u = r/R` + 统一 vp 坐标空间 + 外接圆零裁切」

**状态**：已接受｜**关联**：R1 零裁切；`00 §1.5` / `§3.4`；`ux/01 §3/§4/§10`；`art/03 §4` 10 条规则；`TS-09` / `SM-01…10` / `SM-K1/K2`

### 背景
- 圆形表盘厂商遮罩 / 表冠 / 传感器 / 曲面折射会裁切边缘；GDD 给出 `Rs = k_s·R = 0.86R` 安全圆，要求**零裁切**且**参数化适配任意圆屏**。
- 官方查证（`01-architecture.md` C2/C9/C10）：`onAreaChange` 返回 **vp**、`onTouch` 的 `touches[].x/y` 是**相对组件、单位 vp**、Canvas 绘制接口无特别说明时**单位 vp**、OffscreenCanvas 同样。多篇官方 / 社区文章把 vp↔px 混用列为头号线上事故（图形缩在左上角、触控与图形对不上）。
- QA `GAP-01`（阻断级，art v0.2 已闭环）：`u` 在 GDD 是**无量纲 `r/R`**；美术 v0.1 曾把有量纲长度 `0.078·Rs` 也写作 `u`，同名不同义。**art v0.2 已把美术侧基准正式改名 `q`（`q = 0.078·Rs ≈ 0.0671R`），`u` 专属 GDD 极径，明令禁止混用**（`art/02 §0/§1.1`、`art/04 §0`）。

### 决策
1. **唯一几何入口** `geometry.ts`：`R = min(W,H)/2`、`O = (W/2,H/2)`、`Rs = k_s·R`、`P(u,θ) = (O_x + u·R·sinθ, O_y − u·R·cosθ)`（θ 自 12 点起顺时针）。输出 12 格中心、育苗环按钮位置、扇区归属函数、外接圆判定。
2. **全部坐标统一在 vp 空间**：Canvas 尺寸 / 离屏缓存尺寸 / 触摸坐标 / 绘制坐标 / 几何量一律 vp。物理像素只在 `getWindowProperties().windowRect` 与 `densityPixels` 诊断处出现，且集中在 `geometry.ts` 一处，转换后立刻归一。
3. **`u` 恒为无量纲归一化极径 `r/R`**；美术侧局部基准（art v0.2 定名 `q = 0.078·Rs ≈ 0.0671R`）在工程侧命名 **`Q_RATIO`**（兼容别名 `UNIT_RHO_RATIO`），只在 `shapes.ts` / `render.ts` 的 `ctx.scale(q·k, −q·k)` 中出现。**`geometry.ts` 只用 `u`，`shapes.ts` 只用 `q`，禁止用裸 `u` 表示长度或缩放基准**。
4. **零裁切用外接圆判定，禁用 AABB**：`r_i + ρ_i ≤ Rs`；旋转元素用旋转后包围宽高 `ρ = √((w/2)²+(h/2)²)`；文本水平排布且宽 `≤ 2√(Rs²−y²) − 0.034R`；越界**直接回收，不 clamp 贴边**。文字另有 `textWithinSafeCircle()` 的 `r_text + ρ_text ≤ Rs` 校验（ux §9.3(a) / UX-E16）。
5. **命中判定按 ux §10.7(b) 完整伪码**：`dx = P.x−O.x, dy = O.y−P.y`、`θ = normalize_0_360(deg(atan2(dx,dy)))`（atan2 两参数依次为 sin 分量 dx、cos 分量 dy，与 `P(u,θ)` 互逆）；先半径带后扇区；`u>0.90` 忽略；育苗环圆形热区 + `argmin` 圆心距；战场 `lane = floor(θ/60°) mod 6`（边界归顺时针下一弧道 UX-E11）、`ring = u ≥ 0.67 ? OUTER : INNER`；`u>0.86` 呼吸带忽略。
6. **`k_s` 可配置且 BOOT 生效**（ux §10.7(c)）：配置键 `screen.safeCircleK`，默认 0.86，设备遮罩表覆写，校验 `0.86 ≤ k_s ≤ 0.90`；**BOOT 时由 S0 读取一次、运行期不变**；`k_s<0.86` **拒绝并上报 G1**（会改变 `Δr=0.58R` 与全部 `T_cross`），不得静默生效。覆写后只重算几何，波次 / 经济 / 胜负逻辑**完全不依赖像素**（`W-E11` / `SM-K2`）。
7. **G1 裁决 A2 / EC-15 / UX-E15**：蚀体逻辑起点仍 `u = 0.86`（`Δr / T_cross / TTK / u_stop` 与全部波次数值不变），绘制上在 `u = 0.86` 以 `ρ = 0` 细线涟漪淡入（≤200 ms），推进到 `u ≤ 0.80` 才展开体块；`render.drawEroders()` **逐帧** `avail = Rs−r`、`ρ = min(1.10q, avail)`、`shrink = ρ/ρFull`，涟漪 `ρ: 0→1.10q` 插值任何一帧都不越界；粒子生成点 `r ≤ 0.90·Rs`。
8. **44vp 不静默缩小 + 逐级降级**（ux §10.3 / §10.4）：`d_vp = d_px/density` 与本工程 `d_vp = 0.20·R_vp` 恒等（坐标即 vp）；不达标时 `resolveTouchDegrade()` 按 ①扩育苗环带宽 `b = min(0.12R, c−a, m−c)` ②减按钮数 6→5→4 ③**拒绝擅改 12 格结构** ④上报裁决 逐级返回 `TouchReport`，绝不悄悄缩小热区（M-04 / `SM-TT4` / `XA-14`）。常规路径按钮半径恒 `0.10R`，**主流程不实现动态半径**。
9. **弧道相位可配置**：`LANE_PHASE_DEG = 30` 为 `geometry.ts` 唯一推导点，`laneAxisDeg(lane)` 供全部下游；默认与 GDD 一致，真机确认握持死角后可调（须 G1 裁决，会牵动 spawn 表）。不改几何的缓解项是 HUD 活跃来袭弧道**描边细弧**方位冗余指示。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| 像素绝对布局（466/233 硬编码） | 直接违反硬约束；换分辨率全崩；`TS-09` / `SM-R1–R5` 全 FAIL |
| `LengthMetricsUnit.PX` 让 Canvas 吃 px | 官方确认可用（C3），但 `onTouch` 给 vp、`onAreaChange` 给 vp，需处处乘 `vp2px`，一处漏乘即错位；统一 vp 是零换算方案 |
| AABB 矩形命中 / 矩形包围盒裁切 | 圆屏上 AABB 会把角落误判为可见，`art/03 §4 规则 1` 明令禁用；`SM-01` 有 AABB 对照用例 |
| 逻辑出生点改为 `r = Rs − ρ_e ≈ 0.786R`（`art/03 §7.3` 方案 1） | 会改变 `Δr` 与全部 `T_cross` / TTK 玩法数值；G1 裁决 A2 明确选方案 2 |
| 越界元素 clamp 贴边 | 会在弧缘堆积亮带，既难读又费电（`art/03 §4 规则 8` / `SM-08` / `SM-RC1`） |

### 后果
- ✅ 正：换分辨率 / `k_s` 覆写只需 S0 重算，业务代码零改动；触摸与绘制天然对齐，规避 vp/px 事故；`GAP-01` 在源码层被消解。
- ✅ 正：全部几何是纯函数 → 5 种分辨率 + 12 格坐标可在本环境静态复算（`TS-09` / `SM-R1–R5` 可自动化部分）。
- ❌ 负：`P(u,θ)` 的 `sin/cos`/`atan2` 每帧有少量浮点开销（< 20 个动态对象，可忽略；静态层坐标只在 `configure` 时算一次并缓存）。
- ❌ 负：符号 `u`（极径）与 `q`（局部长度）分属两套命名空间，需靠 `Q_RATIO` 与各文件头契约注释维持；art v0.2 已同步消歧，列入 A-02 报备。
- ⚠️ 中性：`k_s` 真机遮罩实测值、`density` 真值**本环境不可得**，只能参数化 + 注入式诊断，列入 E-02 / E-03 待验证。

### 验证方式
- 静态：`configure(396/454/466/480/494)` 断言 `R/Rs/12 格心/θ_i`；注入 `k_s=0.90` 生效、`k_s=0.82` 被拒；`hitTest` 扇区边界归属；`withinSafeCircle()` 对注入越界元素返回 false；全仓扫描裸写 `466/233/200`（仅 `s = R/233` 基准换算与注释豁免）。
- 真机（**本环境不可执行**）：`SM-10` 白底全圆遮罩图、`SM-K4` 表冠握持、`SM-TT4` density 换算、`SM-R5` 像素级截帧。

---

## ADR-003 · 采用「事件驱动帧调度 + 单一 tick 源」，不采用恒定 rAF 循环

**状态**：已接受｜**关联**：R3 功耗 / `art/04 §5.1–5.3`；`00 §3.4`；`01-core-loop.md §2.3 / §7.3`；`TS-05` / `AC-04` / `AC-12`

### 背景
- 硬约束：≤30 fps（**非 60**）、**事件驱动**（无动画停循环）、波间 500 ms 静态刷新、`PAUSED` 冻结 tick 与渲染、静止且 `N_all = 0` 可降至 1 fps 或停渲染；三档降级（30 / 20 / 5 fps）+ `reduceMotion`。
- 官方查证（C5/C6）：ArkTS **没有** `requestAnimationFrame`；`displaySync`（`@kit.ArkGraphics2D`）提供 VSync 对齐的 `on('frame')` + `setExpectedFrameRateRange`，`@ohos.animator` 提供 `onFrame`，`FrameCallback` + `UIContext.postFrameCallback` 见技术文章；官方明确要求页面隐藏 / 销毁时 `stop()`。
- GDD `00 §3.4` 第 2 条：**S1 的 tick 是唯一时间源**，产光 / 冷却 / 移速 / 波次 / 撤销窗口 / 输入锁全部由同一 tick 推进，**禁止各模块各自起定时器**，否则暂停冻结会漏项。

### 决策
1. **单一 `tick(Δt)`**：`gameLoop.ts` 显式 1→9 步（`01 §2.3`），全帧唯一 Δt；`units/waves/state/input/render/haptics` 中**禁止出现任何定时器**。
2. **`FrameScheduler` 接口 + 默认 `setTimeout` 递归链实现**：支持 `setFps()` / `start()` / `stop()` / `requestSingleFrame()`（输入 / 事件唤醒单帧）。Δt 夹取到 `[0, 1/15] s` 防后台恢复时单帧巨跳。
3. **默认不启用 `displaySync`**：API 虽已确认存在，但手表上 `setExpectedFrameRateRange({expected:30,min:…,max:…})` 的实际可达帧率、后台行为、与 Canvas 重绘的耦合均**需真机验证**。切换点（`gameLoop.ts` 内）以注释标出，一行替换即可升级为 VSync 对齐实现。
4. **停循环条件**：`N_all = 0` 且无动画 → `stop()`；波间 / 静态态 → 500 ms 静态刷新；`PAUSED` / 后台 / 灭屏 / Canvas 不可见 / `aboutToDisappear` → `stop()` + 保留一帧静态快照。
5. **三档降级**：正常 30 fps（L3 开 / 粒子 40 / 三件套发光）；省电 20 fps（关 L3 / 粒子 20 / 发光改纯色描边 / 关呼吸 / 敌人 3 帧简化轮廓）；AOD 档 5 fps（1-bit 近似、只画芯焰 + 波次 + 倒计时、不绘制单位、整体 2 vp 位移）。`reduceMotion` 关闭呼吸 / 位移 / 粒子但**保留状态线型变化**（语义不丢失）。
6. **降级触发**：`batteryInfo.batterySOC ≤ 30`（C12 确认）、静止 5 s、系统失焦；省电模式的 `powerMode.isPowerSaveMode()`（C13 未完全确认）用最小封装隔离 + 默认关闭 + 标注需 SDK 复核，绝不臆造。
7. **反馈时延**：点按在**当帧**同步产生可见反馈（辉光 / 灰闪 / 数字变化），通过 `requestSingleFrame()` 立即唤醒，不依赖异步资源加载 → `≤100 ms`（`01 §6.4`）。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| 恒定 `setInterval(fn, 33)` 全时循环 | 无动画时空转耗电，违反 `art/04 §5.1`「事件驱动、无动画停循环」；官方文章指出 JS 定时器不与 Vsync 对齐、页面隐藏仍跑（C6） |
| 各模块自起定时器（产光一个、冷却一个、波次一个） | 直接违反 `00 §3.4` 第 2 条；暂停冻结必然漏项，`TS-05` / `AC-04` FAIL |
| 默认 `displaySync` 驱动 | API 名已确认，但手表端行为需真机验证；本环境无法验证，作为「可切换增强」而非默认，避免把未验证能力放进主路径 |
| `@ohos.animator` 帧动画作为主循环 | 官方定位为「属性插值动画」，需 `begin/end` 值且相对重量；游戏逻辑是自定义 Δt 模拟，非属性插值，用它反而绕 |
| 用真实时间差 `Date.now()` 直接当 Δt 且不夹取 | 后台恢复会产生巨大单帧跳变，导致蚀体瞬移 / 波次爆发（违反 `W-E06`） |

### 后果
- ✅ 正：功耗最优（无动画零回调）；暂停冻结可靠（单一时间源）；帧内 9 步顺序确定 → QA 可注入虚拟 Δt 做确定性单测（`TS-05` / flaky 隔离要求）。
- ✅ 正：`setTimeout` 是纯 ArkTS 能力，零平台 API 风险，本环境可静态自检全部调度逻辑。
- ❌ 负：非 VSync 对齐，`setTimeout` 有抖动 → 30 fps 是「上限目标」而非严格锁帧；系统可能在重载时掉帧。缓解：Δt 用实际间隔而非固定 1/30，模拟按时间推进而非按帧数；真机可切换 displaySync 复测。
- ❌ 负：停循环 / 唤醒的状态机比恒定循环复杂，需仔细处理「输入唤醒 → 单帧 → 再停」的竞态；`GameController` 统一收口。
- ⚠️ 中性：AOD 档是**应用内近似**，未接入系统 AOD / 1-bit 硬件能力（C14 未找到三方 API），列入 E-06。

### 验证方式
- 静态：注入虚拟时钟，断言 9 步调用顺序恒为 1→9、全帧 Δt 唯一、无旁路定时器；断言 `PAUSED` 时 `L` / 波时 / 蚀体位置 / 冷却 / 撤销窗口均不变；断言 `N_all=0` 时 `stop()` 被调用；断言三档 fps 参数 30/20/5 与 L3 / 粒子 / 发光开关映射正确。
- 真机（**本环境不可执行**）：DevEco Profiler 帧率 / 电流 / 温升（`PP` 系列）、三档切换无语义丢失、AOD 长时静置 ≥2 h 烧屏对比。

---

## ADR-004 · 采用「运行时程序化自绘素材」，零图片 / 字体 / 音频文件

**状态**：已接受（用户硬约束）｜**关联**：R4 原创 / 版权隔离；`art/01 §0/§9`、`art/02`、`art/04 §0/§2/§6`、`art/05 Part B`；`TS-04` / `CP` 系列

### 背景
- 用户硬要求：**零第三方素材、零图片文件**；所有角色 / 图标 / 音效 / 名称 100% 原创；只借用塔防 / 资源 / 波次通用机制。
- `art/02` 给出 5+5 造型的完整 Canvas 路径坐标（归一化 `u` 单位）、5 种程序化纹理、6 个 HUD 图标、13 个 `draw*` 例程；`art/01 §3.1` 给出 18 个配色令牌；`art/04 §4` 给出 19 个 one-shot 音效事件方向。
- 官方查证（C1/C2/C4/C11/C15）：Canvas 路径 API、`OffscreenCanvas` 缓存、`vibrator` 均可用；**音频 `AudioRenderer` 具体签名未核实**。

### 决策
1. **全部视觉资产是 `shapes.ts` 的纯函数** `draw<ID>(ctx, cx, cy, k, state, phase, rot?)`：不读全局可变状态、不加载资源、不起定时器（`art/04 §1.2`）。零 `.png/.svg/.jpg/.webp`、零字体文件（只用系统 HarmonyOS Sans）。
2. **造型 ID 与 GDD 单位 ID 解耦**：`D1–D4 / E1–E4` 造型 ID 与 `draw*` 例程名**冻结不变**（美术包刻意留的解耦点），`units.ts` 用显式映射表把 `G01–G04 / E01–E04` 映射到造型（注意 `G03↔D4`、`G04↔D3` 交叉，禁止按序号硬推）。GDD 改名不改代码。
3. **MVP 只实现 4+4**：`drawD1…D4` / `drawE1…E4`；`D5/E5` 停用（`02 §9.1` 明确说明这样零改动）。v0.2 收敛方向落实：`D4` 用圆角盾形核 + 同心生长纹（消解 GDD「无方形网格」冲突）、`D1` 产光改「盏心菱形核涨落 + HUD 数值跳动」（取消下落物，符合 GDD 且省电）、`E4` 子圆 3 个对齐「3 只/组」。
4. **状态四重编码**：形状 / 线型 + 纹理 + 明度 + 颜色（颜色仅第 4 重冗余）。冷却用 `TX-HATCH` 斜线 + 虚线轮廓、选中用外圈、告警用顶部小三角 → 灰度 / 三型色觉模拟下仍可辨（`art/02 §1.6` / `art/05 A3 #4`）。
5. **音效走 `art/04 §4.4` 首选路径**：**纯振动 + 视觉反馈，静音可完整游玩**。`haptics.ts` 只用已确认的 `vibrator.startVibration`（C11）+ `ohos.permission.VIBRATE`；`IAudioSynth` 保留 19 个事件 ID 与空实现接口，**不臆造 `AudioRenderer` API 名、不打包任何音频文件**。每个事件必有视觉 + 触觉冗余，音频永不是唯一通道。
6. **辉光用「暗底描边 + 亮线 + 可选 1 圈半透明外扩」三件套**替代 `shadowBlur`；禁全屏渐变、禁 `#FFFFFF`、深色 ≥88% 安全圆（`art/01 §4`）。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| 打包 PNG / SVG 图标 / 图集 | 直接违反用户红线与 `art/04 §0`；引入资源加载失败路径、包体、版权溯源成本 |
| AI 生成图片 / 素材站采样 / 图标库 | `art/05 B3/B5` 黑名单明令禁止（训练数据来源争议） |
| 自带字体文件 | `art/05 B5` 只允许设备自带 HarmonyOS Sans |
| 运行时合成 PCM 并经 `AudioRenderer` 播放（次选） | `art/04 §4.4` 明确要求 engineering-lead 按 SDK 实测确认接口名；本环境无 SDK，**不臆造 API**；且「静音可完整游玩」下该路径非必需 |
| 把造型 ID 直接等于 GDD 单位 ID | GDD 命名可能变（`G03/G04` 职能与 `D3/D4` 交叉），美术包已冻结 `D*/E*`；解耦可零改动吸收改名 |

### 后果
- ✅ 正：100% 原创、零授权义务（`art/05 B5` 结论）；零资源解压 / 加载失败路径；静态层可离屏缓存；QA `TS-04` / `CP` 系列可做纯文本扫描。
- ✅ 正：绘制例程是纯函数 → 可用注入假 `IDraw2D` 做无真机单测；换色令牌即可做色觉模拟（`art/05 A4`）。
- ❌ 负：复杂的贝塞尔 / 扇形路径手写量大，且需严格满足外接圆零裁切；每个 `draw*` 都应声明 `ρ` 并过 `r_i+ρ_i ≤ Rs`（`art/04 §6 A5`）。
- ❌ 负：**无音频**是相对 `art/04 §4.2` 19 事件的降级；已通过「每个事件视觉 + 触觉冗余」保持语义完整，但「19 个合成音效」本身未实现 → 列入 A-05 / E-05，交 team-lead 决定是否 P1 补齐。
- ⚠️ 中性：分层图标 `app_icon` 需 PNG（A-07），属工程模板资源而非游戏素材。**PH6 第三批已落盘** 216×216 占位启动图标（`app/AppScope/resources/base/media/app_icon.png`，无游戏 IP、可同名替换）；游戏素材仍为零位图、100% Canvas 路径自绘。

### 验证方式
- 静态：全仓扫描外部素材扩展名零命中；`palette.ts` 色值全部来自 `art/01 §3.1` 登记表；`units.ts` 映射表与 `art/02 §9.1` 一致；`shapes.ts` 每个 `draw*` 声明 `ρ`；B3 黑名单 13 类 / B6 12 项逐项自查。
- 真机（**本环境不可执行**）：灰度 + 三型色觉模拟辨认（`AV-CV1–CV5`）、静音完整通关（`AV-SIL1`）、30 cm 3 秒辨认 5 种核形。

---

## ADR-005 · 采用「单一 tick + 纯只读表现层 + 状态与绘制分离」

**状态**：已接受｜**关联**：`00 §3.4` 第 3 条；`01-core-loop.md §3.3 / §6.3`；`TS-05/TS-07`；`AC-01/AC-04`

### 背景
- GDD 明确：S8 是**纯只读表现层**，不持有游戏状态，只订阅各系统只读字段；便于后台降级时直接停渲染而不破坏模拟。
- `01 §3.3` 定义只读投影 `{ HP_core, L, wave_index, wave_time_left, state, sub_state, selected_guard, unlocked_guards[], N_all }`；`§6.3` 规定 S8 **不得回写**任何字段，所有变更必须经 S2 → S1 输入通道。
- 需要支持「一键重开完整重置」与「`PAUSED` 冻结一切」，且 QA 要求确定性可复现（固定 5 波 + 单一 tick + Δt 统一）。

### 决策
1. `state.ts` 持有全部可变状态；`snapshot(): SessionSnapshot` 返回**值投影**（不含可变引用）。`render.ts` 只接受 `SessionSnapshot`，编译期即约束「不回写」。
2. 全部状态变更经 `input.ts` → `GameController` → `state.ts` 单向通道；`render.ts` / `shapes.ts` / `haptics.ts` 无写权限。
3. `reset()` 完整重置 `L=75 / HP_core=5 / wave_index=1 / session_time=0 / 12 格全空 / 冷却清空 / 撤销栈清空 / fx 清空`（`AC-01` / `SM-E2E-12`）。
4. 顶层状态迁移表集中定义，非法迁移拒绝且不改状态（`TS-07`）；`WAVE_ACTIVE` 可与 `IDLE/SELECTING/PLACING` 并行叠加，用独立布尔而非互斥枚举实现。
5. 经济接口单一：部署扣费、撤销返还 `floor(0.7·cost)`、击退返还 `r`、波次奖励 `L_wave`、`clamp(L,0,300)` 全部走同一函数；取整只在 `gameLoop.ts` 一处（`01 §7.3` 第 5 条 / `TS-06`）。
6. 仲裁顺序固定 **先 WIN 后 LOSE**（`EC-12` / `W-E05`）；`HP_core` 展示值钳制 ≥0（`EC-14`）；超时 240 s 按 `EC-10` 收束。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| `render.ts` 直接读写 `SessionState`（少一层投影） | 违反 `00 §3.4` 第 3 条 / `01 §6.3`；后台停渲染时状态仍可能被表现层改动，破坏模拟；QA 无法做只读断言 |
| 每个系统自己管理自己的状态 + 自己的定时器 | 违反单一 tick（ADR-003）；暂停冻结漏项；状态一致性无法保证 |
| 用 `@State` ArkUI 响应式变量承载游戏状态 | 声明式 UI 状态会触发组件树重建，与 Canvas 自绘重复；且 `Index.ets` 会「持有游戏状态」，违反分层 |
| `round()` 代替 `floor()` / 各处取整 | `0.7×25 = 17.5` 的跨端取整差异会破坏撤销返还一致性（`TS-06`） |

### 后果
- ✅ 正：确定性、可注入虚拟时钟单测；暂停 / 后台只需停 `scheduler` + 停止渲染，模拟完整无损；重置可靠。
- ✅ 正：表现层可单独降级（AOD 只画 3 项）而无需触碰逻辑。
- ❌ 负：每帧构造 `SessionSnapshot` 值对象有少量分配（手表上 30 fps、字段 <20 个，可忽略；若真机剖析显示压力，可改为复用同一对象 + 只读接口，但不引入热路径动态分配）。
- ⚠️ 中性：`SessionSnapshot` 是**值拷贝**而非强制不可变（ArkTS 无 `readonly` 深层冻结），靠架构约定 + 代码审查保证，列入控制清单第 5 条。

### 验证方式
- 静态：注入输入队列断言状态迁移矩阵；断言 `snapshot()` 与 `state` 无共享引用；断言 `reset()` 后全部字段；断言 `WIN` 仲裁先于 `LOSE`；断言 `floor(0.7·25)=17`、`floor(0.7·50)=35`、`floor(0.7·40)=28`、`clamp` 边界。
- 真机（**本环境不可执行**）：`SM-E2E-03/10/12` 开局 / 胜负 / 一键重开第二局无状态串扰；连续 3 局内存增长（`PP-MEM1`）。

---

## ADR-006 · 平台能力收敛到最小可替换封装，不确定 API 一律隔离 + 降级 + 标注

**状态**：已接受｜**关联**：`01-architecture.md §0.2 C13/C14/C15/C16/C17`；`art/04 §4.4 / §5.4`；QA `D-05 / D-08`

### 背景
- 任务书明确：**禁止凭记忆捏造 API**；查不到就如实写明并给降级方案；`art/04` 只给方向、不假定 API。
- 官方查证结果分三级：✅ 已确认（Canvas / OffscreenCanvas / vibrator / batteryInfo / displaySync / window / onTouch / 工程配置）；⚠️ 未完全确认（`powerMode.isPowerSaveMode()`、`FrameCallback`）；❌ 未找到三方公开 API（AOD 1-bit 绘制、系统级 pixel-shift 防烧屏、表冠旋转事件、圆形遮罩形状查询、`AudioRenderer` 签名）。
- 本环境无 SDK，无法编译验证任何 API 名。

### 决策
1. **平台 API 只允许出现在 4 处**：`geometry.ts`（窗口尺寸 / density）、`gameLoop.ts`（帧调度）、`haptics.ts`（振动）、`*.ets`（UI 声明 / 生命周期）。L2–L5 逻辑层零平台依赖 → 可移植、可静态自检、QA `GATE-L1` 纯函数单测可直接跑。
2. **`IDraw2D` 抽象**（`types.ts`）：把 Canvas 绘制收敛为一组语义原语（`beginPath/moveTo/lineTo/arc/quadraticCurveTo/bezierCurveTo/closePath/fill/stroke/fillRect/clearRect/fillText/save/restore/translate/scale/rotate/ellipsePath`），由 `render.ts` 内的 `CanvasDraw` 适配器实现。`shapes.ts` 全部 `draw*` 只依赖 `IDraw2D` → 纯函数、可注入 mock 单测、且**规避 ArkUI Canvas 具体签名差异**（如 `fillStyle` 联合类型、`ellipse` 可用性）。椭圆一律用 `arc + scale` 组合实现，不依赖 `ctx.ellipse`。
3. **静态层缓存三级降级**：`transferFromImageBitmap` → `drawImage(bitmap,0,0)` → `drawStaticDirect(ctx)`，全部 `try/catch`，任一环节失败都不白屏（C4）。
4. **振动**：`try/catch` 包裹 `vibrator.startVibration`，权限 `ohos.permission.VIBRATE`（normal / system_grant），失败静默；`haptics.setEnabled(false)` 可整体关闭。
5. **音频**：`IAudioSynth` 空实现 + 19 事件 ID 占位；**不引用任何未核实的音频 API 名**（C15 / ADR-004）。
6. **省电模式 / AOD / 防烧屏 / 表冠**：`powerMode` 用薄封装 + 默认关闭 + 「需 SDK 复核」注释；AOD 档与 ±2 vp 微移是**应用层近似**，不声称接入系统能力；表冠降级为长按芯灯；圆形遮罩用 `getWindowAvoidArea` + 可配置 `k_s` 设备遮罩表覆写。全部在 `app/README.md` 的「已知需真机验证项清单」中登记。
7. **生命周期信号桥** `lifecycle.ts` 用**纯 ArkTS 单例**（零平台 API 风险）；`EntryAbility.onBackground/onForeground` 与 `Index.onPageHide/onPageShow` 都向它发信号。`@StorageLink + @Watch` / `emitter` 记为可选增强但**本工程不依赖**（未核实其在本 SDK 的确切签名）。
8. **API 版本钉定**：`compileSdkVersion / targetSdkVersion = "6.0.0(20)"`，`modelVersion = "6.0.0"`；所有 ADR 与该版本兼容。若引擎 / SDK 版本超出本次查证范围，标记知识缺口并回问主理人，不臆造。

### 备选方案
| 备选 | 为何否决 |
| --- | --- |
| 直接在 `shapes.ts` 用 `CanvasRenderingContext2D` 具体类型 | 与平台签名强绑定，无法注入 mock 单测；`fillStyle` 联合类型 / `ellipse` 可用性等差异会散落全仓 |
| 凭常见写法猜 `AudioRenderer` / `powerMode` / AOD API 名并写进主路径 | 明确违反任务书「禁止凭记忆捏造 API」；一旦签名不符即编译失败或运行时异常 |
| 用 `emitter` / `@Watch` 做生命周期（未核实签名） | 本环境无法验证，放进主路径风险高；纯 ArkTS 单例可完全静态自检 |
| 直接放弃振动 / 音频相关所有反馈 | `art/05 A3 #13` 要求每事件有视觉 + 触觉冗余；保留已确认的 `vibrator` 是合规且零风险的 |

### 后果
- ✅ 正：不确定能力全部可替换 / 可关闭；任一平台 API 失效都不会白屏或阻断主玩法；逻辑层可在本环境完整静态自检。
- ✅ 正：`IDraw2D` 让 `shapes.ts` 成为真正纯函数，`art/05 A4` 的「换色令牌重绘做色觉模拟」可直接实现。
- ❌ 负：多一层适配器与接口定义，代码量上升；每帧绘制多一次间接调用（<220 draw/帧预算内，可忽略）。
- ❌ 负：AOD / 系统防烧屏 / 表冠 / 音频**都不是完整实现**，属明确降级；列入 E-05/E-06/E-16 与 README 待验证清单，需用户在真机阶段决策是否补齐。
- ⚠️ 中性：`IDraw2D` 是本项目自定义抽象，不是 HarmonyOS 官方接口；README 需说明其用途，避免误读。

### 验证方式
- 静态：扫描 `game/*.ts` 中 `@kit.` / `@ohos.` import 只出现在允许的 4 处；`shapes.ts` 零平台 import；`haptics.ts` 的 `catch` 分支存在；ADR-006 清单与 `03-performance-power-budget.md §6` API 核对表逐项对齐。
- 编译 / 真机（**本环境不可执行**）：DevEco Studio 编译确认所有已确认 API 名；真机逐项验证振动权限、省电档触发、AOD 降级、防烧屏微移、`k_s` 遮罩。

---

## 决策索引与状态

| ADR | 标题 | 状态 | 需用户/team-lead 裁决的遗留 |
| --- | --- | --- | --- |
| 001 | 原生 ArkTS + Canvas，不用第三方引擎 | 已接受（用户拍板） | A-07 分层图标 PNG 与零图片红线；A-04 术语「墨蚀」→ 统一「蚀体」 |
| 002 | 极坐标归一化 + 统一 vp + 外接圆零裁切 | 已接受 | A-01 按钮半径（**G1 补充裁决①已结案，恒 `0.10R`**）；A-02 `u` 双定义（art v0.2 改名 `q`，已闭环报备）；A-03 弧道相位 vs 握持死角（v0.2 规则 6 已缓和口径，待真机实测） |
| 003 | 事件驱动帧调度 + 单一 tick | 已接受 | E-07 displaySync 真机可达帧率 |
| 004 | 程序化自绘，零素材文件 | 已接受 | A-05 / E-05 19 个合成音效未实现（P1 决策） |
| 005 | 单一 tick + 纯只读表现层 | 已接受 | — |
| 006 | 平台能力最小封装 + 不确定 API 隔离 | 已接受 | E-04/E-05/E-06 振动 / 音频 / AOD 真机验证 |

### 变更记录
| 版本 | 阶段 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1 | PH3-A | 首版 6 条 ADR（背景 / 决策 / 备选 / 后果 / 验证 / 关联） | 程基岩（engineering-lead） |
| v0.2 | PH3-A 收尾 | art v0.2 终版回归：ADR-002 符号 `q` 闭环、按钮半径 G1 补充裁决①结案（恒 `0.10R`）；决策索引状态同步 | 程基岩（engineering-lead） |
| v0.3 | PH3-A 终版 | ADR-002 扩为 9 条决策：q/u 分离、ux §10.7(b) 命中伪码、k_s BOOT 生效与越界上报、44vp 逐级降级、弧道相位可配置 | 程基岩（engineering-lead） |
