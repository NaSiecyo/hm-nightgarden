# 《夜圃》PH6 抛光变更日志（02-change-log）

| 项 | 值 |
| --- | --- |
| 文档编号 | 02-change-log ｜ 任务 PH6-REL ｜ 阶段 PH6 收尾抛光 |
| 负责人 | 路远行（release-ops-lead）｜ 主理人 游承峰（team-lead） |
| 面向读者 | 用户 + 后续维护者；**玩家可读的补丁说明另见 §5** |
| **权威明细** | **`app/ENGINEERING_FIXES.md`**（程基岩/engineering-lead 逐条 file:line + 探针证据）— 本文所有行号取自该文件快照 |
| 配套证据 | `tests/07-bug-register.md` v1.2、`tests/08-logic-regression-report.md` v1.2、`design/gdd/05-polish-review.md`、`design/art/07`、`design/art/08` |
| 变更范围 | **仅 `app/entry/src/main/ets/**`**（源码）+ 新增 `docs/release/**` + 追加 `app/README.md` 收尾段 + **第三批新增 2 个配置文件**（`app/AppScope/resources/base/media/app_icon.png`、`app/entry/obfuscation-rules.txt`；**未改任何 config 字段**）；未改 balance 数值、未改 tick 九步顺序、未改既有 BUG-01…BUG-11 修复、未 git commit |

> **行号说明**：下列 `文件:行` 为改动落盘时的行号（见 `ENGINEERING_FIXES.md` §1/§1b）。后续若有编辑，请以**修复标记名**（如 `FIX-12`、`purgeDewAtCell`、`HP_CORE_LOW`）Grep 定位，行号可能漂移。

### ID 命名对照（避免混淆）

| 前缀 | 来源 | 含义 |
| --- | --- | --- |
| `FIX-1a…1e` / `FIX-3` / `FIX-12` | engineering-lead 内部修复编号 | 第一批逻辑/编译级修复 |
| `BUG-12` / `BUG-13` | QA 缺陷登记 v1.2 | 本轮新增并已逻辑层验证的缺陷 |
| `QA-OBS-01` | QA 观察项 | `u=0.90` 1 ULP 边界，本轮**结案** |
| `ART-xx` | art-director 视觉审计 `design/art/07` | 小屏/低功耗/可访问性视觉项 |
| `AUDIO-Fxx` | 本轮工程侧**裁决编号**（见 `ENGINEERING_FIXES.md` §1b） | 对应 audio-director 审计 `design/art/08` 的 `F-0x`，两者编号**不同**：AUDIO-F01↔审计 F-04、AUDIO-F02↔F-06、AUDIO-F03↔F-01、AUDIO-F04↔F-02 |

---

## 1. 用户七项诉求 × 既有能力 × 本次修复

> 「原本已具备」列依据 `design/gdd/05-polish-review.md` §1 覆盖矩阵（7/7 有 GDD 规格与源码落点），
> 表示这些能力**不是本轮新写**，而是既有实现；本轮工作是把其中不够完整/不正确的部分补齐并优化。

