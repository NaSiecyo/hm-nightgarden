# 《夜圃》Bug 登记表与质量门判定（07-bug-register）

| 项 | 值 |
| --- | --- |
| 文档编号 | 07-bug-register ｜ 任务 T-Q01 ｜ 阶段 PH4-A / BUG 修复 + F-A·F-B 新增玩法回归轮 |
| 负责人 | 严守真（quality-lead）｜ 主理人 游承峰（team-lead） |
| 性质 | **建议性质量门（advisory）**；发布签字须用户人工审批 |
| 适用源码 | `app/entry/src/main/ets/game/*.ts` + `pages/Index.ets`（指纹见 `08-logic-regression-report.md` §2） |
| 配套文件 | `01`–`06`、`08-logic-regression-report.md`、`tests/harness/loader.mjs`、`tests/harness/run-logic-tests.mjs` |
| 本轮执行证据 | headless 逻辑回归 **95 PASS / 0 FAIL / 0 SKIP**（①–⑩ / ⑫–⑯）+ 静态源码探针 15 PASS（信息性） |
| **质量门判定** | **CONCERNS**（见 §5 与 §8.3；「HAP 编译与真机验证缺失」单列 B-1，不得声称通过） |
| 当前版本 | **v1.2（PH6 收尾增补）**；v1.0 / v1.1 的历史判定见 §1–§7，未改写（变更记录追加 v1.2 行） |

---

## 0. 范围、口径与状态定义

**范围**：本轮由主理人下发的 10 条缺陷（BUG-01…BUG-10）、**engineering-lead 自检额外发现的
1 条编译级阻断项（BUG-11，本轮严重度最高）**、新增玩法 F-A（光露凝晶收取）与
F-B（波次来袭预告）的验收点、以及 EC-08 无离线收益的增量回归项。
QA **未修改** `app/` / `design/` / `docs/` / `production/` 下任何文件，未执行 git commit；
修复由 engineering-lead 并行落盘，本表按「源码已含修复标记、待验证」登记。

**严重度口径**（逐条引用 `05-performance-power-acceptance.md` §8，取最高级；影响 R1/R2/R3
之一者最低 Critical；合规红线一律 Blocker）：

| 级别 | 判定摘要（`05` §8） |
| --- | --- |
| **Blocker** | 核心链路不可完成 / 用户硬需求直接失效 / 数据状态损坏 / 合规红线 |
| **Critical** | 主要功能受损但有绕过路径；关键体验或功耗指标明显越界；发布前必修 |
| **Major** | 次要功能 / 非关键指标偏差，不影响一局闭环；本迭代修复或经用户批准延期 |
| **Minor** | 观感 / 文案 / 文档一致性瑕疵，无功能影响 |

**状态定义**：

| 状态 | 含义 |
| --- | --- |
| 已落盘·待验证 | 源码已含修复（含 `BUG-xx` 注释与可观察代码路径），但**未经 HAP 编译 / 真机验证** |
| 逻辑层已验 | 本轮 headless 脚本对该缺陷的**纯逻辑部分**有运行时断言且 PASS |
| 静态探针已验 | 仅有 ⑪ 组文本存在性检查（信息性，**不构成运行时验收**） |
| 真机 DEFER | 需 DevEco / 真机 / 截帧 / Profiler / 人因，本环境不可覆盖 |

> **纪律**：`⑪` 静态探针 PASS 只说明「修复标记存在」，**不代表编译通过或真机行为正确**；
> 本表与 `08` 报告均不把静态探针算作 L1 通过项。

---

## 1. 缺陷总览

| 编号 | 标题 | 严重度 | 状态 | 根因定位（文件 :: 函数） | 回归编号 | 本轮验证 |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-01 | 触控 UP 事件全链路失效 | **Blocker** | 已落盘·待验证（静态探针） | `pages/Index.ets :: Index.toPointer()`；放大 `game/input.ts :: InputRouter.onUp()` | `RG-01` | ⑪-01 + `⑨-5/⑨-6` 逻辑层；平台层真机 DEFER |
| BUG-02 | 小屏热区实际可点区不足 | **Critical** | 已落盘·待验证（静态探针） | `game/geometry.ts :: nurseryButtons()/hitTest()/unpolar()`；`game/overlay.ts :: hitOverlay()` | `RG-02` | ⑪-02 + `⑨-2/3/4`；44 vp 真机 DEFER |
| BUG-03 | 部署成功后选中态残留 | **Major** | 已落盘·**逻辑层已验** | `game/gameLoop.ts :: GameLoop.placeAt()` | `RG-03` | ⑪-03 + `⑤-3` / `⑤-6b` 实跑 PASS |
| BUG-04 | 停驻时蚀体向外瞬移 | **Major** | 已落盘·**逻辑层已验** | `game/gameLoop.ts :: GameLoop.step6Advance()`（配合 `findPinCell()`） | `RG-04` | ⑪-04 + **`⑥-7` 运行时断言 PASS** |
| BUG-05 | 静态层同心圆连接线 | **Major** | 已落盘·待验证（静态探针） | `game/render.ts :: Renderer.drawStaticWorld()` | `RG-05` | ⑪-05；像素级截帧 DEFER |
| BUG-06 | SPAWN 特效恒不绘制 | **Major** | 已落盘·**逻辑层已验** | `game/gameLoop.ts :: GameLoop.spawn()` | `RG-06` | ⑪-06 + **`⑩-1/2/3` 实跑 PASS** |
| BUG-07 | 静止降帧误伤战斗 | **Critical** | 已落盘·待验证（静态探针） | `game/gameLoop.ts :: resolveProfile()/applyProfile()/decideLoop()` | `RG-07` | ⑪-07；真实帧率 / 功耗 L4 DEFER |
| BUG-08 | 静态层每帧分配 ImageBitmap | **Critical** | 已落盘·待验证（静态探针） | `game/render.ts :: Renderer.blitStatic()/rebuildStatic()/onResize()` | `RG-08` | ⑪-08；内存曲线 Profiler DEFER |
| BUG-09 | 按钮数组每帧分配 | **Major** | 已落盘·待验证（静态探针） | `game/geometry.ts :: nurseryButtons()`；`game/game.ts :: makeSnapshot()`；`game/overlay.ts :: overlayButtons()` | `RG-09` | ⑪-09；GC 抖动 Profiler DEFER |
| BUG-10 | 浮层抬手命中误触发 | **Critical** | 已落盘·待验证（静态探针） | `game/input.ts :: InputRouter.onUp()`；`game/overlay.ts :: hitOverlay()` | `RG-10` | ⑪-10 + `⑨-5/⑨-6`；真机滑动 DEFER |
| **BUG-11** | **块注释含 `D*/E*` 提前闭合，ArkTS 编译期整体失败** | **Blocker（编译级，本轮最高）** | **已落盘·静态探针已验** | `game/shapes.ts` / `game/units.ts` **文件头块注释**（非函数体） | **`RG-11`** | ⑪-15 静态探针 + headless 成功加载 `units.ts` 的间接证据；**HAP 编译 DEFER** |

**严重度分布**：Blocker 2（BUG-01 / BUG-11）/ Critical 4 / Major 5 / Minor 0
（观察项 QA-OBS-01 另计 Minor）。
**特别说明**：BUG-11 是**唯一非派单发现**项，且严重度最高——它不产生「运行起来表现不对」的现象，
而是让整个 HAP **根本编译不出来**；headless 逻辑回归对它有部分间接覆盖（`units.ts` 是被加载模块，
若注释仍提前闭合，Node 的 TS 解析同样会抛语法错），但 `shapes.ts` 未加载，
且**只有 DevEco 全量编译才能给出权威结论**。
**定级理由**：BUG-01 使「无法完成一局」→ Blocker；BUG-02/07/08/10 分别命中 R2 小屏触控、
R3 功耗/流畅、`05` §8「静态层缓存重复创建」Critical 条目与 R2 误触 → Critical；
其余为次要功能 / 视觉 / 分配抖动，不影响一局闭环 → Major。

---

## 2. 逐条 Bug 报告

### BUG-01 · 触控 UP 事件全链路失效

| 字段 | 值 |
| --- | --- |
| 严重度 | **Blocker** |
| 状态 | 已落盘·待验证（平台层真机 DEFER） |
| 关联硬需求 | R2 小屏触控可用性；核心链路「两次点按完成部署」 |
| 发现方式 | 源码静态审查（QA 本轮） |
| 根因定位 | `app/entry/src/main/ets/pages/Index.ets :: Index.toPointer()`；放大链路 `game/input.ts :: InputRouter.onUp()` |
| 回归用例 | **`RG-01`**；既有 `SM-E2E-02/04/07`、`LC-07`（≤100 ms 反馈）、`LC-11`（150 ms 输入锁）、`ux/01 §6` |

