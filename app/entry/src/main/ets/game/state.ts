/**
 * 《夜圃》S1 / S7 / S9 · 会话状态、状态机与只读投影
 *
 * 权威来源：design/gdd/01-core-loop.md §2.1 / §2.2（状态机）/ §3.2（数据结构）/
 *           §3.3（只读投影）/ §5（EC-01…EC-14）/ §8 AC-01
 *           design/gdd/00-system-map.md §1.6（常量）/ §3.4（唯一 tick）
 *
 * 【ADR-005】本类持有全部可变状态；snapshot() 返回只读值投影，render.ts 只吃投影，
 * 编译期即约束「S8 不回写状态」。全部计时由 gameLoop 的唯一 tick(Δt) 推进，
 * 本文件不起任何定时器。PAUSED 时 Δt 不推进 → 无离线收益（EC-08 / AC-04）。
 *
 * 【口径】N_all = N_guard + N_enemy + N_fx + N_dew ≤ 54（GDD F-8；F-A 结晶计入）；
 *   art/04 的「同屏动态对象 ≤20」是绘制预算，由 render.ts 对移动对象单独约束。
 */
import {
  TopState, SubState, Outcome, CellState, GuardInstance, EroderInstance,
  FxInstance, DewInstance, CellDef, BtnDef, SessionSnapshot, QualityProfile,
  InputCommand, RejectReason, FxKind
} from './types';
import { GUARDS, unlockedGidsForWave } from './units';
import { WAVES, WAVE_COUNT, T_INTERMISSION, waveBodyCount } from './waves';
import {
  HUD_SHIFT_PERIOD_S, HUD_SHIFT_VP, MAX_FX, MAX_PARTICLES, TEXT_SCALES, MAX_DEW
} from './palette';

/** GDD 00 §1.6 / 01 §3.1 常量（唯一来源，不在别处重复定义） */
export const L0: number = 75;
export const P_BASE: number = 0.5;
export const L_MAX: number = 300;
export const HP_CORE_0: number = 5;
/** FIX-1a：芯焰低阈值（5 点中的最后 1 点），仅用于 CORE_LOW 单次提示，不改任何 balance 数值 */
export const HP_CORE_LOW: number = 1;
export const T_UNDO: number = 3;
export const K_UNDO: number = 0.7;
export const T_INPUTLOCK: number = 0.150;   // 150 ms，转为秒由 tick 推进
export const U_EDGE: number = 0.90;
export const N_GUARD_MAX: number = 12;
export const N_ENEMY_MAX: number = 18;
export const N_ALL_MAX: number = 54;
export const T_SESSION_MAX: number = 240;

/** 顶层状态合法迁移表（01 §2.1；TS-07 非法迁移须被拒绝且不改状态） */
const TRANSITIONS: string[] = [
  'BOOT>MAIN_MENU',
  'MAIN_MENU>RUNNING',
  'RUNNING>PAUSED',
  'RUNNING>RESULT',
  'PAUSED>RUNNING',
  'PAUSED>MAIN_MENU',
  'RESULT>RUNNING',
  'RESULT>MAIN_MENU',
  // R-01：设置浮层仅从 MAIN_MENU / PAUSED 进入，且只能返回来源态
  'MAIN_MENU>SETTINGS',
  'PAUSED>SETTINGS',
  'SETTINGS>MAIN_MENU',
  'SETTINGS>PAUSED'
];

export class SessionState {
  topState: TopState = TopState.BOOT;
  subState: SubState = SubState.IDLE;
  /** WAVE_ACTIVE 与 IDLE/SELECTING/PLACING 并行叠加（01 §2.1） */
  waveActive: boolean = false;
  outcome: Outcome = Outcome.NONE;

  L: number = L0;
  hpCore: number = HP_CORE_0;
  /** FIX-1a：CORE_LOW 已提示标志；首次跌至 HP_CORE_LOW 后置位，reset()/startRun() 清零 */
  coreLowNotified: boolean = false;
  waveIndex: number = 1;
  waveTimeLeft: number = 0;
  intermissionLeft: number = 0;
  sessionTime: number = 0;       // 累计 RUNNING 时间（不含 PAUSED）
  waveElapsed: number = 0;       // 当前波内 spawn 窗口相对秒
  spawnCursor: number = 0;
  selectedGid: string = '';
  unlockedGids: string[] = [];