| # | 诉求领域 | 原本已具备（PH5 及以前） | 本轮修复 / 优化（PH6） | 设计层结论 |
| --- | --- | --- | --- | --- |
| 1 | **种植** | 两次点按（选守卫→点合法空格）；U-7 五项约束（`L≥cost ∧ CD=0 ∧ 格空 ∧ 已解锁 ∧ N_guard≤12`）；`clampLight()` 单一扣费口；150 ms 输入锁；3 s 撤销 `floor(0.7·cost)`；解锁 2→3→4；被拒保持 `SELECTING`（BUG-03 已修） | 本轮**未改种植数值与流程**；仅因 FIX-12 在撤销路径同步清理该格凝晶（`gameLoop.ts:522`、`state.ts:340-349`），使「撤销守卫」不留残留结晶。种植相关的 BUG-01（UP 事件）/ BUG-02（热区）/ BUG-10（浮层抬手）为此前批次修复，PH6 保持不动 | None（无需改动） |
| 2 | **能量收集** | F-4 光露闭环（`p_base=0.5`/`G01=2.0`/`L_max=300`/波奖 +10/击退返还/无离线收益）；F-A 原位凝晶（6 s/ +5/ TTL 5 s/上限 6）、点格收取同走 `clampLight()`；AOD 冻结凝晶生命周期、基础产光照常入账（R-01 口径） | **BUG-12（Critical）修复**：新增 `SessionState.purgeDewAtCell(cellIndex)`（`state.ts:340-349`），在 `undoAt()`（`gameLoop.ts:522`）与 `erodePinned()`（`gameLoop.ts:869`）两条守卫移除路径各调用一次 → 消除「空格点按凭空 +5」，封闭 GDD `AE-E07`（宿主消失即消散）。QA `⑮-0…⑮-5` 6 条 PASS | None（补 GDD 既有要求，非新玩法） |
| 3 | **敌人推进与攻击** | `step6Advance()` 按 `v_eff=v(1−s_slow)` 递减 u；`findPinCell()` 先外后内；贴驻 `min(e.u,uStop)` 只许向内（BUG-04）；蚀穿后同帧恢复 ADVANCING；`step5Guards()` 减速修正 pass 先于伤害 pass；护甲仅对 SHOT 减伤；DPS 叠加 | 本轮**未改战斗数值/结算顺序**。仅在守卫真实射击减速时补发反馈事件（FIX-1c FIRE_SINGLE、FIX-1d SLOW，见第 7 行）；LOGIC 断言 `⑭-4/⑭-5` 验证「空射不发、无目标不发」。推进/攻击逻辑本身保持不变 | None |
| 4 | **碰撞判定** | 极坐标 12 扇区 + 内外环带命中，禁 AABB；`u>0.90` 边缘抑触；外接圆 `r+ρ≤Rs`；出生点 `u=0.86` 细线涟漪淡入（EC-15）；`withinSafeCircle()` 越界判定；扇区边界归顺时针下一弧道 | **QA-OBS-01（Minor）结案 / FIX-3**：`geometry.ts:271-274` 边缘抑触改为 `u > U_EDGE_IGNORE + 1e-9`，修正 `polar(0.90,30°)→unpolar` 的 1 ULP 往返（`0.90000000000000024`）被误判 `EDGE`；`0.901/0.95` 仍为 EDGE、`0.899/0.88` 仍非 EDGE。QA `⑯-1…⑯-3` PASS，原 ⑨-4 语义保持 | None（边界一致性） |
| 5 | **关卡胜负** | `step8Arbitrate()` 同帧先 WIN 后 LOSE（EC-12）；W5 清空 + cursor 完成判 WIN；`HP_core≤0` 即 LOSE；`sessionTime>240 && hpCore>0` → WIN +「超时收束」；`hpCore=Math.max(0,…)` 展示钳制；波间 3 s 可点按提前跳过；结算页完整 | **FIX-1a**（`state.ts:31-32,63-64,129`；`gameLoop.ts:926-932`）：新增非数值提示阈值 `HP_CORE_LOW=1` 与 `coreLowNotified`（`reset()/startRun()` 清零），首次跌至最后 1 焰且未归零时 emit 一次 `CORE_LOW`；致命帧由 `GAME_OVER` 覆盖，不重复震动；PAUSED/dt=0 不触发。QA `⑭-1/⑭-2` PASS。阈值语义属**知会式确认**，不改数值 | None（阈值 1 焰设计侧推荐采纳，待 team-lead 知会） |
| 6 | **暂停与重开** | 8 条合法状态迁移白名单，非法迁移拒绝且不改态（TS-07）；`freeze()` 停帧/停触觉/保留静态帧；回前台不自动恢复；PAUSED 重开/返菜单二次确认（`confirmPending`，默认「取消」）、RESULT 一键重开免确认；`reset()/startRun()` 全量清理无上局残留 | 本轮**未改状态机**。FIX-1a/b 的新增标志（`coreLowNotified`、`cooldownPrev`）已纳入 `reset()/startRun()` 清零，保证「重开后反馈事件状态不残留」（QA `⑭-2`）。ART-08 修复使 AOD 下非 RUNNING 的暂停/结算浮层按钮仍可见且命中不变（`render.ts:265-271,1058-1059`） | None |
| 7 | **触控反馈** | ≤100 ms 可见反馈（`tick(0)` 即时重绘 / 灰闪 180 ms）；视觉 fx 与 `haptics.emit()` 双通道独立；19 事件枚举；省电档只留 `CORE_DAMAGE/GAME_OVER/VICTORY`；静音可完整游玩；`NullAudioSynth` 空实现 | **本轮重点**（详见 §2）：① 补发 4 个已定义但从未 emit 的事件 CORE_LOW / CD_READY / FIRE_SINGLE / SLOW（FIX-1a…1d，BUG-13）；② 时长/并发档位裁决 AUDIO-F01/F02/F03（DISSOLVE 30 ms、POWER_SAVE GAME_OVER 恢复 120 ms、P0 保留槽）；③ 视觉侧 ART-02/03/04/05/07/08/09 一系列小屏与省电档优化；④ FIRE_AREA 明确登记 P1 占位不自动发。QA `⑭-1…⑭-6` PASS | Minor（仅余文档口径：DISSOLVE 触觉三方表述不一致，见 `03` RISK-DOC-01） |

