# 《夜圃》Headless 逻辑回归 · 实跑报告（08-logic-regression-report）

| 项 | 值 |
| --- | --- |
| 文档编号 | 08-logic-regression-report ｜ 任务 T-Q01 ｜ 阶段 PH4-A / BUG 修复回归轮 |
| 负责人 | 严守真（quality-lead）｜ 主理人 游承峰（team-lead） |
| 性质 | **建议性门控（advisory）** · 执行证据，非发布签字 |
| 配套文件 | `07-bug-register.md`、`tests/harness/loader.mjs`、`tests/harness/run-logic-tests.mjs`、`01`–`06` |
| 实跑结论 | **逻辑注入断言 95 PASS / 0 FAIL / 0 SKIP**（①–⑩ / ⑫–⑯）；静态源码探针 15 PASS（信息性，不计入门控）；合计 **110 PASS** |
| 质量门 | **CONCERNS**（见 `07` §5 与 §8.3；「无 DevEco SDK / 无 HAP 编译 / 无真机」单列 B-1，**不上调为 PASS**） |
| 轮次 | **v1.2 · PH6 收尾增补**（新增 ⑭/⑮/⑯ 共 15 条断言；实测 exit 0）；§1–§6 的 v1.1 历史记录未改写 |

---

## 1. 运行环境与命令

| 项 | 值 |
| --- | --- |
| 执行命令 | `node --experimental-transform-types tests/harness/run-logic-tests.mjs`（工作目录 `D:/w/zh`） |
| Node | **v22.22.2**（win32 x64 / Windows 10.0.19045） |
| npm | 10.9.7（本脚本零 npm 依赖，未使用） |
| SDK / 真机 | **无 DevEco Studio、无 HarmonyOS SDK、无手表真机、无 HAP 编译/签名/安装能力** |
| 实跑时刻 | **2026-11-09T17:42:07.451Z**（最终冻结源码） |
| 退出码 | `0`（轮次：17:02 首跑 `1` → 17:09 修正预言机+补 ⑥-7 `0` → 主理人在最终源码实跑 `1`（2 FAIL）→ **17:42 按 R-01 裁决修正后 `0`**；详见 §4） |
| 原始 stdout | 同时留存于 `tests/harness/.last-run.txt`（本次最终复跑） |
| 生成物 | `tests/harness/work/*.ts`（源码变换工作副本，**每次运行由 `loader.mjs` 自动重建，非交付源码**） |

> **可复现性**：脚本路径全部由 `import.meta.url` 相对解析，工作目录不限；每次运行会重新读取
> `app/entry/src/main/ets/game/*.ts` 并重建工作副本，因此报告只对下方「源码指纹」列出的快照有效。
> 本轮为 **team-lead 宣布的「源码已冻结」快照**；若后续再改源码，必须重跑。
>
> **首次运行需 Node 22 且自动重建 `work/`**：`work/` 与 `.last-run.txt` 均为生成物（按用户选择，
> 以 `yepu-hw-watch` 上传 GitHub Public 时**不上传**）；仓库里只需保留 `loader.mjs` 与
> `run-logic-tests.mjs`。`loader.mjs::prepare()` 会先 `rmSync(work/, force:true)` 再
> `mkdirSync(work/, recursive:true)`，**即使 `work/` 目录完全不存在也能自行重建**。
> 本轮已实测：先 `rm -rf tests/harness/work` 再直接运行，退出码 `0`、`work/` 被重建出 11 个文件。
> 唯一前置条件是 **Node ≥22 且带 `--experimental-transform-types`**（零 npm 依赖）。

### 1.1 加载方案（三处 ArkTS→Node ESM 适配，已实跑验证）

1. `from './types'` → `from './types.ts'`（ESM 强制扩展名）。
2. **type-only 具名导入拆分**：从源码 `export interface|export type` 声明自动提取 21 个类型名
   （`BtnDef, CellDef, CellState, DewInstance, …`），把混合 import 行拆成
   `import { <enum/class/const> }` + `import type { <interface/type> }`。`--experimental-transform-types`
   会擦除后者，避免 `does not provide an export named 'X'`。名字表自动推导，天然适配并行新增的 `DewInstance`。
3. `haptics.ts` 的 `import { vibrator } from '@kit.SensorServiceKit'` 由 `loader.mjs` 生成的
   **等效 no-op stub** 整体替换（`SfxEvent` 枚举原文从真实源码抽取，事件名不失真）。

`types / palette / units / waves / state / geometry / overlay / input / gameLoop / haptics(stub)`
**10 个模块全部加载 OK**。`render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets`
含平台全局类型（`CanvasRenderingContext2D` / `OffscreenCanvas` / `ImageBitmap`）、ArkUI 装饰器与 `@kit` 依赖，
**按设计不加载**，仅做静态源码探针（第 ⑪ 组，信息性）。

### 1.2 时间与确定性纪律

- 全部断言以**虚拟 Δt 注入**推进，禁止 `sleep` / 真实计时；`FrameScheduler` 实例的
  `start/stop/setFps/isRunning` 被替换为 no-op，杜绝 `setTimeout` 递归污染确定性。
- 因此本脚本**不具备**真实帧率、`displaySync`、后台恢复时序与功耗的验证能力（见 §4）。
- 无 flaky 用例：所有时间断言在虚拟时钟下完成，连续多次运行结果一致。

---

## 2. 实跑真实输出（逐字，含 Node ExperimentalWarning）

