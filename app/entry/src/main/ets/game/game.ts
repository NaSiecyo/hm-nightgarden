/**
 * 《夜圃》GameController · 组装门面（L5）
 *
 * 职责：把 geometry / state / input / gameLoop / render / haptics / lifecycle
 *   组装成一个可直接被 Index.ets 驱动的对象；Index.ets 只做平台事件转发，
 *   **不持有游戏状态**（ADR-005 / 00 §3.4 第 3 条）。
 *
 * 生命周期编排：
 *   onPageShow / onForeground → 保活（但失焦回来仍保持 PAUSED 等「继续」）
 *   onPageHide / onBackground → freeze()（停帧、停触觉、无离线收益）
 *   destroy()                → stop + release 静态层缓存引用
 */
import {
  SessionSnapshot, PointerSample, PointerPhase, TopState, BtnDef, QualityProfile, CellDef
} from './types';
import { Geometry } from './geometry';
import { SessionState } from './state';
import { InputRouter } from './input';
import { Haptics } from './haptics';
import { GameLoop, FrameBudget } from './gameLoop';
import { Renderer } from './render';
import { LifecycleBus, AppPhase, LifecycleListener } from './lifecycle';

export class GameController implements LifecycleListener {
  private geom: Geometry = new Geometry();
  private state: SessionState = new SessionState();
  private input: InputRouter;
  private haptics: Haptics = new Haptics();
  private loop: GameLoop;
  private budget: FrameBudget = new FrameBudget();
  private renderer: Renderer | undefined = undefined;
  private attached: boolean = false;
  private lastProfile: QualityProfile = QualityProfile.NORMAL;
  /** BOOT 阶段从设备遮罩表读取的 k_s（ux §10.7(c)：BOOT 时生效一次，运行期不变） */
  private ksAtBoot: number = 0.86;
  private density: number = 1.0;

  constructor() {
    this.input = new InputRouter(this.geom, this.state);
    this.loop = new GameLoop(this.state, this.geom, this.input, this.haptics);
    const self: GameController = this;
    this.loop.setSnapshotProvider(() => { return self.makeSnapshot(); });
    this.loop.setRenderCallback((snap: SessionSnapshot) => { self.render(snap); });
    LifecycleBus.getInstance().addListener(this);
  }

  /** Canvas onReady 后绑定上下文（平台 API 只在 .ets 与此处收口） */
  attachContext(ctx: CanvasRenderingContext2D): void {
    if (this.attached) { return; }
    this.renderer = new Renderer(this.geom, ctx, this.budget);
    this.attached = true;
    // onAreaChange 可能早于 onReady：此时几何已配置，需主动初始化离屏静态层缓存
    if (this.geom.getW() > 0 && this.geom.getH() > 0) { this.renderer.onResize(); }
    // BOOT → MAIN_MENU（资源就绪；数据表是编译期常量，无需异步加载）
    this.state.transition(TopState.MAIN_MENU);
    this.syncDiagnostics();
    this.loop.start();
    this.loop.renderOnce();
  }

  /** BOOT 阶段注入设备遮罩表 k_s（ux §10.7(c)：范围 0.86–0.90，运行期不变） */
  configureSafeCircleK(ks: number): boolean {
    const ok: boolean = ks >= 0.86 && ks <= 0.90;
    if (ok) { this.ksAtBoot = ks; }
    // 越界由 geometry.configure 记录上报文本，不静默生效
    return ok;
  }

  /**
   * 尺寸变化（onAreaChange 给 vp）。W/H 单位 vp，density 由 Index.ets 注入。
   * S0 是唯一知道 W/H 的模块；重算后业务代码零改动（EC-11 / SM-K2）。
   */
  configureSize(w: number, h: number, density: number): void {
    if (w <= 0 || h <= 0) { return; }
    this.density = density > 0 ? density : 1.0;
    this.geom.configure(w, h, this.density, this.ksAtBoot);
    this.syncDiagnostics();
    this.refreshButtons();
    if (this.renderer !== undefined) { this.renderer.onResize(); }
    this.loop.renderOnce();
  }

  /** k_s 设备遮罩覆写（M-02）；返回是否被接受（<0.86 拒绝并生成上报文本） */
  setKs(ks: number): boolean {
    const ok: boolean = this.geom.setKs(ks);
    this.syncDiagnostics();
    this.refreshButtons();
    this.loop.renderOnce();
    return ok;
  }