**复现前置**：HarmonyOS 6 手表（或 DevEco 模拟器），ArkUI `Canvas.onTouch` 已挂载；
任一顶层状态（MAIN_MENU / RUNNING / PAUSED）；单指点按。

**复现步骤**：
① 冷启动至主菜单；② 手指按下圆心「开始」按钮并**抬起**；③ 观察是否进入 RUNNING；
④ 进入 RUNNING 后对育苗环按钮与战场格做「两次点按」部署；⑤ 观察 `pendingCommands` 与画面反馈。

**预期结果**：DOWN→UP 产生 `START_GAME` / `SELECT_GUARD` / `PLACE_AT` 命令，≤100 ms 可见反馈，
全程无拖拽 / 无多指依赖，可完成一局。

**实际结果（修复前）**：ArkUI 在 `TouchType.Up / Cancel` 时把抬起指放在 `event.changedTouches`、
`event.touches` 通常为空；旧 `toPointer()` 所有相位都读 `touches[0]` →
`x/y=(0,0)`、`fingerId=0`、`fingerCount=0`。`InputRouter.onUp()` 在原点做命中（浮层
`hitOverlay` 必然落空）、`dx/dy` 相对按下点超出 `TAP_SLOP_VP=18` → `moved=true` →
**全部点按被忽略，核心链路完全不可用**。

**根因分析**：平台事件到 `PointerSample` 的转换层没有区分「按下相位」与「抬起相位」的触点来源；
`InputRouter` 单指优先语义本身正确，但收到的是退化的样本，无法补救。

**修复验收点**：
1. UP / CANCEL 优先取 `event.changedTouches[0]`，回退 `event.touches[0]`；
2. 两者皆空时用按下缓存的 `lastDownX/Y` 与 `activeFingerId` 兜底，保证 `onUp` 不在 (0,0) 命中；
3. 被跟踪指的 `fingerCount` 至少记 1，保留单指优先；
4. `event.timestamp` 不可用时回退 `Date.now()`（不影响虚拟时钟单测）；
5. **真机**逐类验证抬手：开始 / 选中 / 落子 / 收取凝晶 / 长按暂停 / 浮层按钮 / 二次确认。

**本轮验证**：⑪-01 静态探针 PASS（源码已含 `changedTouches`）；headless `⑨-5 / ⑨-6` 证明
**当 `PointerSample` 数据合法时** InputRouter 的 UP 派发链路正确（EDGE 无命令、CELL 派发
`PLACE_AT`）。平台事件转换本身**无法在无 SDK 环境求值**，列 DEFER。

---

### BUG-02 · 小屏热区实际可点区不足

| 字段 | 值 |
| --- | --- |
| 严重度 | **Critical**（R2 硬需求，`05` §8「触控目标低于 44 vp 且无降级方案」） |
| 状态 | 已落盘·待验证（真机 44 vp DEFER） |
| 关联硬需求 | R2 `d_min ≥ 44 vp` / 热区不重叠 / 两次点按 |
| 根因定位 | `game/geometry.ts :: Geometry.nurseryButtons() / hitTest() / unpolar()`；`game/overlay.ts :: makeButton() / hitOverlay()` |
| 回归用例 | **`RG-02`**；既有 `SM-TT1–TT6`、`SM-HT1–HT3`、`SM-R2`（396 最小屏）、`SM-R5`、`SM-K5`、`D-03` |

**复现前置**：396×396 最小屏（或 `d_vp<44` 触发 `evaluateTouchTargets()` 降级的分辨率）；
育苗环 `n=2/3/4`；PAUSED / MAIN_MENU 浮层可见。

**复现步骤**：
① 在 396 屏检查 `TouchReport.ok` 与 `degradeStep`；② 点按育苗环两按钮之间的角隙（带内但圆外）；
③ 点按浮层弧按钮绘制半径 `ρ=0.115R` 之外一点；④ 在 `configureSize()` 之前注入一次触摸观察 `hitTest` 返回值。

**预期结果**：带内任意点按均映射到最近按钮（不空转）；浮层按钮命中区 ≥ 绘制区且 ≥44 vp；
热区不越过 `Rs`；几何未就绪时 `hitTest` 返回 `NONE` 而非 `NaN/Infinity`。

**实际结果（修复前）**：`BtnDef.hotRadius` 被赋值为 `drawRadius = 0.10R`（未放大）；
`hitTest()` 圆形热区全部未命中即返回 `BLANK`，带内角隙空转；`hitOverlay()` 用绘制半径 `rho`
且多按钮取第一个命中而非最近圆心；`R/Rs=0` 时 `unpolar()` 除零得 `NaN/Infinity`，可能污染绘制。

**根因分析**：绘制半径与命中半径耦合（虽 `BtnDef` 已预留 `hotRadius` 字段但未使用），
且降级流程只产出「上报文本」未反馈到实际命中判定；浮层同理（`OverlayButton` 原无 `hotRho`）。

**修复验收点**：
1. `drawRadius` 恒 `0.10R`（**不静默缩小、不改 12 格结构**），`hotRadius = max(drawRadius, 0.135R)`；
2. 育苗环带内圆形热区未命中时按 `unpolar` 的 θ 做「角距最近按钮」兜底；
3. 浮层 `hotRho = max(rho·1.35, 0.14R)`、主菜单 START `0.26R`；`hitOverlay()` 用 `hotRho` 且最近圆心裁决；
4. `hitTest()` 在 `R<=0 || Rs<=0` 时早退；
5. 5 种分辨率（396/454/466/480/494）× 130% 文本档 × n=2/3/4 参数化回归；
6. 常规主流程**不得**出现动态半径 `b = min(0.12R, c−a, m−c)`（`SM-TT6`）。

**本轮验证**：⑪-02 静态探针 PASS；`⑨-2 / ⑨-3 / ⑨-4` 实跑验证 12 格映射、扇区边界与
`u>0.90` 抑触。**44 vp 实测 / density 真值 / 表冠遮挡属 D-03，真机 DEFER**。

---

### BUG-03 · 部署成功后选中态残留

| 字段 | 值 |
| --- | --- |
| 严重度 | **Major**（视觉 / 交互态不一致，不影响一局闭环） |
| 状态 | 已落盘·**逻辑层已验** |
| 关联 | EC-01（被拒保持 SELECTING）/ U-E06 / `ux/01 §6.1` 两次点按 |
| 根因定位 | `game/gameLoop.ts :: GameLoop.placeAt()` |
| 回归用例 | **`RG-03`**；既有 `LC-05`、`LC-11`、`LC-12`、`SM-E2E-04` |

**复现前置**：RUNNING、已选中 `G01`、L ≥ 25、目标格空闲且无冷却。

**复现步骤**：① 点育苗环选中 G01（辉光 + 合法空格微亮）；② 点合法空格落子；
③ 观察按钮辉光与空格微亮是否同步消隐；④ 冷却允许后立即再点另一合法空格。

**预期结果**：成功后 `selectedGid=''`、`subState=IDLE`，选中辉光消隐；再次点空格不产生静默连种；
**所有被拒分支保持 `SELECTING` 不清除**（EC-01）。

**实际结果（修复前）**：`placeAt()` 成功后只把 `subState` 置回 `IDLE`，未清 `selectedGid` →
`render.drawNursery()` 仍画选中辉光，而 `drawCells()` 已不再高亮合法空格，状态四重编码自相矛盾；
冷却允许时再次点空格会「静默连种」，绕过第二次「选中」点按。

**修复验收点**：成功分支末尾 `s.selectedGid = ''`；五个被拒分支（无选中 / 光露不足 / 占用 /
冷却 / 未解锁）**提前 return 且保持 `SELECTING`**；`subState` 的 `PLACING ≤1 tick` 语义不变。

**本轮验证**：⑪-03 静态探针 PASS；headless **`⑤-3`**（光露不足后 `sel=G01 sub=SELECTING`）与
**`⑤-6b`**（落子后 `sel=''`）实跑 PASS，正向与反向语义均覆盖。

---

### BUG-04 · 停驻时蚀体向外瞬移

| 字段 | 值 |
| --- | --- |
| 严重度 | **Major**（EC-13 不穿模 / 视觉位置正确性） |
| 状态 | 已落盘·**逻辑层已验** |
| 关联 | EC-13、`02-units.md §5.1/5.2`、U-E09 |
| 根因定位 | `game/gameLoop.ts :: GameLoop.step6Advance()`（配合 `findPinCell()`） |
| 回归用例 | **`RG-04`**；既有 `LC-20`、`LC-34`、`SM-SP1`、`SM-RC1` |