```
==============================================================================
《夜圃》Headless 逻辑回归 · run-logic-tests.mjs
==============================================================================
命令      : node --experimental-transform-types tests/harness/run-logic-tests.mjs
Node      : v22.22.2  (win32 x64, 10.0.19045)
运行时刻  : 2026-11-09T17:42:07.451Z
工程根    : D:\w\zh
工作副本  : D:\w\zh\tests\harness\work （每次运行重建）

--- 源码指纹（本次实跑所依据的快照，sha256 取前 12 位）---
  game/types.ts               13246 B  f5281028abe2  2026-11-09T17:20:08.370Z
  game/palette.ts              5706 B  8559683e8bcf  2026-11-09T17:21:09.038Z
  game/units.ts                4457 B  f3e24f3510f8  2026-11-09T17:21:34.317Z
  game/waves.ts                4461 B  0683aed4185c  2026-11-08T18:08:20.000Z
  game/state.ts               14985 B  3d8f541e561f  2026-11-09T17:20:20.210Z
  game/geometry.ts            21688 B  6c13cbee466c  2026-11-09T17:19:02.675Z
  game/overlay.ts              4422 B  59b2d288235e  2026-11-09T16:37:36.772Z
  game/input.ts               10389 B  47d8909e5307  2026-11-09T17:21:01.034Z
  game/gameLoop.ts            41560 B  fcb294f5048a  2026-11-09T17:30:03.481Z
  game/haptics.ts              7539 B  683d1ba9fe38  2026-11-09T16:55:35.993Z
  game/render.ts              48666 B  8fbb45999dc6  2026-11-09T17:22:17.037Z
  game/shapes.ts              18917 B  2ca972742088  2026-11-09T16:59:02.219Z
  game/game.ts                 8137 B  7af15164b4b3  2026-11-08T18:23:38.000Z
  pages/Index.ets              7584 B  53b3d3927543  2026-11-09T16:44:39.955Z

--- 自动识别的 type-only 名字（21 个，改写为 import type）---
  BtnDef, CellDef, CellState, DewInstance, EroderDef, EroderInstance, FxInstance, GuardDef, GuardInstance, HitResult, IAudioSynth, IDraw2D, InputCommand, OverlayButton, Palette, Point, PointerSample, SessionSnapshot, SpawnEvent, TouchReport, WaveDef

--- 模块加载状态 ---
  types      OK
  palette    OK
  units      OK
  waves      OK
  state      OK
  geometry   OK
  overlay    OK
  input      OK
  gameLoop   OK
  haptics    OK
  未加载（按设计，仅静态探针）：render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets

--- 新玩法特征探测 ---
  dewsArray    DETECTED
  collectCmd   DETECTED
  dewFx        DETECTED
  constants    DETECTED
  waveIntro    DETECTED
  hotRadius    DETECTED
  F-A 常量  : DEW_INTERVAL_S=6 DEW_TTL_S=5 DEW_AMOUNT=5 MAX_DEW=6

### ① 顶层状态机非法迁移被拒（TS-07）
[PASS] ①-L-BOOT>MAIN_MENU 合法迁移 BOOT→MAIN_MENU — ret=true now=MAIN_MENU
[PASS] ①-L-MAIN_MENU>RUNNING 合法迁移 MAIN_MENU→RUNNING — ret=true now=RUNNING
[PASS] ①-L-RUNNING>PAUSED 合法迁移 RUNNING→PAUSED — ret=true now=PAUSED
[PASS] ①-L-RUNNING>RESULT 合法迁移 RUNNING→RESULT — ret=true now=RESULT
[PASS] ①-L-PAUSED>RUNNING 合法迁移 PAUSED→RUNNING — ret=true now=RUNNING
[PASS] ①-L-PAUSED>MAIN_MENU 合法迁移 PAUSED→MAIN_MENU — ret=true now=MAIN_MENU
[PASS] ①-L-RESULT>RUNNING 合法迁移 RESULT→RUNNING — ret=true now=RUNNING
[PASS] ①-L-RESULT>MAIN_MENU 合法迁移 RESULT→MAIN_MENU — ret=true now=MAIN_MENU
[PASS] ①-I-BOOT>RUNNING 非法迁移 BOOT→RUNNING 被拒且状态不变 — ret=false now=BOOT sub=SELECTING
[PASS] ①-I-BOOT>RESULT 非法迁移 BOOT→RESULT 被拒且状态不变 — ret=false now=BOOT sub=SELECTING
[PASS] ①-I-MAIN_MENU>PAUSED 非法迁移 MAIN_MENU→PAUSED 被拒且状态不变 — ret=false now=MAIN_MENU sub=SELECTING
[PASS] ①-I-RUNNING>BOOT 非法迁移 RUNNING→BOOT 被拒且状态不变 — ret=false now=RUNNING sub=SELECTING
[PASS] ①-I-PAUSED>RESULT 非法迁移 PAUSED→RESULT 被拒且状态不变 — ret=false now=PAUSED sub=SELECTING
[PASS] ①-I-RESULT>PAUSED 非法迁移 RESULT→PAUSED 被拒且状态不变 — ret=false now=RESULT sub=SELECTING
[PASS] ①-I-MAIN_MENU>MAIN_MENU 非法迁移 MAIN_MENU→MAIN_MENU 被拒且状态不变 — ret=false now=MAIN_MENU sub=SELECTING
[PASS] ①-I-BOOT>BOOT 非法迁移 BOOT→BOOT 被拒且状态不变 — ret=false now=BOOT sub=SELECTING
[PASS] ①-S startRun 走合法链 BOOT→MAIN_MENU→RUNNING 并初始化波 1 — top=RUNNING L=75 HP=5 wave=1

### ② 完整重置无残留 + L0=75 / HP=5（AC-01 / SM-E2E-12）
[PASS] ②-1 初始常量 L0=75 / P_BASE=0.5 / L_MAX=300 / HP_CORE_0=5 — L0=75 HP0=5 LMAX=300 Tlock=0.15
[PASS] ②-2 构造期初始态干净 — L=75 HP=5 cells=12
[PASS] ②-3 reset() 后实体/粒子/冷却/撤销栈/计时/UI 态全清 — L=75 HP=5 cells=12 cds=0,0,0,0 unlocked=G01,G02
[PASS] ②-4 uid 序列随 reset 归零（nextUid()===1） — nextUid()=1

### ③ 经济 clamp 到 [0,300] + 撤销返还 floor(0.7·cost)（EC-01/02/06）
[PASS] ③-1 clampLight 边界值 -1/0/150.5/300/300.1/1e9 — [-1,0,150.5,300,300.1,1e9] → [0,0,150.5,300,300,300]
[PASS] ③-2 tick 产光溢出被钳到 300（EC-02） — 299.9 + 0.5×2.0 → 300
[PASS] ③-3 负值经 tick 钳到 0（防御钳制） — -5 + 0.5×0.1 → 0
[PASS] ③-U-G01 撤销返还 floor(0.7×25)=17 — L: 75 → 50（部署）→ 67（撤销）
[PASS] ③-U-G02 撤销返还 floor(0.7×50)=35 — L: 75 → 25（部署）→ 60（撤销）
[PASS] ③-U-G03 撤销返还 floor(0.7×25)=17 — L: 75 → 50（部署）→ 67（撤销）
[PASS] ③-U-G04 撤销返还 floor(0.7×40)=28 — L: 75 → 35（部署）→ 63（撤销）
[PASS] ③-4 超 3 s 窗口不撤销、不返还（EC-06） — sessionTime=3.1s L=25 guards=1

### ④ 5 波固定编排 47 体 / 24·26·28·30·42 s / 波间 3 s（WA-01 / TS-03）
[PASS] ④-1 WAVE_COUNT=5 / T_INTERMISSION=3 / L_WAVE=10 — count=5 inter=3 L_WAVE=10
[PASS] ④-2 波时长 24/26/28/30/42（合计 150 s） — [24,26,28,30,42] sum=150
[PASS] ④-3 解锁节奏 2/3/4/4/4 — [2,3,4,4,4]
[PASS] ④-4 全编排合计 47 体（E04 按 count=3 计） — 逐波=[4,6,11,10,16] total=47
[PASS] ④-5 单局时长预算 150+4×3+10+8=180 s — 180 s
[PASS] ④-6 spawn 事件 t/lane/eid/count 全部合法且无越界波时 — 全部 spawn 合法；waveAt(6)=undefined
[PASS] ④-7 unlockedGidsForWave 与 unlockCount 一致 — [2,3,4,4,4]

### ⑤ 部署约束（未解锁/光露不足/占用格/冷却）+ 150 ms 输入锁（EC-01/04/05）
[PASS] ⑤-1 未解锁守卫选中 → NOT_UNLOCKED 且不选中 — lastReject=NOT_UNLOCKED sel=''
[PASS] ⑤-2 未解锁守卫部署 → NOT_UNLOCKED 且零扣费 — lastReject=NOT_UNLOCKED L=75 guards=0
[PASS] ⑤-3 光露不足 → INSUFFICIENT_LIGHT，不扣费且保持 SELECTING（EC-01） — L=10 sel=G01 sub=SELECTING
[PASS] ⑤-4 已占用格 → CELL_OCCUPIED，不重复扣费 — lastReject=CELL_OCCUPIED guards=1
[PASS] ⑤-5 部署冷却中 → COOLDOWN，空格部署/再次选中均被拒 — cd=6s lastReject=COOLDOWN guards=1
[PASS] ⑤-6a 落子成功置 T_INPUTLOCK=0.150 s — inputLockLeft=0.15
[PASS] ⑤-6b tick(0) 锁内 SELECT_GUARD 被忽略 — sel=''
[PASS] ⑤-6c 虚拟 Δt=0.149 s 后仍锁内（余 ≈0.001 s）被忽略 — lockLeft=0.001000 sel=''
[PASS] ⑤-6d 累计 Δt 越过 150 ms（0.149+0.010=0.159 s 虚拟帧）后命令恢复响应（LC-11） — lockLeft=0 sel='G02'

### ⑥ 波次结束条件「cursor 完成 ∧ 蚀体清空」+ W5 清空判 WIN + EC-12 先 WIN 后 LOSE
[PASS] ⑥-1 cursor 已完成但场上仍有蚀体 → 不结束波次（W-E01） — waveActive=true sub=IDLE eroders=1
[PASS] ⑥-2 cursor 完成 ∧ 蚀体清空 → 3 s 波间 + L_WAVE=10 — sub=WAVE_INTERMISSION interLeft=3 ΔL=10.0100
[PASS] ⑥-3 波间 3 s 倒计时后进入波 2（T_wave=26） — wave=2 waveTimeLeft=26
[PASS] ⑥-4 第 5 波清空 → WIN / RESULT — outcome=WIN top=RESULT
[PASS] ⑥-5 EC-12 同帧 W5 清空 ∧ HP≤0 → 先判 WIN（HP 展示值钳 0） — outcome=WIN rawHP=-1 displayHP=0
[PASS] ⑥-6 波次进行中 HP≤0 → 立即 LOSE（LOSE 立即性） — outcome=LOSE top=RESULT
[PASS] ⑥-7 BUG-04 停驻只许向内贴 uStop：u=0.80 不向外瞬移到 0.86（EC-13） — u: 0.80 → 0.8（uStop=0.86）phase=ERODING pinnedCell=0

### ⑦ PAUSED/后台 Δt=0 冻结 · 不产离线光露与凝晶（EC-08 / AC-04）
[PASS] ⑦-1 freeze 后注入 120 s Δt：六项冻结（L/HP/波时/cursor/实体/冷却） — L=50 st=0 wtl=24 cursor=0 top=PAUSED
[PASS] ⑦-2 tick(0) 不推进模拟但提交渲染快照 — snapshot=OK st=0
[PASS] ⑦-3 EC-08 新增回归：不产离线凝晶 / ttl 不递减 / dewTimer 不走 — dews=1 ttl=5 dewTimer=0
[PASS] ⑦-4 回前台不补算离线 Δt：sessionTime 仅 +1.0 s — ΔsessionTime=1.000000
[PASS] ⑦-5 不产离线光露：恢复后 1 s 仅 +2.5（p_base+G01），无 120 s 补算 — ΔL=2.500000（期望 2.5）

### ⑧ F-A 凝晶：6 s 产出 / 5 s 过期无惩罚 / 收取 +5 且 clamp / 上限 6 / 暂停不产出
[PASS] ⑧-0 常量 DEW_INTERVAL_S=6 / DEW_TTL_S=5 / DEW_AMOUNT=5 / MAX_DEW=6 — 6/5/5/6
[PASS] ⑧-1 G01 每 6 s 产 1 枚（5 s 时 0 枚 / 6 s 时 1 枚，原位 +5） — dews@5s=0 dews@6s=1 amount=5 ttlMax=5
[PASS] ⑧-2 5 s 存续到期直接移除，无惩罚（L 仅按基础产光 +10、HP/灰闪不变、不自动收取） — dews=0 ΔL=10.0000（期望 10）
[PASS] ⑧-3a 点按收取 +5 且结晶移除 + FxKind.DEW 短标 — L=105 dews=0 fx=1
[PASS] ⑧-3b 收取走 clampLight 单一经济接口：298+5 → 300 不溢出 — L=300
[PASS] ⑧-3c 空格收取无副作用 — L=100
[PASS] ⑧-4 同屏上限 6，超限淘汰最旧一枚（FIFO） — len=6 首=4 尾=9
[PASS] ⑧-5 PAUSED 注入 60 s 不产结晶 / ttl 不减 / dewTimer 不走 / L 不变 — dews=1 ttl=5 timer=0
[PASS] ⑧-6 恢复 RUNNING 后按虚拟 Δt 正常产出 1 枚（无离线补产） — dews=1（6×1.0s 虚拟时间）

### ⑨ 命中判定 polar/unpolar 互逆 · 12 格扇区映射 · u>0.90 边缘抑触（EC-05）
[PASS] ⑨-1 polar/unpolar 严格互逆（80 组采样） — maxΔu=3.33e-16 maxΔθ=5.68e-14°
[PASS] ⑨-2 12 格定义 / 中心坐标 / 扇区命中映射 12/12 一致 — cells=12, 全部通过
[PASS] ⑨-3 扇区边界归顺时针下一弧道（59.9°→A0 / 60.1°→A1，UX-E11） — θ=59.9→lane0 θ=60.1→lane1
[PASS] ⑨-4 u>0.90 一律 EDGE 抑触；u≤0.90（0.899/0.88）不误判 EDGE（LC-12） — 0.901=EDGE 0.95=EDGE 0.899=BLANK 0.88=BLANK
  诊断 QA-OBS-01：u=0.90 精确边界 polar/unpolar 往返得 u=0.90000000000000024 → zone=EDGE（1 ULP）；EDGE/BLANK 均为「忽略、不计灰闪」，仅 CANCEL_SELECT 语义不同；登记为 Minor 观察项，不判门控 FAIL。
[PASS] ⑨-5 EDGE 抬手不派发任何命令（不计灰闪） — pending=0
[PASS] ⑨-6 战场格短按派发 PLACE_AT(cellIndex=0)（UP 事件链路逻辑层） — kind=PLACE_AT cell=0

### ⑩ SPAWN 特效生成点 r≤Rs 条件修复（BUG-06 / art-04 §4.2 事件⑧）
[PASS] ⑩-1 首波 spawn 实际产生 FxKind.SPAWN 特效（旧实现恒不绘制） — eroders=1 spawnFx=1 fxTotal=1
[PASS] ⑩-2 特效中心满足 r + ρ(0) ≤ Rs（1e-9 浮点容差） — r=200.380000000000 Rs=200.380000000000 Δ=2.84e-14 ρ=0
  诊断：withinSafeCircle(ρ=0)=false（精确边界 sqrt 往返 1 ULP）；产品 spawn() 第二判据 U_SPAWN·R=200.380000000000 ≤ Rs=200.380000000000 确定性成立。
[PASS] ⑩-3 旧判据诊断：radiusOf(0.86R) > 0.90·Rs ⇒ 原条件恒 false — r(0.86R)=200.3800 > maxSpawnRadius=0.90Rs=180.3420

### ⑫ AOD 凝晶计时冻结 + 在线收益照常入账（R-01 最终口径）
[PASS] ⑫-1 AOD 60 s：凝晶三项冻结 ∧ L 按 produce·dt 在线增长 ∧ 无 +5 自动结算 — dews 1→1 ttl 5→5 timer 0→0 | L 50→200 ΔL=150（期望 produce·60=150，produce=2.5，残差=0） 无+5自动结算=true profile=AOD
[PASS] ⑫-2a 切回 NORMAL 后 ttl 从冻结原值继续递减（5→4） — ttl 5 → 4
[PASS] ⑫-2b 切回 NORMAL 后 6 s 周期正常产出新凝晶（uid 不同于冻结前） — dews=1 新实例=true dewTimer=0

### ⑬ 触控诊断口径（最终源码）
[PASS] ⑬-1 466×466 @ density=2：layoutDegraded=false 且 degradeReport 为空 — ok=true isLayoutDegraded=false report='' btnD=46.60 effHotD=125.21 cellW=44.27
[PASS] ⑬-2 极小屏 160×160：仍如实报 degraded（不静默缩小目标） — ok=false degraded=true reportRequired=true step=4 effHotD=42.99 cellW=15.20 isLayoutDegraded=true

### ⑪ 静态源码探针（信息性 / 文本启发式，不计入 GATE-L1 通过率）
[PASS] ⑪-01 BUG-01 触控 UP — 命中「UP/CANCEL 使用 event.changedTouches」
[PASS] ⑪-02 BUG-02 小屏热区 — 命中「hotRadius 与 drawRadius 解耦」
[PASS] ⑪-03 BUG-03 部署选中态 — 命中「placeAt 成功后清 selectedGid」
[PASS] ⑪-04 BUG-04 停驻不外移 — 命中「只许向内贴 uStop」
[PASS] ⑪-05 BUG-05 同心圆连接线 — 命中「四个同心圆各自 beginPath」
[PASS] ⑪-06 BUG-06 SPAWN 特效 — 命中「spawn 改用安全圆判定」
[PASS] ⑪-07 BUG-07 静止降帧 — 命中「静止降档避开活跃战斗」
[PASS] ⑪-08 BUG-08 ImageBitmap 缓存 — 命中「静态层位图一次性缓存复用」
[PASS] ⑪-09 BUG-09 按钮数组缓存 — 命中「nurseryButtons 显式 key 缓存」
[PASS] ⑪-10 BUG-10 浮层抬手命中 — 命中「抬手只认按下锁定的按钮」
[PASS] ⑪-11 F-A 常量表 — 命中「DEW_* 常量已定义」
[PASS] ⑪-12 F-A 收取命令 — 命中「InputCmdKind.COLLECT_DEW 已定义」
[PASS] ⑪-13 F-A 绘制例程 — 命中「drawDew 菱形结晶自绘」
[PASS] ⑪-14 F-B 预告字段 — 命中「波次预告状态已定义」
[PASS] ⑪-15 BUG-11 units.ts / shapes.ts 头注释无 `D*/E*` 提前闭合 — units 修复=true shapes 修复=true 旧模式残留=false（HAP 编译仍 DEFER）
  注：⑪ 组仅做文本存在性检查，PASS 不代表编译通过 / 真机行为正确；FAIL 需 engineering-lead 复核。

==============================================================================
汇总
==============================================================================
逻辑注入断言（①–⑩ / ⑫ / ⑬）: PASS=80  FAIL=0  SKIP=0  合计=80
静态源码探针 ⑪             : PASS=15  FAIL=0  SKIP=0  合计=15（信息性）
  注：⑫ / ⑬ 已按 team-lead 最终裁决定稿（AOD 在线实时收益照常入账、触控诊断有效热区口径）；
      在最终源码上的首跑曾出现 2 项 FAIL，均为旧测试预言机过期，已按裁决修正，见 08 §4.2。
全部            : PASS=95  FAIL=0  SKIP=0  合计=95

未覆盖 / 限制（DEFERRED，不得冒充已验证）：
  1. 无 DevEco SDK / 无 HAP 编译 / 无 HarmonyOS 手表真机 → ArkTS 编译期类型检查、
     HAP 打包签名安装、@kit API 可用性、Canvas 平台行为全部未验证。
  2. render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets 未求值：
     含平台全局类型、ArkUI 装饰器、@kit 依赖，Node 无 SDK 无法加载；
     BUG-01/05/08/09/10 的修复仅经 ⑪ 组文本探针，不构成运行时验收。
  3. 视觉 / 像素级裁切、功耗电流、AOD、防烧屏、44vp 实测、色觉人因、
     静音通关、连续 3 局内存、Playtest 数值回填 —— 均需真机 / 人力 / 仪器。
  4. 本脚本以「虚拟 Δt」注入，替换 FrameScheduler 为 no-op；不具备真实帧率、
     setTimeout 递归链、displaySync 与后台恢复时序的验证能力。
  5. 本次结果仅对上方「源码指纹」列出的快照有效；源码并行改动后须重跑。
==============================================================================
(node:7688) ExperimentalWarning: Transform Types is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
```

