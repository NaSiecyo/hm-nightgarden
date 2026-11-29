/**
 * 《夜圃》S10 · 前后台生命周期信号桥（纯 ArkTS 单例，零平台 API）
 *
 * 权威来源：design/gdd/01-core-loop.md §5.3 EC-08 / §8 AC-04
 *           design/gdd/00-system-map.md §3.4 第 4 条（S10 横切 S1 / S8）
 *
 * 【ADR-006 决策】AppStorage + @StorageLink + @Watch / emitter 在本 SDK 的确切签名
 *   未逐项核实，故本工程**不依赖**它们；改用纯 ArkTS 模块级单例做信号桥：
 *     EntryAbility.onBackground / onForeground  →  LifecycleBus.notify(...)
 *     Index.onPageHide / onPageShow             →  LifecycleBus.notify(...)
 *     GameController 订阅                        →  freeze() / 保持 PAUSED
 *   零平台 API → 本环境可完整静态自检，且不会因签名不符导致编译失败。
 *
 * 【冻结语义】失焦 / 灭屏 → 自动 PAUSED，tick 冻结、停渲染、无离线光露；
 *   回前台**不自动恢复**，保持 PAUSED 等用户「轻点继续」（EC-08）。
 */
export enum AppPhase {
  FOREGROUND = 'FOREGROUND',
  BACKGROUND = 'BACKGROUND'
}

export interface LifecycleListener {
  onPhaseChange(phase: AppPhase): void;
}

export class LifecycleBus {
  private static instance: LifecycleBus = new LifecycleBus();
  private phase: AppPhase = AppPhase.FOREGROUND;
  private listeners: LifecycleListener[] = [];

  static getInstance(): LifecycleBus { return LifecycleBus.instance; }

  addListener(l: LifecycleListener): void {
    this.listeners.push(l);
  }

  removeListener(l: LifecycleListener): void {
    let idx: number = -1;
    for (let i = 0; i < this.listeners.length; i++) {
      if (this.listeners[i] === l) { idx = i; break; }
    }
    if (idx >= 0) { this.listeners.splice(idx, 1); }
  }

  notify(phase: AppPhase): void {
    if (this.phase === phase) { return; } // 去重，防重复冻结
    this.phase = phase;
    for (let i = 0; i < this.listeners.length; i++) {
      this.listeners[i].onPhaseChange(phase);
    }
  }

  getPhase(): AppPhase { return this.phase; }
}
