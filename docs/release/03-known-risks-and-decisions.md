# 《夜圃》PH6 · 已知风险、DEFER 与待裁决清单（03-known-risks-and-decisions）

| 项 | 值 |
| --- | --- |
| 文档编号 | 03-known-risks-and-decisions ｜ 任务 PH6-REL ｜ 阶段 PH6 交付汇编 |
| 负责人 | 路远行（release-ops-lead）｜ 主理人 游承峰（team-lead） |
| 性质 | **建议性风险登记，不是发布签字**；所有高影响动作由用户人工审批 |
| 权威来源 | `tests/07-bug-register.md` v1.2、`tests/08-logic-regression-report.md` v1.2、`design/gdd/05-polish-review.md`、`design/art/07`、`design/art/08`、`app/ENGINEERING_FIXES.md` |
| 门控结论 | **CONCERNS**（B-1 未解除）；烟雾门 **未达 QA（BLOCKED · 不可执行）** |
| 证据边界 | 119 PASS = 逻辑层 + 文本探针，**不是编译/真机通过**（见 §1） |

> **本文存在的意义**：把「已做完」「没做完但诚实登记」「需要用户/ G1 拍板」三类事实分开。
> 任何读到这里的人都不应把 `119 PASS` 读成「游戏已可上线」。

---

## 1. 门控口径与验证边界（必须首先明确）

| 项 | 结论 | 依据 |
| --- | --- | --- |
| **B-1（最高优先）** | **未解除**：本环境无 DevEco SDK、无 HarmonyOS 6 手表、无 HAP 打包/签名/安装能力。ArkTS 编译期类型检查、`@kit` API 可用性、Canvas 平台行为**全部未验证** | `07` §5.2 B-1 / `08` §7.4 |
| **B-9（编译门）** | BUG-11（块注释 `D*/E*` 提前闭合）虽已修复且静态探针 `⑪-15` PASS，但 **DevEco 全量编译从未执行**；`shapes.ts` 未被 headless 加载 → 「ArkTS 零编译错误」**无权威证据** | `07` §5.2 B-9 |
| **烟雾门控** | **BLOCKED · 不可执行**：`03-smoke-checklist.md` 47 项 P0 需真机/模拟器/截图/功耗计，本环境一项也跑不了；无 HAP 可跑 → 不签发 PASS、不冒充 FAIL | `07` §5.3 |
| **119 PASS 的准确含义** | 逻辑 103（虚拟 Δt 注入：状态机/经济/波次/命中/凝晶/冻结/AOD/反馈事件）+ 静态探针 16（**文本启发式，不计入 L1**），exit 0 | `08` §7.2/§7.4 |
| **119 PASS 不包含** | ArkTS 编译 / HAP 生成安装 / 真机触控 UP / 44 vp 实测 / 像素零裁切 / 帧率与电流 / AOD 平台行为 / 人因 / Playtest 平衡 / 法务签署 | `08` §5 D-01…D-08 |
| **未加载的源文件** | `render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets` 按设计不加载（平台全局类型 / ArkUI 装饰器 / `@kit`）；其类型正确性与编译结果**未知** | `08` §1.1 / B-7 |
| **质量门 verdict** | **CONCERNS**：不判 PASS（B-1 未解除、L2/L3/L4/L5 未闭环）；不判 FAIL（无未修的已确认 Blocker/Critical）。真机复核若发现 BUG-01 或任一 Critical 修复未生效 → 立即升级 FAIL 并回退构建 | `07` §5.1/§5.3 |

> **团队纪律记录**：我（路远行 / release-ops-lead）**未做任何编译/设备验证，也不声称做过**。
> team-lead 已在任务书中明确「Do NOT claim compile/device verification」，本清单与 01/02 均遵守。

---

## 2. DEFER 登记册（任务书逐项要求 · 每项含严重度 / 影响 / 缓解 / 归属）

> 严重度口径沿用 `tests/05-performance-power-acceptance.md` §8：Blocker / Critical / Major / Minor。
> 「状态」列为当前事实：DEFER = 需真机/SDK/用户；P1 = 后续迭代；MISSING = 证据尚未产出。

### 2.1 必登记项（11 项）