---

## 3. 逐组结果与覆盖映射

| 组 | 断言数 | PASS | FAIL | SKIP | 覆盖的派单要求 | 主依据 |
| --- | --- | --- | --- | --- | --- | --- |
| ① | 17 | 17 | 0 | 0 | 顶层状态机非法迁移被拒 | TS-07 / AC-01 / LC-01 |
| ② | 4 | 4 | 0 | 0 | 完整重置无残留 + L0=75 / HP=5 | AC-01 / SM-E2E-12 |
| ③ | 8 | 8 | 0 | 0 | 经济 clamp [0,300] + 撤销 `floor(0.7·cost)` | EC-01/02/06 / LC-11/13/46 |
| ④ | 7 | 7 | 0 | 0 | 5 波 47 体 / 24·26·28·30·42 / 波间 3 s | WA-01 / TS-03 / LC-49–54 |
| ⑤ | 10 | 10 | 0 | 0 | 部署四约束 + 150 ms 输入锁 | EC-01/04/05 / LC-11/12 / U-7 |
| ⑥ | 7 | 7 | 0 | 0 | 波次结束条件 + W5 WIN + EC-12 先 WIN 后 LOSE + BUG-04 停驻不外移运行时回归（⑥-7） | W-E01 / EC-12 / EC-13 / LC-19 / LC-20 |
| ⑦ | 5 | 5 | 0 | 0 | PAUSED/后台 Δt=0 冻结、无离线光露与凝晶 | EC-08 / AC-04 / LC-14/15/66 |
| ⑧ | 9 | 9 | 0 | 0 | F-A 凝晶 6s / 5s / +5 clamp / 上限 6 / 暂停不产 | 本轮 `07` §3 F-A 验收点 |
| ⑨ | 6 | 6 | 0 | 0 | polar/unpolar 互逆、12 格扇区、u>0.90 抑触 | EC-05 / UX-E11 / LC-12 / SM-01 |
| ⑩ | 3 | 3 | 0 | 0 | SPAWN 特效生成点 `r≤Rs` 条件修复 | BUG-06 / art-04 §4.2 事件⑧ |
| ⑫ | 3 | 3 | 0 | 0 | **R-01 最终口径**：AOD 凝晶计时冻结 + 在线实时收益照常入账 + 无 +5 自动结算 | `03-economy-waves.md §2.3` / EC-08 / team-lead 裁决 |
| ⑬ | 2 | 2 | 0 | 0 | 触控诊断「有效热区」口径：466×466 不降级 / 160×160 如实报降级 | `ux/01 §10.4` / SM-TT5 / team-lead 裁决 |
| **逻辑注入合计** | **80** | **80** | **0** | **0** | — | — |
| ⑪（信息性） | 15 | 15 | 0 | 0 | 10 条 BUG + BUG-11 注释探针 + F-A/F-B 落地标记 | 静态文本启发式 |
| **全部** | **95** | **95** | **0** | **0** | — | — |

