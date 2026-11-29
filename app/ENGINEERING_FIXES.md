# 《夜圃》PH6-ENG 工程修复说明（程基岩）

范围：仅 `app/entry/src/main/ets/**`。未改 balance 数值、未改 tick 九步顺序、未改既有 BUG-01…BUG-11 修复、未提交 git。

基线：`node --experimental-transform-types tests/harness/run-logic-tests.mjs` → 逻辑 80 PASS / 静态 15 PASS（合计 95），exit 0。
修复后首轮重跑：逻辑 80 + 静态 15 = 95 PASS / 0 FAIL。
quality-lead 并行加入 ⑭–⑯ 组回归断言后：109 PASS / 0 FAIL（逻辑 94 + 静态 15），exit 0。
第二批（触觉 + 视觉审计）改动完成后最终重跑：**110 PASS / 0 FAIL / 0 SKIP**（逻辑 95 + 静态 15），exit 0。新增断言与全部静态探针均保持 PASS。

---

## 1. 变更清单

| # | 标记 | 位置（文件:行） | 改动与理由 | 验证方式 |
|---|------|----------------|-----------|---------|
| 1a | FIX-1a | `state.ts:31-32`、`:63-64`、`:129`；`gameLoop.ts:926-932` | 新增 `HP_CORE_LOW=1`（5 点芯焰中最后 1 点，仅提示阈值，非 balance）与状态标志 `coreLowNotified`（`reset()/startRun()` 清零）。`step8Arbitrate()` 在 WIN/LOSE 仲裁前，仅当 `hpCore>0 && hpCore<=HP_CORE_LOW` 且未提示过时 emit 一次 `CORE_LOW`。致命帧（hpCore=0）交给 `GAME_OVER`，不重复震动；PAUSED / dt=0 不进入本方法，无离线触发。视觉冗余沿用既有 HP 环灭段 + `FxKind.BREAK`。 | 临时注入探针：把 hpCore 置 1 后连跑 3 tick，`CORE_LOW` 恰好 1 次；`startRun()` 后可再次触发；hpCore=0 时 0 次且 `GAME_OVER` 1 次（V1–V3）。 |
| 1b | FIX-1b | `state.ts:82-83`、`:151-154`；`gameLoop.ts:970-978` | `advanceTimers()` 冷却循环取 `before = cooldowns[i]`（该 gid 递减前的上一值），`before>0 && after===0` 时 emit 一次 `CD_READY`；归零后 before 恒 0，不逐帧刷。新增 `cooldownPrev[]` 作为上一 tick 末值镜像（与 `cooldowns` 同序，`reset()` 清零），供 QA 复核；`setCooldown()` 同 tick 赋值也不影响边沿判定。 | 探针：`setCooldown('G01',0.15)` 后跑 3×0.1s，`CD_READY` 恰好 1 次，末值 `cd=0 / prev=0`（V4）。 |
| 1c | FIX-1c | `gameLoop.ts:132-134`、`:697-699`、`:771-776` | `fireAt()` 中 SHOT 守卫**真实命中**蚀体后才 emit `FIRE_SINGLE`；`fireSingleThisFrame` 每帧在 `step5Guards()` 开头复位，同帧多次命中最多 1 次。`durationOf(FIRE_SINGLE)=0` 保持不变（仅事件日志/视觉冗余，视觉由 `FxKind.HIT` 独立承载），未改 haptics 档位表。 | 探针：同弧道 3 体 + G02(atkRate=1) 跑 dt=2.0（2 次命中），`FIRE_SINGLE` 1 次、`HIT_ENEMY` 2 次；无蚀体时 0 次（V5/V7）。 |
| 1d | FIX-1d | `gameLoop.ts:697-699`、`:725-734` | SLOW pass 记录 `applied`（确有同弧道蚀体被减速），才 emit 一次 `SLOW`；`slowThisFrame` 每帧复位，多体/多株不刷屏。减速数值 `s_slow=0.4 / 3s` 与结算顺序（修正 pass 先于伤害 pass）完全不变。 | 探针：G04 + 同弧道 4 体跑 dt=2.0，`SLOW` 1 次（V6）。 |
| 1e | FIX-1e | `gameLoop.ts:692-693` | `FIRE_AREA` 明确登记为 P1 占位：MVP 只有 G01–G04、无范围守卫（G06 属 P1），**不强制 emit**；`SfxEvent` 保留事件 ID，P1 接入范围守卫时在本 pass 补发。 | 静态检查：`grep SfxEvent.FIRE_AREA gameLoop.ts` 无调用；`units.ts` 仅 4 守卫。 |
| 2 | FIX-12 / BUG-12 | `state.ts:340-349`；`gameLoop.ts:522`、`:869` | 在 `SessionState` 上集中新增 `purgeDewAtCell(cellIndex)`（逆序 splice 清除该格全部凝晶，不碰经济/冷却）。两个守卫移除点均调用：`undoAt()` 撤销、`erodePinned()` 蚀穿销毁。此前结晶只按 `cellIndex` 索引，守卫消失后残留，空格点按会被 `input.ts` 判为 `COLLECT_DEW` 凭空 +5，违反「结晶只出现在已占用守卫环格」。这是全仓仅有的两处 `guards.splice`（`reset()` 整表清空另行处理）。 | 探针：撤销前 `dews=1`，撤销后 `dews=0 / occupantUid=0 / guards=0`；蚀穿场景同样 `dews=0`（V8–V10）。 |
| 3 | FIX-3 / QA-OBS-01 | `geometry.ts:271-274` | 边缘抑触由 `u > U_EDGE_IGNORE` 改为 `u > U_EDGE_IGNORE + 1e-9`。`polar(0.90,30°)→unpolar` 往返得 `0.90000000000000024`（1 ULP），原判据把精确边界误判 EDGE；加容差后 u=0.90 与 θ=150° 的精确 0.9 一致按「不抑触」处理。 | 探针：`u=0.90` → `BLANK`（非 EDGE）；`0.901/0.95` 仍 EDGE，`0.899/0.88` 仍非 EDGE（V11–V12）；原 harness ⑨-4 PASS 语义未变。 |

