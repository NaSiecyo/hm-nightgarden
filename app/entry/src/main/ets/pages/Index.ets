/**
 * 《夜圃》页面壳 · ArkUI 声明式 UI（唯一持有 Canvas 平台 API 的 .ets）
 *
 * 职责：只做平台事件转发，**不持有游戏状态**（ADR-005）。
 *   onReady      → attachContext
 *   onAreaChange → configureSize（取实际 vp 尺寸，C9 官方建议）
 *   onTouch      → TouchEvent 转 PointerSample → GameController
 *   onPageShow/Hide → S10 冻结 / 保活
 *
 * 【官方 API 查证 · 01-architecture.md §0.2】
 *   C1/C2  RenderingContextSettings(true) + CanvasRenderingContext2D + Canvas(ctx).onReady()
 *   C9     onAreaChange 返回 vp；窗口尺寸应在 onPageShow 取
 *   C10    onTouch(event: TouchEvent)，event.touches[0].x/y 为 vp、相对组件；
 *          TouchType.Up/Cancel 的抬起指在 event.changedTouches（BUG-01 修复依据）
 *   C12    batteryInfo.batterySOC（Wearable 18+）；C5 display.getDefaultDisplaySync().densityPixels
 *   ⚠️ 需真机验证：density 真值、batterySOC 在模拟器可能不真实、圆屏遮罩
 */
import { GameController } from '../game/game';
import { PointerSample, PointerPhase } from '../game/types';
import { C } from '../game/palette';
import { batteryInfo } from '@kit.BasicServicesKit';
import { display } from '@kit.ArkUI';