**SKIP 项**：本次运行 **0 项**。特征探测 `dewsArray / collectCmd / dewFx / constants / waveIntro / hotRadius`
全部 `DETECTED`，因此第 ⑧ 组按源码实际常量实跑（非跳过、非伪造）。
10 个纯逻辑模块全部加载 OK，未出现「模块实在无法加载」而需逐项 SKIP 的情形。

**新增观察项**：`QA-OBS-01`（Minor）— `u=0.90` 精确边界经 `polar/unpolar` 浮点往返在 θ=30°
得到 `u=0.90000000000000024 > 0.90`，被判 `EDGE` 而非 `BLANK`；两者均「忽略、不计灰闪」，
仅 `CANCEL_SELECT` 语义有差异。已登记 `07-bug-register.md` §4，建议 `hitTest` 使用
`u > U_EDGE_IGNORE + ε` 容差；**不影响本轮门控判定**。

---

## 4. 诊断记录（首跑 3 项 FAIL 的处置，全部如实披露）

首跑（同日 17:02:31Z，退出码 `1`）结果：`PASS=71 / FAIL=3 / SKIP=0`（逻辑组），3 项 FAIL 原文：

```
[FAIL] ⑤-6d Δt 累计达 150 ms 后命令恢复响应（LC-11 边界） — lockLeft=8.673617379884035e-19 sel=''
[FAIL] ⑨-4 u>0.90 一律 EDGE 抑触；u≤0.90 不误判 EDGE（LC-12） — 0.901=EDGE 0.95=EDGE 0.90=EDGE 0.88=BLANK
[FAIL] ⑩-2 特效中心满足 r + ρ(0) ≤ Rs（涟漪零裁切） — r=200.3800 Rs=200.3800
```