未改动的既有约束（刻意保持）：`clampLight()` 单一经济接口、`floor()` 唯一取整点、tick 九步顺序、WIN 优先于 LOSE、AOD 在线实时收益与凝晶 ttl 冻结口径。`haptics.durationOf()` 档位表按下方 AUDIO-F01/F02 裁决做了最小调整，`MAX_CONCURRENT=2` 未变。

### 1b. 第二批：触觉裁决（AUDIO-Fxx）与视觉审计（ART-xx）

| # | 标记 | 位置（文件:行） | 改动与理由 | 验证方式 |
|---|------|----------------|-----------|---------|
| 4 | AUDIO-F01 | `haptics.ts:122-124` | `durationOf()` NORMAL 分支补 `DISSOLVE: DUR_SHORT`（30 ms）。UX §9.3(c) ⑤ 与本文件头注释均写「DISSOLVE 轻」，仅 art/04 §4.2 表漏列；视觉 REPEL 冗余已充分，无功耗档风险。 | harness ⑭-6 实命中场景与全部静态探针 PASS；时长档为纯常量分支，真机马达反馈仍 DEFER。 |
| 5 | AUDIO-F02 | `haptics.ts:106-108` | POWER_SAVE 分支 GAME_OVER 从 DUR_MID 恢复 DUR_LONG(120 ms)；VICTORY 保持 DUR_MID。art/04 §4.3 未授权该缩短。 | 静态读码 + harness 全绿；真机功耗/时长 DEFER。 |
| 6 | AUDIO-F03 | `haptics.ts:141-148` | `emit()` 增加 P0 保留槽：CORE_DAMAGE / GAME_OVER / VICTORY 可用 2 槽，其余仅 1 槽（`activeCount>=1` 即 return）。art/04 §4.3 优先级抢占的纯逻辑近似，`MAX_CONCURRENT=2` 数值不变，修复两条 UI 轻震挤掉芯焰告急的问题。 | harness 全绿；并发抢占可在真机事件日志复核。 |
| 7 | AUDIO-F04 / 审计 F-02 | `haptics.ts:170-181` | `stopAll()` 中 `vibrator.VibratorStopMode.VIBRATOR_STOP_MODE_TIME` 与同文件「不显式引用 SDK 类型名」纪律不一致；无参 `stopVibration()` 重载签名同样未经核实，改成无参调用属臆造 API，故按裁决「若 SDK 要求参数则保留现状」分支处理：保留原枚举调用 + try/catch 兜底，并登记为**交付前最高优先编译风险，必须 DevEco 编译确认**。若签名不符按 SDK 实际声明单点修正本行。 | 静态读码；harness 不加载真实 haptics（由 stub 替代），不构成本项验证。 |
| 8 | ART-07 | `render.ts:567-584` | 出生帧 u=0.86（avail≈0）旧固定 2+6 vp 圆环 + 3 vp 标记越入呼吸带；改为朝内细弧，ρ 与标记尺寸按本帧 `avail=Rs−r` 钳制，`rho<=0` 不绘制。零裁切 `r+ρ≤Rs` 为硬不变量；逻辑起点 / Δr / T_cross 未动。 | 公式复核：`rho=min(2+6e, avail*0.9)`、`tick=min(3, avail*0.6)`，端点距 p ≤1.17·tick < avail；harness 静态探针全绿。 |
| 9 | ART-02 | `render.ts:605`、`:621-680` | `drawEroderSimple(d, shapeId, st)` 按 E1–E4 分别保留单水滴 / 3 片壳（E2）/ 细长纺锤（E3）/ 三子圆（E4）签名；HIT 用掉片、减子圆、断尾缺口等形状差异，不再只靠 alpha 0.35（art/05 A3 #4/#6）。 | 静态读码 + harness 全绿；像素级形状差异需真机目视。 |
| 10 | ART-03 | `render.ts:700-733`、`:756-768`、`:1005-1049` | 130% 档隐藏 `'+5'` 短标与浮层说明短句（副标题 / resultNote / 「会丢失当前进度」），与既有「波次」「凝晶计数」隐藏同一判定 `textScale>=TEXT_SCALE_LARGE`；标题、结算关键读数、按钮标签保留。 | 静态探针全绿；130% 真机裁切需目视（DEFER）。 |
| 11 | ART-04 | `render.ts:703-709`、`:756-768`、`:869-870` | reduceMotion 下 `drawFx()` 不再整体 return：停粒子 / 收缩，但复用 `drawDewText()` 静态绘制 '+5' 一帧；HUD 芯焰段环 `rot` 在 reduceMotion 下冻结为 0（XA-19），数值不变。 | 静态探针全绿；静态帧观感需真机目视。 |
| 12 | ART-08 | `render.ts:265-271`、`:1058-1059` | AOD 早退前补 `if (topState!==RUNNING) drawOverlay(s)`：菜单 / 暂停 / 结算浮层按钮为静态 1-bit，必须可见且命中不变；AOD 字号改走既有 `s.textScale` 口径。 | 静态探针全绿；overlay 按钮集合仍来自 `overlayButtons()`，未改命中路由。 |
| 13 | ART-09 | `render.ts:700`、`:736-738` | `drawFx()` 实际绘制 L3 高亮时 `budget.l3Count += 1`，POWER_SAVE 上限由既有 `MAX_L3_HIGHLIGHTS` 折半（不新造数字）。预算保持只读诊断，超预算不停画。 | 静态探针全绿；真实帧预算读数需真机。 |
| 14 | ART-05（部分） | `render.ts:486-488`、`:595-597` | POWER_SAVE 下守卫 / 蚀体呼吸相位钉为 0，不再逐帧推进；与 reduceMotion 同一判据。 | 静态探针全绿。 |
| 15 | ART-11（DEFER，有证据） | `render.ts:368-388`（`blitStatic` ①/②/③） | ② 现场 `transferToImageBitmap()` 每帧分配，**正常路径不命中**：`rebuildStatic()` 在 :354 已一次性成功后即走 ① `drawImage(staticBitmap)`；仅当 ① 抛错且离屏仍可用时才进 ②，属平台异常降级。无真机无法构造该分支，故不猜改；如实记录为 DEFER。 | 静态证据：:370-375 命中即 return；:379 仅在 ① 失败后执行。 |