| # / ID | 事项 | 严重度 | 影响 | 缓解 / 现状 | 归属 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| R-01 | ~~设置 UI 入口缺失~~（ART-01 / ART-06）**已闭环（R-01 修复，用户明确授权「修复缺陷1」后实现）**：新增 `TopState.SETTINGS` 模态浮层，主菜单 θ=150° 与暂停 θ=30° 各加「设置」入口；浮层内四开关（字号 1.00/1.15/1.30 循环、动效、振动、AOD 请求）+ 圆心「返回」 | 原 Major → **已修复**；残留 Minor：高对比、三档触觉强度仍未实现（幅度 API 未核实，见 R-02） | 玩家现可单指切换三档文本 / reduceMotion / 触觉开关 / AOD 请求；AOD 分支不再是死路径。设置偏好跨 reset()/startRun() 保留，不改任何 balance 数值 | 合法迁移 `MAIN_MENU↔SETTINGS` / `PAUSED↔SETTINGS`，记录来源态精确返回；AOD 经既有 `resolveProfile()` 生效非绕过；`setAodRequested`/`setHapticsEnabled` 与状态镜像单一真值源；所有按钮过 `withinSafeCircle` 零裁切、避开握持死角。`⑰-1…⑰-8` 8 条 PASS + `⑪-16` 静态探针 PASS | **engineering-lead**（已落盘）；**用户**（真机确认按钮可读 / 44vp，B-1） | **已闭环（逻辑层）**；真机 DEFER |
| R-02 | **双短振动与三档强度未实现**（AUDIO-F03/审计 F-03 + F-10 / D-06）：`DENY`、`CORE_LOW` 规格为双短，现均为单短 30 ms；触觉仅 `boolean enabled`，幅度 API 未核实。~~`setHapticsEnabled()` 无 UI 调用点~~ → R-01 已补「振动」开关入口（仅开/关，不含强度三档） | **Major**（CORE_LOW 与 4 个普通短振同形，告急语义丢失；三档强度/关不可达） | 反馈语义降级；**视觉冗余（段数 + warn 色 + HUD 读数）独立充分，不影响通关与静音可玩** | `VibrateAttribute` 幅度 API 签名未核实 → 不臆造；触觉**开/关**现由设置页「振动」按钮可达（R-01），强度三档仍需幅度 API；是否实现双短/是否将 #15 降级为 ◐ **需 team-lead 裁决**；幅度 API 待 D-06 真机 | **team-lead（裁决）+ engineering-lead（SDK/真机）** | DEFER · P1（开/关已闭环，强度三档 DEFER） |
| R-03 | **FIRE_AREA P1 占位**（FIX-1e / 审计第 6 行）：MVP 只有 G01–G04，无范围守卫（G06 属 P1）→ `gameLoop.ts:692-693` 不 emit；事件 ID 保留 | **Minor**（功能不存在，非缺陷；事件日志恒 0 已登记） | 范围释放无触觉/视觉事件；不影响现有 4 守卫闭环 | 明确登记 P1；将来接入 G06 时在同一 pass 补发。`⑭-6` 断言保证「任何情况下不自动发」 | **G1 / 用户**（是否引入 G06）+ engineering-lead | P1 · 已登记 |
| R-04 | **ART-11 `blitStatic` 二级降级**：若 `drawImage(ImageBitmap)` 在目标手表 Canvas 不可用，②路径每帧 `transferToImageBitmap()` 分配（BUG-08 省电前提失效），三级降级每帧重绘 L0 | **Major（条件性）** | 正常路径不命中（`rebuildStatic()` 一次性成功后走 ① `drawImage(staticBitmap)`，`:370-375` 命中即 return）；仅 ① 抛错且离屏可用时进 ②（`:379`）→ 功耗预算可能失守 | 无真机无法构造该分支，**不猜改**；DevEco/真机确认 ① 是否命中；QA 报表暴露当前降级级别；若 ① 不可用，改「离屏一次 + 脏区更新」或双 bitmap 轮换 | **engineering-lead + quality-lead**（DevEco/Profiler） | DEFER · 有代码证据 |
| R-05 | **AUDIO-F04 / 审计 F-02：`stopAll()` 的 `VibratorStopMode` 枚举编译风险**（`haptics.ts:170-181`） | **Blocker（编译级，交付前最高优先）** | 若 SDK 无该枚举/签名不符，整个 HAP 编译失败（参照 BUG-11 的编译级阻断先例）；无参 `stopVibration()` 重载亦未核实 | 按裁决**保留原枚举调用 + try/catch 兜底**，不臆造 API；**必须 DevEco 编译确认**；若签名不符，按 SDK 实际声明**单点修正本行**，不改其他逻辑。harness 用 stub 不加载真实 haptics，**不构成验证** | **engineering-lead（DevEco 编译）+ 用户（设备）** | DEFER · 交付前必办 |
| R-06 | **R-01 握持死角真机**：`SM-K6/K7` 在 `[75°,105°]∪[255°,285°]` 的来袭可读性；`LANE_PHASE_DEG=30` 是否需调整 | **Critical**（P0 必测；表冠/传感器遮挡下信息可能不可读） | 波 1 用 A4、波 2 用 A1，正落在死角；当前以「该带禁止新增信息 + HUD 活跃来袭弧道描边细弧」缓解，实际效果未验 | 真机截帧 + 佩戴测试；若读不清，需 **G1 裁决**是否内移停驻点或调相位——会改几何/玩法，**PH6 禁止自动改** | **quality-lead（真机）+ team-lead → G1/用户** | DEFER · P0 |
| R-07 | **44 vp 真实测量**（BUG-02 / ART-12 / D-2）：`density` 真值、`onAreaChange` 是否返回 vp、396/454/466/494 屏 ×130% × n=2/3/4 实测；「扇区兜底」是否算达标 | **Critical**（R2 硬需求；当前仅 466×466 @ density=2 的虚拟诊断 `⑬-1` PASS、160×160 如实报降级 `⑬-2`） | 视觉按钮 @396 约 39.6 vp，靠极坐标扇区任点命中兜底；若真机判定不达标，需启动可见降级/上报 | 真机命中测试 + density 实值；**「扇区兜底是否算 44 vp 圆形目标」需用户/G1 拍板**，认可则写进 `ux §10.3` 验收口径，不认可则 396 屏启动 §10.4 可见降级 | **quality-lead（真机）+ 用户/G1（口径裁决）** | DEFER · P0 |
| R-08 | **功耗 / 电流 / 帧率 / 温升 / 连续 3 局内存**（BUG-07/08/09、PP-01…PP-14、D-3/D-5） | **Critical**（R3 硬需求；档位/缓存/数组复用只经静态探针或逻辑冻结语义验证） | 30/20/5 fps 分档、QUIET_FPS=15、静态层一次性位图、按钮数组缓存的真实收益与内存曲线无证据；AOD 5 fps 与 ±2 vp 防烧屏未验 | DevEco Profiler + 功耗计；3 局堆内存回落、draw ≤220/路径点 ≤1200/发光 ≤8%A/深色 ≥88%A 实测；系统级 pixel shift 是否存在需核对（若系统已提供应关掉应用层微移） | **quality-lead（Profiler/仪器）+ engineering-lead（平台 API）** | DEFER · L4 MISSING |
| R-09 | **Playtest 平衡回填**（E-01/U-01 `p_G01=2.0` 偏松、G1-A11 凝晶满收 +125、E-02 W5 Threat +47%、U-02 布局收敛、E-05 5 焰容错、G1-A12 收取率×胜率相关性） | **Major**（初值未验证；不影响一局闭环，但影响难度/经济手感） | 所有数值为 GDD 初值（M-01），无玩家数据支撑；PH6 已刻意**未改任何 balance 数值** | PH4 ≥10 局 / ≥5 人结构化 Playtest，回填 M-01 / E-01…E-05 / U-01/02；改动须优先下调 `v_crystal` 或 `p_G01` 并同步回填 5 处文档，**须 G1/用户批准，禁止自动实现** | **quality-lead（执行）→ design-strategist（回填）→ G1/用户（批准）** | DEFER · P2 |
| R-10 | **R-02 措辞口径（U1 / B-05 / A-3）**：`art/04 §1.8` / G1-A01·A02·A16 既有定稿「无点击收集、无『收集』交互」与本轮 F-A「点按原位收取凝晶」字面冲突 | **Major（合规措辞；若法务认定触碰红线则升级 Blocker）** | 不影响已实现玩法；影响上线前合规/IP 观感比对与文案一致性 | 设计侧建议收窄为「无追逐位移产出物的点按结算」；审批前按 `art/04 §1.3.1` 五维区隔实现；**G1 / 用户人工拍板**，团队不预设结论 | **用户 / G1（拍板）→ team-lead 回填 `02-copyright-isolation.md` / `art/02`** | DEFER · 待 G1 |
| R-11 | **凝晶上限双源未统一**：逻辑 `MAX_DEW=6`（`state.ts` / `palette.ts`）vs `art/06` §6.1 视觉预算「凝晶 ≤4 处」（AE-E11 临时钳 `min(6,4)=4`） | **Minor**（当前 render 全量绘制 6 枚 → **无信息丢失**，仅发光/面积预算未复核） | 可能出现「预算按 4 处核算、实现按 6 枚绘制」的文档—实现偏差 | 设计侧**不自行钳制**（属数值/预算变更）；请 G1 在「玩法上限降至 4」与「视觉上限升至 6 并复核预算」间裁决，实现侧按裁决回填 `palette.MAX_DEW` 与 `art/06` | **G1 / 用户（裁决）→ engineering-lead + art-director（回填）** | DEFER · 待 G1 |

