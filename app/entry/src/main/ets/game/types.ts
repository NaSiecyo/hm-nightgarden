/**
 * 《夜圃》全局类型定义（ArkTS 显式类型，零 any / 零动态对象）
 *
 * 权威来源：design/gdd/00-system-map.md §1 / §3、01-core-loop.md §3.2 / §3.3
 * 本文件是纯类型层，不 import 任何运行时模块，不依赖任何平台 API。
 *
 * 【符号契约 · art v0.2 已闭环（QA GAP-01）】
 *   u = r / R，无量纲归一化极径，范围 [0,1]（GDD 00 §1.5 唯一权威）
 *   q = Q_RATIO = 0.078 · Rs ≈ 0.0671R，是有量纲的美术侧「单位局部绘制基准半径」(vp)，
 *     只在 shapes.ts / render.ts 的 ctx.scale 中出现（art/02 §1.1、art/04 §0）。
 *   **任何模块不得用裸 u 表示长度或缩放基准**；geometry.ts 只用 u，shapes.ts 只用 q。
 */

// ---------------------------------------------------------------------------
// 枚举
// ---------------------------------------------------------------------------

export enum TopState {
  BOOT = 'BOOT',
  MAIN_MENU = 'MAIN_MENU',
  RUNNING = 'RUNNING',
  PAUSED = 'PAUSED',
  RESULT = 'RESULT',
  /** R-01：玩家可达的设置浮层；模态，冻结模拟，返回来源态（MAIN_MENU / PAUSED） */
  SETTINGS = 'SETTINGS'
}

/** RUNNING 子态。WAVE_ACTIVE 由 SessionState.waveActive 布尔并行叠加，不占枚举。 */
export enum SubState {
  IDLE = 'IDLE',
  SELECTING = 'SELECTING',
  PLACING = 'PLACING',
  WAVE_INTERMISSION = 'WAVE_INTERMISSION'
}

export enum Outcome {
  NONE = 'NONE',
  WIN = 'WIN',
  LOSE = 'LOSE'
}

export enum Ring {
  INNER = 'INNER',
  OUTER = 'OUTER'
}

export enum GuardRole {
  PROD = 'PROD',
  SHOT = 'SHOT',
  BLOCK = 'BLOCK',
  SLOW = 'SLOW'
}

export enum EroderKind {
  SEEP = 'SEEP',
  ARMOR = 'ARMOR',
  SWIFT = 'SWIFT',
  SWARM = 'SWARM'
}

export enum EroderPhase {
  ADVANCING = 'ADVANCING',
  PINNED = 'PINNED',
  ERODING = 'ERODING'
}

/** 程序化自绘例程的状态签名（art/02 §1.5） */
export enum ShapeState {
  IDLE = 'IDLE',
  ACT = 'ACT',
  HIT = 'HIT',
  CD = 'CD',
  FADE = 'FADE'
}

export enum HitZone {
  NONE = 'NONE',
  CORE = 'CORE',
  NURSERY = 'NURSERY',
  CELL = 'CELL',
  EDGE = 'EDGE',
  BLANK = 'BLANK'
}

export enum RejectReason {
  NONE = 'NONE',
  INSUFFICIENT_LIGHT = 'INSUFFICIENT_LIGHT',
  CELL_OCCUPIED = 'CELL_OCCUPIED',
  EDGE_IGNORED = 'EDGE_IGNORED',
  NOT_UNLOCKED = 'NOT_UNLOCKED',
  COOLDOWN = 'COOLDOWN',
  NO_SELECTION = 'NO_SELECTION',
  LOCKED = 'LOCKED'
}

export enum QualityProfile {
  NORMAL = 'NORMAL',
  POWER_SAVE = 'POWER_SAVE',
  AOD = 'AOD'
}

export enum FxKind {
  PLACE = 'PLACE',
  REJECT = 'REJECT',
  HIT = 'HIT',
  REPEL = 'REPEL',
  BREAK = 'BREAK',
  RING = 'RING',
  DEW = 'DEW',
  SPAWN = 'SPAWN'
}

export enum PointerPhase {
  DOWN = 'DOWN',
  MOVE = 'MOVE',
  UP = 'UP',
  CANCEL = 'CANCEL'
}