**复现前置**：同弧道 OUTER 格有守卫（`uCenter=0.765`, `uStop=0.86`）；蚀体已推进到格外沿以内
（如守卫刚被补种、多体同时抵达）；注入一帧 `tick(Δt)`。

**复现步骤**：① 构造 `e.u = 0.80`（`< uStop` 且落在 `[uCenter−0.095, uStop]` 内）、`phase=ADVANCING`；
② 注入一帧；③ 记录 `e.u` 前后与 `phase` / `pinnedCell`。

**预期结果**：停驻只允许**向内**贴到 `uStop`，即 `e.u' = min(e.u, uStop)`；`u` 不得增大；
`phase=ERODING`、`pinnedCell` 指向该格，守卫按 `erodeDps` 承伤。

**实际结果（修复前）**：`step6Advance()` 无条件 `e.u = cdef.uCenter + U_STOP_OFFSET`（=0.86），
把 `u=0.80` 的蚀体**向外瞬移** 0.06R，出现回跳 / 穿模风险，违反 EC-13。

**修复验收点**：`e.u = Math.min(e.u, uStop)`；`findPinCell()` 的先 OUTER 后 INNER 顺序、
守卫蚀穿后同弧道停驻者同时恢复 `ADVANCING` 的语义不变；波次 / 胜负逻辑不受影响。

**本轮验证**：⑪-04 静态探针 PASS；headless **`⑥-7` 运行时断言 PASS**
（`u: 0.80 → 0.8`、`phase=ERODING`、`pinnedCell=0`；若为旧实现将变为 0.86 → FAIL）。
这是本轮唯一为渲染/几何类缺陷补的纯逻辑运行时回归。

---

### BUG-05 · 静态层同心圆连接线

| 字段 | 值 |
| --- | --- |
| 严重度 | **Major**（跨分区结构线 / draw·path 预算，非信息损失） |
| 状态 | 已落盘·待验证（像素级截帧 DEFER） |
| 关联 | `art/03 §4` 规则 1 / 规则 9、`SM-01`、`SM-04`、`PP-03/04` |
| 根因定位 | `game/render.ts :: Renderer.drawStaticWorld()` |
| 回归用例 | **`RG-05`**；既有 `SM-01`、`SM-04`、`PP-03`、`PP-04`、`PP-08/09` |

**复现前置**：Canvas 静态层构建（`staticKey` 变化触发 `rebuildStatic()`）；任一分辨率。

**复现步骤**：① 冷启动 / 切换档位触发静态层重绘；② 截帧观察核心区到战场外沿的结构线。

**预期结果**：4 条同心圆（0.28R / 0.48R / 0.67R / 0.86R）彼此独立、无径向连线；
不侵入呼吸带与相邻分区；`drawCount / pathPoints` 不额外增加。

**实际结果（修复前）**：4 次 `d.arc(cx,cy,r,0,2π)` 共用一次 `d.beginPath()` 且未
`moveTo`；Canvas 路径规范会在相邻 `arc` 端点间隐式补 `lineTo`，静态层出现 4 条径向连接线，
跨三区、破坏结构线语义并浪费路径点预算。

**修复验收点**：每个同心圆各自 `beginPath() → arc() → stroke()`；
12 格扇环轮廓 / 6 条弧道分隔仍按极坐标绘制；`drawStaticWorld()` 内 `beginPath` 次数 ≥4；
静态层缓存键变化时才重建（与 BUG-08 联动）。

**本轮验证**：⑪-05 静态探针 PASS（源码含「四个同心圆必须各自 beginPath」）。
**像素级截帧与 draw 预算需 DevEco / 真机，DEFER**。

---

### BUG-06 · SPAWN 特效恒不绘制

| 字段 | 值 |
| --- | --- |
| 严重度 | **Major**（`art/04 §4.2` 事件⑧ 视觉冗余缺失，非唯一通道，不影响通关） |
| 状态 | 已落盘·**逻辑层已验** |
| 关联 | `art/04 §4.2` 19 事件 / `ux/01 §9.3(c)` 9 类视觉+触觉冗余 / `AV-SFX-01` |
| 根因定位 | `game/gameLoop.ts :: GameLoop.spawn()` |
| 回归用例 | **`RG-06`**；既有 `SM-SP1`、`SM-SP2`、`SM-07`、`AV-SFX-01` |

**复现前置**：任一波首个 spawn 事件触发（如波 1 t=0, A2, E01）。

**复现步骤**：① 开局推进一帧使 spawn 触发；② 检查 `SessionState.fx` 中是否出现 `FxKind.SPAWN`；
③ 观察外缘涟漪脉冲。

**预期结果**：生成 1 个 `FxKind.SPAWN` 外缘脉冲，中心满足 `r + ρ(0) ≤ Rs`（零裁切）。

**实际结果（修复前）**：旧判据
`radiusOf(polar(U_SPAWN, axis)) <= maxSpawnRadius()`，其中
`radiusOf = 0.86R = Rs = 200.38`（@466）、`maxSpawnRadius() = 0.90·Rs = 180.342`；
`0.86R > 0.90Rs` **恒成立** → 条件恒 false → `SPAWN` 特效永不入队。
（根因是「生成点约束 `r ≤ 0.90Rs`」被误用于本应「`r ≤ Rs`」的涟漪中心。）

**修复验收点**：改用「涟漪中心落在安全圆内」`withinSafeCircle(p, 0)`，
并保留确定性第二判据 `U_SPAWN·R ≤ Rs` 规避 `sqrt` 1 ULP 漏画；`ρ=0` 细线涟漪，不改 `u/v/T_cross`；
`FxKind.SPAWN` 与 `SfxEvent.SPAWN` 同时触发。

**本轮验证**：⑪-06 静态探针 PASS；headless **`⑩-1`**（首波产生 1 个 SPAWN fx）、
**`⑩-2`**（`r ≤ Rs + 1e-9`）、**`⑩-3`**（旧判据 `200.38 > 180.342` 恒 false 的诊断）实跑 PASS。
**视觉效果本身仍需真机截帧**。

---

### BUG-07 · 静止降帧误伤战斗

| 字段 | 值 |
| --- | --- |
| 严重度 | **Critical**（R3 流畅/功耗硬需求；`05` §8 功耗类定级） |
| 状态 | 已落盘·待验证（真实帧率 / 功耗 L4 DEFER） |
| 关联 | `art/04 §5.1/5.3`、`PP-01/02/03`、`PP-DG*`、`TS-05` |
| 根因定位 | `game/gameLoop.ts :: GameLoop.resolveProfile() / applyProfile() / decideLoop()` |
| 回归用例 | **`RG-07`**；既有 `PP-01`、`PP-02`、`PP-03`、`PP-DG3`、`TS-05` |

**复现前置**：RUNNING / WAVE_ACTIVE；玩家静置观看（无触摸）≥5 s；电量 >30、未开系统省电。

**复现步骤**：① 开局后不触摸，静置 5 s；② 记录 `resolveProfile()` 与 `FrameScheduler.fps`；
③ 观察波 3 疾洇（E03, v=0.100 R/s）并发推进与细弧指示的粒度；④ 制造一次「波次进行中但场上暂时无实体」的窗口。

**预期结果**：战斗活跃时保持 30 fps；仅「真正静止且无威胁」才降档；
电量 ≤30 / 系统省电仍**强制**降档；无威胁的波次窗口可用安静帧（≤30 fps），一旦出现实体下一 tick 恢复 30 fps。

**实际结果（修复前）**：`idleSeconds >= 5` 无条件返回 `POWER_SAVE`（20 fps），
玩家「观看战斗」也会被当作静止而整局降帧；`decideLoop()` 的静止判据未纳入 F-A 结晶，
有结晶时停循环会使 `ttl` 不再递减（结晶永久驻留）。