---

## 2. 七区审计（读源码确认，未发现新增 Blocker/Critical）

1. **种植**：`placeAt()` 依次校验选中/光露/占用/冷却/解锁，扣费走 `clampLight()`；成功后清 `selectedGid`（BUG-03 保持）、150 ms 输入锁、极短 PLACING 即回 IDLE。拒绝分支全部提前 return，不改状态。✅
2. **能量**：产出只在 `step3Economy()`（dt>0）累加；`clampLight()` 为唯一钳制口；凝晶 `+5` 亦走同一接口；PAUSED/后台 dt=0 不推进，无离线收益；AOD 仅冻结凝晶生命周期、基础产光照常入账（已定稿口径）。✅
3. **敌人推进/攻击**：`step6Advance()` 按 `v_eff=v(1−s_slow)` 递减 u；`findPinCell()` 先外后内；贴驻用 `Math.min(e.u,uStop)` 只许向内（BUG-04 保持）；蚀穿后同帧恢复 ADVANCING；抵达 `U_BREAK` 扣焰并标记 `pinnedCell=-2` 不重复扣。✅
4. **碰撞/命中**：`geometry.hitTest()` 12 扇区 + 内外环带；`fireAt()` 仅同弧道、单体最近 u；`findPinCell()` 限定本道两格；边界 ULP 已按 FIX-3 统一。✅
5. **胜负**：`step8Arbitrate()` 先 WIN（含同帧第 5 波清空 + 最后一次突破）后 LOSE；`sessionTime>240 && hpCore>0` → WIN + 「超时收束」；波次结束进入 3 s `WAVE_INTERMISSION`，可点按提前跳过（W-E02 无补偿）。✅
6. **暂停/重开**：`freeze()` 停帧 + 停触觉 + 静态帧；回前台不自动恢复；PAUSED 下 RESTART/TO_MENU 需二次确认且按 `confirmPending` 执行对应动作（非固定重开）；`startRun()` 完整 reset，无上局残留。✅
7. **触控反馈**：视觉 fx 与 `haptics.emit()` 双通道独立；本次补齐 CORE_LOW/CD_READY/FIRE_SINGLE/SLOW 四个原定义但未发出的事件；`Haptics.emit()` 全程 try/catch 静默降级，POWER_SAVE/AOD 由 `durationOf()` 原样门控；FIRE_AREA 登记为 P1。✅