**覆盖结论（沿用设计评审）**：7/7 领域有 GDD 规格与源码落点；严重度 **None ×6 / Minor ×1 / Major 0 / Critical 0 / Blocker 0**（设计层判断，不代表编译/真机门通过）。

---

## 2. 本轮源码改动索引（按修复标记）

### 2.1 第一批：逻辑正确性与反馈事件（BUG-12 / BUG-13 / QA-OBS-01）

| 标记 | 文件:行（权威：`ENGINEERING_FIXES.md` §1） | 改动 | 验证 |
| --- | --- | --- | --- |
| FIX-1a | `state.ts:31-32,63-64,129`；`gameLoop.ts:926-932` | 新增 `HP_CORE_LOW=1`、`coreLowNotified`，`step8Arbitrate()` 首次低焰发一次 `CORE_LOW`；`reset()/startRun()` 复位 | `⑭-1/⑭-2` |
| FIX-1b | `state.ts:82-83,151-154`；`gameLoop.ts:970-978` | `advanceTimers()` 取冷却递减前值 `before`，`before>0 && after===0` 时发一次 `CD_READY`；新增 `cooldownPrev[]` 镜像供 QA 复核 | `⑭-3` |
| FIX-1c | `gameLoop.ts:132-134,697-699,771-776` | `fireAt()` 的 `SHOT` **真实命中**后才发 `FIRE_SINGLE`；`fireSingleThisFrame` 每帧复位，同帧最多 1 次 | `⑭-4` |
| FIX-1d | `gameLoop.ts:697-699,725-734` | SLOW pass 记录 `applied`，确有蚀体被减速才发 `SLOW`；`slowThisFrame` 每帧复位 | `⑭-5` |
| FIX-1e | `gameLoop.ts:692-693` | `FIRE_AREA` 登记为 P1 占位（MVP 无范围守卫 G06），**不强制 emit**；事件 ID 保留 | `⑭-6` |
| **FIX-12 / BUG-12** | `state.ts:340-349`；`gameLoop.ts:522,869` | 集中新增 `purgeDewAtCell(cellIndex)`，两条守卫移除路径（撤销 / 蚀穿）均调用；逆序 splice 精确按格清理，不动经济/冷却 | `⑮-0…⑮-5` |
| **FIX-3 / QA-OBS-01** | `geometry.ts:271-274` | `u > U_EDGE_IGNORE + 1e-9` 容差，修 1 ULP 误判 EDGE | `⑯-1…⑯-3` |

### 2.2 第二批：触觉裁决（AUDIO-Fxx）与视觉审计（ART-xx）