export enum InputCmdKind {
  NONE = 'NONE',
  START_GAME = 'START_GAME',
  SELECT_GUARD = 'SELECT_GUARD',
  PLACE_AT = 'PLACE_AT',
  CANCEL_SELECT = 'CANCEL_SELECT',
  UNDO_AT = 'UNDO_AT',
  PAUSE = 'PAUSE',
  RESUME = 'RESUME',
  RESTART = 'RESTART',
  TO_MENU = 'TO_MENU',
  SKIP_INTERMISSION = 'SKIP_INTERMISSION',
  SHOW_HINT = 'SHOW_HINT',
  CANCEL_CONFIRM = 'CANCEL_CONFIRM',
  REJECT = 'REJECT',
  /** F-A：点按带结晶的守卫所在环格 → 收取原位菱形光露凝晶 */
  COLLECT_DEW = 'COLLECT_DEW',
  /** R-01：从 MAIN_MENU / PAUSED 打开设置浮层 */
  OPEN_SETTINGS = 'OPEN_SETTINGS',
  /** R-01：设置浮层返回来源态 */
  CLOSE_SETTINGS = 'CLOSE_SETTINGS',
  /** R-01：文本档 1.00→1.15→1.30→1.00 循环 */
  CYCLE_TEXT_SCALE = 'CYCLE_TEXT_SCALE',
  /** R-01：切换 reduceMotion */
  TOGGLE_REDUCE_MOTION = 'TOGGLE_REDUCE_MOTION',
  /** R-01：切换触觉开关 */
  TOGGLE_HAPTICS = 'TOGGLE_HAPTICS',
  /** R-01：切换 AOD 请求（经既有 Profile 解析器，非绕过） */
  TOGGLE_AOD = 'TOGGLE_AOD'
}

/**
 * 育苗环按钮半径：**常规路径恒 0.10R**（G1 补充裁决① / ux §10.7(b)）。
 * 早期任务书下发的「动态半径 0.12R/0.095R」已作废，主流程不实现动态半径；
 * 动态能力仅存在于 ux §10.4 的 44vp 降级流程（geometry.resolveTouchDegrade）。
 * 本枚举保留为降级流程的状态标记，不参与常规布局。
 */
export enum TouchDegradeMode {
  NORMAL = 'NORMAL',       // 常规：b = 0.10R 恒定
  WIDE_BAND = 'WIDE_BAND'  // 仅 ux §10.4 第①步：b = min(0.12R, c−a, m−c)，须上报 G1
}

// ---------------------------------------------------------------------------
// 基础结构
// ---------------------------------------------------------------------------

export interface Point {
  x: number;
  y: number;
}

/** 12 格定义（S0 输出，坐标单位 vp） */
export interface CellDef {
  id: string;
  lane: number;      // 0..5 -> A0..A5
  ring: Ring;
  uCenter: number;   // 0.575 / 0.765
  thetaDeg: number;  // = LANE_PHASE_DEG + 60·lane（唯一推导点见 geometry.ts）
  cx: number;
  cy: number;
}

/** 育苗环按钮定义 */
export interface BtnDef {
  gid: string;
  index: number;
  cx: number;
  cy: number;
  drawRadius: number;  // 绘制半径 (vp)
  hotRadius: number;   // 命中热区半径 (vp)，与绘制半径分离，保证不越战场内缘
}

export interface HitResult {
  zone: HitZone;
  lane: number;       // 0..5，非 CELL 时为 -1
  ring: Ring;
  cellIndex: number;  // 0..11，非 CELL 时为 -1
  btnIndex: number;   // 0..n-1，非 NURSERY 时为 -1
  u: number;
  thetaDeg: number;
}

export interface TouchReport {
  ok: boolean;
  /** 绘制直径 (vp)：仅供报表对比，不参与 44vp 达标判定（BUG-02 后热区与绘制半径已解耦） */
  btnDiameterVp: number;
  /** 有效热区直径 (vp)：放大后的 hotRadius + 角扇区兜底，44vp 达标判定的真实依据 */
  effectiveHotDiameterVp: number;
  cellWidthVp: number;
  degraded: boolean;
  suggestion: string;
  density: number;
  /** ux §10.3：d_vp = d_px / density；本工程坐标即 vp，现按有效热区直径计 */
  dVp: number;
  dPx: number;
  /** ux §10.4：0=常规 / 1=扩带宽 / 2=减按钮 / 4=上报裁决（第③步改 12 格结构，禁止自动执行） */
  degradeStep: number;
  reportRequired: boolean;
  reportText: string;
}