  /** 汇总 QA 可读取的诊断（k_s 越界 / 44vp 逐级降级上报），ux §10.4 / §10.7(c) */
  private syncDiagnostics(): void {
    this.state.layoutDegraded = this.geom.isLayoutDegraded();
    const parts: string[] = [];
    const ksRej: string = this.geom.getKsRejectReport();
    if (ksRej.length > 0) { parts.push(ksRej); }
    const degRej: string = this.geom.getDegradeReport();
    if (degRej.length > 0) { parts.push(degRej); }
    this.state.degradeReport = parts.length > 0 ? parts[0] : '';
  }

  /** k_s 越界 / 降级上报文本（供真机阶段与 QA 读取） */
  getDiagnostics(): string {
    const a: string = this.geom.getKsRejectReport();
    const b: string = this.geom.getDegradeReport();
    if (a.length > 0) { return a; }
    return b;
  }

  /** 平台注入的环境量（Index.ets 读 batteryInfo 后传入，逻辑层零平台依赖） */
  setBatterySoc(soc: number): void { this.loop.setBatterySoc(soc); }
  setSystemPowerSave(on: boolean): void { this.loop.setSystemPowerSave(on); }
  setAodRequested(on: boolean): void { this.loop.setAodRequested(on); }
  setReduceMotion(on: boolean): void { this.loop.setReduceMotion(on); }
  setProfileOverride(p: QualityProfile | null): void { this.loop.setProfileOverride(p); }
  /** 文本档钳制到 {1.00,1.15,1.30}（ux §9.3(a)） */
  setTextScale(v: number): void { this.state.setTextScale(v); }
  /** R-01：状态镜像与阈值开关共用真值源（设置页与外部注入同口径） */
  setHapticsEnabled(on: boolean): void {
    this.state.hapticsEnabled = on;
    this.haptics.setEnabled(on);
  }

  /** 触控事件入口（Index.ets 已把 TouchEvent 转成 PointerSample） */
  onPointer(p: PointerSample): void {
    // ux §9.3(d)：图例显示时点按任意处消隐（不阻塞其他输入）
    if (this.state.legendLeft > 0 && p.phase === PointerPhase.DOWN) {
      this.state.dismissLegend();
      this.loop.pump();
      return;
    }
    const produced: boolean = this.input.onPointer(p);
    if (produced) {
      // ≤100 ms 即时反馈：直接 pump 一次 tick(0)（只处理命令 + 重绘，不推进模拟）
      this.loop.markActivity();
      this.loop.pump();
    }
  }

  /** 组装只读投影（S8 唯一可见视图） */
  private makeSnapshot(): SessionSnapshot {
    const cells: CellDef[] = this.geom.getCells();
    const buttons: BtnDef[] = this.geom.nurseryButtons(
      this.state.unlockedGids.length, this.state.unlockedGids);
    this.input.setButtons(buttons);
    return this.state.snapshot(cells, buttons);
  }

  private refreshButtons(): void {
    const buttons: BtnDef[] = this.geom.nurseryButtons(
      this.state.unlockedGids.length, this.state.unlockedGids);
    this.input.setButtons(buttons);
  }

  private render(snap: SessionSnapshot): void {
    if (this.renderer === undefined) { return; }
    // snap 由 makeSnapshot() 用当前几何与解锁数即时组装，按钮位置已是最新（U-E08 / UX-E05）
    this.renderer.drawFrame(snap);
  }

  // -------------------------------------------------------------------------
  // 生命周期（S10）
  // -------------------------------------------------------------------------

  /** 页面可见：若仍在 RUNNING 则恢复帧循环；失焦回来保持 PAUSED 由用户「继续」 */
  onPageShow(): void {
    if (this.state.topState === TopState.RUNNING && !this.loop.getScheduler().isRunning()) {
      this.loop.start();
    }
    this.loop.renderOnce();
  }

  onPageHide(): void { this.loop.freeze(); }

  /** LifecycleBus 回调（EntryAbility.onForeground / onBackground） */
  onPhaseChange(phase: AppPhase): void {
    if (phase === AppPhase.BACKGROUND) {
      this.loop.freeze();
    } else {
      // 回前台不自动恢复模拟（EC-08）：仅重绘一帧静态，等用户「继续」
      this.loop.renderOnce();
    }
  }

  /** 应用销毁：停帧、停触觉、释放静态层缓存（D-10 / C6） */
  destroy(): void {
    this.loop.stop();
    if (this.renderer !== undefined) { this.renderer.release(); }
    LifecycleBus.getInstance().removeListener(this);
  }

  /** QA / 调试只读出口（不回写状态） */
  getSnapshot(): SessionSnapshot { return this.makeSnapshot(); }
  getBudget(): FrameBudget { return this.budget; }
  getGeometry(): Geometry { return this.geom; }
}