**修复验收点**：
1. 新增 `hasActiveThreat()`（eroders/fx/**dews** 任一非空）作为 idle 降档门控；
2. 电量 ≤30 / 系统省电**不受门控影响**，仍强制 `POWER_SAVE`；
3. `NORMAL && waveActive && !hasActiveThreat()` 用 `QUIET_FPS=15` 安静帧，出现实体下一 tick 回 30 fps；
4. `decideLoop()` 的 `staticNow` 纳入 `dews`，保证结晶 ttl 持续递减；
5. 波间 3 s 仍走 `STATIC_REFRESH_MS=500` 静态刷新，不误停循环。

**本轮验证**：⑪-07 静态探针 PASS；`⑦` 组实跑验证 PAUSED / 后台冻结不产收益（与降档语义相关但不等价）。
**真实 fps / draw / 电流 / 温升需 DevEco Profiler + 功耗计，L4 DEFER**。

---

### BUG-08 · 静态层每帧分配 ImageBitmap

| 字段 | 值 |
| --- | --- |
| 严重度 | **Critical**（`05` §8「3 局内堆内存单调增长不回落、静态层缓存重复创建」） |
| 状态 | 已落盘·待验证（Profiler DEFER） |
| 关联 | `PP-MEM1`、`D-10`、`PP-01`、`art/04 §5.2` 最大省电点 |
| 根因定位 | `game/render.ts :: Renderer.blitStatic() / rebuildStatic() / onResize()` |
| 回归用例 | **`RG-08`**；既有 `PP-MEM1`、`PP-01`、`D-10` |

**复现前置**：Canvas `onReady` 后静态层可用；连续运行 3 局；DevEco Profiler 打开堆分配采样。

**复现步骤**：① 每帧统计 `transferToImageBitmap()` 调用次数；② 连续 3 局观察堆内存曲线；
③ `onAreaChange` 改尺寸后观察是否贴旧尺寸画面。

**预期结果**：静态层位图**一次性**生成并复用，每帧 blit 不再新建 `ImageBitmap`；
3 局内堆内存回落、无单调增长；尺寸变化释放旧位图并强制重建。

**实际结果（修复前）**：`blitStatic()` 每帧调用 `offCanvas.transferToImageBitmap()` 两次尝试
（transferFromImageBitmap / drawImage 两级降级各一次），**每帧新建 `ImageBitmap`**，
静态层缓存形同虚设，产生持续 GC 抖动与内存增长风险。

**修复验收点**：`rebuildStatic()` 末尾一次性 `transferToImageBitmap()` 存 `staticBitmap`；
`drawFrame()` 的 blit 复用该位图；`onResize()` 释放旧引用并置 `staticVersion=-1` 强制重建；
缓存键精简为「几何 W/H/ks + profile 决定的 bgColor」，不随每帧状态抖动；
三级降级（transferFromImageBitmap → drawImage → 直接重绘）保持 try/catch 不白屏。

**本轮验证**：⑪-08 静态探针 PASS（源码含 `staticBitmap` 缓存）。
**连续 3 局内存曲线必须 Profiler 实测，DEFER**。

---

### BUG-09 · 按钮数组每帧分配

| 字段 | 值 |
| --- | --- |
| 严重度 | **Major**（每帧 GC 抖动，不影响一局闭环） |
| 状态 | 已落盘·待验证（Profiler DEFER） |
| 关联 | `PP-MEM1`、`PP-03`、`U-E08`、`D-10` |
| 根因定位 | `game/geometry.ts :: Geometry.nurseryButtons()`；`game/game.ts :: GameController.makeSnapshot()`；`game/overlay.ts :: overlayButtons()` |
| 回归用例 | **`RG-09`**；既有 `PP-MEM1`、`PP-03`、`SM-HT1` |

**复现前置**：RUNNING  steady state；`makeSnapshot()` 每帧调用。

**复现步骤**：① 统计每帧 `nurseryButtons()` / `overlayButtons()` 返回数组的对象身份；
② 观察 30 fps 下的短生命周期对象分配量。

**预期结果**：同一 `(W,H,ks,n,gids 签名)` 或 `(W,H,ks,topState,confirmPending)` 组合下
返回**同一只读数组**；几何 / 状态变化时才重建；不改按钮位置与命中语义（U-E08）。

**实际结果（修复前）**：`makeSnapshot()` 每帧新建 `BtnDef[]`；`render.drawOverlay()` 与
`InputRouter.getOverlayButtons()` 每帧各再建一次 `OverlayButton[]`，即每帧 ≥2 次数组分配。

**修复验收点**：`geometry.ts` 与 `overlay.ts` 均用显式 key 缓存并复用只读数组；
`configureSize()` / `setKs()` / 解锁数变化 / 顶层状态变化能正确失效缓存；
`BtnDef.hotRadius` / `OverlayButton.hotRho` 随缓存重建一并更新（与 BUG-02 联动）。

**本轮验证**：⑪-09 静态探针 PASS（源码含 `btnCache`）；headless `⑨-2` 等验证按钮几何未因缓存失真。
**GC 抖动 / 分配速率需 Profiler，DEFER**。

---

### BUG-10 · 浮层抬手命中误触发

| 字段 | 值 |
| --- | --- |
| 严重度 | **Critical**（R2 误触；可误触 RESTART / TO_MENU 丢失整局进度） |
| 状态 | 已落盘·待验证（真机滑动 DEFER） |
| 关联 | `ux/01 §5.3 / §6.4`、`UX-E04`、`SM-E2E-07`、`LC-14` |
| 根因定位 | `game/input.ts :: InputRouter.onUp()`；`game/overlay.ts :: hitOverlay()` |
| 回归用例 | **`RG-10`**；既有 `SM-E2E-07`、`LC-14`、`AV-XA-*`、`ux/01 §6.4` |

**复现前置**：PAUSED 浮层（RESUME / RESTART / 主菜单）或二次确认浮层；单指。

**复现步骤**：① 手指按下「继续」按钮；② 抬手前微滑到相邻「重开」按钮圆心附近；
③ 抬手；④ 观察实际派发的命令与整局状态。

**预期结果**：只执行**按下时锁定的那个按钮**；抬手点若已离开其 `hotRho + TAP_SLOP_VP`
容差则**忽略**，不派发任何命令；二次确认默认焦点仍为「取消」。

**实际结果（修复前）**：`onDown()` 把命中 id 暂存在 `pressGid`，但 `onUp()` 用**抬起坐标**
重新 `hitOverlay(overlays, p.x, p.y)`；手指微滑即从「继续」跳到「重开」，可能触发
`RESTART` / `TO_MENU` 丢失进度。且旧 `hitOverlay()` 用绘制半径 `rho` 判定、
多按钮命中时取第一个而非最近圆心。

**修复验收点**：
1. `onUp()` 只认 `pressGid` 对应的按钮，并校验抬手点仍落在其 `hotRho + TAP_SLOP_VP` 内；
2. `hitOverlay()` 改用 `hotRho`（与 BUG-02 一致）且做最近圆心裁决；
3. 二次确认 `CONFIRM` 执行 `confirmPending` 指定的动作（不固定为重开），`CANCEL` 回暂停浮层；
4. 长按跨状态切换（UX-E04）仍取消语义，不触发任何命令。

**本轮验证**：⑪-10 静态探针 PASS；headless `⑨-5 / ⑨-6` 覆盖逻辑层 EDGE 抬手不派发、
CELL 抬手派发 `PLACE_AT`。**真实手指滑动轨迹 / 浮层视觉需真机，DEFER**。

---

### BUG-11 · 块注释含 `D*/E*` 提前闭合（**编译级阻断**，本轮严重度最高）

| 字段 | 值 |
| --- | --- |
| 严重度 | **Blocker**（`05` §8：核心链路不可完成 / 编译阻断，等价于整个交付不可执行） |
| 状态 | 已落盘·静态探针已验 / **HAP 编译 DEFER** |
| 关联 | ArkTS 编译期全局；`art/02 §9` 造型 ID 冻结项；`TS-01` 术语扫描 / `GATE-L0` |
| 发现方式 | **engineering-lead 自检**（本轮唯一非派单发现项） |
| 根因定位 | `app/entry/src/main/ets/game/shapes.ts` **文件头块注释**（现行第 8 行）；`app/entry/src/main/ets/game/units.ts` **文件头块注释**（现行第 9 行）——均在注释文本中，非函数体 |
| 回归用例 | **`RG-11`**；既有 `TS-01`、`GATE-L0` 静态自检、harness 模块加载门 |

**复现前置**：DevEco Studio 打开工程执行 ArkTS 编译；或任意严格 TS 解析器读取这两个文件。

**复现步骤**：① 在未修复版本上执行 HAP 编译；② 观察 `shapes.ts` / `units.ts` 的解析诊断；
③ 检查头注释中的 `造型 ID（D*/E*）` 字符串。

**预期结果**：头注释完整闭合于文件头末尾唯一的 `*/`；`D*` / `E*` 作为造型 ID 通配写法保留在注释内；
编译期零语法错误，HAP 可产出。

**实际结果（修复前）**：注释文本含子串 `D*/E*`，其中 `*/` 被词法分析器识别为**块注释结束符**，
注释被提前闭合；其后 `E*）与 draw* 例程名冻结不变…` 等中文 / 标识符文本被当作源码 token 解析 →
语法错误 / 注释未闭合 / 后续 `import`、`export` 声明被吞，模块整体无法编译，连带 HAP 构建失败。
**该缺陷不表现为运行时错误**，因此运行时断言（含本轮 headless 逻辑回归）无法直接发现，
是典型的「文档措辞 → 词法结构」跨层耦合。

**根因分析**：注释中书写通配写法 `D*/E*` 时未考虑 `*/` 与块注释终止符的字面冲突。
`units.ts` 是本 harness 的**被加载模块**——本轮 `units.ts` 加载 OK 本身就是「修复已生效」的间接证据
（Node `--experimental-transform-types` 同样会拒绝提前闭合的注释）；但 `shapes.ts` 按设计未加载，
**只有 DevEco 全量编译能给出权威结论**。

**修复验收点**：
1. 两处头注释统一改为 `D* / E*`（在 `*` 与 `/` 间插空格），不改写造型 ID 冻结语义；
2. 全局扫描 `game/*.ts` 与 `.ets`，断言块注释内部**零** `*/` 字面量残留（唯一例外是注释真正的结束符）；
3. `shapes.ts` / `units.ts` 可被严格 TS 解析器无错加载（`RG-11`）；
4. **DevEco 全量编译零错误**为最终权威判据（B-1 解除后执行）；
5. 交叉映射不变：`G03↔D4`、`G04↔D3`（`02-units.md §3.1` / `TS-08`）。

**本轮验证**：已核对当前磁盘修复存在（`shapes.ts:8` 与 `units.ts:9` 均为 `D* / E*`）；
`08` §2「模块加载状态：units OK」为间接证据；`⑪-15` 静态探针（预置、待源码冻结后实跑）
将断言两文件含 `D* / E*` 且**不含** `D*/E*`。**HAP 编译仍属 DEFER，不得据此宣称编译通过。**

---

## 3. 新增玩法验收点与增量回归项

### 3.1 F-A · 光露凝晶收取（源码常量：`DEW_INTERVAL_S=6.0` / `DEW_TTL_S=5.0` / `DEW_AMOUNT=5` / `MAX_DEW=6`）

| 编号 | 验收点 | 判定 | 本轮证据 |
| --- | --- | --- | --- |
| FA-01 | 4 个常量与派单一致，且**不改** `p_base=0.5` / `G01=2.0` 与 GDD 经济论证 | PASS | `⑧-0` |
| FA-02 | 每株存活 PROD 守卫每 6 s 在**自身环格中心原位**凝出 1 枚（不位移、不下落） | PASS | `⑧-1`（5 s=0 枚 / 6 s=1 枚，cx 与格中心一致） |
| FA-03 | 结晶存续 5 s，到期**直接移除无惩罚**：L 不减、HP 不减、灰闪不变、不自动收取 | PASS | `⑧-2`（ΔL 仅 +10 基础产光） |
| FA-04 | 点按带结晶的守卫所在环格 → `clampLight(L + 5)`，结晶移除，`FxKind.DEW` 短标 `+5`，`SfxEvent.COLLECT` | PASS | `⑧-3a` |
| FA-05 | 收取走**单一经济接口** `clampLight`，`298+5 → 300` 不溢出 | PASS | `⑧-3b` |
| FA-06 | 空格收取无副作用（不误加光露） | PASS | `⑧-3c` |
| FA-07 | 同屏上限 6，超限淘汰**最旧一枚**（FIFO） | PASS | `⑧-4`（连加 10 枚后首=4 尾=9） |
| FA-08 | `dews` 计入 `nAll()` ≤54，参与 spawn 限流 | **静态/未实跑** | 源码 `state.ts :: nAll()` 已含 `dews`；本轮未构造限流边界 |
| FA-09 | PAUSED / 后台 `Δt=0` 不产结晶、`ttl` 不递减、`dewTimer` 不走、不自动收取 | PASS | `⑧-5` + `⑦-3` |
| FA-10 | 恢复 RUNNING 后按虚拟 Δt 正常产出，无离线补产 | PASS | `⑧-6` |
| FA-11 | 结晶只出现在**已占用守卫环格**，短按优先 `COLLECT_DEW`、长按仍为撤销 / 说明卡 | **静态探针** | `⑪-12`（`InputCmdKind.COLLECT_DEW`）+ 源码 `input.ts :: onUp()`；真机 DEFER |
| FA-12 | 视觉：菱形 / 非黄色 / `C.dew`·`dewEdge` / 逐帧 `r+ρ ≤ Rs` / ttl 细弧 | **真机 DEFER** | `⑪-13`（`shapes.ts :: drawDew` 存在）；像素级未覆盖 |
| FA-13 | 回归 `TS-08` 克制复算、`LC-71` 四处联动回填（数值未改，仅确认无回归） | **未实跑** | 本轮未复算克制矩阵，登记为上线前必跑 |

### 3.2 F-B · 波次来袭预告（1.8 s 短横幅 + 前 3 s 弧道细弧）

| 编号 | 验收点 | 判定 | 本轮证据 |
| --- | --- | --- | --- |
| FB-01 | `enterWave(index)` 置 `waveIntroLeft=1.8 s`，文案 `第N波 · M体`（M = `waveBodyCount`） | **静态探针 / 字段探测** | `⑪-14`；`waveIntroLeft` 字段 DETECTED；**未做运行时值断言** |
| FB-02 | `waveIntroLanes` 标记该波 `t ≤ 3 s` 的 spawn 弧道（外沿细弧指示） | **静态探针** | 源码 `state.ts :: enterWave()`；未实跑 |
| FB-03 | 非模态：不阻塞点按、不改玩法 / tick / 命中判定；`advanceTimers` 递减至 0 自动消隐 | **静态探针** | 源码 `gameLoop.ts :: advanceTimers()`；未实跑 |
| FB-04 | 横幅 ≤1.8 s、零裁切、不侵入握持死角 `[75°,105°]∪[255°,285°]` 信息区 | **真机 DEFER** | 需截帧与 R-01 联合验证 |
| FB-05 | 与 R-01 缓解（圆心 HUD 活跃来袭弧道短弧）不冲突、不超发光 ≤8% | **真机 DEFER** | `PP-08/09` 联合 |

> **诚实声明**：F-B 本轮**只有特征探测 + 静态源码探针**，没有运行时断言。
> 建议下一轮在 harness 补 `FB-01/02/03` 三条虚拟 Δt 断言（`waveIntroLeft` 1.8→0、
> lanes 位图、点按穿透），并把 F-B 加入 Playtest 观察项。

### 3.3 EC-08 · 无离线收益增量回归项（F-A 引入后必须回归）

| 编号 | 回归项 | 判定 | 本轮证据 |
| --- | --- | --- | --- |
| EC08-R1 | `freeze()` 后注入 120 s Δt：`L / HP / sessionTime / waveTimeLeft / spawnCursor / eroders / fx / cooldowns` 全冻结 | PASS | `⑦-1` |
| EC08-R2 | `tick(0)` 不推进模拟但提交渲染快照（≤100 ms 反馈语义） | PASS | `⑦-2` |
| EC08-R3 | **新增**：不产离线凝晶、结晶 `ttl` 不递减、`dewTimer` 不走 | PASS | `⑦-3` / `⑧-5` |
| EC08-R4 | 回前台「继续」不自动恢复、不补算离线 Δt（`sessionTime` 仅 +1.0 s） | PASS | `⑦-4` |
| EC08-R5 | **新增**：不产离线光露（恢复后 1 s 仅 +2.5，无 120 s 补算） | PASS | `⑦-5` |
| EC08-R6 | 灭屏跨多 spawn 点不集中爆发 spawn（按剩余 Δt 逐帧补） | **真机 DEFER** | 既有 `LC-66` / `W-E06`；本脚本未构造 |

**关联既有用例**：`LC-14`（PAUSED 六项冻结）、`LC-15`（EC-08 自动暂停）、`LC-66`、
`SM-E2E-07`、`AV-XA-19`、`AC-04`、`W-E06`。

---

## 4. 本轮新增观察项

### QA-OBS-01 · `u=0.90` 精确边界的 1 ULP 浮点往返（**Minor**，不判门控 FAIL）

| 字段 | 值 |
| --- | --- |
| 发现方式 | headless `⑨` 组实跑诊断行（`08` §2） |
| 现象 | `geom.polar(0.90, 30°)` 经 `unpolar()`（`sqrt` 往返）得 `u=0.90000000000000024 > 0.90` → `hitTest` 判 `EDGE`；θ=150° 时恰好为 0.9 → `BLANK` |
| 影响 | 两者均「忽略、不计灰闪」，差别仅在 `BLANK` 会派发 `CANCEL_SELECT` 而 `EDGE` 不会；**不扣费、不部署、不影响一局闭环**；精确边界为测度零点 |
| 建议 | `hitTest()` 边缘抑触改用 `u > U_EDGE_IGNORE + ε`（如 1e-9）或先做 ULP 容差归一，使边界与 `LC-12` 的「u ≤ 0.90 参与判定」口径严格一致 |
| 定级 | Minor（观感 / 边界一致性，无功能影响）；经用户批准可延至 PH8 |
| 回归编号 | `RG-OBS-01`（待补：修复后加边界断言） |

---

## 5. 质量门判定：**CONCERNS**（建议性门控，advisory）

### 5.1 判定依据

| 门 | 本轮状态 | 说明 |
| --- | --- | --- |
| `GATE-L0` 静态自检 | ◐ 部分 | 编排表 / 常量 / 状态机的**源码级**部分由 `①–④` 实跑覆盖；文档一致性扫描（`TS-01`–`04`）未重跑 |
| `GATE-L1` 逻辑单测 | ✅ **纯逻辑子集 ADEQUATE** | headless 75 断言全 PASS；其余 LC 自动项仍 MISSING |
| `GATE-L2` 渲染与几何 | ◐ 断言级 | `⑨` 几何断言 PASS；像素级零裁切 / 同心圆 / SPAWN 视觉 / 热区 44 vp **DEFER** |
| `GATE-L3` 交互 / 烟雾 | ✗ | **需真机**；UP 事件、浮层抬手、两次点按、后台恢复均未实机验证 |
| `GATE-L4` 真机功耗 | ✗ | **需 DevEco Profiler + 功耗计**；静止降帧 / ImageBitmap 缓存 / 按钮数组 GC 只经静态探针 |
| `GATE-L5` 合规与可访问性 | ◐ | 文本项沿用 `06`；色觉 / 静音 / 法务未闭环 |
| `GATE-REL` 发布门 | advisory | 发布签字须用户人工审批 |

**不判 PASS**：L2/L3/L4/L5 未闭环，且 `06-traceability.md` 仍有 11 项 OPEN GAP、
R-01 握持遮挡真机 P0 必测、法务三项检索 / B7 签署未办。
**不判 FAIL**：本轮 10 条缺陷在源码中均已含修复标记，headless 逻辑层无 FAIL；
`QA-OBS-01` 为 Minor；未实测确认任何未修的 Blocker / Critical。
> ⚠️ **升级条件**：真机复核若发现 BUG-01（Blocker）或任一 Critical 修复未生效，
> 立即按 `05` §8 升级为 **FAIL** 并回退构建。

### 5.2 阻塞项清单（Blocking / 放行前必办）

| # | 阻塞项 | 性质 | 承接 |
| --- | --- | --- | --- |
| **B-1** | **HAP 编译与真机验证缺失**：本环境无 DevEco SDK、无 HarmonyOS 6 手表、无 HAP 打包/签名/安装能力；ArkTS 编译期类型检查、`@kit` API 可用性、Canvas 平台行为**全部未验证** | **CONCERNS（单列，不得声称通过）** | team-lead + 用户（设备） |
| B-2 | BUG-01（Blocker）与 BUG-02/07/08/10（Critical）的**真机行为**未复核；目前只有静态探针或逻辑层断言 | 阻断发布建议 | quality-lead（真机）+ engineering-lead |
| B-3 | BUG-05/08/09 的像素级截帧与连续 3 局内存曲线（`PP-MEM1` / `D-10`）未产出 | 阻断 L4 建议 | quality-lead + Profiler |
| B-4 | F-A 视觉（菱形零裁切 / ttl 弧）、F-B 横幅与细弧、以及 F-B **运行时断言缺失** | 阻断 Playtest 签收 | quality-lead + art-director |
| B-5 | R-01 握持遮挡 `SM-K6/K7` 真机 P0 必测；11 项 OPEN GAP（含 `GAP-14` 法务三项检索、B7 签署） | 沿用 `06` §6 | team-lead → 用户 / 法务 |
| B-6 | Playtest ≥10 局与 `M-01` / `E-01–E-05` 数值回填（`TS-12` / `LC-71/72`） | 阻断数值发布 | quality-lead → design-strategist |
| B-7 | 本 harness **未加载** `render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets`（平台类型 / 装饰器 / `@kit`）→ 这些文件的类型正确性与编译结果未知 | CONCERNS | B-1 一并解决 |
| B-8 | 发布签字、上架、数值回填发布等高影响动作 **须用户人工审批** | 流程硬约束 | 用户 |
| **B-9** | **BUG-11 编译级阻断虽已修复，但 DevEco 全量编译从未执行** → 「ArkTS 零编译错误」无权威证据；`shapes.ts` 未被 headless 加载，`⑪-15` 只是文本探针 | 并入 B-1，编译门未过 | engineering-lead → DevEco 编译会话 |

> **放行声明**：本判定为建议性门控。quality-lead 不代签、不改写 `app/` / `design/` / `docs/` /
> `production/` 任何文件、不执行 git commit。用户始终掌舵。

### 5.3 烟雾门控判定（SM 系列 / `03-smoke-checklist.md`）

| 项 | 结论 |
| --- | --- |
| **烟雾门控 verdict** | **未达 QA（BLOCKED · 不可执行）** —— 不是 PASS，也不是「已跑过 FAIL」 |
| 理由 | `03-smoke-checklist.md` 的 SM 系列（**47 项 P0**）中，`SM-E2E-01…12`、`SM-K4/K6`、`SM-TT4`、像素级 `SM-01/04/07/08` 均标注「自动化：否 / 部分」且需真机、DevEco 模拟器、白底全圆测试图或功耗计；本环境**无 SDK / 无 HAP / 无真机**，无法执行任何一项真机烟雾步骤 |
| 本轮可执行的替代 | headless 逻辑回归覆盖 `SM` 中可静态/逻辑复算的部分：`④`（47 体 / 波时长 / 解锁节奏，对应 `SM-E2E-05/09/10` 的数据前提）、`⑥`（波次结束 / W5 WIN / 波间 3 s，对应 `SM-E2E-06/10`）、`⑦`（暂停/后台冻结，对应 `SM-E2E-07`）、`⑨`（12 格 / 扇区 / 边缘抑触，对应 `SM-HT1/HT2`、`SM-01` 几何前提）、`⑤`（150 ms 输入锁 / 撤销，对应 `SM-E2E-04/08`）——**共 75 条 PASS** |
| 未覆盖 | 冷启动权限 `SM-E2E-01`、44 vp 实测 `SM-TT4`、握持死角 `SM-K4/K6`、零裁切截帧 `SM-01/04/07`、`PP` 全部功耗项、`AV` 人因项 |
| 与 `01` §6 一致性 | `01-test-strategy.md` §6 规定「烟雾：每次构建必跑，FAIL 即『未达 QA』，回退构建」；本轮**无构建物（HAP）可跑**，故如实登记为「未达 QA / 阻塞」，不签发 PASS、不冒充执行证据 |
| 解除条件 | B-1 解决后，按 `07` §7 的 P0 清单执行完整 SM 烟雾门，产出单次 PASS/FAIL 报告 + 阻塞项 ID，再由用户决定是否放行 |

> 烟雾门控是**建议性门控**，最终放行由用户决定；本轮 CONCERNS 判定已包含该阻塞。

---

## 6. 回归用例编号索引（本轮新增，登记于本文件）

> 既有编号（`TS-/LC-/SM-/AV-/CP-/PP-`）沿用 `01`–`06`，本文件不修改那些文档；
> 下表 `RG-*` 为**本轮新增的修复回归条目编号**，由 `08` 的 headless 断言或真机清单承接。

| 编号 | 对应缺陷 | 最小回归动作 | 自动化 | 本轮执行 |
| --- | --- | --- | --- | --- |
| `RG-01` | BUG-01 | 六类抬手（开始/选中/落子/收取/长按暂停/浮层）产生正确命令 | 否（真机） | 静态探针 + 逻辑层 `⑨-5/6` |
| `RG-02` | BUG-02 | 5 分辨率 × n=2/3/4 带内任点有效、`d_vp≥44`、热区不越 Rs | 部分 | 静态探针 + `⑨-2/3/4` |
| `RG-03` | BUG-03 | 成功清 `selectedGid`；被拒保持 `SELECTING` | 是 | `⑤-3` / `⑤-6b` PASS |
| `RG-04` | BUG-04 | `e.u' = min(e.u, uStop)`，不向外瞬移 | 是 | `⑥-7` PASS |
| `RG-05` | BUG-05 | 4 同心圆各自 `beginPath`，截帧无径向连线 | 部分（截帧） | 静态探针 |
| `RG-06` | BUG-06 | 首波 spawn 产生 `FxKind.SPAWN` 且 `r+ρ≤Rs` | 是 | `⑩-1/2/3` PASS |
| `RG-07` | BUG-07 | 战斗活跃不降档；静止/安静帧/波间策略正确 | 部分（Profiler） | 静态探针 + `⑦` 冻结语义 |
| `RG-08` | BUG-08 | 位图一次性缓存；3 局内存回落；尺寸变化重建 | 否（Profiler） | 静态探针 |
| `RG-09` | BUG-09 | 同 key 复用按钮数组；配置变化正确失效 | 部分（Profiler） | 静态探针 |
| `RG-10` | BUG-10 | 抬手只认按下锁定按钮，滑动不误触发相邻按钮 | 否（真机） | 静态探针 + `⑨-5/6` |
| **`RG-11`** | **BUG-11** | 两文件头注释无 `D*/E*` 提前闭合、含 `D* / E*`；严格 TS 解析无错；**DevEco 全量编译零错误** | 是（文本）+ 否（编译） | `⑪-15` 预置（待实跑）；`units.ts` 已加载 OK 为间接证据 |
| `RG-FA-01` | F-A | `⑧-0…⑧-6` 九条凝晶断言 | 是 | 全 PASS |
| `RG-FA-02` | F-A | FA-11/12/13 视觉与克制复算 | 部分 | DEFER |
| `RG-FB-01` | F-B | FB-01…FB-03 运行时断言（**待补**） | 是（待实现） | **未实跑** |
| `RG-EC08-01` | EC-08 | `⑦-1…⑦-5` + `⑧-5` 无离线收益 | 是 | 全 PASS |
| `RG-OBS-01` | QA-OBS-01 | `u=0.90` 边界容差修复后加断言 | 是（待实现） | **未实跑** |
| `RG-12` | BUG-12 | 守卫消失后该格 `dews[]` 清零，空格点按零收益 | 是 | `⑮-0…⑮-5` PASS（v1.2 追加） |
| `RG-13` | BUG-13 | 四事件按触发点发出且限流；FIRE_AREA 不自动发 | 是 | `⑭-1…⑭-6` PASS（v1.2 追加） |
| `RG-OBS-01（复跑）` | QA-OBS-01 | `u=0.90` 不判 EDGE；0.901/0.95 仍判 EDGE | 是 | `⑯-1…⑯-3` PASS，**结案**（v1.2 追加） |