### 2.2 其他已登记 DEFER / 一致性项（不重复提需求，仅供交叉索引）

| 来源 | 项目 | 严重度 | 缓解 / 归属 |
| --- | --- | --- | --- |
| `design/art/07` D-1…D-4 | `drawImage(ImageBitmap)` 命中性、density/vp 真值与表冠遮挡、发光 ≤8%/近黑 ≥70% 像素计量、系统省电/AOD 订阅 API | Critical→Minor | 真机/DevEco DEFER；quality-lead + engineering-lead；内容已分别并入 R-04/R-07/R-08/R-01 |
| `design/art/07` ART-12 | 「扇区兜底是否算 44 vp 圆形目标」口径 | Major | 待用户裁决（R-07）；认可则写进 `ux §10.3`，不认可则启动可见降级 |
| `design/art/07` ART-13 | 发光 ≤8%A / 深色 ≥88%A / AOD 观感需真机截图统计 | Minor | quality-lead 真机计量（R-08） |
| `design/art/08` D-01…D-08 | 马达存在性、`VIBRATE` 授予、勿扰抑制、硬件并发上限、起振 ≤100 ms、幅度 API、`VibratorStopMode`、系统 pixel shift | Critical→Minor | 全部真机/SDK DEFER；quality-lead + engineering-lead；其中 D-07 即 R-05（编译风险） |
| `design/gdd/05` §5.1 | `CORE_LOW` 阈值 `HP_CORE_LOW=1` 无规格出处（仅知会确认，不改数值） | Minor | 设计侧推荐直接采纳；请 team-lead 知会；如需入规，`gdd/03 §6.2` 加一行即可 |
| `design/gdd/05` §5.3 / 审计 F-11 | DISSOLVE 触觉三方口径冲突：`ux/01 §9.3(c)⑤`「轻」、`haptics.ts` 头注释「轻」、`art/04 §4.2`「—」/ `durationOf()` 0 | Minor | **RISK-DOC-01**：建议以 `art/04` 为准统一为「DISSOLVE 无触觉」，回填 `ux §9.3(c)⑤` 与 `haptics.ts` 头注释；**本轮已按裁决补 30 ms 触觉**（AUDIO-F01），故需回填的是「以 art 为准」还是「以 UX 为准」——**请 team-lead 定稿一种口径，不改代码**。视觉冗余独立充分，不影响可玩。 |
| `design/art/08` F-09 | AOD 下 `CORE_DAMAGE` 触觉 0 且不画 `FxKind.BREAK`，只剩段数变化 | Minor | 建议登记为 AOD 例外（形状编码仍可见）；不新增触觉、不增加发光像素 |
| `design/art/08` F-05 / F-07 | `COLLECT` 比规格多 30 ms；`HIT_ENEMY` vs `SFX_HIT_ERODER` 命名漂移（内部 ID，非玩家文案） | Minor | 文档回填/低优先级重命名，需同步 QA 用例；本轮未改 |
| `tests/07` B-2…B-8 | BUG-01/02/07/08/10 真机行为；像素截帧与 3 局内存；F-B 运行时断言缺失（FB-01…03）；R-01/11 项 OPEN GAP 与法务三项检索/B7 签署；≥10 局 Playtest；发布签字人工审批 | Critical→Minor | 逐项见 `07` §5.2/§7；均为 B-1 解除后的用户/团队动作 |
| **本轮新发现（配置）· PH6 已修** | **RISK-CFG-01**：`app.json5` 的 `icon=$media:app_icon` 原为悬空引用（media 空目录），IDE 编译可能因缺资源报错（README V-02 已登记）。**现已落盘** `app/AppScope/resources/base/media/app_icon.png`（216×216，8-bit RGB PNG，2219 B，底色 `#05080E` + 中性青 `#4FE3C1` 同心细环，无任何 IP 元素；CRC / IDAT / 扫描线逐项校验通过） | **Blocker（编译级，条件性）— 编译阻断已消除；DevEco 资源编译器接受度待验** | **PH6 已修（engineering-lead，第三批）**：主理人裁决「启动器图标属 OS chrome，不受 `art/01`『零游戏素材』红线约束」；用户可用自有图标**替换同名文件**。DevEco 对该 PNG 的资源编译接受度仍属 B-1 范畴，须实编译确认，**不因此认为编译门已过**。 |
| **本轮新发现（配置）· PH6 已修** | **RISK-CFG-02**：`entry/build-profile.json5` release 混淆 `files: ["./obfuscation-rules.txt"]` 原为悬空引用。**现已落盘** `app/entry/obfuscation-rules.txt`（226 B，两行注释，`enable:false` 未变；仅用于消除 `ruleOptions.files` 悬空引用） | Minor — 悬空引用已消除；DevEco 实编译待验 | **PH6 已修（engineering-lead，第三批）**；以 IDE 实编译为准。 |