---

## 3. 验证记录与剩余风险

- 正式 harness（第二批改动后最终）：逻辑 95 PASS / 0 FAIL，静态 15 PASS / 0 FAIL，合计 **110 PASS / 0 FAIL / 0 SKIP**，exit 0。
- quality-lead 已补齐正式回归断言（与本次修复对应）：
  - ⑭-1…⑭-6：CORE_LOW 单次/重开复位、CD_READY 跨零、FIRE_SINGLE 实命中、SLOW 实减速、FIRE_AREA 不自动发；
  - ⑮-0…⑮-4：`purgeDewAtCell` 接口、侵蚀击杀/撤销两路径清晶、空格收取无副作用；
  - ⑯-1…⑯-3：u=0.90 的 1 ULP 容差与 0.901/0.95/0.899/0.88 语义保持。
- 临时行为探针（未写入仓库，运行后已删除）：12/12 PASS，覆盖第一批四个事件、凝晶清理、ULP 边界，作为正式断言加入前的自检。
- 临时 render 冒烟探针（Node TS 擦除 + mock canvas，运行后已删除）：7/7 PASS，覆盖出生帧涟漪、POWER_SAVE 四种简化形状、reduceMotion 静态 '+5'、130% 隐藏分支、AOD RESULT 浮层、L3 计数上限及省电折半。说明：只验证「不抛异常 + 计数正确」，不等价于 DevEco 编译或像素级验收。
- 未覆盖（沿袭 harness 声明）：无 DevEco SDK / HAP 编译 / 真机，ArkTS 类型检查、@kit API、Canvas、功耗电流、AOD、44vp 实测均未验证；本次新增的 4 个事件最终是否产生马达震动取决于 `durationOf()`（FIRE_SINGLE/SLOW 为 0，设计如此）。
- 小屏/低功率适配：`Geometry` 热区与绘制半径解耦、`resolveProfile()` 三档 + QUIET_FPS、静止/后台冻结逻辑保持原样；本批仅追加 ART-05 相位冻结与 ART-08 AOD 浮层，未引入新数值。
- render.ts / shapes.ts / haptics.ts 真机实现仍未被 harness 求值（静态探针为文本启发式），视觉改动仅经静态读码与公式复核，不构成像素级验收。

