/**
 * 《夜圃》S11 · 触觉 / 音频最小可替换封装（ADR-006）
 *
 * 权威来源：design/art/04-asset-spec-and-audio.md §4.2（19 事件）/ §4.3（时长音量）/
 *           §4.4（实现路径：首选「纯振动 + 视觉反馈，静音可完整游玩」）
 *           design/art/05-accessibility-and-copyright.md A3 #13（音频非唯一通道）
 *
 * 【官方 API 查证结论 · 01-architecture.md §0.2 D-01/D-02】
 *   ✅ import { vibrator } from '@kit.SensorServiceKit'（旧路径 @ohos.vibrator）
 *   ✅ vibrator.startVibration({type:'time', duration}, {id:0, usage:'unknown'})
 *   ✅ 权限 ohos.permission.VIBRATE 为 normal / system_grant，声明即授予
 *   ❌ AudioRenderer / @ohos.multimedia.audio 签名未核实 → **不臆造 API 名**，
 *      以 IAudioSynth 空实现 + 19 个事件 ID 占位；零音频文件、零 BGM。
 *
 * 【降级纪律】所有平台调用包 try/catch 静默降级；任一失败都不影响主玩法。
 *   每个事件在 gameLoop.ts 中同时触发视觉 fx，触觉永不是唯一反馈通道。
 *   需真机验证：权限是否生效、马达是否存在、勿扰模式联动。
 *
 * 【ux §9.3(c) 9 类事件「视觉 + 触觉」冗余对照（C2 硬要求，逐项可验收）】
 *   ① 选中守卫：按钮辉光 + 合法空格微亮（render.drawNursery）/ UI_FOCUS（可选轻）
 *   ② 落子成功：PLACE fx + 光露数字递减 / PLACE（轻）
 *   ③ 落子被拒：rejectFlash 灰闪 + 数字不变 / DENY（轻或关）
 *   ④ 撤销：REPEL fx + 光露返还数字 / UI_CONFIRM（轻）
 *   ⑤ 击退蚀体：REPEL 墨体散开 fx + 光露返还 / DISSOLVE（轻）
 *   ⑥ 守卫被蚀穿：格位转暗空出 + HIT fx / HIT_GUARD（轻）
 *   ⑦ 突破扣焰：BREAK + 生命环灭一段 + HP 递减 / CORE_DAMAGE（中）
 *   ⑧ 波次开始：SPAWN 外缘脉冲 + 波次数字递增 / SPAWN（轻）
 *   ⑨ 波次完成 / 胜负：结算页 + 数字定格 / WAVE_CLEAR·VICTORY·GAME_OVER（中）
 *   冗余底线：触觉关闭 / 勿扰 / 省电 / 无马达时视觉反馈仍独立充分（UX-E10）；
 *   reduceMotion 开启时降级为静态帧切换 + 数字变化，仍可见且不改玩法数值/tick。
 *
 * 【art v0.2 真机核对项③】HarmonyOS 6 音频（@ohos.multimedia.audio / AudioRenderer）、
 *   振动服务、**系统级防烧屏 pixel shift 是否存在**：若系统已提供 pixel shift，
 *   应关闭本工程的应用层 ±2 vp 微移（render.advanceBurnin 对应逻辑），避免重复实现。
 */
import { vibrator } from '@kit.SensorServiceKit';
import { QualityProfile } from './types';

/** 19 个 one-shot 事件 ID（art/04 §4.2，名称与优先级一致） */
export enum SfxEvent {
  PLACE = 'SFX_PLACE',
  DENY = 'SFX_DENY',
  PRODUCE = 'SFX_PRODUCE',
  COLLECT = 'SFX_COLLECT',
  FIRE_SINGLE = 'SFX_FIRE_SINGLE',
  FIRE_AREA = 'SFX_FIRE_AREA',
  SLOW = 'SFX_SLOW',
  HIT_GUARD = 'SFX_HIT_GUARD',
  HIT_ENEMY = 'SFX_HIT_ENEMY',
  DISSOLVE = 'SFX_DISSOLVE',
  SPAWN = 'SFX_SPAWN',
  WAVE_CLEAR = 'SFX_WAVE_CLEAR',
  CORE_DAMAGE = 'SFX_CORE_DAMAGE',
  CORE_LOW = 'SFX_CORE_LOW',
  CD_READY = 'SFX_CD_READY',
  UI_FOCUS = 'SFX_UI_FOCUS',
  UI_CONFIRM = 'SFX_UI_CONFIRM',
  GAME_OVER = 'SFX_GAME_OVER',
  VICTORY = 'SFX_VICTORY'
}

/**
 * 音频合成占位接口。MVP 不实现（art/04 §4.4 次选路径需 SDK 实测）。
 * 保留接口是为了 P1 补齐时不动调用方；当前 AnyAudioSynth 为 no-op。
 * ⚠️ 本工程不引用任何未核实的音频 API，不打包任何音频文件。
 */
export interface IAudioSynth {
  play(event: SfxEvent): void;
  setEnabled(on: boolean): void;
}

export class NullAudioSynth implements IAudioSynth {
  private enabled: boolean = false;
  play(event: SfxEvent): void {
    // 空实现：视觉 + 触觉冗余已完整，静音可完整游玩
  }
  setEnabled(on: boolean): void { this.enabled = on; }
  isEnabled(): boolean { return this.enabled; }
}

/** 触觉档（art/04 §4.3）：短 30 / 中 60 / 长 120 / 双短 */
const DUR_SHORT: number = 30;
const DUR_MID: number = 60;
const DUR_LONG: number = 120;