> **更新后的编译风险排序**：RISK-CFG-01/02 的两处首构建配置阻断已由 PH6 第三批消除，但 **AUDIO-F04（审计 F-02，`haptics.ts:170-181` 的 `VibratorStopMode` / `stopVibration` 签名）仍是唯一最高优先编译风险（本文 R-05）**，状态未变、未降级、不得读作已解决。

---

## 3. 需要用户 / G1 拍板的决策（团队**不代为预设结论**）

> 以下每条都**没有**在本轮被团队自行决定。team-lead 在任务书中明确要求：
> **「did not pre-decide legal or balance conclusions」** —— 我（路远行）如实转述并保持中立。

### 3.1 合规 / 法务（**不得预设检索或签署结论**）

| 决策项 | 现状 | 需用户/G1 决定 | 团队立场 |
| --- | --- | --- | --- |
| **U1 / B-05 / A-3 措辞口径**（R-10） | 既定稿「无点击收集」与 F-A「点按原位收取凝晶」字面冲突 | 是否收窄为「无追逐位移产出物的点按结算」；是否回填 `02-copyright-isolation.md` / `art/02` | 设计侧提出**建议**，但未定稿；不代替法务意见 |
| **商标 / 商店查重 / B7 签署** | 商标第 9/41 类近似检索、应用商店名称/关键词查重、四行签署、法务正式意见均**未办** | 是否启动检索、签署主体、上架名称 | **未预设任何结论**；`07` B-5 / `GAP-14` 沿用 |
| **`R-02` 措辞与「凝晶」命名** | HUD/教学/说明卡已统一为「凝晶 / 光露凝晶」（v0.4 R-02 收敛） | 是否沿用至商店文案与外宣 | 代码侧已统一；外宣文案待用户确认 |