  cells: CellState[] = [];
  guards: GuardInstance[] = [];
  eroders: EroderInstance[] = [];
  fx: FxInstance[] = [];
  /** F-A：同屏原位光露凝晶（纯增量奖励，不改基础产光） */
  dews: DewInstance[] = [];
  /** 部署冷却 CD_left，按 GUARDS 顺序（与 atkRate 严格区分，02 §1.3） */
  cooldowns: number[] = [];
  /** FIX-1b：上一 tick 末的冷却镜像（同序），供 CD_READY 边沿检测与 QA 复核 */
  cooldownPrev: number[] = [];
  /** F-B 波次来袭预告（非模态，点按穿透；advanceTimers 递减，不改玩法） */
  waveIntroLeft: number = 0;
  waveIntroText: string = '';
  waveIntroLanes: boolean[] = [];

  inputLockLeft: number = 0;     // 落子后 150 ms 输入锁（EC-04）
  rejectFlash: number = 0;       // 灰闪剩余 [s]
  lastReject: RejectReason = RejectReason.NONE;
  teachingText: string = '';
  teachingLeft: number = 0;
  resultNote: string = '';       // '超时收束' 等异常标注（EC-10 / W-E09）

  profile: QualityProfile = QualityProfile.NORMAL;
  reduceMotion: boolean = false;
  /** R-01：玩家触觉开关（与 Haptics.setEnabled 同步；默认开） */
  hapticsEnabled: boolean = true;
  /** R-01：玩家 AOD 请求（经 GameLoop.resolveProfile 生效，非绕过档位解析） */
  aodRequested: boolean = false;
  /** R-01：设置浮层返回目标（进入时记录来源态 MAIN_MENU / PAUSED） */
  settingsReturnState: TopState = TopState.MAIN_MENU;
  /** 文本缩放档，仅允许 {1.00, 1.15, 1.30}（ux §9.3(a) / C2 硬要求） */
  textScale: number = TEXT_SCALES[0];
  /** 首次进入 RUNNING 显示状态图例（ux §9.3(d)），仅一次；本原型进程内标记 */
  private legendSeen: boolean = false;
  legendLeft: number = 0;
  layoutDegraded: boolean = false;
  /** 触控降级 / k_s 越界上报文本（QA 可读取，见 geometry.getDegradeReport） */
  degradeReport: string = '';
  /** 二次确认待执行动作（'RESTART' / 'TO_MENU' / ''），ux §6.4 */
  confirmPending: string = '';

  hudShiftX: number = 0;
  hudShiftY: number = 0;
  private burninClock: number = 0;

  /** 输入命令队列：帧内步骤 1 由 gameLoop 消费（唯一时间源） */
  pendingCommands: InputCommand[] = [];
  private uidSeq: number = 0;

  constructor() {
    this.reset();
  }

  /** 完整重置（AC-01 / SM-E2E-12）：无上局实体 / 粒子 / 冷却 / 撤销栈残留 */
  reset(): void {
    this.topState = TopState.BOOT;
    this.subState = SubState.IDLE;
    this.waveActive = false;
    this.outcome = Outcome.NONE;
    this.L = L0;
    this.hpCore = HP_CORE_0;
    this.coreLowNotified = false; // FIX-1a：每局仅提示一次 CORE_LOW
    this.waveIndex = 1;
    this.waveTimeLeft = 0;
    this.intermissionLeft = 0;
    this.sessionTime = 0;
    this.waveElapsed = 0;
    this.spawnCursor = 0;
    this.selectedGid = '';
    this.unlockedGids = unlockedGidsForWave(1);
    this.cells = [];
    for (let i = 0; i < N_GUARD_MAX; i++) {
      const c: CellState = { occupantUid: 0, placedAt: 0, costPaid: 0 };
      this.cells.push(c);
    }
    this.guards = [];
    this.eroders = [];
    this.fx = [];
    this.dews = [];
    this.waveIntroLeft = 0;
    this.waveIntroText = '';
    this.waveIntroLanes = [false, false, false, false, false, false];
    this.cooldowns = [];
    this.cooldownPrev = [];
    for (let i = 0; i < GUARDS.length; i++) {
      this.cooldowns.push(0);
      this.cooldownPrev.push(0); // FIX-1b：上一值随完整重置一起清零
    }
    this.inputLockLeft = 0;
    this.rejectFlash = 0;
    this.lastReject = RejectReason.NONE;
    this.teachingText = '';
    this.teachingLeft = 0;
    this.resultNote = '';
    this.confirmPending = '';
    this.degradeReport = '';
    // R-01：设置偏好（profile/reduceMotion/textScale/hapticsEnabled/aodRequested）
    // 刻意在 reset() 中保留（用户偏好跨局延续），仅返回目标复位
    this.settingsReturnState = TopState.MAIN_MENU;
    this.legendLeft = 0;
    // legendSeen 不随 reset 清空：首次图例每安装周期只显示一次（ux §9.3(d)）
    this.hudShiftX = 0;
    this.hudShiftY = 0;
    this.burninClock = 0;
    this.pendingCommands = [];
    this.uidSeq = 0;
  }

