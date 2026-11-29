/**
 * 《夜圃》S1 / S3 / S5 / S6 / S7 / S10 · 唯一 tick 源与帧调度（游戏核心）
 *
 * 权威来源：design/gdd/01-core-loop.md §2.3（帧内 9 步）/ §4 F-1…F-8 / §5 EC-01…14
 *           design/gdd/02-units.md §5（停驻 / 侵蚀 / 克制结算顺序）
 *           design/gdd/03-economy-waves.md §2（经济）/ §4（5 波）/ §6（胜负）/
 *                                   §8 W-E01…E14 / §9 E-1…E-8
 *           design/gdd/00-system-map.md §3.4（单一 tick，禁止各模块自起定时器）
 *           design/art/04-asset-spec-and-audio.md §5.1–5.3（帧预算 / 三档降级）
 *
 * 【ADR-003】事件驱动帧调度：默认 setTimeout 递归链（纯 ArkTS，零平台风险），
 *   displaySync（@kit.ArkGraphics2D）作为一行可切换增强，需真机验证手表端可达帧率。
 *   无动画停循环、波间 500 ms 静态刷新、PAUSED / 后台 / 灭屏冻结一切。
 *
 * 【ADR-005】全部状态变更集中在 tick() 内，帧内 9 步顺序固定不可调换；
 *   步骤 3–7 读同一 Δt；取整（floor）与 clamp 只在经济接口一处。
 *
 * 【零平台依赖】本文件不 import 任何 @kit / @ohos 模块，只依赖 ArkTS 语言能力，
 *   因此 QA GATE-L1 的纯函数单测可在无 SDK 环境注入虚拟 Δt 直接跑。
 */
import {
  TopState, SubState, Outcome, Ring, EroderPhase, GuardInstance, EroderInstance,
  GuardDef, EroderDef, GuardRole, InputCommand, InputCmdKind, RejectReason,
  SessionSnapshot, QualityProfile, FxKind, CellDef, Point, WaveDef, SpawnEvent,
  DewInstance
} from './types';
import {
  SessionState, P_BASE, L_MAX, HP_CORE_LOW, T_UNDO, K_UNDO, T_INPUTLOCK,
  N_GUARD_MAX, N_ENEMY_MAX, N_ALL_MAX, T_SESSION_MAX
} from './state';
import { Geometry } from './geometry';
import { InputRouter } from './input';
import { Haptics, SfxEvent } from './haptics';
import { findGuard, findEroder } from './units';
import { WAVE_COUNT, L_WAVE, waveAt } from './waves';
import {
  C, U_SPAWN, U_BREAK, FPS_NORMAL, FPS_POWER_SAVE, FPS_AOD, QUIET_FPS,
  STATIC_REFRESH_MS, ANIM_MAX_MS, WAVE_HINT_MS,
  DEW_INTERVAL_S, DEW_TTL_S, DEW_AMOUNT
} from './palette';

/** 停驻外沿偏移 = 半个环格径向宽（02 §5.1：u_stop = u_cell + 0.095） */
const U_STOP_OFFSET: number = 0.095;
/** 减速系数（02 §3.1 G04） */
const S_SLOW: number = 0.4;

/** 唯一时间源的帧调度器（事件驱动，setTimeout 递归链） */
export class FrameScheduler {
  private timerId: number = -1;
  private fps: number = FPS_NORMAL;
  private running: boolean = false;
  private lastMs: number = 0;
  private onFrame: (dt: number) => void = (dt: number) => {};

  setCallback(cb: (dt: number) => void): void { this.onFrame = cb; }
  setFps(fps: number): void { this.fps = fps > 0 ? fps : FPS_NORMAL; }
  getFps(): number { return this.fps; }
  isRunning(): boolean { return this.running; }

  start(): void {
    if (this.running) { return; }
    this.running = true;
    this.lastMs = Date.now();
    this.schedule();
  }

  stop(): void {
    if (this.timerId >= 0) {
      clearTimeout(this.timerId);
      this.timerId = -1;
    }
    this.running = false;
  }

  /**
   * 事件唤醒单帧：输入 / 状态切换后 ≤100 ms 立即产生可见反馈（01 §6.4）。
   * 不依赖异步资源加载；Δt 传 0 → 只重绘不推进模拟，防重复扣费。
   */
  requestSingleFrame(): void {
    if (!this.running) { return; }
    this.onFrame(0);
  }

  private schedule(): void {
    if (!this.running) { return; }
    const interval: number = 1000 / this.fps;
    const self: FrameScheduler = this;
    this.timerId = setTimeout(() => {
      const now: number = Date.now();
      let dt: number = (now - self.lastMs) / 1000;
      self.lastMs = now;
      // Δt 夹取到 [0, 0.55] s：500 ms 静态刷新须完整推进波间倒计时（否则 3 s 喘息被拉长）。
      // 后台恢复导致的巨跳由 freeze()/resume() 重置 lastMs 处理，无需在此硬夹（W-E06 / ADR-003）。
      if (dt < 0) { dt = 0; }
      if (dt > 0.55) { dt = 0.55; }
      self.onFrame(dt);
      self.schedule();
    }, interval);
  }
}

/** 帧预算计数器（art/04 §5.1），由 render 的 CanvasDraw 回调 */
export class FrameBudget {
  drawCount: number = 0;
  pathPoints: number = 0;
  l3Count: number = 0;
  reset(): void { this.drawCount = 0; this.pathPoints = 0; this.l3Count = 0; }
  countDraw(): void { this.drawCount += 1; }
  countPath(n: number): void { this.pathPoints += n; }
}

export class GameLoop {
  private state: SessionState;
  private geom: Geometry;
  private input: InputRouter;
  private haptics: Haptics;
  private scheduler: FrameScheduler = new FrameScheduler();
  private budget: FrameBudget = new FrameBudget();
  private renderCallback: (snapshot: SessionSnapshot) => void = (s: SessionSnapshot) => {};
  private snapshotProvider: () => SessionSnapshot = () => {
    return this.state.snapshot(this.geom.getCells(), []);
  };

  /** 平台注入的环境量（由 Index.ets 读取 batteryInfo 后传入，本文件不 import 平台 API） */
  private batterySoc: number = 100;
  private systemPowerSave: boolean = false;
  private aodRequested: boolean = false;
  private manualProfile: QualityProfile | null = null;
  /** 静止计时（≥5 s 触发省电档，art/04 §5.3） */
  private idleSeconds: number = 0;
  private lastFrameProfile: QualityProfile = QualityProfile.NORMAL;
  /** FIX-1c/1d：单帧事件限流标志，step5Guards 每帧复位，防多守卫命中刷事件 */
  private fireSingleThisFrame: boolean = false;
  private slowThisFrame: boolean = false;

