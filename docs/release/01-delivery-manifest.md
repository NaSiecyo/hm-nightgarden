# 《夜圃》PH6 · 可运行交付清单（01-delivery-manifest）

| 项 | 值 |
| --- | --- |
| 文档编号 | 01-delivery-manifest ｜ 任务 PH6-REL ｜ 阶段 PH6 交付汇编 |
| 负责人 | 路远行（release-ops-lead）｜ 主理人 游承峰（team-lead） |
| 交付对象 | 用户（项目所有者）· 需在自有 DevEco / 真机环境完成最终编译与运行 |
| 可运行工程根 | **`app/`**（HarmonyOS ArkTS Stage 模型工程；**不是仓库根**） |
| 应用标识 | `com.yepu.nightgarden` ｜ `versionName 1.0.0` ｜ `versionCode 1000000` |
| 目标环境 | DevEco Studio **6.0.0.858** ｜ HarmonyOS SDK **6.0.0(20) / API 20** ｜ `deviceTypes: ["wearable"]` |
| 逻辑门 | **119 PASS / 0 FAIL / 0 SKIP**（逻辑 103 + 静态探针 16），exit 0 — 详见 §4 |
| 发布门 | **CONCERNS**（B-1 未解除：无 DevEco SDK / HAP 编译 / 真机）；烟雾门 **BLOCKED** — 详见 `03-known-risks-and-decisions.md` |

> **诚实声明（不改写 `app/README.md` §0）**：本清单交付的是**完整源码工程 + 可复现的逻辑层门控证据**。
> 本环境未执行 HAP 编译、签名、安装、真机运行；「可直接运行」的最后一公里（编译/安装/上手）由用户在
> DevEco Studio 完成。本文只描述**如何运行**与**已经验证了什么**，不声称编译或真机通过。

---

## 1. 交付包内容（文件清单与职责）

### 1.1 工程配置与构建脚本

| 文件（相对仓库根） | 作用 |
| --- | --- |
| `app/AppScope/app.json5` | 应用级配置：`bundleName=com.yepu.nightgarden`、`vendor=yepu`、版本、`icon=$media:app_icon`、`label=$string:app_name`、`minAPIVersion/targetAPIVersion=20`、`apiReleaseType=Release`。**V-02 已闭环（PH6 第三批）**：图标位图已落盘，见下一行与 `03` RISK-CFG-01。 |
| **（PH6 第三批新增）** `app/AppScope/resources/base/media/app_icon.png` | `$media:app_icon` 的实体资源：216×216、8-bit RGB PNG、2219 B，底色 `#05080E` + 中性青 `#4FE3C1` 同心细环，无 IP 元素；**属 OS 启动器 chrome，不受 `art/01`「零游戏素材」红线约束**（主理人裁决）；用户可用自有图标**同名替换**。DevEco 资源编译器接受度仍待验（B-1）。 |
| `app/AppScope/resources/base/element/string.json` | `app_name = 夜圃`（应用名，商店/桌面标签） |
| `app/build-profile.json5` | 工程级：`compileSdkVersion/compatibleSdkVersion/targetSdkVersion = 6.0.0(20)`、`runtimeOS=HarmonyOS`、`signingConfigs=[]`（需 IDE 自动签名或手工配置）、`products=[default]`、`buildModeSet=[debug,release]`、strictMode 两项 |
| `app/hvigorfile.ts` | 工程级 Hvigor 任务：导出 `{ system: appTasks, plugins: [] }` |
| `app/oh-package.json5` | 工程元信息（name=yepu，**dependencies / devDependencies 均为空 → 无三方依赖**） |
| `app/entry/build-profile.json5` | 模块级：`apiType=stageMode`、`targets=[default, ohosTest]`；release 混淆 `enable:false`，其 `ruleOptions.files` 引用 `./obfuscation-rules.txt`（**PH6 第三批已补齐，见下一行**）。 |
| **（PH6 第三批新增）** `app/entry/obfuscation-rules.txt` | 226 B、两行注释，`enable:false` 未变；仅消除 `ruleOptions.files` 的悬空引用，未启用混淆、未改任何构建字段（RISK-CFG-02）。 |
| `app/entry/hvigorfile.ts` | 模块级 Hvigor 任务：`{ system: hapTasks, plugins: [] }`（产出 entry HAP） |
| `app/entry/oh-package.json5` | entry 模块元信息，依赖为空 |

### 1.2 模块声明与资源