---

## 7. 建议的真机验证清单（Handoff · 按阻断优先级）

> 前提：**B-1** 先解决 —— 需 DevEco Studio 打开工程、编译 HAP、安装到 HarmonyOS 6 手表。
> 下列 P0 项任一 FAIL 即按 `05` §8 升级为 **FAIL**；全部 P0 PASS 后才建议把质量门从
> CONCERNS 上调。设备需记录：型号 / `W×H` / `density` / `k_s` / 档位 / 电量。

**P0 · 编译与核心链路**
1. DevEco 全量编译（ArkTS 类型检查零错误）、HAP 签名安装、冷启动不白屏；
   验证 `@kit.SensorServiceKit` / `@kit.BasicServicesKit` / `@kit.ArkUI` API 在目标 SDK 可用。
2. **BUG-01**：六类抬手（开始 / 选中 / 落子 / 收取凝晶 / 长按暂停 / 浮层按钮 / 二次确认）
   全部产生预期命令，≤100 ms 可见反馈；`SM-E2E-02/04`。
3. **BUG-02**：396 最小屏 44 vp 实测、带内角隙点按、浮层按钮边缘点按、`k_s` 越界上报。
4. **BUG-10**：PAUSED 浮层手指从「继续」滑到「重开」抬手 → **不**触发重开；二次确认默认「取消」。
5. **BUG-07**：静置 5 s 观看战斗不降 20 fps；波 3 并发推进粒度；波间 500 ms 刷新；
   有凝晶时帧循环不停（ttl 持续递减）。