  constructor(state: SessionState, geom: Geometry, input: InputRouter, haptics: Haptics) {
    this.state = state;
    this.geom = geom;
    this.input = input;
    this.haptics = haptics;
    const loop: GameLoop = this;
    this.scheduler.setCallback((dt: number) => { loop.tick(dt); });
  }

  setRenderCallback(cb: (snapshot: SessionSnapshot) => void): void { this.renderCallback = cb; }
  setSnapshotProvider(cb: () => SessionSnapshot): void { this.snapshotProvider = cb; }
  getBudget(): FrameBudget { return this.budget; }
  getScheduler(): FrameScheduler { return this.scheduler; }

  setBatterySoc(soc: number): void { this.batterySoc = soc; }
  setSystemPowerSave(on: boolean): void { this.systemPowerSave = on; }
  setAodRequested(on: boolean): void {
    this.aodRequested = on;
    this.state.aodRequested = on; // R-01：单一真值源同步，UI / 外部注入同口径
  }
  setReduceMotion(on: boolean): void { this.state.reduceMotion = on; }
  setProfileOverride(p: QualityProfile | null): void { this.manualProfile = p; }
  markActivity(): void { this.idleSeconds = 0; }

  /** 启动（BOOT → MAIN_MENU 后由 GameController 调用） */
  start(): void { this.scheduler.start(); }

  /**
   * 输入唤醒：非 RUNNING 状态帧循环已停止，点按必须能直接驱动一次 tick(0)
   * （只处理命令 + 重绘，不推进模拟），保证 ≤100 ms 反馈且可重新进入 RUNNING。
   */
  pump(): void { this.tick(0); }

  /** 停止帧循环（后台 / 灭屏 / 销毁；C6 官方要求） */
  stop(): void {
    this.scheduler.stop();
    this.haptics.stopAll();
  }

  /** 冻结（失焦 / 灭屏 / 长按芯灯）→ PAUSED，保留一帧静态快照 */
  freeze(): void {
    if (this.state.topState === TopState.RUNNING) {
      this.state.transition(TopState.PAUSED);
    }
    this.input.reset();
    this.scheduler.stop();
    this.haptics.stopAll();
    this.renderOnce(); // 保留一帧静态画面（UX-E09）
  }

  /** 用户「继续」：回前台不自动恢复、不补算离线 Δt（EC-08） */
  resume(): void {
    if (this.state.topState !== TopState.PAUSED) { return; }
    this.state.transition(TopState.RUNNING);
    this.idleSeconds = 0;
    this.scheduler.start();
    this.renderOnce();
  }

  /** 立即重绘一帧（不推进模拟），保证 ≤100 ms 输入反馈 */
  renderOnce(): void {
    this.renderCallback(this.snapshotProvider());
  }

  /** 是否存在活跃威胁（蚀体 / 特效 / 凝晶），用于静止降档与安静帧判定（BUG-07） */
  private hasActiveThreat(): boolean {
    const s: SessionState = this.state;
    return s.eroders.length > 0 || s.fx.length > 0 || s.dews.length > 0;
  }

  /**
   * 解析档位（art/04 §5.3）：AOD > POWER_SAVE > NORMAL。
   * 已确认触发源：batteryInfo.batterySOC（C12）；静止 5 s。
   * powerMode.isPowerSaveMode() 未完全确认 → 由 Index 注入布尔，默认 false。
   * BUG-07：电量 ≤30 / 系统省电**强制**降档；「静止 5 s」仅在无活跃威胁
   *   （eroders/fx/dews 全空）时才生效，避免波次正在打时整局被压到 20fps。
   */
  resolveProfile(): QualityProfile {
    if (this.manualProfile !== null) { return this.manualProfile; }
    if (this.aodRequested) { return QualityProfile.AOD; }
    if (this.batterySoc <= 30 || this.systemPowerSave) { return QualityProfile.POWER_SAVE; }
    if (this.idleSeconds >= 5 && !this.hasActiveThreat()) {
      return QualityProfile.POWER_SAVE;
    }
    return QualityProfile.NORMAL;
  }

  private applyProfile(p: QualityProfile): void {
    this.state.profile = p;
    let fps: number = FPS_NORMAL;
    if (p === QualityProfile.POWER_SAVE) { fps = FPS_POWER_SAVE; }
    if (p === QualityProfile.AOD) { fps = FPS_AOD; }
    // BUG-07 安静帧：waveActive 但场上无蚀体 / 特效 / 凝晶时以 QUIET_FPS=15 运行；
    // 一旦出现战斗实体，下一 tick 立即恢复 30fps。
    if (p === QualityProfile.NORMAL && this.state.waveActive && !this.hasActiveThreat()) {
      fps = QUIET_FPS;
    }
    this.scheduler.setFps(fps);
    this.lastFrameProfile = p;
  }

  /**
   * 唯一 tick：帧内 9 步顺序固定（01 §2.3），步骤 3–7 读同一 Δt。
   * Δt = 0 时只执行步骤 1 / 2 / 9（输入反馈 + 重绘），不推进任何模拟。
   */
  tick(dt: number): void {
    // 档位判定与静止计时（dt=0 不推进）
    if (dt > 0) { this.idleSeconds += dt; }
    const profile: QualityProfile = this.resolveProfile();
    this.applyProfile(profile);

    // 1. 输入分发（S2）
    const hadInput: boolean = this.step1Input();
    if (hadInput) { this.idleSeconds = 0; }

    // 输入可能把状态切回 RUNNING（开始 / 继续 / 重开）；帧循环此前已停，
    // 此处统一重启，保证 pump() 唤醒后模拟能继续推进。
    if (this.state.topState === TopState.RUNNING && !this.scheduler.isRunning()) {
      this.scheduler.start();
    }

    // PAUSED / MAIN_MENU / RESULT / BOOT / SETTINGS(R-01)：冻结模拟，只提交渲染（步骤 9）
    if (this.state.topState !== TopState.RUNNING) {
      this.step9Render();
      this.decideLoop();
      return;
    }

    if (dt > 0) {
      // 2. 部署 / 撤销结算（S3/S9）—— 已在步骤 1 的命令队列内按序处理
      //    此处保留显式步骤位，便于 TS-05 断言 1→9 顺序
      this.step2Settle();
      // 3. 光露产出（S3）
      this.step3Economy(dt);
      // 4. 波次导演（S6）
      this.step4Waves(dt);
      // 5. 守卫行为（S4/S5）
      this.step5Guards(dt);
      // 6. 蚀体推进（S5）
      this.step6Advance(dt);
      // 7. 击退结算（S3/S5）
      this.step7Repel();
      // 8. 胜负仲裁（S7）—— 先 WIN 后 LOSE
      this.step8Arbitrate();
      // 通用计时（冷却 / 输入锁 / 撤销窗口 / fx / 教学 / 防烧屏）
      this.advanceTimers(dt);
    }

    // 9. 渲染提交（S8，只读快照）
    this.step9Render();
    // dt=0（pump 输入唤醒）不改变调度状态，避免刚 start() 又被 decideLoop 停掉
    if (dt > 0) { this.decideLoop(); }
  }