| 标记 | 文件:行（权威：`ENGINEERING_FIXES.md` §1b） | 改动 | 验证 |
| --- | --- | --- | --- |
| AUDIO-F01（↔审计 F-04） | `haptics.ts:122-124` | `durationOf()` NORMAL 分支补 `DISSOLVE: DUR_SHORT`（30 ms）；UX §9.3(c)⑤ 与文件头注释原本就写「轻」，仅 `art/04` 表漏列 | 静态探针 + harness 全绿；**真机马达 DEFER** |
| AUDIO-F02（↔F-06） | `haptics.ts:106-108` | POWER_SAVE 的 `GAME_OVER` 由 DUR_MID 恢复 DUR_LONG(120 ms)；VICTORY 保持 DUR_MID | 静态读码 + harness；**真机功耗/时长 DEFER** |
| AUDIO-F03（↔F-01） | `haptics.ts:141-148` | `emit()` 增加 P0 保留槽：CORE_DAMAGE / GAME_OVER / VICTORY 可用 2 槽，其余仅 1 槽；`MAX_CONCURRENT=2` 数值不变 | harness 全绿；并发抢占真机复核 DEFER |
| AUDIO-F04（↔F-02） | `haptics.ts:170-181` | `stopAll()` 的 `VibratorStopMode` 枚举引用**保留现状** + try/catch 兜底：无参 `stopVibration()` 重载签名未核实，改无参调用属臆造 API → 标为**交付前最高优先编译风险**，须 DevEco 编译确认 | 静态读码；**harness 不加载真实 haptics，不构成本项验证** |
| ART-07（有裁决证据） | `render.ts:567-584` | 出生帧 u=0.86 的涟漪改为**朝内细弧**：`rho=min(2+6e, avail*0.9)`、`tick=min(3, avail*0.6)`，`rho<=0` 不画；硬不变量 `r+ρ≤Rs`。逻辑起点/Δr/T_cross 未动 | 公式复核 + 静态探针；像素级 DEFER |
| ART-02 | `render.ts:605,621-680` | `drawEroderSimple()` 按 E1–E4 保留不同轮廓签名（E2 三壳片 / E3 纺锤 / E4 三子圆），HIT 用掉片/减子圆/断尾缺口表达，不再只靠 alpha 0.35 | 静态读码 + harness；**像素级形状 DEFER** |
| ART-03 | `render.ts:700-733,756-768,1005-1049` | 130% 文本档隐藏 `'+5'` 短标与浮层说明短句（副标题 / resultNote /「会丢失当前进度」），与既有「波次/凝晶计数」同一判定；标题/关键读数/按钮标签保留 | 静态探针；**130% 真机裁切 DEFER** |
| ART-04 | `render.ts:703-709,756-768,869-870` | reduceMotion 下 `drawFx()` 不再整体 return：停粒子/收缩，复用 `drawDewText()` 静态绘制 `'+5'` 一帧；HUD 芯焰环 `rot` 冻结为 0（XA-19），数值不变 | 静态探针；**静态帧观感 DEFER** |
| ART-08 | `render.ts:265-271,1058-1059` | AOD 早退前补 `if (topState!==RUNNING) drawOverlay(s)` → 菜单/暂停/结算浮层按钮在 AOD 仍可见且命中不变；AOD 字号改走 `s.textScale` | 静态探针；命中路由未改 |
| ART-09 | `render.ts:700,736-738` | `drawFx()` 实际绘制 L3 高亮时 `budget.l3Count += 1`；POWER_SAVE 上限由既有 `MAX_L3_HIGHLIGHTS` 折半，不新造数字 | 静态探针；**真实帧预算 DEFER** |
| ART-05（部分） | `render.ts:486-488,595-597` | POWER_SAVE 下守卫/蚀体呼吸相位钉为 0，与 reduceMotion 同判据，不再逐帧推进 | 静态探针 |
| ART-11（DEFER，有证据） | `render.ts:368-388`（`blitStatic` ①②③） | **不改**：② 逐帧 `transferToImageBitmap()` 仅在 ① `drawImage(staticBitmap)` 抛错且离屏可用时命中，正常路径零分配；无真机无法构造该分支，如实 DEFER | 静态证据：`:370-375` 命中即 return；`:379` 仅在 ① 失败后执行 |

### 2.3 第三批：首构建配置阻断修复（PH6-ENG-B3，engineering-lead）

> 追加节。主理人随后裁决并派 engineering-lead 落盘；文件已磁盘核实。**仅新增资源/规则文件，未改 `app.json5` / `module.json5` / `build-profile.json5` 任何字段。**