| 文件 | 作用 |
| --- | --- |
| `app/entry/src/main/module.json5` | entry 模块：`mainElement=EntryAbility`、`deviceTypes=["wearable"]`、`pages=$profile:main_pages`、声明 `ohos.permission.VIBRATE`（`when: inuse`，reason 见 string 资源）、声明 EntryAbility 与 home skill |
| `app/entry/src/main/resources/base/element/string.json` | `module_desc` / `EntryAbility_desc` / `EntryAbility_label=夜圃` / `vibrate_reason` |
| `app/entry/src/main/resources/base/element/color.json` | `start_window_background = #05080E`（近黑启动窗，配合防烧屏与深色指标） |
| `app/entry/src/main/resources/base/profile/main_pages.json` | `src: ["pages/Index"]`（首项即首页，不带 `.ets`） |
| `app/AppScope/resources/base/media/`、`app/entry/src/main/resources/base/media/` | 前者含 `app_icon.png`（**启动器占位图标**，可同名替换；非游戏素材）；后者仍为**空目录**（零游戏图片/字体/音频素材红线）。全部角色/图标仍由 Canvas 路径运行时自绘。 |

### 1.3 平台入口（唯一 `@kit` / ArkUI 接触面）

| 文件 | 作用 |
| --- | --- |
| `app/entry/src/main/ets/entryability/EntryAbility.ets` | UIAbility 生命周期 → `LifecycleBus` 通知（前后台/灭屏桥） |
| `app/entry/src/main/ets/pages/Index.ets` | ArkUI 页面壳：`Canvas` 挂载、`onReady` / `onAreaChange` / `onTouch`、`density` / `textScale` / `reduceMotion` 注入、电量读取。初始默认值仍在此注入；**玩家现可通过游戏内「设置」浮层切换（R-01 已闭环）**，见 `types.ts` SETTINGS / `overlay.ts` / `state.ts`。 |

### 1.4 游戏逻辑层（`app/entry/src/main/ets/game/*.ts`，13 个文件）

| 文件 | 作用 |
| --- | --- |
| `types.ts` | 全局接口 / 枚举 / `IDraw2D` 绘制原语抽象（显式类型，零 `any`） |
| `palette.ts` | 配色令牌、线宽、帧预算与降级常量（30/20/5/quiet 15 fps） |
| `geometry.ts` | `R/O/Rs/P(u,θ)`、12 格中心、育苗环按钮、极坐标扇区 + 环带命中、外接圆越界判定、`k_s` 覆写、44 vp 诊断；含 FIX-3 的 ULP 容差 |
| `shapes.ts` | `drawD1…D4` / `drawE1…E4` 与底盘/核/HUD 图标运行时路径自绘（零素材） |
| `units.ts` | 4 守卫 + 4 蚀体数值表、造型映射、按波解锁节奏 |
| `waves.ts` | 5 波固定编排（47 体、24/26/28/30/42 s、波间 3 s、零随机） |
| `state.ts` | 状态机 / 完整重置 / 只读 `snapshot()`；含 `HP_CORE_LOW`、`coreLowNotified`、`cooldownPrev`、`purgeDewAtCell()` |
| `input.ts` | 两次点按、150 ms 输入锁、单指优先、UP/CANCEL `changedTouches` 回退、边缘抑触、3 s 撤销、长按语义、`COLLECT_DEW` |
| `gameLoop.ts` | **唯一 tick**（帧内 9 步）：输入/经济/守卫/波次/推进/击退/仲裁/计时 + 战斗结算 + `FrameScheduler` + 三档降级；PH6 四处 emit 与两处凝晶清理调用点 |
| `render.ts` | 静态层一次性 `ImageBitmap` 缓存 + 三级降级、动态层、凝晶、事件层、HUD、F-B 预告、浮层、AOD、防烧屏微移；含 ART-02/03/04/05/07/08/09 修复 |
| `haptics.ts` | 振动最小封装（可整体关闭）、`SfxEvent` 19 事件、`durationOf()` 档位表、`MAX_CONCURRENT=2` 与 P0 保留槽、`NullAudioSynth` 空实现 |
| `lifecycle.ts` | 纯 ArkTS 单例信号桥（零平台 API 风险） |
| `overlay.ts` | 模态浮层按钮布局（圆弧/圆形、外接圆不越 `Rs`、`hotRho` 热区 + 显式 key 缓存） |
| `game.ts` | `GameController` 组装门面（快照 / 生命周期编排 / 设置注入 API） |

### 1.5 随包文档（非运行时文件，构建时不参与）