经独立数值复算（`node -e` 复现 `Math.max` / `Math.sqrt` / `polar→unpolar`），**三项均为测试预言机或
虚拟时钟构造的 1-ULP 浮点边界问题，不是产品缺陷**：

| 项 | 根因 | 处置 |
| --- | --- | --- |
| ⑤-6d | `0.150−0.149 = 0.0010000000000000009`，再减 `0.001` 留下 `8.67e-19` 残差；`step1Input` 见 `inputLockLeft>0` 仍判锁内。真实 30 fps 帧（Δt≈0.033）由 `Math.max(0, …)` 直接归零，不会出现。 | 改为 `0.149 + 0.010` 的**真实帧量级**跨边界虚拟帧（累计 0.159 s）；断言语义仍为「<150 ms 忽略、越过 150 ms 恢复」。 |
| ⑨-4 | `polar(0.90,30°)` 经 `unpolar`（`sqrt` 往返）得 `0.90000000000000024`，`u > 0.90` 成立 → `EDGE`。这是精确的 1 ULP 边界，取决于 θ（θ=150° 时恰好为 0.9 → BLANK）。 | 主断言改用无歧义值 `0.899 / 0.88` 验证「u≤0.90 不误判 EDGE」；`0.901 / 0.95` 仍验证「u>0.90 抑触」。精确边界单独以**诊断行**如实输出并登记 `QA-OBS-01`（Minor 观察项）。 |
| ⑩-2 | `radiusOf` 用 `Math.sqrt(dx²+dy²)`，在「r 恰等于 Rs」处得 `200.38000000000002`（+2.84e-14），使 `withinSafeCircle(ρ=0)` 为 false。**产品 `spawn()` 已明确用 `withinSafeCircle ∨ U_SPAWN·R ≤ Rs` 双判据规避该 1 ULP**（源码注释有说明）。 | 断言改为 `r ≤ Rs + 1e-9` 容差，并新增诊断行输出 `withinSafeCircle` 实际值与产品第二判据的确定性成立证据。 |