  /** 开局（MAIN_MENU → RUNNING），完整重置后初始化波 1 */
  startRun(): void {
    const profile: QualityProfile = this.profile;
    const reduce: boolean = this.reduceMotion;
    const textScale: number = this.textScale;
    const degraded: boolean = this.layoutDegraded;
    this.reset();
    this.profile = profile;
    this.reduceMotion = reduce;
    this.textScale = textScale;
    this.layoutDegraded = degraded;
    // 完整重置后经合法迁移链开局：BOOT → MAIN_MENU → RUNNING（TS-07）
    // （reset() 把状态置回 BOOT；DIRECT 赋值会绕过迁移表，故此处走 transition）
    this.transition(TopState.MAIN_MENU);
    this.transition(TopState.RUNNING);
    this.subState = SubState.IDLE;
    this.unlockedGids = unlockedGidsForWave(1);
    this.enterWave(1);
    // ux §9.3(d)：首次进入 RUNNING 显示状态图例 ≤3s；教学短句待其消隐后再显示
    if (!this.legendSeen) {
      this.legendLeft = 3.0;
      this.legendSeen = true;
      this.teachingLeft = 0;
    }
  }

  /** 文本档设置：钳制到 3 档之一（ux §9.3(a)），非法值就近取档 */
  setTextScale(v: number): void {
    let best: number = TEXT_SCALES[0];
    let bestD: number = Math.abs(v - TEXT_SCALES[0]);
    for (let i = 1; i < TEXT_SCALES.length; i++) {
      const d: number = Math.abs(v - TEXT_SCALES[i]);
      if (d < bestD) { best = TEXT_SCALES[i]; bestD = d; }
    }
    this.textScale = best;
  }

  /** R-01：文本档循环 1.00→1.15→1.30→1.00，钳制表仍是唯一档位来源 */
  cycleTextScale(): number {
    let idx: number = 0;
    for (let i = 0; i < TEXT_SCALES.length; i++) {
      if (Math.abs(this.textScale - TEXT_SCALES[i]) < 1e-6) { idx = i; break; }
    }
    this.textScale = TEXT_SCALES[(idx + 1) % TEXT_SCALES.length];
    return this.textScale;
  }

  /** R-01：打开设置浮层——仅 MAIN_MENU / PAUSED 可达，记录来源态供返回 */
  openSettings(): boolean {
    if (this.topState !== TopState.MAIN_MENU && this.topState !== TopState.PAUSED) {
      return false;
    }
    const from: TopState = this.topState;
    if (!this.transition(TopState.SETTINGS)) { return false; }
    this.settingsReturnState = from;
    this.selectedGid = '';
    this.subState = SubState.IDLE;
    this.confirmPending = '';
    return true;
  }

  /** R-01：关闭设置浮层——回到来源态；来源态不在迁移表则拒绝、不改状态 */
  closeSettings(): boolean {
    if (this.topState !== TopState.SETTINGS) { return false; }
    return this.transition(this.settingsReturnState);
  }

  /** 点按任意处 / ≤3s 自动消隐状态图例；消隐后才显示开局教学短句 */
  dismissLegend(): void {
    if (this.legendLeft <= 0) { return; }
    this.legendLeft = 0;
    if (this.waveIndex === 1 && this.teachingText.length > 0) {
      this.teachingLeft = 2.0;
    }
  }