| 文件 | 作用 |
| --- | --- |
| `app/README.md` | 工程总说明、§0 诚实声明、环境/操作/真机验证清单 V-01…V-17、自检结果；PH6 收尾段指向本文与 02/03 |
| `app/ENGINEERING_FIXES.md` | **本轮源码改动的权威明细**（逐条 file:line + 探针证据）；02 变更日志以其为准 |
| `docs/release/01–03` | 本交付汇编：清单 / 变更日志 / 风险与决策 |
| `design/**`、`tests/**` | 设计权威规格、QA 门控与 harness（其中 `tests/harness/work/*.ts` 为运行生成的临时副本，**非交付源码**） |

> **零素材红线**：全仓无 `.png/.jpg/.svg/.ttf/.mp3/.wav`；角色与图标全部 Canvas 路径运行时自绘。
> **零三方依赖**：`oh-package.json5` 依赖为空，`ohpm install` 不需要下载三方包。

---

## 2. 在 DevEco Studio 中构建与运行（用户执行）

> 以下步骤是**标准 Stage 模型工程流程**，由用户在本地按实测 IDE 版本微调；本环境未执行，属于待验证项（V-01…V-04）。

1. **准备环境**：安装 DevEco Studio **6.0.0.858**，SDK 选 **6.0.0(20) / API 20**（`Help > About HarmonyOS SDK` 核对版本串）。准备 HarmonyOS 6 手表（或 Wearable 模拟器）与调试授权。
2. **打开工程**：`File > Open` → 选择 **`D:/wkb/yepu/app/`**（**不是**仓库根 `D:/wkb/yepu/`）。等待 Hvigor / `ohpm install` 同步完成（依赖为空，通常无下载）。
3. **核对配置**：
   - `entry/src/main/module.json5` 的 `deviceTypes` 含 `wearable`；
   - `build-profile.json5` 三个 SDK 版本串均为 `6.0.0(20)`；
   - **RISK-CFG-01 / V-02 已由 PH6 第三批闭环**：`AppScope/resources/base/media/app_icon.png` 已落盘（216×216 8-bit RGB 占位启动器图标）；如需品牌化，用自有图标**同名替换**即可，无需改 `app.json5`；它与「零游戏素材」红线无关；
   - **RISK-CFG-02 已由 PH6 第三批闭环**：`app/entry/obfuscation-rules.txt` 已落盘（226 B 两行注释，`enable:false` 未变），无需再补文件或删 `files` 引用；
   - `signingConfigs` 为空 → 用 IDE 自动签名，或手工填入调试签名。
4. **编译**：菜单 `Build > Build Hap(s)/APP(s) > Build Hap(s)`。
   - **这是 B-1 的解除动作**：若出现编译错误，请以 IDE 诊断为准修正 API 签名/配置；其中 **`haptics.ts:170-181` 的 `vibrator.VibratorStopMode.VIBRATOR_STOP_MODE_TIME` 仍是唯一最高优先编译风险（`03` R-05 / AUDIO-F04）**，如签名不符，仅在该行按 SDK 实际声明修正。
5. **安装运行**：连接手表并授权调试（或启动 Wearable 模拟器）→ 点 `Run 'entry'`，HAP 签名安装到设备。
6. **首次启动**：应进入 `MAIN_MENU`（标题《夜圃》+「开始」按钮）。若白屏/闪退，先查 `EntryAbility.ets` / `Index.ets` 生命周期与 Canvas `onReady` 日志。
7. **最小可玩验证（建议按此顺序做真机烟雾）**：
   ① 点「开始」→ 进入 RUNNING（验证 BUG-01 抬手链路）；
   ② 点育苗环按钮选中 G01 → 点合法空格落子（两次点按、150 ms 输入锁）；
   ③ 等 6 s 出现凝晶 → 点该守卫所在环格收取 `+5`（F-A）；
   ④ 观察蚀体沿弧道推进、守卫攻击/减速/停驻，波次预告横幅与细弧（F-B）；
   ⑤ 长按芯灯暂停 → 「继续 / 重开 / 返回主菜单」，重开有二次确认（默认焦点「取消」）；
   ⑥ 打完 5 波或让芯焰归零，验证结算页与一键重开；
   ⑦ **设置入口（R-01）**：主菜单点「设置」或暂停页点「设置」→ 进入设置浮层；点「字号」循环 100%→115%→130%、点「动效 / 振动 / 常亮」切换开关、点圆心「返回」回到进入前的界面。验证 130% 档按钮标签不裁切、AOD 开启后浮层按钮仍可见可点。
   完整 P0 真机清单见 `tests/07-bug-register.md` §7。