export class Haptics {
  private enabled: boolean = true;
  private audio: IAudioSynth = new NullAudioSynth();
  private activeCount: number = 0;
  /** 并发上限 2（art/04 §4.3），按优先级抢占 */
  private static readonly MAX_CONCURRENT: number = 2;
  /** 诊断字段（QA 可读取，不展示给玩家） */
  lastError: string = '';

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.audio.setEnabled(false); // 音频通道始终关闭（未核实 API）
  }

  isEnabled(): boolean { return this.enabled; }

  /** 事件 → 触觉时长 [ms]；低功耗档仅保留核心事件（art/04 §4.3） */
  private durationOf(ev: SfxEvent, profile: QualityProfile): number {
    if (profile === QualityProfile.AOD) { return 0; }
    if (profile === QualityProfile.POWER_SAVE) {
      // AUDIO-F02：art/04 §4.3 未授权缩短 GAME_OVER，恢复 DUR_LONG；VICTORY 保持 DUR_MID。
      if (ev === SfxEvent.CORE_DAMAGE || ev === SfxEvent.GAME_OVER) { return DUR_LONG; }
      if (ev === SfxEvent.VICTORY) { return DUR_MID; }
      return 0;
    }
    switch (ev) {
      case SfxEvent.PLACE: return DUR_SHORT;
      case SfxEvent.DENY: return DUR_SHORT;
      // 收取凝晶：短 30 ms，与落子同档（05 §A3 #13 视觉 + 触觉冗余）；
      // SfxEvent.PRODUCE 按规格保持 0（仅视觉冗余），不加入本 switch。
      case SfxEvent.COLLECT: return DUR_SHORT;
      case SfxEvent.SPAWN: return DUR_MID;
      case SfxEvent.WAVE_CLEAR: return DUR_SHORT;
      case SfxEvent.CORE_DAMAGE: return DUR_LONG;
      case SfxEvent.CORE_LOW: return DUR_SHORT;
      case SfxEvent.HIT_GUARD: return DUR_SHORT;
      // AUDIO-F01：UX §9.3(c) ⑤ 与本文件头注释均要求「DISSOLVE 轻」，art/04 §4.2 表漏列；
      // 视觉 REPEL 冗余已充分，补 30 ms 不新增功耗档风险。
      case SfxEvent.DISSOLVE: return DUR_SHORT;
      case SfxEvent.GAME_OVER: return DUR_LONG;
      case SfxEvent.VICTORY: return DUR_MID;
      case SfxEvent.UI_CONFIRM: return DUR_SHORT;
      default: return 0; // 其余事件仅视觉冗余，省电
    }
  }

  /**
   * 触发事件。禁止抛异常：平台 API 不可用 / 权限未授予 / 无马达均静默降级。
   * 视觉 fx 由 gameLoop.ts 独立触发，因此触觉关闭仍完整可玩（UX-E10 / AV-SIL1）。
   */
  emit(ev: SfxEvent, profile: QualityProfile): void {
    // 音频通道：仅登记事件，不播放（NullAudioSynth no-op）
    this.audio.play(ev);
    const duration: number = this.durationOf(ev, profile);
    if (!this.enabled || duration <= 0) { return; }
    // AUDIO-F03：P0 保留槽 —— art/04 §4.3「优先级抢占」的纯逻辑近似，不改 MAX_CONCURRENT=2。
    // CORE_DAMAGE / GAME_OVER / VICTORY 为 P0，可用满 2 槽；其余事件仅 1 槽，
    // 避免两条 UI 轻震占满槽位而挤掉真实芯焰告急（CORE_DAMAGE）语义。
    const p0: boolean = ev === SfxEvent.CORE_DAMAGE ||
      ev === SfxEvent.GAME_OVER || ev === SfxEvent.VICTORY;
    const limit: number = p0 ? Haptics.MAX_CONCURRENT : Haptics.MAX_CONCURRENT - 1;
    if (this.activeCount >= limit) { return; }
    try {
      this.activeCount += 1;
      // 不显式引用 vibrator.VibrateTime / VibrateAttribute 等类型名（SDK 内名称未逐字核实），
      // 直接按官方示例的对象字面量传参；签名不符会在 DevEco 编译期暴露，不臆造 API。
      const p: Promise<void> = vibrator.startVibration(
        { type: 'time', duration: duration },
        { id: 0, usage: 'unknown' }
      );
      p.then(() => { this.activeCount = Math.max(0, this.activeCount - 1); })
        .catch(() => {
          this.activeCount = Math.max(0, this.activeCount - 1);
          this.lastError = 'vibrate_failed';
        });
    } catch (e) {
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.lastError = 'vibrate_unavailable';
    }
  }

  /**
   * 停止全部振动（暂停 / 后台 / 销毁时调用）
   *
   * 【AUDIO-F04 / 审计 F-02 · 最高优先风险，必须 DevEco 编译确认】上方 startVibration
   * 按官方示例的对象字面量传参、不显式引用 SDK 类型名；此处沿用原始代码里的
   * VibratorStopMode 枚举（非本轮臆造），与那条纪律口径不一致。
   * 无参 stopVibration() 重载签名同样未经核实，改成无参调用属臆造 API，故按裁决的
   * 「若 SDK 要求参数则保留现状」分支处理：保留原枚举调用 + try/catch 兜底，
   * 并把它登记为交付前最高优先编译风险。若 DevEco 报名称/签名不符，按 SDK 实际声明
   * 单点修正本行即可；运行期失败由 catch 落 lastError，不影响主玩法。
   */
  stopAll(): void {
    try {
      vibrator.stopVibration(vibrator.VibratorStopMode.VIBRATOR_STOP_MODE_TIME);
    } catch (e) {
      this.lastError = 'stop_unavailable';
    }
    this.activeCount = 0;
  }
}