@Entry
@Component
struct Index {
  private settings: RenderingContextSettings = new RenderingContextSettings(true);
  private ctx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.settings);
  private controller: GameController = new GameController();
  /** density = px/vp，真机注入；默认 1.0 为工作假设（M-04 / SM-TT4，不静默缩小目标） */
  private density: number = 1.0;
  /**
   * BOOT 阶段的设备遮罩表 k_s（ux §10.7(c) 配置键 `screen.safeCircleK`）。
   * 默认 0.86；真机「白底全圆测试图」实测表冠 / 传感器遮挡后可上调至 0.90，
   * **不得下调**（会改变 Δr=0.58R 与全部 T_cross）。运行期不变。
   */
  private safeCircleK: number = 0.86;
  /** 文本档 k_text ∈ {1.00,1.15,1.30}（ux §9.3(a)）；reduceMotion 开关 */
  private textScale: number = 1.00;
  private reduceMotion: boolean = false;
  /** 仅用于尺寸变化去重；Canvas 自绘不依赖 @State 触发重绘 */
  private canvasW: number = 0;
  private canvasH: number = 0;
  /** BUG-01：按下时缓存的触点 / 被跟踪指，供 UP·CANCEL 在触点数组皆空时回退 */
  private lastDownX: number = 0;
  private lastDownY: number = 0;
  private activeFingerId: number = -1;

  aboutToAppear(): void {
    this.readDeviceParams();
    // BOOT 阶段一次性注入：k_s 覆写、文本档、reduceMotion（ux §10.7(c) / §9.3）
    this.controller.configureSafeCircleK(this.safeCircleK);
    this.controller.setTextScale(this.textScale);
    this.controller.setReduceMotion(this.reduceMotion);
  }

  /** 读取设备密度与电量；任何平台调用失败都静默降级为工作假设值 */
  private readDeviceParams(): void {
    try {
      const d: number = display.getDefaultDisplaySync().densityPixels;
      if (d > 0) { this.density = d; }
    } catch (e) {
      this.density = 1.0; // 未核实的平台能力：降级，不阻断
    }
    try {
      this.controller.setBatterySoc(batteryInfo.batterySOC);
    } catch (e) {
      this.controller.setBatterySoc(100); // 模拟器 / 权限失败 → 不触发省电档
    }
  }

  onPageShow(): void {
    // 官方建议在 onPageShow 阶段取窗口尺寸（faqs-arkui-190）
    this.readDeviceParams();
    this.controller.onPageShow();
  }

  onPageHide(): void {
    this.controller.onPageHide();
  }

  aboutToDisappear(): void {
    this.controller.destroy();
  }

  /**
   * TouchEvent → 纯数据 PointerSample（逻辑层零平台依赖）。
   *
   * BUG-01：ArkUI 在 TouchType.Up / Cancel 时通常把抬起的指放在 event.changedTouches，
   *   event.touches 为空；旧实现所有相位都读 touches[0] → x/y 退化为 (0,0)、
   *   fingerId=0、fingerCount=0，InputRouter.onUp 在原点做命中 → 点按整体失效。
   * 修复（保留显式类型与单指优先语义）：
   *   ① UP/CANCEL 优先 changedTouches[0]，回退 touches[0]；
   *   ② 两者皆空时用缓存的 lastDownX/Y 与 activeFingerId；
   *   ③ 被跟踪指的 fingerCount 至少记 1；
   *   ④ event.timestamp 不可用时回退 Date.now()。
   */
  private toPointer(event: TouchEvent): PointerSample {
    let phase: PointerPhase = PointerPhase.DOWN;
    if (event.type === TouchType.Up) { phase = PointerPhase.UP; }
    else if (event.type === TouchType.Move) { phase = PointerPhase.MOVE; }
    else if (event.type === TouchType.Cancel) { phase = PointerPhase.CANCEL; }

    const upLike: boolean = phase === PointerPhase.UP || phase === PointerPhase.CANCEL;
    const touches: TouchObject[] = event.touches;
    const changed: TouchObject[] = event.changedTouches;
    const emptyTouches: TouchObject[] = [];
    let source: TouchObject[] = touches;
    if (upLike && changed.length > 0) {
      source = changed;                 // ① 抬起的指优先
    } else if (touches.length > 0) {
      source = touches;                 // ① 回退 / DOWN·MOVE 用当前触点
    } else if (changed.length > 0) {
      source = changed;
    } else {
      source = emptyTouches;            // ② 两者皆空
    }

    let x: number = 0;
    let y: number = 0;
    let fingerId: number = 0;
    if (source.length > 0) {
      const first: TouchObject = source[0];
      x = first.x;
      y = first.y;
      fingerId = first.id;
    } else if (upLike) {
      // ② 用按下时缓存的坐标 / 指 id，保证 onUp 不在 (0,0) 做命中
      x = this.lastDownX;
      y = this.lastDownY;
      fingerId = this.activeFingerId >= 0 ? this.activeFingerId : 0;
    }

    // ③ 被跟踪指存在时 fingerCount 至少记 1
    let fingerCount: number = touches.length;
    if (fingerCount < 1 && (source.length > 0 || this.activeFingerId >= 0)) {
      fingerCount = 1;
    }

    // 单指优先：DOWN 记录被跟踪指；UP/CANCEL 的 fingerId 必须与 InputRouter 跟踪的
    // 那根指一致，否则 onUp 会因 id 不匹配被直接丢弃。
    if (phase === PointerPhase.DOWN && source.length > 0) {
      this.lastDownX = x;
      this.lastDownY = y;
      this.activeFingerId = fingerId;
    } else if (upLike && this.activeFingerId >= 0) {
      fingerId = this.activeFingerId;
    }

    // ④ timestamp 不可用（0 / 负值）时回退 Date.now()
    const timeMs: number = event.timestamp > 0 ? event.timestamp : Date.now();
    const p: PointerSample = {
      phase: phase,
      x: x,
      y: y,
      fingerId: fingerId,
      timeMs: timeMs,
      fingerCount: fingerCount
    };
    return p;
  }

  build() {
    Stack() {
      Canvas(this.ctx)
        .width('100%')
        .height('100%')
        .backgroundColor(C.bgVoid)
        .onReady(() => {
          this.controller.attachContext(this.ctx);
        })
        .onAreaChange((oldValue: Area, newValue: Area) => {
          const w: number = Number(newValue.width);
          const h: number = Number(newValue.height);
          if (w > 0 && h > 0 && (w !== this.canvasW || h !== this.canvasH)) {
            this.canvasW = w;
            this.canvasH = h;
            this.controller.configureSize(w, h, this.density);
          }
        })
        .onTouch((event: TouchEvent) => {
          this.controller.onPointer(this.toPointer(event));
        })
    }
    .width('100%')
    .height('100%')
    .backgroundColor(C.bgVoid)
  }
}