// ---------------------------------------------------------------------------
// 数据表（纯数据）
// ---------------------------------------------------------------------------

/** 守卫定义，数值逐项来自 02-units.md §3.1 */
export interface GuardDef {
  gid: string;
  name: string;
  role: GuardRole;
  cost: number;        // 光露
  cdPlant: number;     // 部署冷却 [s]，与攻速严格区分（02 §1.3）
  hp: number;
  dmg: number;
  atkRate: number;     // f_atk 次/s
  produce: number;     // p 光露/s·株
  slowFactor: number;  // s_slow
  slowSeconds: number;
  shapeId: string;     // 冻结的造型 ID D*
  color: string;
  hint: string;        // 1 行说明卡（≤12 字）
}

/** 蚀体定义，数值逐项来自 02-units.md §4.1 */
export interface EroderDef {
  eid: string;
  name: string;
  kind: EroderKind;
  hp: number;
  speed: number;       // v [R/s]，u 递减速率
  erodeDps: number;    // 停驻侵蚀 [HP/s]
  breakDamage: number; // 焰
  refund: number;      // 光露
  directReduction: number; // 对直射减伤系数 a
  shapeId: string;     // 冻结的造型 ID E*
  rho: number;         // 外接圆半径（UNIT_RHO 倍数）
}

/** 单个 spawn 事件；count 为生成的独立实例数（E04 组 = 3，分别结算 W-E14） */
export interface SpawnEvent {
  t: number;          // 波内相对秒
  lane: number;
  eid: string;
  count: number;
}

export interface WaveDef {
  index: number;       // 1..5
  name: string;
  duration: number;    // T_wave [s]
  unlockCount: number; // 该波育苗环按钮数（MVP 2/3/4/4/4）
  spawns: SpawnEvent[];
}

// ---------------------------------------------------------------------------
// 运行时实例
// ---------------------------------------------------------------------------

export interface CellState {
  occupantUid: number; // 0 = 空
  placedAt: number;    // session_time [s]，用于 3s 撤销窗口
  costPaid: number;    // 光露
}

export interface GuardInstance {
  uid: number;
  gid: string;
  cellIndex: number;
  lane: number;
  ring: Ring;
  hp: number;
  hpMax: number;
  placedAt: number;
  costPaid: number;
  atkPhase: number;    // 攻击相位 [0,1)
  hitFlash: number;    // 受击闪动剩余 [s]
  actFlash: number;    // 激活闪动剩余 [s]
  /** F-A：原位凝晶计时 [s]，仅 PROD 守卫累加；随实例销毁自然清零 */
  dewTimer: number;
}

export interface EroderInstance {
  uid: number;
  eid: string;
  lane: number;
  u: number;           // 归一化极径，自 0.86 递减至 0.28
  hp: number;
  hpMax: number;
  phase: EroderPhase;
  slowLeft: number;    // 减速剩余 [s]
  fadeIn: number;      // 淡入剩余 [s]（G1 裁决 A2）
  hitFlash: number;
  pinnedCell: number;  // 停驻目标格，未停驻为 -1
  /** 纯绘制元数据：同弧道同 u 的 E04 三体切向错开用，不改 u/v/T_cross */
  visualSlot: number;
  visualTotal: number;
}

export interface FxInstance {
  uid: number;
  kind: FxKind;
  cx: number;
  cy: number;
  ttl: number;         // 剩余 [s]
  ttlMax: number;
  rho: number;
  color: string;
  text: string;        // 短文本（≤12 字），无则为 ''
}

/**
 * F-A 原位菱形光露凝晶：只在已占用环格原位凝出，不位移、不下落、非圆形、非黄色。
 * 纯增量奖励：不改 p_base / G01 产率与 GDD 全部经济数值；PAUSED / 后台 dt=0 不产出。
 */