> **背景/灭屏验证**：切到后台或灭屏 ≥120 s 再回前台，必须「继续」才恢复，且不补算离线光露/凝晶、不跳波（EC-08，⑦组已逻辑层验证）。

---

## 3. 构建命令（可选，IDE 之外的 CLI 路径）

DevEco 6.0 工程也可用 Hvigor 命令行（在 `app/` 目录执行，**本环境未验证**）：

```bash
cd app
ohpm install                 # 依赖为空；幂等
hvigorw assembleHap --mode module -p module=entry@default -p product=default -p buildMode=debug
```

产物通常位于 `app/entry/build/default/outputs/default/entry-default-signed.hap`（具体路径以 IDE/Hvigor 实际输出为准）。
签名、设备连接与安装仍以 DevEco Studio 图形流程最稳妥。

---

## 4. 可复现的逻辑门（**本环境已实跑**）

这是交付包内**唯一可在无 SDK 环境复现**的验证，作为 logic gate；**不是编译门，也不是真机门**。

```bash
# 工作目录：仓库根 D:/wkb/yepu（脚本路径由 import.meta.url 相对解析，目录不限）
node --experimental-transform-types tests/harness/run-logic-tests.mjs
```

**前置条件**：Node **≥22**（实跑 v22.22.2，win32 x64），带 `--experimental-transform-types`；**零 npm 依赖**。
首次运行会自动 `rmSync` 后重建 `tests/harness/work/*.ts`（11 个变换工作副本，**非交付源码**），无需手工准备。

**预期输出（逐字汇总行）**：

```
逻辑注入断言（①–⑩ / ⑫–⑯）: PASS=95  FAIL=0  SKIP=0  合计=95
静态源码探针 ⑪             : PASS=15  FAIL=0  SKIP=0  合计=15（信息性）
全部            : PASS=110  FAIL=0  SKIP=0  合计=110
```

**退出码 `0`**。原始 stdout 留存于 `tests/harness/.last-run.txt`（每次运行覆盖为最新一次）。
本次交付汇编前已由 release-ops-lead 在 `D:/wkb/yepu` 复跑：确认 `119 PASS / 0 FAIL / 0 SKIP`，exit 0。

**断言分组速查**：①状态机 17 / ②重置 4 / ③经济 8 / ④波编排 7 / ⑤部署 10 / ⑥波次胜负 7 / ⑦冻结 5 / ⑧凝晶 9 / ⑨命中几何 6 / ⑩SPAWN 3 / ⑫AOD 3 / ⑬触控诊断 2 / **⑭PH6 反馈事件 6 / ⑮BUG-12 凝晶清理 6 / ⑯QA-OBS-01 边界 3 / ⑰R-01 设置入口 8** / ⑪静态探针 16。

> ⚠️ **解读边界（务必与 `03` 一致）**：119 PASS 覆盖的是**纯逻辑层断言（虚拟 Δt 注入）+ 文本启发式静态探针**。
> `render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets` **未被加载求值**（平台全局类型 / ArkUI 装饰器 / `@kit` 依赖）。
> 因此 119 PASS **不等于** ArkTS 编译通过、**不等于** HAP 可安装、**不等于** 真机行为正确、**不等于** 像素/功耗验收通过。
> 静态探针 PASS 只说明「修复标记存在」，QA 明确不把它计入 L1 通过项。

---

## 5. 交付状态与用户下一步

| 层 | 状态 | 归属 |
| --- | --- | --- |
| 源码完整性（文件/依赖/资源） | ✅ 已交付，清单见 §1 | release-ops-lead |
| 逻辑层门控 | ✅ 119 PASS / exit 0，可复现 | quality-lead（证据）/ 用户（复跑） |
| HAP 编译 / 签名 / 安装 | ❌ **未做（B-1）** | **用户**（DevEco Studio） |
| 真机烟雾 / 44 vp / 触控 / 帧率功耗 | ❌ **未做，烟雾门 BLOCKED** | **用户 + quality-lead** |
| Playtest 平衡回填 / 法务签署 | ❌ 未做（G1 / 用户裁决） | **用户 / 法务** |
| 发布签字与上架 | ❌ 须人工审批 | **用户** |

**结论**：源码交付包**完整且可直接导入 DevEco 继续编译**；发布口径为 **CONCERNS**，不宣称「已可上线」。
所有编译、安装、真机、数值、法务与上架动作均由用户掌舵。逐项风险与裁决请求见 `03-known-risks-and-decisions.md`。

*文档版本 v1.0 · PH6 · 路远行（release-ops-lead）· 未 git commit、未改 `app/` 源码（仅按授权追加 `app/README.md` 收尾段）。*