6. **EC-08**：后台 / 灭屏 ≥120 s 后回前台「继续」→ 不扣焰、不跳波、不产离线光露 / 凝晶、
   不集中爆发 spawn（`LC-15` / `LC-66` / `SM-E2E-07`）。

**P0 · 胜负与经济**
7. 完整一局 5 波：47 体 / 24·26·28·30·42 s / 3 s 波间 / 第 5 波清空判 WIN；
   EC-12 同帧「清空 + HP≤0」判 WIN；超时收束标注（`LC-17/19` / `SM-E2E-10`）。
8. 150 ms 输入锁边界、3 s 撤销窗口与 `floor(0.7·cost)` 返还、`L` 钳到 300（`LC-11/13/46`）。

**P0 · 视觉与合规**
9. **BUG-05** 静态层无同心圆连接线；**BUG-06** 波次开始外缘 SPAWN 脉冲可见且零裁切；
   **F-A** 菱形结晶非黄色、原位、ttl 细弧、**F-B** 1.8 s 短横幅与前 3 s 弧道细弧。
10. `R-01`：`SM-K6/K7` 握持死角 `[75°,105°]∪[255°,285°]` 来袭可读性；
    `SM-01/04` 零裁切、发光 ≤8% / 深色 ≥88%。

**P1 · 功耗与稳定性**
11. **BUG-08 / BUG-09**：DevEco Profiler 连续 3 局堆内存回落、无每帧 `ImageBitmap` / 数组分配
    （`PP-MEM1`）；静止降档 / AOD 5 fps / 防烧屏 ±2 vp 微移。