  /** 事件驱动：无动画且无动态实体 → 停循环；波间 / 静态态 → 500 ms 静态刷新 */
  private decideLoop(): void {
    const s: SessionState = this.state;
    if (s.topState !== TopState.RUNNING) {
      // 非 RUNNING 只需一帧静态；停循环（输入经 pump() 唤醒，不依赖帧循环）
      this.scheduler.stop();
      return;
    }
    // 波间 3 s 喘息仍需 tick 推进倒计时 → 500 ms 静态刷新，不能停循环
    if (s.subState === SubState.WAVE_INTERMISSION) {
      this.scheduler.setFps(1000 / STATIC_REFRESH_MS);
      return;
    }
    // F-A：场上有光露凝晶时不能停循环，否则 ttl 不再递减（结晶会永久驻留）
    const staticNow: boolean = !s.waveActive && s.eroders.length === 0 &&
      s.fx.length === 0 && s.dews.length === 0;
    if (staticNow) {
      // 完全静止且无动画：停循环（ADR-003 / F-8），下一帧由输入 pump() 唤醒
      this.scheduler.stop();
      return;
    }
    this.applyProfile(this.lastFrameProfile);
  }

  // -------------------------------------------------------------------------
  // 步骤 1：输入分发（消费本帧点按 / 长按事件，含输入锁与边缘抑触）
  // -------------------------------------------------------------------------
  private step1Input(): boolean {
    const cmds: InputCommand[] = this.state.pendingCommands;
    if (cmds.length === 0) { return false; }
    // EC-04：落子后 150 ms 内忽略后续事件（输入锁由唯一 tick 递减）
    const locked: boolean = this.state.inputLockLeft > 0;
    for (let i = 0; i < cmds.length; i++) {
      const c: InputCommand = cmds[i];
      // F-A：COLLECT_DEW 与 PLACE_AT 同样受 150 ms 输入锁约束（EC-04）
      if (locked && (c.kind === InputCmdKind.SELECT_GUARD || c.kind === InputCmdKind.PLACE_AT ||
          c.kind === InputCmdKind.UNDO_AT || c.kind === InputCmdKind.COLLECT_DEW)) { continue; }
      this.dispatch(c);
    }
    this.state.pendingCommands = [];
    return true;
  }