  /** 进入指定波（重置 spawn 游标与波时，不重置光露 / 芯焰 / 格位） */
  enterWave(index: number): void {
    this.waveIndex = index;
    const w = WAVES[index - 1];
    this.waveTimeLeft = w.duration;
    this.waveElapsed = 0;
    this.spawnCursor = 0;
    this.waveActive = true;
    this.subState = SubState.IDLE;
    this.unlockedGids = unlockedGidsForWave(index);
    // R-02 / F-A / F-C：波 1 教学短句 ≤12 字，含「收凝晶」提示（小屏避免被 fitText 截断）
    this.teachingText = index === 1 ? '先产光 · 收凝晶' :
      (index === 2 ? '直射打不动甲，试拦停或集火' :
        (index === 3 ? '多弧道齐发，用减速与分兵' : ''));
    this.teachingLeft = this.teachingText.length > 0 ? 2.0 : 0;
    // F-B 波次来袭预告：非模态（点按穿透照常生效），1.8 s 短横幅 + 外沿弧道提示符
    this.waveIntroLeft = 1.8;
    // art/06 §0.3 / §3.1：横幅实际值优先 ≤6 字、12 字为绝对上限。
    // 'N波 M体' 在 5 波最坏（16 体）仍为 6 字符，避免 130% 档被 fitText 截断。
    this.waveIntroText = index.toString() + '波 ' +
      waveBodyCount(w).toString() + '体';
    const lanes: boolean[] = [false, false, false, false, false, false];
    for (let i = 0; i < w.spawns.length; i++) {
      if (w.spawns[i].t <= 3) {
        const ln: number = w.spawns[i].lane;
        if (ln >= 0 && ln < lanes.length) { lanes[ln] = true; }
      }
    }
    this.waveIntroLanes = lanes;
  }

  /** 进入 3 s 波间喘息（波次结束条件：cursor 完成 ∧ N_enemy = 0，§4.1） */
  enterIntermission(): void {
    this.waveActive = false;
    this.subState = SubState.WAVE_INTERMISSION;
    this.intermissionLeft = T_INTERMISSION;
  }

  nextWaveOrResult(): void {
    if (this.waveIndex >= WAVE_COUNT) {
      // 第 5 波清空且 HP>0 → WIN 由 gameLoop 步骤 8 仲裁，此处不直接改状态
      return;
    }
    this.enterWave(this.waveIndex + 1);
  }

  /** 顶层状态迁移；非法迁移拒绝且不改状态（TS-07） */
  transition(to: TopState): boolean {
    const key: string = this.topState + '>' + to;
    let ok: boolean = false;
    for (let i = 0; i < TRANSITIONS.length; i++) {
      if (TRANSITIONS[i] === key) { ok = true; break; }
    }
    if (!ok) { return false; }
    this.topState = to;
    if (to === TopState.PAUSED) {
      // 冻结语义由 gameLoop 实现（不推进 Δt）；此处只清临时交互态
      this.selectedGid = '';
      this.subState = SubState.IDLE;
    }
    return true;
  }

  nextUid(): number {
    this.uidSeq += 1;
    return this.uidSeq;
  }

  /** 同屏动态实体合计（GDD F-8）；F-A 结晶计入 N_all，参与 spawn 限流 */
  nAll(): number {
    return this.guards.length + this.eroders.length + this.fx.length + this.dews.length;
  }

  /** 找出某格的守卫实例下标，无则 -1 */
  guardIndexAt(cellIndex: number): number {
    for (let i = 0; i < this.guards.length; i++) {
      if (this.guards[i].cellIndex === cellIndex) { return i; }
    }
    return -1;
  }

  /** 冷却剩余（按 gid），未找到返回 0 */
  cooldownOf(gid: string): number {
    for (let i = 0; i < GUARDS.length; i++) {
      if (GUARDS[i].gid === gid) { return this.cooldowns[i]; }
    }
    return 0;
  }

  setCooldown(gid: string, value: number): void {
    for (let i = 0; i < GUARDS.length; i++) {
      if (GUARDS[i].gid === gid) { this.cooldowns[i] = value; return; }
    }
  }

  /** 添加特效；越界 / 超限直接不入队（粒子 ≤40、fx ≤24，art/04 §5.1） */
  addFx(kind: FxKind, cx: number, cy: number, ttl: number, rho: number,
        color: string, text: string): void {
    if (this.fx.length >= MAX_FX || this.fx.length >= MAX_PARTICLES) { return; }
    const f: FxInstance = {
      uid: this.nextUid(), kind: kind, cx: cx, cy: cy,
      ttl: ttl, ttlMax: ttl, rho: rho, color: color, text: text
    };
    this.fx.push(f);
  }