| 标记 | 文件:行 / 规格 | 改动与裁决理由 | 验证 / 残余风险 |
| --- | --- | --- | --- |
| **RISK-CFG-01**（README V-02） | 新增 `app/AppScope/resources/base/media/app_icon.png`；引用点 `app/AppScope/app.json5:7`（`icon: $media:app_icon`）；资源表 `AppScope/resources/base/element/string.json` | 补齐原悬空的启动器图标引用：**216×216 8-bit RGB PNG，2219 B**，底色 `#05080E` + 中性青 `#4FE3C1` 同心细环，**无任何 IP 元素**。主理人裁决：**启动器图标属 OS chrome，不受 `art/01`「零游戏素材」红线约束**；用户可用自有图标**替换同名文件**（无需改配置） | 文件头 / CRC / IDAT / 扫描线逐项校验通过；**DevEco 资源编译器接受度仍 DEFER（B-1）**，编译阻断在配置层已消除，不等于编译门已过 |
| **RISK-CFG-02** | 新增 `app/entry/obfuscation-rules.txt`（226 B，两行注释）；引用点 `app/entry/build-profile.json5` release `arkOptions.obfuscation.ruleOptions.files = ["./obfuscation-rules.txt"]`（`enable:false`） | 消除 `ruleOptions.files` 的悬空引用；文件仅含注释，`enable:false` 未变，未启用混淆、未改构建字段 | 磁盘核实 226 B / 2 行注释；以 DevEco 实编译为准 |

> **排序不变**：以上两处首构建配置阻断已消除，但 **AUDIO-F04（审计 F-02，`haptics.ts:170-181` 的 `VibratorStopMode` / `stopVibration` 签名）仍是唯一最高优先编译风险（本文 §2.2 与 `03` R-05）**，未因本次修正降级或关闭。

### 2.4 第四批：R-01 设置入口（用户「修复缺陷1」授权后实现）

| 标记 | 文件:行 | 改动与裁决理由 | 验证 / 残余风险 |
| --- | --- | --- | --- |
| **R-01 / SETTINGS** | `types.ts` 新增 `TopState.SETTINGS` + 7 个 InputCmdKind；`state.ts` 新增 4 条合法迁移 / `settingsReturnState` / `cycleTextScale()` / `openSettings()` / `closeSettings()` / 两个快照字段 | 玩家可达的模态设置浮层：主菜单 θ=150°、暂停 θ=30° 双入口；四开关（字号三档循环 / 动效 / 振动 / AOD 请求）+ 圆心「返回」。**记录来源态精确返回**（PAUSED 关闭后仍回 PAUSED，不误入 RUNNING）；偏好跨 `reset()`/`startRun()` 保留；不改任何 balance 数值 | `⑰-1…⑰-8` 8 条 PASS + `⑪-16` 静态探针 PASS；**真机按钮可读 / 44vp / 130% 裁切 DEFER（B-1）** |
| R-01 · AOD | `gameLoop.ts` `setAodRequested()` 同步 `state.aodRequested`；dispatch `TOGGLE_AOD` 走既有 `resolveProfile()` | AOD 是**请求**而非绕过档位解析：`manualProfile > AOD > 省电 > 静止 > NORMAL` 顺序不变；单一真值源 | `⑰-5` PASS（profile NORMAL→AOD，snapshot 同步） |
| R-01 · 单一真值源 | `game.ts` `setHapticsEnabled()` 同步状态镜像；`render.ts` `drawOverlay()` SETTINGS 分支显示四档读数（走 `fitText`/`safeText`） | 外部注入与游戏内开关同口径；读数逐项过外接圆零裁切；130% 档按 UX-E16 隐藏次要读数、保留按钮标签 | `⑰-6/⑰-8` PASS；像素级 DEFER |

> **显式未扩展**：高对比模式（无代码路径，属新功能）、触觉强度三档（幅度 API 未核实，见 R-02）、设置跨进程持久化（**不臆造平台 API**，偏好仅进程内保留）——三项均需用户/G1 另行拍板，本批不自动实现。
>
> **排序不变**：AUDIO-F04 仍是唯一最高优先编译风险，未因本批改动降级。

### 2.5 明确「未改」的约束（防止误读为回归）