  private dispatch(c: InputCommand): void {
    const s: SessionState = this.state;
    switch (c.kind) {
      case InputCmdKind.START_GAME:
        s.startRun(); // 内部已完成 BOOT → MAIN_MENU → RUNNING 合法迁移链
        this.scheduler.start();
        this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
        break;
      case InputCmdKind.SELECT_GUARD:
        this.selectGuard(c.gid);
        break;
      case InputCmdKind.CANCEL_SELECT:
        if (s.subState === SubState.SELECTING) {
          s.selectedGid = '';
          s.subState = SubState.IDLE;
        }
        break;
      case InputCmdKind.PLACE_AT:
        this.placeAt(c.cellIndex);
        break;
      case InputCmdKind.COLLECT_DEW:
        this.collectDew(c.cellIndex);
        break;
      case InputCmdKind.UNDO_AT:
        this.undoAt(c.cellIndex);
        break;
      case InputCmdKind.SHOW_HINT:
        this.showHint(c.gid);
        break;
      case InputCmdKind.CANCEL_CONFIRM:
        s.confirmPending = ''; // 默认焦点「取消」，清除待确认动作
        break;
      case InputCmdKind.PAUSE:
        this.freeze();
        break;
      case InputCmdKind.RESUME:
        this.resume();
        break;
      case InputCmdKind.RESTART:
        this.handleRestart();
        break;
      case InputCmdKind.TO_MENU:
        this.handleToMenu();
        break;
      case InputCmdKind.SKIP_INTERMISSION:
        // W-E02：提前进入下一波，不额外奖励、不补偿产光时间
        if (s.subState === SubState.WAVE_INTERMISSION) {
          s.intermissionLeft = 0;
          s.nextWaveOrResult();
          this.haptics.emit(SfxEvent.SPAWN, s.profile);
        }
        break;
      // -------------------------------------------------------------------
      // R-01：设置浮层命令。全部只改玩家偏好 / 顶层态，不触碰任何 balance
      // 数值、tick 九步顺序、波次 / 经济 / 胜负逻辑；AOD 请求仍走既有
      // resolveProfile() 档位解析（manualProfile > AOD > 省电 > 静止 > NORMAL）。
      // -------------------------------------------------------------------
      case InputCmdKind.OPEN_SETTINGS:
        if (s.openSettings()) { this.haptics.emit(SfxEvent.UI_FOCUS, s.profile); }
        break;
      case InputCmdKind.CLOSE_SETTINGS:
        if (s.closeSettings()) { this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile); }
        break;
      case InputCmdKind.CYCLE_TEXT_SCALE:
        s.cycleTextScale();
        this.haptics.emit(SfxEvent.UI_FOCUS, s.profile);
        break;
      case InputCmdKind.TOGGLE_REDUCE_MOTION:
        s.reduceMotion = !s.reduceMotion;
        this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
        break;
      case InputCmdKind.TOGGLE_HAPTICS:
        s.hapticsEnabled = !s.hapticsEnabled;
        this.haptics.setEnabled(s.hapticsEnabled);
        // 关闭触觉后不再有确认振动；开启时用 confirm 反馈当前状态
        if (s.hapticsEnabled) { this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile); }
        break;
      case InputCmdKind.TOGGLE_AOD:
        this.setAodRequested(!this.state.aodRequested);
        this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
        break;
      default:
        break;
    }
  }

  /** ux §6.4：PAUSED 中重开 / 返回主菜单需二次确认；RESULT 中无需 */
  private handleRestart(): void {
    const s: SessionState = this.state;
    if (s.confirmPending.length > 0) {
      s.confirmPending = '';
      s.startRun();
      this.scheduler.start();
      this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
      return;
    }
    if (s.topState === TopState.PAUSED) {
      s.confirmPending = 'RESTART';
      return;
    }
    // RESULT：本局已结束，无进度可丢，一键重开
    s.startRun();
    this.scheduler.start();
    this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
  }

  private handleToMenu(): void {
    const s: SessionState = this.state;
    if (s.confirmPending.length > 0) {
      s.confirmPending = '';
      s.reset();
      s.transition(TopState.MAIN_MENU);
      return;
    }
    if (s.topState === TopState.PAUSED) {
      s.confirmPending = 'TO_MENU';
      return;
    }
    if (s.topState === TopState.RESULT) {
      s.reset();
      s.transition(TopState.MAIN_MENU);
    }
  }

  /** 选中 / 取消选中守卫；未解锁或冷却中置灰不响应（U-E06） */
  private selectGuard(gid: string): void {
    const s: SessionState = this.state;
    if (s.unlockedGids.indexOf(gid) < 0) {
      s.markReject(RejectReason.NOT_UNLOCKED);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    if (s.cooldownOf(gid) > 0) {
      s.markReject(RejectReason.COOLDOWN);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    if (s.selectedGid === gid) {
      s.selectedGid = '';
      s.subState = SubState.IDLE;
    } else {
      s.selectedGid = gid;
      s.subState = SubState.SELECTING;
      this.haptics.emit(SfxEvent.UI_FOCUS, s.profile);
    }
  }

  /** U-7 部署约束：L ≥ cost ∧ CD_left = 0 ∧ cell 空 ∧ gid ∈ unlocked */
  private placeAt(cellIndex: number): void {
    const s: SessionState = this.state;
    if (cellIndex < 0 || cellIndex >= N_GUARD_MAX) { return; }
    if (s.selectedGid.length === 0) {
      s.markReject(RejectReason.NO_SELECTION);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    const def: GuardDef | undefined = findGuard(s.selectedGid);
    if (def === undefined) { return; }
    // EC-01：光露不足 → 不扣费、保持 SELECTING、灰闪
    if (s.L < def.cost) {
      s.markReject(RejectReason.INSUFFICIENT_LIGHT);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    // EC-05 / U-E12：已占用格忽略 + 轻提示（输入分发先于移除，同帧点按判占用）
    if (s.cells[cellIndex].occupantUid !== 0) {
      s.markReject(RejectReason.CELL_OCCUPIED);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    if (s.cooldownOf(def.gid) > 0) {
      s.markReject(RejectReason.COOLDOWN);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }
    if (s.unlockedGids.indexOf(def.gid) < 0) {
      s.markReject(RejectReason.NOT_UNLOCKED);
      this.haptics.emit(SfxEvent.DENY, s.profile);
      return;
    }

    // 扣费（同一经济接口）
    s.L = this.clampLight(s.L - def.cost);
    s.setCooldown(def.gid, def.cdPlant);
    const uid: number = s.nextUid();
    const cd: CellDef = this.geom.getCells()[cellIndex];
    const g: GuardInstance = {
      uid: uid, gid: def.gid, cellIndex: cellIndex, lane: cd.lane, ring: cd.ring,
      hp: def.hp, hpMax: def.hp, placedAt: s.sessionTime, costPaid: def.cost,
      atkPhase: 0, hitFlash: 0, actFlash: ANIM_MAX_MS / 1000, dewTimer: 0
    };
    s.guards.push(g);
    s.cells[cellIndex].occupantUid = uid;
    s.cells[cellIndex].placedAt = s.sessionTime;
    s.cells[cellIndex].costPaid = def.cost;
    s.subState = SubState.PLACING;
    s.inputLockLeft = T_INPUTLOCK; // EC-04：150 ms 输入锁

    // 视觉反馈（≤100 ms）：孢子落下 + 格位发光
    s.addFx(FxKind.PLACE, cd.cx, cd.cy, ANIM_MAX_MS / 1000,
      this.geom.getQ() * 0.5, def.color, '');
    this.haptics.emit(SfxEvent.PLACE, s.profile);
    s.subState = SubState.IDLE; // PLACING ≤1 tick
    // BUG-03：部署成功必须清选中，否则 drawNursery 仍画选中辉光而 drawCells 不再高亮
    // 合法空格，且冷却允许时再次点空格会「静默连种」。
    // 各被拒绝分支均提前 return，selectedGid / SELECTING 保持不变（EC-01）。
    s.selectedGid = '';
  }

  /** F-6 撤销：floor(0.7·cost_paid)，受 L_max 钳制，3 s 窗口由 session_time 判定 */
  private undoAt(cellIndex: number): void {
    const s: SessionState = this.state;
    if (cellIndex < 0 || cellIndex >= N_GUARD_MAX) { return; }
    const cell = s.cells[cellIndex];
    if (cell.occupantUid === 0) { return; }
    if (s.sessionTime - cell.placedAt > T_UNDO) { return; }
    const gi: number = s.guardIndexAt(cellIndex);
    if (gi < 0) { return; }
    const refund: number = Math.floor(K_UNDO * cell.costPaid); // 唯一取整点
    s.L = this.clampLight(s.L + refund);
    s.guards.splice(gi, 1);
    s.purgeDewAtCell(cellIndex); // FIX-12：撤销守卫时同步清掉该格原位凝晶，杜绝空格残留结晶
    cell.occupantUid = 0;
    cell.placedAt = 0;
    cell.costPaid = 0;
    // 该种守卫的部署冷却不因撤销重置（防刷）
    const cd: CellDef = this.geom.getCells()[cellIndex];
    s.addFx(FxKind.REPEL, cd.cx, cd.cy, ANIM_MAX_MS / 1000,
      this.geom.getQ() * 0.5, C.dew, '');
    this.haptics.emit(SfxEvent.UI_CONFIRM, s.profile);
  }

  /**
   * F-A 收取原位菱形光露凝晶：命中则 clampLight(L + amount)、移除结晶、
   * 加 FxKind.DEW 特效（菱形收缩 + '+5' 短标）、emit COLLECT、markActivity()。
   * 纯增量奖励，不扣基础产光；PAUSED / 后台 tick(0) 不自动收取（EC-08 无离线收益）。
   */
  private collectDew(cellIndex: number): void {
    const s: SessionState = this.state;
    if (cellIndex < 0) { return; }
    let idx: number = -1;
    for (let i = 0; i < s.dews.length; i++) {
      if (s.dews[i].cellIndex === cellIndex) { idx = i; break; }
    }
    if (idx < 0) { return; }
    const d: DewInstance = s.dews[idx];
    s.L = this.clampLight(s.L + d.amount); // 单一经济接口
    s.dews.splice(idx, 1);
    s.addFx(FxKind.DEW, d.cx, d.cy, ANIM_MAX_MS / 1000,
      this.geom.getQ() * 0.5, C.dew, '+' + d.amount.toString());
    this.haptics.emit(SfxEvent.COLLECT, s.profile);
    this.markActivity();
  }

  private showHint(gid: string): void {
    const s: SessionState = this.state;
    const def: GuardDef | undefined = findGuard(gid);
    s.teachingText = def !== undefined ? def.hint : '长按可撤销（3 秒内）';
    s.teachingLeft = 2.0;
  }

  /** 步骤 2 占位：部署 / 撤销已在步骤 1 的命令队列内按序结算，此处显式保留步骤位 */
  private step2Settle(): void { /* 顺序锚点：TS-05 断言 1→9 */ }

  /**
   * F-4 光露累积：clamp(L + [p_base + Σ p_i]·Δt + Σ r_k + L_wave − Σ c_j, 0, L_max)。
   * F-A：每株存活 PROD 守卫累加 dewTimer，达 DEW_INTERVAL_S 则在自身盏心（环格中心）
   *   原位凝出一枚菱形结晶并 emit PRODUCE。基础被动产光 p_base=0.5 / G01=2.0 与 GDD
   *   全部经济数值不变；本方法只在 tick 的 dt>0 分支调用 → PAUSED / 后台无离线产出（EC-08）。
   *
   * 【收尾 II ② · R-01 修正口径】AOD 是 RUNNING 下 5 fps 的低帧渲染档，**不是 PAUSED**：
   *   step4Waves / step5Guards / step6Advance / step8Arbitrate 都没有 AOD 分支，波次照常
   *   spawn、蚀体照常推进、守卫照常被打。故**基础产光必须按实时 tick 照常累加并入账**
   *   （03 §2.3「p_base 在 RUNNING 且非 PAUSED 的每 tick」与 P3 经济闭环）；AOD 属在线
   *   实时 tick，不产生 EC-08 所禁止的离线收益（EC-08 只管 PAUSED / 后台 dt=0 不补算）。
   *   真正要解决的只有一件事：drawAod() 隐藏凝晶，玩家看不见 / 点不了，结晶会静默
   *   过期丢失 +5。因此 AOD 下**只冻结凝晶生命周期**：不累加 dewTimer、不产新晶、
   *   不 emit PRODUCE、不自动结算；已有结晶的 ttl 由 advanceTimers 冻结（见该方法）。
   *   退出 AOD 后从原 ttl 继续，玩家仍有完整 5 s 收取窗口。
   *   PAUSED / 后台 dt=0 的既有冻结语义完全不变。
   */
  private step3Economy(dt: number): void {
    const s: SessionState = this.state;
    let produce: number = P_BASE;
    for (let i = 0; i < s.guards.length; i++) {
      const g: GuardInstance = s.guards[i];
      const def: GuardDef | undefined = findGuard(g.gid);
      if (def === undefined || def.role !== GuardRole.PROD) { continue; }
      produce += def.produce; // 基础 / 被动产光：AOD 下照常计入（RUNNING 实时 tick）
      // AOD：只包住「凝晶计时 + 产晶」，不冻结产光；不自动结算（EC-08 / 03 §3.2 红线 1）
      if (s.profile !== QualityProfile.AOD) {
        g.dewTimer += dt;
        if (g.dewTimer >= DEW_INTERVAL_S) {
          g.dewTimer -= DEW_INTERVAL_S;
          const cd: CellDef | undefined = this.geom.getCells()[g.cellIndex];
          if (cd !== undefined) {
            s.addDew(g.cellIndex, g.gid, cd.cx, cd.cy, DEW_AMOUNT, DEW_TTL_S);
            this.haptics.emit(SfxEvent.PRODUCE, s.profile);
          }
        }
      }
    }
    s.L = this.clampLight(s.L + produce * dt); // AOD 下照常入账（非离线收益）
  }

  /** 单一经济接口：钳制到 [0, L_max]，溢出丢弃（EC-02） */
  private clampLight(v: number): number {
    if (v < 0) { return 0; }
    if (v > L_MAX) { return L_MAX; }
    return v;
  }

  /** 步骤 4：波次导演。波次结束 ⇔ spawn_cursor 完成 ∧ N_enemy = 0（§4.1 / W-E01） */
  private step4Waves(dt: number): void {
    const s: SessionState = this.state;
    s.sessionTime += dt;

    if (s.subState === SubState.WAVE_INTERMISSION) {
      s.intermissionLeft -= dt;
      if (s.intermissionLeft <= 0) { s.nextWaveOrResult(); }
      return;
    }
    if (!s.waveActive) { return; }

    const w: WaveDef | undefined = waveAt(s.waveIndex);
    if (w === undefined) { return; }
    s.waveElapsed += dt;
    if (s.waveTimeLeft > 0) { s.waveTimeLeft = Math.max(0, s.waveTimeLeft - dt); }

    // E-8 spawn 限流：N_enemy + n ≤ 18 ∧ N_all + n ≤ 54，否则延迟到后续 tick 不丢弃
    while (s.spawnCursor < w.spawns.length) {
      const ev: SpawnEvent = w.spawns[s.spawnCursor];
      if (s.waveElapsed < ev.t) { break; }
      const nEnemy: number = this.countEroders();
      if (nEnemy + ev.count > N_ENEMY_MAX || s.nAll() + ev.count > N_ALL_MAX) {
        break; // 游标暂停推进（EC-09 / W-E04 / W-E06）
      }
      this.spawn(ev);
      s.spawnCursor += 1;
    }

    // 波次结束：cursor 完成 且 场上蚀体清空（清场拖尾 W-E01）
    if (s.spawnCursor >= w.spawns.length && this.countEroders() === 0) {
      s.L = this.clampLight(s.L + L_WAVE); // 波次完成奖励（含第 5 波，仅计结余）
      this.haptics.emit(SfxEvent.WAVE_CLEAR, s.profile);
      if (s.waveIndex >= WAVE_COUNT) {
        // 第 5 波清空 → WIN 由步骤 8 仲裁
        s.waveActive = false;
      } else {
        s.enterIntermission();
      }
    }
  }

  private countEroders(): number { return this.state.eroders.length; }

  /** 生成蚀体实例。G1 裁决 A2：逻辑起点 u=0.86（Δr/T_cross 不变），绘制淡入由 render 处理 */
  private spawn(ev: SpawnEvent): void {
    const s: SessionState = this.state;
    const def: EroderDef | undefined = findEroder(ev.eid);
    if (def === undefined) { return; }
    for (let i = 0; i < ev.count; i++) {
      const e: EroderInstance = {
        uid: s.nextUid(), eid: def.eid, lane: ev.lane, u: U_SPAWN,
        hp: def.hp, hpMax: def.hp, phase: EroderPhase.ADVANCING,
        slowLeft: 0, fadeIn: 0.2, hitFlash: 0, pinnedCell: -1,
        visualSlot: i, visualTotal: ev.count
      };
      s.eroders.push(e);
    }
    // BUG-06 外缘脉冲：原判据 r=0.86R ≤ maxSpawnRadius()=0.90Rs=0.774R 恒 false，
    // 导致 SPAWN 特效永不绘制。改用「涟漪中心落在安全圆内」(r + 0 ≤ Rs)，保持 ρ=0 涟漪。
    // 第二判据是同一约束的确定性写法（不经 sqrt 反算）：ks 默认 0.86 时
    // U_SPAWN·R 与 ks·R 为同一乘积，规避 1e-16 量级浮点误差导致的偶发漏画。
    const axis: number = this.geom.laneAxisDeg(ev.lane);
    const p: Point = this.geom.polar(U_SPAWN, axis);
    const rSpawn: number = U_SPAWN * this.geom.getR();
    if (this.geom.withinSafeCircle(p.x, p.y, 0) || rSpawn <= this.geom.getRs()) {
      s.addFx(FxKind.SPAWN, p.x, p.y, WAVE_HINT_MS / 1000,
        0, C.erosion, '');
    }
    this.haptics.emit(SfxEvent.SPAWN, s.profile);
  }

  /**
   * 步骤 5：守卫行为（02 §5.4 结算顺序：①光环 → ②减速 → ③伤害 → 击退判定）
   * 作用范围限定同弧道；蚀体不跨弧道。
   * 实现：先整体计算本 tick 各守卫的触发次数 fireCount（相位统一推进），
   * 再按「修正 pass → 伤害 pass」两遍结算，保证修正绝不会晚于伤害一帧
   * （02 §5.4 架构约束：否则光环 / 减速出现一帧延迟，TTK 论证失效）。
   *
   * 【FIX-1e / P1 占位】FIRE_AREA：MVP 无范围守卫（G06 属 P1，units.ts 仅 G01–G04），
   *   故此处不 emit FIRE_AREA；SfxEvent 保留该事件 ID，P1 接入范围守卫时在本 pass 补发。
   */
  private step5Guards(dt: number): void {
    const s: SessionState = this.state;
    // FIX-1c/1d：单帧限流复位——同帧多株守卫命中 / 减速最多各发一次事件
    this.fireSingleThisFrame = false;
    this.slowThisFrame = false;
    const defs: GuardDef[] = [];
    const fires: number[] = [];
    for (let i = 0; i < s.guards.length; i++) {
      const g: GuardInstance = s.guards[i];
      const def: GuardDef | undefined = findGuard(g.gid);
      const d: GuardDef = def !== undefined ? def : GameLoop.ZERO_GUARD;
      defs.push(d);
      let n: number = 0;
      if (d.atkRate > 0) {
        g.atkPhase += d.atkRate * dt;
        while (g.atkPhase >= 1) { g.atkPhase -= 1; n += 1; }
      }
      fires.push(n);
    }

    // pass ① 光环修正：MVP 无 AURA 单位（G06 属 P1），保留顺序锚点
    // pass ② 减速修正：SLOW 守卫触发时对同弧道全体施加 s_slow = 0.4 / 3 s
    for (let i = 0; i < s.guards.length; i++) {
      const def: GuardDef = defs[i];
      if (def.role !== GuardRole.SLOW || fires[i] <= 0) { continue; }
      const lane: number = s.guards[i].lane;
      let applied: boolean = false;
      for (let j = 0; j < s.eroders.length; j++) {
        const e: EroderInstance = s.eroders[j];
        if (e.lane === lane) {
          e.slowLeft = Math.max(e.slowLeft, def.slowSeconds);
          applied = true;
        }
      }
      // FIX-1d：仅当确有蚀体被减速才发 SLOW；单帧限流，不因同弧道多体 / 多株而刷屏。
      // durationOf(SLOW)=0（仅事件日志/视觉冗余），视觉仍由 hitFlash + 减速表现独立承载。
      if (applied && !this.slowThisFrame) {
        this.slowThisFrame = true;
        this.haptics.emit(SfxEvent.SLOW, s.profile);
      }
    }

    // pass ③ 伤害结算（SHOT 直射 12 HP/s、SLOW 低频小伤）；BLOCK / PROD 零输出
    for (let i = 0; i < s.guards.length; i++) {
      const def: GuardDef = defs[i];
      if (def.dmg <= 0 || fires[i] <= 0) { continue; }
      for (let k = 0; k < fires[i]; k++) { this.fireAt(s.guards[i], def); }
    }
  }

  /** 零值兜底定义，避免 findGuard 返回 undefined 时引入动态对象 */
  private static readonly ZERO_GUARD: GuardDef = {
    gid: '', name: '', role: GuardRole.BLOCK, cost: 0, cdPlant: 0,
    hp: 1, dmg: 0, atkRate: 0, produce: 0, slowFactor: 0, slowSeconds: 0,
    shapeId: 'D1', color: C.glowTeal, hint: ''
  };

  /** 同弧道射程内（全环格）单体；先判护甲减伤，再扣 hp（02 §5.4） */
  private fireAt(g: GuardInstance, def: GuardDef): void {
    const s: SessionState = this.state;
    let target: number = -1;
    let minU: number = 2;
    for (let j = 0; j < s.eroders.length; j++) {
      const e: EroderInstance = s.eroders[j];
      if (e.lane === g.lane && e.u < minU) { minU = e.u; target = j; }
    }
    if (target < 0) { return; }
    const e: EroderInstance = s.eroders[target];
    const edef: EroderDef | undefined = findEroder(e.eid);
    if (edef === undefined) { return; }
    // a：仅对直射类（SHOT）生效（02 §2.3 第 7 条）
    const a: number = def.role === GuardRole.SHOT ? edef.directReduction : 0;
    e.hp -= def.dmg * (1 - a);
    e.hitFlash = 0.12;
    g.actFlash = ANIM_MAX_MS / 1000;
    this.haptics.emit(SfxEvent.HIT_ENEMY, s.profile);
    // FIX-1c：SHOT 直射真实命中才发 FIRE_SINGLE，单帧最多一次（多株/高攻速不刷屏）。
    // durationOf(FIRE_SINGLE)=0 → 仅事件日志/视觉冗余；视觉由下方 FxKind.HIT 独立承载。
    if (def.role === GuardRole.SHOT && !this.fireSingleThisFrame) {
      this.fireSingleThisFrame = true;
      this.haptics.emit(SfxEvent.FIRE_SINGLE, s.profile);
    }
    // 菱形弹光（视觉冗余），生成点须满足 r + ρ ≤ Rs
    const p: Point = this.geom.polar(e.u, this.geom.laneAxisDeg(e.lane));
    if (this.geom.withinSafeCircle(p.x, p.y, this.geom.getQ() * 0.2)) {
      s.addFx(FxKind.HIT, p.x, p.y, ANIM_MAX_MS / 1000,
        this.geom.getQ() * 0.2, def.color, '');
    }
  }

  /**
   * 步骤 6：蚀体径向推进 / 停驻侵蚀（F-3 / 02 §5.1–5.4 / EC-13）
   * v_eff = v·(1 − s_slow)，u(t+Δt) = u(t) − v_eff·Δt。
   * 抵达有守卫格位 → PINNED 停在 u_stop = u_cell + 0.095，侵蚀 DPS 叠加；
   * 守卫被蚀穿后同帧恢复 ADVANCING（U-E01）。
   */
  private step6Advance(dt: number): void {
    const s: SessionState = this.state;
    for (let j = 0; j < s.eroders.length; j++) {
      const e: EroderInstance = s.eroders[j];
      const edef: EroderDef | undefined = findEroder(e.eid);
      if (edef === undefined) { continue; }
      if (e.fadeIn > 0) { e.fadeIn = Math.max(0, e.fadeIn - dt); }
      if (e.slowLeft > 0) { e.slowLeft = Math.max(0, e.slowLeft - dt); }

      if (e.phase === EroderPhase.PINNED || e.phase === EroderPhase.ERODING) {
        this.erodePinned(e, edef, dt);
        continue;
      }
      // ADVANCING：先判是否抵达有守卫格位的外沿（EC-13 不穿模）
      const pin: number = this.findPinCell(e);
      if (pin >= 0) {
        const cdef: CellDef = this.geom.getCells()[pin];
        const uStop: number = cdef.uCenter + U_STOP_OFFSET;
        // BUG-04：蚀体可能已越过该格外沿（如守卫刚被补种），只许向内贴到 uStop，
        // 绝不向外瞬移；无条件赋值会把已越过者推回外沿。
        e.u = Math.min(e.u, uStop);
        e.pinnedCell = pin;
        e.phase = EroderPhase.ERODING;
        this.erodePinned(e, edef, dt);
        continue;
      }
      // 未停驻：v_eff 推进
      const vEff: number = edef.speed * (e.slowLeft > 0 ? (1 - S_SLOW) : 1);
      e.u -= vEff * dt;
      if (e.u <= U_BREAK) {
        // 突破：扣焰并移除，不反复扣（E-7）
        s.hpCore -= edef.breakDamage;
        s.hpCore = Math.max(0, s.hpCore); // EC-14 展示值钳制
        const p: Point = this.geom.polar(U_BREAK, this.geom.laneAxisDeg(e.lane));
        s.addFx(FxKind.BREAK, p.x, p.y, ANIM_MAX_MS / 1000,
          0, C.warn, '');
        this.haptics.emit(SfxEvent.CORE_DAMAGE, s.profile);
        e.hp = 0; // 由步骤 7 回收（不计击退返还）
        e.pinnedCell = -2; // 标记「突破」，区别于击退
      }
    }
  }

  /** 找同弧道中第一个有守卫、且蚀体已抵达其外沿的格（先 OUTER 后 INNER，EC-13 / U-E09） */
  private findPinCell(e: EroderInstance): number {
    const s: SessionState = this.state;
    const outer: number = this.geom.cellIndex(e.lane, Ring.OUTER);
    const inner: number = this.geom.cellIndex(e.lane, Ring.INNER);
    const order: number[] = [outer, inner];
    for (let i = 0; i < order.length; i++) {
      const ci: number = order[i];
      if (s.cells[ci].occupantUid === 0) { continue; }
      const cdef: CellDef = this.geom.getCells()[ci];
      const uStop: number = cdef.uCenter + U_STOP_OFFSET;
      if (e.u <= uStop && e.u >= cdef.uCenter - U_STOP_OFFSET) { return ci; }
    }
    return -1;
  }

  /** PINNED 侵蚀：多个蚀体 DPS 叠加；守卫蚀穿 → 格位空出、所有停驻者恢复推进 */
  private erodePinned(e: EroderInstance, edef: EroderDef, dt: number): void {
    const s: SessionState = this.state;
    const ci: number = e.pinnedCell;
    if (ci < 0) { return; }
    const gi: number = s.guardIndexAt(ci);
    if (gi < 0) {
      // 守卫已消失：格位空出，该蚀体恢复推进（U-E01 / EC-13）
      e.phase = EroderPhase.ADVANCING;
      e.pinnedCell = -1;
      return;
    }
    const g: GuardInstance = s.guards[gi];
    g.hp -= edef.erodeDps * dt;
    g.hitFlash = 0.12;
    e.phase = EroderPhase.ERODING;
    if (g.hp <= 0) {
      // 守卫被蚀穿：移除 + 空出格位（步骤 5 语义，可立即补种）
      s.guards.splice(gi, 1);
      s.purgeDewAtCell(ci); // FIX-12：守卫被侵蚀销毁时同步清掉该格凝晶（与撤销同口径）
      const cell = s.cells[ci];
      cell.occupantUid = 0;
      cell.placedAt = 0;
      cell.costPaid = 0;
      // 同弧道所有停驻该格的蚀体同时恢复 ADVANCING（U-E01，不逐个排队）
      for (let j = 0; j < s.eroders.length; j++) {
        if (s.eroders[j].pinnedCell === ci) {
          s.eroders[j].phase = EroderPhase.ADVANCING;
          s.eroders[j].pinnedCell = -1;
        }
      }
      const cdef: CellDef = this.geom.getCells()[ci];
      s.addFx(FxKind.HIT, cdef.cx, cdef.cy, ANIM_MAX_MS / 1000,
        this.geom.getQ() * 0.5, C.erosion, '');
      this.haptics.emit(SfxEvent.HIT_GUARD, s.profile);
    }
  }

  /** 步骤 7：击退结算 + 返还 r；突破者（pinnedCell=-2）不返还（W-E07 / W-E14） */
  private step7Repel(): void {
    const s: SessionState = this.state;
    let i: number = 0;
    while (i < s.eroders.length) {
      const e: EroderInstance = s.eroders[i];
      if (e.hp <= 0) {
        if (e.pinnedCell !== -2) {
          const edef: EroderDef | undefined = findEroder(e.eid);
          if (edef !== undefined) {
            // U-E02 / W-E14：先结算击退返还，再移除；E04 三体分别结算
            s.L = this.clampLight(s.L + edef.refund);
            const p: Point = this.geom.polar(e.u, this.geom.laneAxisDeg(e.lane));
            s.addFx(FxKind.REPEL, p.x, p.y, WAVE_HINT_MS / 1000,
              this.geom.getQ() * 0.3, C.erosion, '');
            this.haptics.emit(SfxEvent.DISSOLVE, s.profile);
          }
        }
        s.eroders.splice(i, 1);
      } else {
        i += 1;
      }
    }
  }

  /**
   * 步骤 8：胜负仲裁。
   * EC-12 / W-E05：同帧「第 5 波清空」与「最后一次突破使 HP_core ≤ 0」同时成立 → 判 WIN
   *   （WIN 优先且不以 HP_core>0 为前提，对玩家有利的仲裁优先）。
   * EC-10：session_time > 240 s 且 HP_core>0 → WIN + 「超时收束」标注。
   * LOSE 具有立即性，在波次进行中即可触发。
   */
  private step8Arbitrate(): void {
    const s: SessionState = this.state;
    const waveCleared: boolean = s.waveIndex >= WAVE_COUNT && !s.waveActive &&
      s.spawnCursor >= this.spawnCount(s.waveIndex) && this.countEroders() === 0;
    const timedOut: boolean = s.sessionTime > T_SESSION_MAX;

    // FIX-1a：芯焰首次跌到低阈值（HP_CORE_LOW=1，5 点中最后 1 点且尚未归零）只发一次
    // CORE_LOW；致命帧由 GAME_OVER 覆盖，不重复震动。标志在 reset()/startRun() 清零，
    // PAUSED / dt=0 不进入本方法 → 无离线触发（视觉冗余仍为 HP 环 + BREAK fx）。
    if (!s.coreLowNotified && s.hpCore > 0 && s.hpCore <= HP_CORE_LOW) {
      s.coreLowNotified = true;
      this.haptics.emit(SfxEvent.CORE_LOW, s.profile);
    }

    // 先判 WIN（waveCleared 优先于 LOSE，即使本帧 HP_core 被打到 0）
    if (waveCleared || (timedOut && s.hpCore > 0)) {
      if (timedOut && !waveCleared) { s.resultNote = '超时收束'; }
      s.outcome = Outcome.WIN;
      s.transition(TopState.RESULT);
      this.haptics.emit(SfxEvent.VICTORY, s.profile);
      return;
    }
    // 再判 LOSE
    if (s.hpCore <= 0) {
      s.outcome = Outcome.LOSE;
      s.transition(TopState.RESULT);
      this.haptics.emit(SfxEvent.GAME_OVER, s.profile);
    }
  }

  private spawnCount(waveIndex: number): number {
    const w: WaveDef | undefined = waveAt(waveIndex);
    return w !== undefined ? w.spawns.length : 0;
  }

  /** 通用计时：冷却 / 输入锁 / 撤销窗口基准 / fx / 教学 / 灰闪 / 防烧屏微移 */
  private advanceTimers(dt: number): void {
    const s: SessionState = this.state;
    if (s.inputLockLeft > 0) { s.inputLockLeft = Math.max(0, s.inputLockLeft - dt); }
    if (s.rejectFlash > 0) { s.rejectFlash = Math.max(0, s.rejectFlash - dt); }
    if (s.teachingLeft > 0) { s.teachingLeft = Math.max(0, s.teachingLeft - dt); }
    // F-B：波次来袭预告 1.8 s 倒计时（非模态，不改玩法 / 不阻塞点按）
    if (s.waveIntroLeft > 0) { s.waveIntroLeft = Math.max(0, s.waveIntroLeft - dt); }
    // ux §9.3(d)：状态图例 ≤3s 自动消隐；消隐后才显示开局教学短句
    if (s.legendLeft > 0) {
      s.legendLeft = Math.max(0, s.legendLeft - dt);
      if (s.legendLeft <= 0) { s.dismissLegend(); }
    }
    s.advanceBurnin(dt);
    for (let i = 0; i < s.cooldowns.length; i++) {
      // FIX-1b：before = 该 gid 递减前的冷却值（正常流程即上一 tick 末值），
      // >0 → 0 的边沿每轮只发一次 CD_READY；归零后 before 恒 0，不会逐 tick 刷。
      // cooldownPrev 同步镜像供 QA 复核；setCooldown 在同 tick 内赋值也不影响边沿判定。
      const before: number = s.cooldowns[i];
      if (before > 0) { s.cooldowns[i] = Math.max(0, before - dt); }
      if (before > 0 && s.cooldowns[i] === 0) {
        this.haptics.emit(SfxEvent.CD_READY, s.profile);
      }
      s.cooldownPrev[i] = s.cooldowns[i];
    }
    for (let i = 0; i < s.guards.length; i++) {
      if (s.guards[i].hitFlash > 0) { s.guards[i].hitFlash = Math.max(0, s.guards[i].hitFlash - dt); }
      if (s.guards[i].actFlash > 0) { s.guards[i].actFlash = Math.max(0, s.guards[i].actFlash - dt); }
    }
    for (let i = 0; i < s.eroders.length; i++) {
      if (s.eroders[i].hitFlash > 0) { s.eroders[i].hitFlash = Math.max(0, s.eroders[i].hitFlash - dt); }
    }
    let j: number = 0;
    while (j < s.fx.length) {
      s.fx[j].ttl -= dt;
      if (s.fx[j].ttl <= 0) { s.fx.splice(j, 1); } // 越界 / 到期即回收，不 clamp 贴边
      else { j += 1; }
    }
    // F-A：凝晶 ttl 递减，过期直接移除（无惩罚、不扣基础产光、不自动收取）。
    // 【收尾 II ②】AOD 档跳过 ttl 递减，避免结晶在常亮态静默过期丢失 +5 光露；
    // 退出 AOD 后从原 ttl 继续递减（不自动结算，EC-08 / 03 §3.2 红线 1）。
    if (s.profile !== QualityProfile.AOD) {
      let k: number = 0;
      while (k < s.dews.length) {
        s.dews[k].ttl -= dt;
        if (s.dews[k].ttl <= 0) { s.dews.splice(k, 1); }
        else { k += 1; }
      }
    }
  }

  /** 步骤 9：渲染提交（只读快照，S8 不回写状态） */
  private step9Render(): void {
    this.renderCallback(this.snapshotProvider());
  }
}