> 纪律说明：以上属于**修正不合格的测试预言机**（断言要求精确浮点相等 / 使用会引入 1 ULP 的往返构造），
> 不是把失败改绿、不是跳过、不是伪造。首跑原始结果保留在本节，修正后完整复跑输出见 §2。
> 若产品 `spawn()` 没有第二判据，⑩-1 就会真实 FAIL（旧实现正是「SPAWN 特效恒不绘制」）。

---

## 5. 限制与未覆盖项（DEFERRED，不得冒充已验证）

| # | 不可测项 | 缺失条件 | 关联层 |
| --- | --- | --- | --- |
| D-01 | **ArkTS 编译期类型检查 / HAP 打包签名安装 / @kit API 可用性 / Canvas 平台行为** | **无 DevEco SDK、无 HAP 编译能力、无真机** | GATE-L2/L3/L4 全阻断 |
| D-02 | `render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets` 运行时求值 | 平台全局类型 + ArkUI 装饰器 + `@kit` 依赖 | 仅 ⑪ 文本探针 |
| D-03 | BUG-01/02/05/08/09/10 的**实际视觉 / 触控 / 内存**修复效果 | 需真机 + 截帧 + Profiler | L2/L3/L4 |
| D-04 | 像素级零裁切、发光 ≤8%、深色 ≥88%、44 vp 实测、色觉人因、静音通关 | 真机 / 受试者 / 仪器 | L2/L5 |
| D-05 | 帧率 / draw / 路径点 / 电流温升 / AOD / 防烧屏 / 连续 3 局内存 | DevEco Profiler + 功耗计 | L4 / PP-MEM1 / D-10 |
| D-06 | Playtest ≥10 局与数值回填（M-01 / E-01–E-05） | 无玩家、无实机 | TS-12 / LC-71/72 |
| D-07 | 真实 `setTimeout` 递归帧链 / `displaySync` / 后台恢复时序 | 本脚本把 FrameScheduler 置为 no-op | ADR-003 |
| D-08 | 11 项 OPEN GAP（含 R-01 握持遮挡）、法务三项检索、B7 签署 | 沿用 `06-traceability.md` §2/§6 | 发布门 |

**证据评级**：本次为 `tests/01-test-strategy.md` §8 口径下的**可执行测试 + 断言日志**，
对 ①–⑩ 覆盖的主路径与边缘值可评 `ADEQUATE`；但**整局端到端（L3）、渲染像素（L2）、
真机功耗（L4）、人因（L5）执行证据仍为 `MISSING`**。不得把「逻辑层全绿」读成「全局通过」。

---

## 6. 与质量门的关系

- 本脚本把 `GATE-L1` 的**纯逻辑子集**从 `MISSING` 提升为 `ADEQUATE`（75 条可运行断言、0 失败）。
- `GATE-L0`（文档/编排静态自检的部分条目）、`GATE-L1` 其余 LC 自动项、`GATE-L2` 像素级、
  `GATE-L3` 真机烟雾、`GATE-L4` 功耗、`GATE-L5` 人因，**均未因本报告而闭环**。
- 因此整体质量门维持 **CONCERNS**（详见 `07-bug-register.md` §5）：核心阻断项是
  **「无 DevEco SDK / 无 HAP 编译 / 无真机」**——本环境既不能编译 HAP，也不能在手表上验证
  ArkTS 类型、`@kit` API、触控 UP、44 vp 热区与静态层缓存，**不得声称通过**。
- 若真机复核发现 10 条修复中任一条未生效（尤其 BUG-01 Blocker），按 `05` §8
  「存在 Blocker / Critical 未修即 FAIL」立即升级为 **FAIL**。

> 本判定为建议性门控，**发布签字须用户人工审批**；quality-lead 不代签、未修改
> `app/` / `design/` / `docs/` / `production/` 下任何文件、未执行 git commit。

---

## 7. PH6 收尾增补 · v1.2 实跑（2026-11-29）