---

## 4. 已知限制 / DEFER（按主理人裁决登记，本批未改）

1. **DENY / CORE_LOW「双短」振动**：需要额外定时器，违反「唯一 tick」纪律（00 §3.4），且硬件节拍无法在无 SDK 环境验证 → P1，本批不改（DENY 仍 DUR_SHORT，CORE_LOW 仍 DUR_SHORT）。
2. **三档振动强度**：需 `VibrateAttribute` 幅度 API，签名未核实 → DEFER；保留现有 `setHapticsEnabled()` 开关，不新增 UI 入口。
3. **FIRE_AREA**：MVP 无范围守卫（G06 属 P1），保持 P1 占位，`gameLoop.ts` 不 emit。
4. ~~**ART-01 / ART-06 设置入口缺失**~~ **已闭环（R-01 第四批，用户明确授权「修复缺陷1」后实现）**：新增 `TopState.SETTINGS` 模态浮层（主菜单 θ=150° / 暂停 θ=30° 双入口），四开关（字号三档循环、动效、振动、AOD 请求）+ 圆心「返回」；记录来源态精确返回；偏好跨 reset/startRun 保留；AOD 经既有 `resolveProfile()` 生效。`⑰-1…⑰-8` + `⑪-16` PASS。**仍未扩展（需用户/G1 拍板）**：高对比模式（无代码路径）、触觉强度三档（幅度 API 未核实）、设置跨进程持久化（本轮不臆造平台 API，偏好仅进程内保留）。`setSystemPowerSave` 仍无调用点（系统电量订阅 API 签名未核实，保持 DEFER）。
5. **ART-11**：`blitStatic` ② 的逐帧 `ImageBitmap` 分配仅在异常降级路径命中，正常路径零分配；无真机不猜改（证据见上表第 15 行）。
6. **AUDIO-F04 / 审计 F-02（最高优先）**：`stopAll()` 的 `VibratorStopMode` 枚举引用**必须 DevEco 编译确认**；无参 `stopVibration()` 重载签名未核实，不臆造 API，故按裁决保留现状并标为交付前最高优先风险，见上表第 7 行。
7. **art/04 命名漂移 / 时长档文案口径**等文档一致性问题不在本角色范围，由 release-ops 统一登记。

---

## 5. 配置阻断修复（RISK-CFG-01 / RISK-CFG-02，第三批）

| # | 标记 | 位置（文件:行） | 改动与理由 | 验证方式 |
|---|------|----------------|-----------|---------|
| 16 | RISK-CFG-01 | `app/AppScope/app.json5:7` 引用 `$media:app_icon`；新增 `app/AppScope/resources/base/media/app_icon.png` | 原两个 media 目录均为空 → 资源引用悬空，首次 DevEco 构建失败。生成 216×216 8-bit RGB PNG：底色 #05080E + 一枚中性青色 #4FE3C1 同心细环（半径 68 px、宽 5 px，4×4 超采样抗锯齿），无任何角色 / IP 元素。**这是系统启动器图标（OS chrome），不是游戏内可见素材**，不受 art/01「零图片文件 / 角色图标自绘」红线约束（该红线约束的是游戏内素材）。用户可用自有图标直接替换同名文件，不影响零游戏素材红线；游戏内逻辑零改动。 | 纯 Python 校验：签名 / IHDR(216×216, depth8, ctype2) / IHDR·IDAT·IEND 三块 CRC 全部有效 / IDAT 解压 140184 字节 = 216×(1+216×3) / 全部 filter=0；像素抽样 center=(5,8,14)、corner=(5,8,14)、ring=(79,227,193)。 |
| 17 | RISK-CFG-02 | `app/entry/build-profile.json5:12` 引用 `./obfuscation-rules.txt`；新增 `app/entry/obfuscation-rules.txt:1-2` | 文件原不存在导致悬空引用。落最小合法规则文件：仅两行 `#` 注释，不启用混淆（`build-profile.json5:10` 仍 `enable:false`），不引入任何规则副作用。 | 静态读码：`cat` 确认仅注释行；harness 逻辑组与静态探针均不受配置影响。 |