### 3.2 数值 / 平衡（**PH6 一律未改，禁止自动实现**）

| 决策项 | 现状 | 需用户/G1 决定 | 团队立场 |
| --- | --- | --- | --- |
| **平衡初值**（R-09） | `p_G01=2.0` 偏松、凝晶满收 +125、W5 Threat +47%、5 焰容错等均为 GDD 初值 | Playtest 后是否需要下调；若改，须同步回填 `00 §1.6`/`01 F-4`/`02 §3.1`/`03 §2.1`/`04 A-4` 五处 | **未做数值结论**；设计评审只标「待验证」，未预设深浅 |
| **凝晶上限 6 vs 4**（R-11） | 逻辑 `MAX_DEW=6`，`art/06` 预算按 4 处；当前全量绘制 6 枚，无信息丢失 | 降低玩法上限至 4，或提升视觉预算至 6 并复核发光/面积 | **未自行钳制**；待 G1 裁决后回填两侧 |
| **`CORE_LOW` 阈值=1**（§2.2 RISK-DOC） | FIX-1a 已按 1 焰实现（仅提示、非 balance 改动） | 是否知会确认、是否写入 `gdd/03 §6.2` | 设计侧推荐采纳，但**由 team-lead 知会确认**，不是既定结论 |

### 3.3 体验 / 工程口径（需用户或 team-lead 决策，非数值/法务）