12. draw ≤220 / 路径点 ≤1200 / 同屏动态 ≤20 / ≤30 fps 上限 / 电流温升（`PP-01`–`PP-14`）。
13. 色觉四重编码、静音 / 勿扰完整通关、130% 文本档零裁切（`AV-*` / `SM-T1–T3`）。

**P2 · Playtest 与发布**
14. ≥10 局 / ≥5 人结构化 Playtest，回填 `M-01` / `E-01–E-05` / `U-01/02`，
    过 `LC-71` 四处联动回填回归后才可改数值。
15. 上线前：商标第 9/41 类近似检索、应用商店名称/关键词查重、图标与 UI 整体观感比对、
    `art/05` B7 四行签署与法务正式意见（`CP-08/11` / `GAP-14`）。
16. **发布签字由用户人工审批**（quality-lead 不代签）。

---

## 8. PH6 收尾增补（v1.2 · 2026-11-29）

> **追加纪律**：本节为增量登记，§1–§7 的历史判定与原始证据**未改写**。
> 三项修复由 team-lead 下发规格、engineering-lead 并行落盘 `app/`；QA 只改 `tests/**`，
> 先按规格写死断言，再对磁盘上的实际源码重跑，修复未落盘即如实 FAIL。

### 8.1 新增 / 结案缺陷（严重度沿用 §0 口径）

| 编号 | 标题 | 严重度 | 状态 | 根因定位（文件 :: 函数） | 回归编号 | 本轮验证 |
| --- | --- | --- | --- | --- | --- | --- |
| **BUG-12** | 守卫消失后原位凝晶残留，空格点按凭空 `+5` | **Critical**（破坏「结晶只出现在已占用守卫格」经济契约） | 已落盘·**逻辑层已验** | `game/gameLoop.ts :: undoAt()` / `erodePinned()`（原先移除守卫未清该格凝晶） | `RG-12` | `⑮-0…⑮-5` 全 PASS |
| **BUG-13** | 4 个 `SfxEvent` 已定义但从未 `emit` | **Major**（C2 视觉+触觉冗余缺一路；视觉仍独立充分，不影响通关） | 已落盘·**逻辑层已验** | `game/gameLoop.ts :: step8Arbitrate()` / `advanceTimers()` / `fireAt()` / `step5Guards()` | `RG-13` | `⑭-1…⑭-6` 全 PASS（含 FIRE_AREA 不自动发） |
| **QA-OBS-01** | `u=0.90` 精确边界 1 ULP 往返误判 `EDGE` | **Minor · 已解决** | 已落盘·**逻辑层已验** | `game/geometry.ts :: hitTest()` → `u > U_EDGE_IGNORE + 1e-9` | `RG-OBS-01` | `⑯-1…⑯-3` 全 PASS；⑨-4 语义保持 |

**BUG-12 完整报告口径**