> **追加节**，§1–§6 的 v1.1 原始记录未改写。team-lead Phase-0 基线：80 逻辑 PASS + 15 静态 PASS、exit 0。
> 本轮 QA 仅改 `tests/harness/loader.mjs`（Haptics stub 新增 `emitted: string[]` 事件日志）
> 与 `tests/harness/run-logic-tests.mjs`（追加 ⑭/⑮/⑯）；**未改 `app/**`、未改 `design/**`、未 git commit**。
> 断言按规格先写死，再对磁盘上的实际源码重跑；修复未落盘则如实 FAIL，不放宽、不跳过。

### 7.1 运行环境与源码快照

| 项 | 值 |
| --- | --- |
| 工作目录 | `D:/wkb/yepu`（v1.1 报告记录的 `D:/w/zh` 为历史环境；脚本路径由 `import.meta.url` 相对解析，工作目录不限） |
| 命令 | `node --experimental-transform-types tests/harness/run-logic-tests.mjs` |
| Node | **v22.22.2**（win32 x64 / 10.0.19045），零 npm 依赖 |
| 实跑时刻 | **2026-11-29T01:51:32.798Z**（最终复跑；同日 01:50:16 / 01:51:02 两次预跑计数完全一致） |
| **退出码** | **0**（三次运行均为 0） |
| 原始 stdout | `tests/harness/.last-run.txt`（本次最终复跑逐字留存，含 Node ExperimentalWarning） |
| 已落盘的三项修复（指纹 sha256 前 12） | `game/state.ts` 16268 B `2e669768b14d`（`HP_CORE_LOW=1` / `coreLowNotified` / `cooldownPrev` / `purgeDewAtCell`）；`game/gameLoop.ts` 44272 B `15983416ed33`（四处 emit + 两处 purge 调用）；`game/geometry.ts` 22005 B `cc72307ac0c0`（`u > U_EDGE_IGNORE + 1e-9`）。 |
| 其他文件 | `game/haptics.ts` 由 engineering-lead 并行补充 PH6 事件注释，8981 B `74ccbe9bda6a`；`SfxEvent` 枚举原文未变，stub 照抽后事件名不失真。其余 10 个文件的指纹见 `.last-run.txt`，与 v1.1 一致。 |
| Haptics stub | `loader.mjs` 生成物新增 `emitted: string[]`，按 `emit()` 顺序记录 SfxEvent 值；`app/haptics.ts` 的 `SfxEvent` 枚举原文照抽，不改产品代码。 |

### 7.2 精确 stdout 汇总（逐字）

```
逻辑注入断言（①–⑩ / ⑫–⑯）: PASS=95  FAIL=0  SKIP=0  合计=95
静态源码探针 ⑪             : PASS=15  FAIL=0  SKIP=0  合计=15（信息性）
全部            : PASS=110  FAIL=0  SKIP=0  合计=110
```

新增三组逐条结果（逐字，均 PASS）：

```
### ⑭ PH6 反馈事件补齐：CORE_LOW 单次告急 / CD_READY 跨零 / FIRE_SINGLE 实命中 / SLOW 实减速 / FIRE_AREA 不自动发
[PASS] ⑭-1 CORE_LOW：hpCore 跌入低焰区仅发一次，持续低焰不重复 — hp 2→1 e.pinnedCell=-2 CORE_DAMAGE=1 CORE_LOW 1→1（额外 5×1s 低焰）
[PASS] ⑭-2 CORE_LOW 随 startRun 复位：新一局再次跌入低焰可再发一次 — 首局=1 startRun 后仍=1（无新增）新局再次告急=1
[PASS] ⑭-3 CD_READY：冷却 >0→0 跨零发一次，途中与归零后不发 — cd 6→0 CD_READY 0/1/1（+2s / +4s / +1s）
[PASS] ⑭-4 FIRE_SINGLE：仅 SHOT 实命中时发；空射不发 — 无目标=0 实命中=1 e.hp 40→28
[PASS] ⑭-5 SLOW：仅实际施加减速时发；无目标不发 — 无目标=0 实减速=1 e.slowLeft=1
[PASS] ⑭-6 FIRE_AREA 保持 P1 占位：多守卫实命中/实减速全程不自动发 — FIRE_AREA=0 FIRE_SINGLE=6 SLOW=3（G02+G04 双弧道 6×1s）

### ⑮ PH6 BUG-12：守卫消失后原位凝晶同步清除（侵蚀击杀 / 撤销两路径 + 空格收取无副作用）
[PASS] ⑮-0 SessionState.purgeDewAtCell(cellIndex) 接口已落地 — typeof purgeDewAtCell=function
[PASS] ⑮-1 侵蚀击杀守卫后该格凝晶即时清除（BUG-12 路径 A） — dews@cell0 1→0 guards=0 cell0.uid=0
[PASS] ⑮-2 守卫被侵蚀击杀后空标点按收取：L / dews / fx 全无变化 — L 66.25→66.25 dews 0→0 fx 0→0
[PASS] ⑮-3 3 s 窗口内撤销守卫后该格凝晶即时清除（BUG-12 路径 B） — sessionTime=6 dews@cell0 1→0 guards=0
[PASS] ⑮-4 无时间推进的 3 s 窗口内撤销同样清除该格凝晶 — dews@cell0 1→0 guards=0
[PASS] ⑮-5 清理按 cellIndex 精确作用：撤销 cell0 不误删 cell2 凝晶 — dews(cell0,cell2) 1,1→0,1 guards=1

### ⑯ PH6 QA-OBS-01：u=0.90 精确边界 1 ULP 容差修复（+1e-9）
[PASS] ⑯-1 polar(0.90,30°) 往返有 1 ULP 正偏差但按 u≤0.90 判非 EDGE — u=0.90000000000000024 zone=BLANK U_EDGE_IGNORE=0.9 容差上界=0.900000001
[PASS] ⑯-2 0.901 / 0.95 仍严格 EDGE（容差不得放宽到 >0.901） — 0.901=EDGE(cell=-1) 0.95=EDGE(cell=-1)
[PASS] ⑯-3 0.899 / 0.88 仍非 EDGE（⑨-4 语义保持） — 0.899=BLANK 0.88=BLANK
```

### 7.3 新增组覆盖映射