| 决策项 | 现状 | 需决定 | 团队立场 |
| --- | --- | --- | --- |
| ~~**设置 UI 承载面**~~（R-01 / ART-01）**已闭环** | 用户明确授权「修复缺陷1」后，采用 `TopState.SETTINGS` 模态浮层（主菜单/暂停双入口），三档文本、reduceMotion、触觉开/关、AOD 请求均已可达 | 仍待定：①高对比模式未实现（无代码路径，属新功能）；②触觉强度三档（R-02，幅度 API 未核实）；③设置是否跨进程持久化（本轮**不臆造持久化 API**，偏好仅进程内保留） | 承载面已定并落盘；上述 ①②③ 需用户/G1 另行拍板，本轮不自动扩展 |
| **44 vp 扇区兜底口径**（R-07 / ART-12） | 极坐标扇区任点命中使有效热区达标，视觉按钮 @396 约 39.6 vp | 是否认可扇区兜底替代 44 vp 圆形目标 | 不预设验收结论 |
| **双短 / 三档强度**（R-02） | 现为单短 30 ms、布尔开关；幅度 API 未核实 | 实现双短？三档强度降级为开关？F-03 #15 是否降为 ◐？ | 审计侧有建议（见 `art/08 §7`），**未被本轮采纳为决定** |
| **ART-07 出生涟漪例外** | 审计曾请 lead 裁定「是否把 u=0.86 越界涟漪认定为 G1 A2 例外」，**默认按真缺陷**；engineering-lead 已按默认处理为朝内细弧（`render.ts:567-584`，零裁切保持） | 若用户希望认定例外，需回退该绘制并补 `art/03 §4` 规则 7 说明 + 同步 QA 口径 | 当前实现按「真缺陷已修」交付；**未替代用户做例外裁决** |
| **DISSOLVE 口径定稿**（RISK-DOC-01） | 本轮按裁决补 30 ms；`art/04` 表仍写「—」 | 以 UX「轻」为准（保留 30 ms 并回填 art），还是以 art「—」为准（回退 30 ms） | **需 team-lead 定稿一种口径**；不改数值、不影响可玩 |
| **平台 API 与配置**（R-05 / CFG-01/02） | `VibratorStopMode` 枚举、图标资源、混淆规则文件待 IDE 实编译 | 以 DevEco 实际 SDK 声明为准做单点修正 | 本轮**未臆造 API、未改配置**；由用户在编译会话确认 |

---

## 4. Go / No-Go 建议（advisory，用户掌舵）

| 判定 | 结论 |
| --- | --- |
| **源码交付** | **GO（交付源码包）**：文件齐全、零三方依赖、逻辑门 119 PASS、设计层建议放行、7/7 覆盖无 Blocker/Critical/Major 设计缺口 |
| **「可直接运行」宣称** | **NO-GO（不可宣称已验证）**：B-1 未解除，编译/安装/真机从未执行；烟雾门 BLOCKED |
| **发布 / 上架** | **NO-GO**：须先解除 B-1、BUG-01/02/07/08/10 真机复核、法务三项检索与 B7 签署、Playtest 回填，再由**用户人工签字** |
| **升级条件** | 真机若发现 BUG-01（Blocker）或任一 Critical 修复未生效 → 质量门由 CONCERNS 升 **FAIL**，回退构建 |
| **解除路径** | 用户在 DevEco 6.0.0.858 打开 `app/` → 图标与混淆规则文件已由 PH6 第三批补齐，**仍需配置签名**（`signingConfigs=[]`）→ `Build Hap(s)`（重点确认 **R-05 / AUDIO-F04**，仍为唯一最高优先编译风险）→ 设备运行 §2 最小可玩序列 → 按 `07 §7` P0 清单产出单次 PASS/FAIL 报告 → 再讨论上调门控 |

> **签字纪律**：quality-lead 与 release-ops-lead **均不代签**。所有上线、热修、回滚、数值回填、法务签署均为用户人工审批动作。

*文档版本 v1.0 · PH6 · 路远行（release-ops-lead）· 未 git commit、未改 `app/` 源码（仅按授权追加 `app/README.md` 收尾段）。*