- **复现前置**：RUNNING，`G01` 部署在 cell 0；虚拟时钟推进 6 s，该格原位凝出 1 枚
  `DewInstance(cellIndex=0)`（`DEW_INTERVAL_S=6`）。
- **复现步骤**：① 在 3 s 撤销窗口内撤销该守卫（另备注入态：令 PINNED 蚀体在一帧内蚀穿守卫）；
  ② 检查 `state.dews` 是否仍有 `cellIndex=0` 的条目；③ 点按已空的 cell 0。
- **预期结果**：守卫消失的同一 tick 内该格凝晶清零；空格点按不产生任何收益 / 特效。
- **实际结果（修复前）**：凝晶残留在空 cell，点按派发 `COLLECT_DEW` 并经 `clampLight(L+5)`
  凭空入账；违背 F-A「结晶只在已占用守卫环格」与 `input.ts` 点按优先收取契约。
- **修复验收点**：新增 `SessionState.purgeDewAtCell(cellIndex)`（逆序 `splice`，纯实体清理，
  不动 `L` / `hpCore` / `cooldowns`）；`undoAt()` 与 `erodePinned()` 在守卫移除后各调用一次；
  清理必须按 `cellIndex` 精确作用，不得误删其他守卫的凝晶。

**BUG-13 完整报告口径**

- **复现前置**：`SfxEvent` 枚举 19 事件齐全；QA stub 的 `Haptics.emitted` 记录每次 `emit()` 的事件值。
- **复现步骤**：① 让 `hpCore` 首次跌到低阈值 `HP_CORE_LOW=1`；② 让 G01 冷却 `6→0`；
  ③ 用 G02 对同弧道蚀体实命中；④ 用 G04 对同弧道蚀体实减速；⑤ 统计事件日志。
- **预期结果**：CORE_LOW 每次低焰 episodes 仅 1 次且 `startRun` 可复位；CD_READY 仅在
  `>0→0` 跨零点发 1 次；FIRE_SINGLE 仅在 SHOT 实命中发；SLOW 仅在确有蚀体被减速发；
  FIRE_AREA 保持 P1 占位，**任何情况下不自动发**。
- **实际结果（修复前）**：四事件在 `haptics.ts` 中定义、在 `art/04 §4.2` 中有规格，
  但 `gameLoop.ts` 无调用点 → 事件日志恒为 0，视觉冗余虽在、反馈通道缺失。
- **修复验收点**：在 `step8Arbitrate()` / `advanceTimers()` / `fireAt()` / `step5Guards()`
  分别补 emit；以 `coreLowNotified` / `cooldownPrev` / `fireSingleThisFrame` / `slowThisFrame`
  做「每局一次 / 跨零边沿 / 每帧一次」限流；**balance 数值未改**。

### 8.2 新增断言组与实跑结果（源码见 `08` §7）

| 组 | 断言数 | PASS | FAIL | SKIP | 覆盖内容 |
| --- | --- | --- | --- | --- | --- |
| ⑭ | 6 | 6 | 0 | 0 | CORE_LOW 单次告急 + `startRun` 复位 / CD_READY 跨零 / FIRE_SINGLE 实命中 / SLOW 实减速 / FIRE_AREA 不自动发 |
| ⑮ | 6 | 6 | 0 | 0 | `purgeDewAtCell` 接口 + 侵蚀击杀 / 3 s 撤销 / 无时间推进撤销 / 按 cellIndex 精确清理 + 空格收取无副作用 |
| ⑯ | 3 | 3 | 0 | 0 | `polar(0.90,30°)` 往返 1 ULP `u=0.90000000000000024` 不判 EDGE；0.901/0.95 仍 EDGE；0.899/0.88 仍非 EDGE |
| **PH6 新增合计** | **15** | **15** | **0** | **0** | — |

新增回归编号索引（已追加到 §6 表尾，原行未改）：

| 编号 | 对应缺陷 | 最小回归动作 | 自动化 | 本轮执行 |
| --- | --- | --- | --- | --- |
| `RG-12` | BUG-12 | 守卫被侵蚀击杀 / 撤销消失后该格 `dews[]` 清零，空格点按零收益 | 是 | `⑮-0…⑮-5` PASS |
| `RG-13` | BUG-13 | 四事件按触发点发出且限流；FIRE_AREA 不自动发 | 是 | `⑭-1…⑭-6` PASS |
| `RG-OBS-01` | QA-OBS-01 | `u=0.90` 精确边界不判 EDGE，0.901/0.95 仍判 EDGE | 是 | `⑯-1…⑯-3` PASS（结案） |

### 8.3 质量门判定（v1.2）：维持 **CONCERNS**

- `GATE-L1` 纯逻辑子集由 80 条扩到 **95 条可运行断言，全 PASS / 0 FAIL / 0 SKIP**，证据评级 `ADEQUATE`。
- BUG-12 / BUG-13 由「待验证」升级为「**逻辑层已验**」；QA-OBS-01 **结案**；未发现新增功能回归。
- **不判 PASS**：阻塞项 **B-1 未解除** —— 本环境无 DevEco SDK、无 HAP 编译/签名/安装、无 HarmonyOS 6 手表；
  ArkTS 编译期类型检查、`@kit` API 可用性、Canvas 平台行为、44 vp 实测、真机烟雾与功耗仍全部 DEFER。
  本轮所有 PASS **仅代表 headless 逻辑层**，不构成编译通过或真机行为正确的证据。
- **不判 FAIL**：三组 15 条新断言在落盘源码上全 PASS；静态探针 15 PASS 仍为信息性、不计入 L1。
- 烟雾门控仍为 **未达 QA（BLOCKED · 不可执行）**；发布签字仍须用户人工审批，quality-lead 不代签。

---

### 变更记录

| 版本 | 时间 | 内容 | 作者 |
| --- | --- | --- | --- |
| v1.0 | 2026-11-09 | T-Q01 首版：10 条 Bug 标准报告 + F-A/F-B 验收点 + EC-08 增量回归 + QA-OBS-01 + CONCERNS 判定 + 真机清单 | 严守真（quality-lead） |
| **v1.2** | **2026-11-29** | **PH6 收尾增补（追加，不改写历史）：新增 BUG-12（凝晶残留）/ BUG-13（反馈事件缺失）、QA-OBS-01 结案；新增 ⑭/⑮/⑯ 共 15 条断言，全量 95+15 PASS、exit 0；维持 CONCERNS 与 B-1 诚实声明** | **严守真（quality-lead）** |

---

## 9. v1.3 追加（2026-11-29）· R-01 设置入口闭环

> 本节为 append-only 追加，§1–§8 历史判定与计数保持不变（v1.2 快照：110 PASS）。
> 用户明确授权「修复缺陷1」后，engineering-lead 实现 R-01 设置入口；QA 追加 ⑰ 组与 ⑪-16 探针。

| 项 | 值 |
| --- | --- |
| 缺陷编号 | **R-01**（原「设置 UI 入口缺失」Major，ART-01 / ART-06） |
| 状态 | **已闭环（逻辑层）**；真机按钮可读 / 44vp / 130% 裁切 / AOD 浮层仍 DEFER（B-1） |
| 修复落点 | `types.ts` `TopState.SETTINGS` + 7 命令；`state.ts` 4 条合法迁移 + `settingsReturnState` + `cycleTextScale/openSettings/closeSettings` + 2 快照字段；`gameLoop.ts` 6 dispatch + `setAodRequested` 镜像；`game.ts` `setHapticsEnabled` 镜像；`overlay.ts` 双入口 + 四开关 + 返回；`input.ts` 6 id 派发；`render.ts` SETTINGS 分支 |
| 回归编号 | **RG-17**（新增）；`⑰-1…⑰-8` + `⑪-16` |
| 本轮验证 | 8 条逻辑断言 + 1 条静态探针全 PASS；真实点按 / 像素 / AOD 真机行为 DEFER |
| 未扩展 | 高对比模式（无代码路径）、触觉强度三档（幅度 API 未核实，R-02）、设置跨进程持久化（本轮不臆造平台 API，偏好仅进程内保留） |

**v1.3 逻辑门**：`node --experimental-transform-types tests/harness/run-logic-tests.mjs`
→ 逻辑注入 103 PASS + 静态探针 16 PASS = **119 PASS / 0 FAIL / 0 SKIP**，exit 0。
质量门维持 **CONCERNS**（B-1 未解除）；烟雾门仍 BLOCKED；发布签字须用户人工审批。

| 变更记录 | 时间 | 内容 | 作者 |
| --- | --- | --- | --- |
| v1.3 | 2026-11-29 | append §9：R-01 设置入口闭环、RG-17、119 PASS；CONCERNS / B-1 保持 | team-lead（汇编） |
