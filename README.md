# 夜圃 · HarmonyOS 手表塔防

> 环形向心塔防小游戏，面向 HarmonyOS 6 智能手表（Wearable / Stage 模型）。
> 6 弧道 × 2 环格 = 12 格 · 圆心芯灯 · 育苗环布防 · 蚀体自外向内渗透。

- 工程标识：`yepu` / bundleName `com.yepu.nightgarden`
- 技术栈：原生 ArkTS + ArkUI Canvas 自绘，**零第三方依赖、零图片/字体/音频素材**（全部角色与图标由 Canvas 路径运行时绘制）
- 构建环境：DevEco Studio 6.0.0.858 · HarmonyOS SDK 6.0.0(20) / API 20 · modelVersion 6.0.0

---

## 目录结构

```
app/                         HarmonyOS 工程（用 DevEco Studio 打开此目录）
  AppScope/                  应用级配置与资源
  entry/                     主模块（ability / pages / game 逻辑 / 资源）
    src/main/ets/
      entryability/          UIAbility 入口
      pages/Index.ets        Canvas 页面壳（唯一平台事件入口）
      game/                  纯 ArkTS 游戏逻辑（14 个模块，零平台依赖）
  build-profile.json5        工程构建配置
docs/
  architecture/              架构、ADR、性能与功耗预算
  release/                   交付清单、变更日志、风险与决策
tests/                       测试策略/用例/烟雾/回归报告 + headless 逻辑测试 harness
```

### 游戏逻辑模块（`app/entry/src/main/ets/game/`）

| 文件 | 职责 |
| --- | --- |
| `types.ts` | 全局类型 / 枚举 / 绘制原语抽象（零 `any`） |
| `palette.ts` | 配色令牌、线宽、帧预算与降级常量 |
| `geometry.ts` | 极坐标几何、12 格中心、命中判定、安全圆适配 |
| `shapes.ts` | 程序化自绘：守卫 / 蚀体 / 图标 / 凝晶 |
| `units.ts` | 4 守卫 + 4 蚀体数值表、解锁节奏 |
| `waves.ts` | 5 波固定编排（共 47 体，无随机） |
| `state.ts` | 状态机、完整重置、只读快照 |
| `input.ts` | 两次点按、输入锁、长按语义、边缘抑触 |
| `gameLoop.ts` | 唯一 tick（帧内 9 步）、战斗/经济/波次/胜负仲裁、帧调度与降级 |
| `render.ts` | 静态层离屏缓存 + 动态层 + HUD + 浮层 |
| `haptics.ts` | 振动最小封装（可整体关闭）+ 事件 ID |
| `lifecycle.ts` | 前后台生命周期信号桥 |
| `overlay.ts` | 模态浮层按钮布局（主菜单 / 暂停 / 结算 / 设置） |
| `game.ts` | 组装门面（GameController） |

---

## 构建与运行

1. 用 **DevEco Studio 6.0** 打开本仓库的 **`app/`** 目录（不是仓库根）。
2. 等待 `ohpm install` / Hvigor 同步完成（无三方依赖）。
3. `Build > Build Hap(s)/APP(s) > Build Hap(s)` 编译。
4. 连接手表或启动 Wearable 模拟器后 `Run 'entry'`。

> 首次构建前请确认 `app/AppScope/app.json5` 中的图标资源存在（`AppScope/resources/base/media/app_icon.png`，仓库已内置占位启动图标，可用自有图标同名替换）。
> 签名（`signingConfigs`）需在 IDE 中按你的证书配置。

详细步骤与逐文件说明见 `docs/release/01-delivery-manifest.md`。

---

## 逻辑测试（无需 SDK / 真机）

纯逻辑模块可在本机用 Node ≥ 22 直接跑，零 npm 依赖：

```bash
node --experimental-transform-types tests/harness/run-logic-tests.mjs
```

当前结果：**119 PASS / 0 FAIL / 0 SKIP**（逻辑断言 103 + 静态探针 16），exit 0。

> 该结果为 headless 逻辑层 + 文本探针证据，**不代表 ArkTS 编译通过或真机行为正确**。
> 编译、签名、装机、真机触控、44vp、功耗与 AOD 仍需在 DevEco / 真机验证。

---

## 文档索引

- `docs/architecture/01-architecture.md` — 架构与分层
- `docs/architecture/02-adr.md` — 架构决策记录
- `docs/architecture/03-performance-power-budget.md` — 性能与功耗预算
- `docs/release/01-delivery-manifest.md` — 交付清单与构建步骤
- `docs/release/02-change-log.md` — 变更日志
- `docs/release/03-known-risks-and-decisions.md` — 已知风险与待裁决项
- `app/README.md` — 工程内详细说明（设计意图、操作方式、验证清单）
- `app/ENGINEERING_FIXES.md` — 逐条修复记录（file:line 级）

---

## 许可

见仓库根 `LICENSE`。