`clampLight()` 单一经济接口 · `floor()` 唯一取整点 · tick 九步顺序 · WIN 优先于 LOSE · AOD 在线实时收益与凝晶 ttl 冻结口径 · 全部 balance 数值（含 `MAX_DEW=6`、`HP_CORE_LOW=1` 仅提示非数值平衡） · 12 格结构与六弧道相位 · 既有 BUG-01…BUG-11 修复 · `MAX_CONCURRENT=2`。

---

## 3. 验证与门控摘要

| 门 | 结果 |
| --- | --- |
| 正式 harness（最终源码） | **119 PASS / 0 FAIL / 0 SKIP**，exit 0（`tests/08-logic-regression-report.md` §7；`tests/harness/.last-run.txt`） |
| 逻辑层 | 95 条断言：①–⑩ / ⑫–⑬（80）+ 新增 ⑭/⑮/⑯（15）；`<virtual Δt>` 注入，无 flaky |
| 静态探针 | 15 PASS（信息性，**不计入 L1**） |
| 质量门 | **CONCERNS**（B-1 未解除）；烟雾门 **BLOCKED · 不可执行** |
| 设计门 | **建议放行**（`design/gdd/05-polish-review.md` §7，附条件） |
| 发布签字 | **须用户人工审批**；未执行 git commit |

> 119 PASS 的含义边界见 `01-delivery-manifest.md` §4 与 `03-known-risks-and-decisions.md` §1：**仅逻辑层 + 文本探针，不是编译/真机通过**。

---

## 4. 变更影响面速览（给维护者）

- ** Economy / 数值**：无变更。BUG-12 只清实体不改 `L`；FIX-1a 阈值仅供反馈，不做扣焰或结算。
- **状态机**：无新增迁移；`reset()` / `startRun()` 多清两个反馈标志。
- **输入**：无变更；边缘抑触容差 1e-9 只影响精确边界那一帧的 `CANCEL_SELECT` 语义。
- **渲染**：改动集中在 `render.ts` 的省电档/130% 档/reduceMotion/AOD/涟漪分支；**正常 NORMAL 档主路径行为不变**。
- **触觉**：事件枚举未变；时长表 2 处调整（DISSOLVE +30 ms、POWER_SAVE GAME_OVER +60 ms）；并发逻辑改为 P0 保留槽，数值上限不变。
- **平台/配置**：`app.json5` / `module.json5` / `build-profile.json5` **字段未改**（第三批只新增 `app_icon.png` 与 `obfuscation-rules.txt` 两个文件）；**图标与混淆规则已由 PH6 第三批补齐**，`signingConfigs=[]` 的**签名仍待用户配置**（见 `01` §2 与 `03` RISK-CFG-01/02）。

---

## 5. 玩家语言补丁说明（可直接转述）

> 这一版把「晚上打虫子的手表小游戏」收得更稳了：

- **收完守卫，光露结晶不会再留在空地上**：撤销或守卫被蚀穿时，那格结晶会一起消失，不会出现「空地白捡 +5」。
- **告急更容易察觉**：芯焰只剩最后 1 点时，会短震一下提醒你；每一局只提醒一次，重开后重新计。
- **冷却转好有提示**：守卫的冷却刚归零时会短震一下（只有在你负担得起时才有意义的部分仍以画面为准）。
- **开火与减速的反馈更诚实**：只有真的打到蚀体、真的减速成功才会给出对应反馈，空挥不再「假震」。
- **边界点按更稳**：正好落在格子外沿的点击，现在按「不忽略」处理，不会因为浮点误差吞掉一次取消。
- **省电模式和放大字更清楚**：省电时不同蚀体仍长得不一样、受击有缺口；130% 大字会隐藏次要小字，避免挤在一起；减少动态效果时仍保留 `+5` 收取提示。
- **常亮显示（AOD）下的菜单/暂停/结算按钮回来了**：以前只显示HUD看不见按钮，现在按钮可见也能点。

**说明**：以上均已在逻辑层回归中验证；**编译、真机手感与画面尚需你在 DevEco Studio / 手表上确认**。

*文档版本 v1.0 · PH6 · 路远行（release-ops-lead）· 权威细节以 `app/ENGINEERING_FIXES.md` 为准。*