第三批为纯配置 / 资源改动，`game/*.ts` 零改动；harness 复跑仍为逻辑 95 + 静态 15 = **110 PASS / 0 FAIL**，exit 0。真实 DevEco 资源编译器对 PNG 的接受度仍属 DEFERRED（无 SDK）。

---

## 6. R-01 设置入口（第四批 · 用户「修复缺陷1」授权）

| # | 标记 | 位置（文件:行） | 改动与理由 | 验证方式 |
|---|------|----------------|-----------|---------|
| 18 | R-01 状态机 | `types.ts` `TopState.SETTINGS`；`state.ts` `TRANSITIONS` +4 / `settingsReturnState` / `openSettings()` / `closeSettings()` | 合法迁移仅 `MAIN_MENU↔SETTINGS` / `PAUSED↔SETTINGS`；进入记录来源态，关闭精确返回（PAUSED 关闭仍回 PAUSED）。RUNNING / RESULT / BOOT 不可进入——不改既有 8 条迁移与 TS-07 非法迁移语义 | `⑰-1/⑰-2` PASS |
| 19 | R-01 文本档 | `state.ts` `cycleTextScale()`；`gameLoop.ts` `CYCLE_TEXT_SCALE` | 1.00→1.15→1.30→1.00 循环，`TEXT_SCALES` 仍是唯一档位来源；不改任何 balance 数值 | `⑰-3/⑰-4` PASS |
| 20 | R-01 三开关 | `gameLoop.ts` `TOGGLE_REDUCE_MOTION/TOGGLE_HAPTICS/TOGGLE_AOD`；`game.ts` `setHapticsEnabled()` 镜像；`gameLoop.ts` `setAodRequested()` 镜像 | 三项纯布尔翻转；AOD 走既有 `resolveProfile()`（`manualProfile > AOD > 省电 > 静止 > NORMAL`），非绕过；`setHapticsEnabled` / `setAodRequested` 与状态镜像单一真值源；偏好跨 `reset()`/`startRun()` 保留 | `⑰-4/⑰-5/⑰-6/⑰-8` PASS |
| 21 | R-01 浮层按钮 | `overlay.ts` 主菜单 θ=150° / 暂停 θ=30°「设置」入口 + SETTINGS 四开关 + 圆心「返回」；`input.ts` 6 个新 id 派发；`render.ts` `drawOverlay()` SETTINGS 分支 | 复用既有单指 / 浮层抬手 / 最近圆心裁决 / hotRho 放大 / key 缓存，无新输入范式；按钮角避开握持死角 `[75,105]∪[255,285]`，全部过 `withinSafeCircle` 零裁切；读数走 `fitText`/`safeText`，130% 档按 UX-E16 隐藏次要项 | `⑰-7` PASS（含零裁切断言）+ `⑪-16` 静态探针 |

第四批只改玩家偏好与顶层态；`clampLight()` / `floor()` / tick 九步 / WIN 优先 / 全部 balance / 12 格结构 / 既有 BUG-01…BUG-11 修复全部未动。harness 复跑：逻辑 103 + 静态 16 = **119 PASS / 0 FAIL**，exit 0。真机按钮可读 / 44vp / 130% 裁切 / AOD 浮层可见性仍属 DEFERRED（B-1，无 SDK / 无真机）。