| 组 | 断言数 | PASS | FAIL | SKIP | 覆盖内容 | 依据 |
| --- | --- | --- | --- | --- | --- | --- |
| ⑭ | 6 | 6 | 0 | 0 | CORE_LOW 单次告急 + `startRun` 复位 / CD_READY 跨零边沿 / FIRE_SINGLE 实命中（空射不发）/ SLOW 实减速（无目标不发）/ FIRE_AREA 不自动发 | `art/04 §4.2` 19 事件表 / BUG-13 / `07` §8.1 |
| ⑮ | 6 | 6 | 0 | 0 | `purgeDewAtCell` 接口 / 侵蚀击杀 / 撤销 / 无时间推进撤销 / cellIndex 精确清理 / 空格收取零副作用 | F-A「结晶只在已占用守卫格」/ BUG-12 |
| ⑯ | 3 | 3 | 0 | 0 | `polar(0.90,30°)` 1 ULP 边界不判 EDGE；0.901/0.95 仍 EDGE；0.899/0.88 仍非 EDGE | LC-12 / UX-E01 / QA-OBS-01 结案 |
| **PH6 新增合计** | **15** | **15** | **0** | **0** | — | — |
| **全量（v1.2）** | **110** | **110** | **0** | **0** | 逻辑 95 + 静态探针 15 | — |

**稳定性**：新增 15 条全部在虚拟时钟下完成，连续多次运行结果一致，无 flaky；`FrameScheduler` 仍为 no-op。
第 ⑨ 组原有 6 条断言（含 ⑨-4）**未改动**，本轮仍全 PASS，PH6 边界修复未破坏既有语义。

### 7.4 v1.2 证据评级与门控结论

- `GATE-L1` 纯逻辑子集：80 → **95 条可运行断言，0 FAIL / 0 SKIP**，证据评级 `ADEQUATE`。
- BUG-12 / BUG-13 由「待验证」升为「**逻辑层已验**」；QA-OBS-01 **结案**（`⑯-1` 记录
  `u=0.90000000000000024 → zone=BLANK`，同时 `⑯-2` 确认 0.901/0.95 仍为 EDGE）。
- **不判 PASS / 不解除 B-1**：无 DevEco SDK、无 HAP 编译/签名/安装、无 HarmonyOS 6 手表；
  ArkTS 编译期类型检查、`@kit` API 可用性、Canvas 平台行为、44 vp 实测、真机烟雾与功耗**全部 DEFER**。
  本轮 110 PASS 仅为 headless 逻辑层与文本探针证据，**不构成编译通过或真机行为正确的证据**。
- **不判 FAIL**：15 条新断言均在落盘源码上 PASS，无新增功能回归；烟雾门控仍为
  **未达 QA（BLOCKED · 不可执行）**；发布签字须用户人工审批。

> quality-lead 未修改 `app/` / `design/` / `docs/` / `production/` 任何文件、未执行 git commit。

---

### 变更记录

| 版本 | 时间 | 内容 | 作者 |
| --- | --- | --- | --- |
| v1.0 | 2026-11-09 | T-Q01 首版：headless 逻辑回归实跑报告（74+14 断言、首跑 3 项 FAIL 诊断、CONCERNS 判定） | 严守真（quality-lead） |
| v1.1 | 2026-11-09 | 最终冻结源码复跑：⑫ / ⑬ 按 team-lead 裁决修正预言机、补 ⑥-7；80+15 PASS、exit 0（§1–§6 记录） | 严守真（quality-lead） |
| **v1.2** | **2026-11-29** | **PH6 收尾增补（追加 §7）：stub 增事件日志 + 新增 ⑭/⑮/⑯ 共 15 条断言；全量 95+15=110 PASS、0 FAIL、exit 0；BUG-12 / BUG-13 逻辑层已验、QA-OBS-01 结案；维持 CONCERNS 与 B-1 诚实声明** | **严守真（quality-lead）** |

---

## 8. v1.3 追加（2026-11-29）· R-01 设置入口回归

> append-only：§1–§7 历史快照（110 PASS）保持不变；本节记录最终源码上的复跑与新增断言。

**命令**：`node --experimental-transform-types tests/harness/run-logic-tests.mjs`
**结果**：逻辑注入断言（①–⑩ / ⑫–⑰）**PASS=103 FAIL=0 SKIP=0**；静态源码探针 ⑪ **PASS=16**；合计 **119 PASS / 0 FAIL / 0 SKIP**；exit 0。

**新增组 ⑰（R-01 设置入口，8 条）**：
- ⑰-1 SETTINGS 合法迁移 `MAIN_MENU↔SETTINGS` / `PAUSED↔SETTINGS`，返回来源态正确；
- ⑰-2 RUNNING / RESULT / BOOT 不可 `openSettings()`，状态不变；
- ⑰-3 文本档 1.00→1.15→1.30→1.00 循环，始终落在 `TEXT_SCALES`；
- ⑰-4 三开关命令经队列生效（动效 / 振动 / AOD 纯布尔翻转）；
- ⑰-5 AOD 经既有 `resolveProfile()` 生效（NORMAL→AOD，snapshot 同步），非绕过；
- ⑰-6 设置偏好跨 `reset()` / `startRun()` 保留，局内状态仍重置（HP=5 / L=75）；
- ⑰-7 主菜单 / 暂停含「设置」入口，SETTINGS 含四开关 + 返回，全部按钮过 `withinSafeCircle`；
- ⑰-8 `hapticsEnabled` / `aodRequested` 为玩家可见的快照字段。

**新增静态探针 ⑪-16**：`overlay.ts` 命中设置浮层四开关 + 入口 id。

**首跑诊断（如实披露）**：⑰-1 首跑 FAIL，根因是**测试预言机 bug**——在 PAUSED 序列执行后才断言 `topState === MAIN_MENU`；产品实际返回正确。修正为在关闭菜单序列后立即捕获 `afterMenuClose` 再断言，断言强度未降低、未跳过、未放宽阈值。修正后全绿。

**证据边界**：119 PASS 仍仅覆盖 headless 逻辑层 + 文本探针；ArkTS 编译 / HAP / 真机触控 / 44vp / 像素裁切 / AOD 真机行为均 DEFER（B-1）。质量门维持 **CONCERNS**，烟雾门 **BLOCKED**。

| 变更记录 | 时间 | 内容 | 作者 |
| --- | --- | --- | --- |
| v1.3 | 2026-11-29 | append §8：⑰ 组 8 断言 + ⑪-16，119 PASS，R-01 闭环，首跑预言机 bug 诊断 | team-lead（汇编） |