export interface DewInstance {
  uid: number;
  cellIndex: number;   // 所属环格（点按该格收取）
  gid: string;         // 产出它的守卫
  amount: number;      // 收取光露
  ttl: number;         // 剩余 [s]
  ttlMax: number;
  cx: number;          // 环格中心（vp）
  cy: number;
}

// ---------------------------------------------------------------------------
// 只读投影（S8 唯一可见的状态视图，ADR-005）
// ---------------------------------------------------------------------------

export interface SessionSnapshot {
  topState: TopState;
  subState: SubState;
  waveActive: boolean;
  outcome: Outcome;
  L: number;
  hpCore: number;
  waveIndex: number;
  waveTimeLeft: number;
  intermissionLeft: number;
  sessionTime: number;
  spawnCursor: number;
  selectedGid: string;
  unlockedGids: string[];
  cells: CellState[];
  guards: GuardInstance[];
  eroders: EroderInstance[];
  fx: FxInstance[];
  /** F-A：同屏原位光露凝晶（只读投影） */
  dews: DewInstance[];
  cellDefs: CellDef[];
  buttons: BtnDef[];
  cooldowns: number[];   // 与 unlockedGids 同序，剩余部署冷却 [s]
  nAll: number;
  profile: QualityProfile;
  reduceMotion: boolean;
  /** R-01：玩家可达的触觉开关（与 Haptics.setEnabled 同步） */
  hapticsEnabled: boolean;
  /** R-01：玩家 AOD 请求标志（经 GameLoop 既有 Profile 解析器生效） */
  aodRequested: boolean;
  /** 文本缩放档 k_text ∈ {1.00, 1.15, 1.30}（ux §9.3(a)） */
  textScale: number;
  /** 首次进入 RUNNING 的状态图例剩余显示时间 [s]（ux §9.3(d)，0 = 不显示） */
  legendLeft: number;
  hudShiftX: number;
  hudShiftY: number;
  teachingText: string;
  resultNote: string;    // '超时收束' 等异常标注
  rejectFlash: number;   // 灰闪剩余 [s]
  layoutDegraded: boolean;
  confirmPending: string;  // 二次确认待执行动作（ux §6.4）
  /** F-B 波次来袭预告（非模态，点按穿透）：剩余显示 [s]，0 = 不显示 */
  waveIntroLeft: number;
  waveIntroText: string;       // 'N波 M体'（实际值 ≤6 字，12 字为绝对上限）
  waveIntroLanes: boolean[];   // 该波 t≤3 的来袭弧道集合（6 道）
}

// ---------------------------------------------------------------------------
// 输入（纯数据，平台 TouchEvent 在 Index.ets 转换后传入）
// ---------------------------------------------------------------------------

export interface PointerSample {
  phase: PointerPhase;
  x: number;
  y: number;
  fingerId: number;
  timeMs: number;
  fingerCount: number;
}

export interface InputCommand {
  kind: InputCmdKind;
  gid: string;
  cellIndex: number;
  btnIndex: number;
  zone: HitZone;
  reason: RejectReason;
}

// ---------------------------------------------------------------------------
// 绘制原语抽象（ADR-006）
// ---------------------------------------------------------------------------
//
// shapes.ts 只依赖本接口，不直接绑定 ArkUI CanvasRenderingContext2D 的具体
// 签名（fillStyle 是联合类型、ellipse 可用性存疑等）。全部绘制原语由
// render.ts 的适配器实现。这样 shapes.ts 是纯函数，可注入 mock 做无真机单测。
// 坐标单位统一 vp。

export interface IDraw2D {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void;
  closePath(): void;
  /** 填充当前路径 */
  fill(color: string): void;
  /** 描边当前路径；dash 为空数组表示实线 */
  stroke(color: string, width: number, alpha: number, dash: number[]): void;
  fillRect(x: number, y: number, w: number, h: number, color: string): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  /** 文字一律在 restore() 之后、未翻转的坐标系中绘制 */
  fillText(text: string, x: number, y: number, size: number, color: string, align: string): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(rad: number): void;
  /** 椭圆路径（用 arc + scale 组合实现，不依赖 ctx.ellipse） */
  ellipsePath(cx: number, cy: number, rx: number, ry: number): void;
  setLineCapRound(): void;
}