  /**
   * F-A：产光守卫原位凝出一枚菱形结晶（纯增量奖励，不改基础产光 / 不改 GDD 经济）。
   * 超过 MAX_DEW 淘汰最旧一枚；PAUSED / 后台 dt=0 时 gameLoop 不调用本方法 → 无离线收益。
   */
  addDew(cellIndex: number, gid: string, cx: number, cy: number,
         amount: number, ttl: number): void {
    if (this.dews.length >= MAX_DEW) { this.dews.splice(0, 1); }
    const d: DewInstance = {
      uid: this.nextUid(), cellIndex: cellIndex, gid: gid, amount: amount,
      ttl: ttl, ttlMax: ttl, cx: cx, cy: cy
    };
    this.dews.push(d);
  }

  /**
   * FIX-12 / BUG-12：守卫被移除（撤销 / 侵蚀蚀穿 / 销毁）时，同步清除该格全部凝晶。
   * 结晶只允许存在于已占用守卫环格（F-A / input.ts 点按优先收取）；若守卫消失而结晶残留，
   * 空格点按会被判成 COLLECT_DEW 并凭空入账 +5，破坏「结晶只出现在已占用守卫环格」契约。
   * 逆序 splice 不漏项；不触碰 L / hpCore / cooldowns，纯实体清理。
   */
  purgeDewAtCell(cellIndex: number): void {
    for (let i = this.dews.length - 1; i >= 0; i--) {
      if (this.dews[i].cellIndex === cellIndex) { this.dews.splice(i, 1); }
    }
  }

  markReject(reason: RejectReason): void {
    this.lastReject = reason;
    this.rejectFlash = 0.18; // ≤180 ms 单动效
  }

  /**
   * 只读值投影（01 §3.3）。cellDefs / buttons 由 GameController 注入，
   * 使 state 不依赖 geometry，保持 L3 层单向依赖（ADR-005 / 00 §3.4）。
   */
  snapshot(cellDefs: CellDef[], buttons: BtnDef[]): SessionSnapshot {
    const cds: number[] = [];
    for (let i = 0; i < this.unlockedGids.length; i++) {
      cds.push(this.cooldownOf(this.unlockedGids[i]));
    }
    const snap: SessionSnapshot = {
      topState: this.topState,
      subState: this.subState,
      waveActive: this.waveActive,
      outcome: this.outcome,
      L: this.L,
      hpCore: Math.max(0, this.hpCore), // EC-14：展示值钳制 ≥0
      waveIndex: this.waveIndex,
      waveTimeLeft: this.waveTimeLeft,
      intermissionLeft: this.intermissionLeft,
      sessionTime: this.sessionTime,
      spawnCursor: this.spawnCursor,
      selectedGid: this.selectedGid,
      unlockedGids: this.unlockedGids,
      cells: this.cells,
      guards: this.guards,
      eroders: this.eroders,
      fx: this.fx,
      dews: this.dews,
      cellDefs: cellDefs,
      buttons: buttons,
      cooldowns: cds,
      nAll: this.nAll(),
      profile: this.profile,
      reduceMotion: this.reduceMotion,
      hapticsEnabled: this.hapticsEnabled,
      aodRequested: this.aodRequested,
      textScale: this.textScale,
      legendLeft: this.legendLeft,
      hudShiftX: this.hudShiftX,
      hudShiftY: this.hudShiftY,
      teachingText: this.teachingLeft > 0 ? this.teachingText : '',
      resultNote: this.resultNote,
      rejectFlash: this.rejectFlash,
      layoutDegraded: this.layoutDegraded,
      confirmPending: this.confirmPending,
      waveIntroLeft: this.waveIntroLeft,
      waveIntroText: this.waveIntroText,
      waveIntroLanes: this.waveIntroLanes
    };
    return snap;
  }

  /** 防烧屏微移：每 60–120 s 在 ±2 vp 内循环，幅度 < 布局栅格（art/04 §5.4） */
  advanceBurnin(dt: number): void {
    this.burninClock += dt;
    if (this.burninClock >= HUD_SHIFT_PERIOD_S) {
      this.burninClock = 0;
      // 四相位循环，位移恒 ≤2 vp
      if (this.hudShiftX === 0 && this.hudShiftY === 0) {
        this.hudShiftX = HUD_SHIFT_VP; this.hudShiftY = 0;
      } else if (this.hudShiftX > 0) {
        this.hudShiftX = 0; this.hudShiftY = HUD_SHIFT_VP;
      } else if (this.hudShiftY > 0) {
        this.hudShiftX = -HUD_SHIFT_VP; this.hudShiftY = 0;
      } else {
        this.hudShiftX = 0; this.hudShiftY = 0;
      }
    }
  }
}
