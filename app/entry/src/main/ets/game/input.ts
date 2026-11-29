/**
 * 《夜圃》S2 / S9 · 输入分发、误触防护与长按语义
 *
 * 权威来源：design/ux/01-round-screen-ux.md §6（触控规格）/ §11（UX-E01…E14）
 *           design/gdd/01-core-loop.md §2.4 / §5.2 EC-04/05/06 / §8 AC-06…09
 *           design/gdd/02-units.md §8 U-E06/U-E07/U-E12
 *
 * 【纯逻辑】平台 TouchEvent 在 Index.ets 转换为 PointerSample 后传入。
 *   本文件零平台 API、零定时器：输入锁 / 撤销窗口 / 长按计时全部读
 *   SessionState 的同一 tick Δt 字段（00 §3.4 禁止各模块自起定时器）。
 *
 * 【两次点按】点育苗环按钮 → SELECTING（≤100 ms 辉光 + 合法空格微亮）
 *             → 点合法空格 → PLACING（≤1 tick）→ IDLE。
 *   全程无拖拽、无双击、无多指依赖。
 */
import {
  PointerSample, PointerPhase, InputCommand, InputCmdKind, HitZone, HitResult,
  RejectReason, TopState, SubState, BtnDef, CellState
} from './types';
import { Geometry } from './geometry';
import { SessionState, T_UNDO } from './state';
import { overlayButtons, hitOverlay, OverlayButton } from './overlay';

/** 长按阈值 [ms]（腕上宽松阈值，ux §6.6） */
const LONG_PRESS_MS: number = 420;
/** 点按位移容差 [vp]，超过视为 Move 而非 Tap */
const TAP_SLOP_VP: number = 18;

function cmd(kind: InputCmdKind): InputCommand {
  const c: InputCommand = {
    kind: kind, gid: '', cellIndex: -1, btnIndex: -1,
    zone: HitZone.NONE, reason: RejectReason.NONE
  };
  return c;
}

export class InputRouter {
  private geom: Geometry;
  private state: SessionState;
  /** 单指优先：只跟踪第一指 id，第二指事件直接丢弃（EC-04 / UX-E03） */
  private activeFinger: number = -1;
  private pressDownMs: number = 0;
  private pressX: number = 0;
  private pressY: number = 0;
  private pressZone: HitZone = HitZone.NONE;
  private pressCell: number = -1;
  private pressBtn: number = -1;
  private pressGid: string = '';
  private pressing: boolean = false;

  constructor(geom: Geometry, state: SessionState) {
    this.geom = geom;
    this.state = state;
  }

  /** 供 render 绘制浮层（只读） */
  getOverlayButtons(): OverlayButton[] {
    return overlayButtons(this.geom, this.state.topState, this.state.confirmPending);
  }

  /** 当前育苗环按钮（由 GameController 依据解锁数注入） */
  private buttons: BtnDef[] = [];
  setButtons(buttons: BtnDef[]): void { this.buttons = buttons; }

  /** 平台触控事件入口。返回是否产生了命令（用于 requestSingleFrame 即时反馈） */
  onPointer(p: PointerSample): boolean {
    // 单指优先：多指时只处理第一指；非活动指的事件直接丢弃
    if (p.fingerCount > 1 && p.fingerId !== this.activeFinger && this.activeFinger >= 0) {
      return false;
    }
    if (p.phase === PointerPhase.DOWN) {
      if (this.activeFinger >= 0) { return false; } // 已有第一指，第二指丢弃
      return this.onDown(p);
    }
    if (p.phase === PointerPhase.UP) {
      if (p.fingerId !== this.activeFinger) { return false; }
      return this.onUp(p);
    }
    if (p.phase === PointerPhase.CANCEL) {
      this.cancelPress();
      return false;
    }
    // MOVE：记录位移，超过容差则取消本次点按（但长按仍在原判定区）
    return false;
  }

  private onDown(p: PointerSample): boolean {
    this.activeFinger = p.fingerId;
    this.pressing = true;
    this.pressDownMs = p.timeMs;
    this.pressX = p.x;
    this.pressY = p.y;
    this.pressZone = HitZone.NONE;
    this.pressCell = -1;
    this.pressBtn = -1;
    this.pressGid = '';

    // 模态浮层：底层三区不可点（防误触穿透，ux §5.3）
    const overlays: OverlayButton[] = this.getOverlayButtons();
    if (overlays.length > 0) {
      const id: string = hitOverlay(overlays, p.x, p.y);
      if (id.length > 0) {
        this.pressZone = HitZone.BLANK; // 浮层区不做长按语义
        this.pressGid = id;             // 借用 gid 字段暂存浮层按钮 id
        return false;                    // 抬手时派发
      }
      return false; // 浮层出现时点空白 = 忽略
    }

    const hit: HitResult = this.geom.hitTest(p.x, p.y, this.buttons);
    this.pressZone = hit.zone;
    this.pressCell = hit.cellIndex;
    this.pressBtn = hit.btnIndex;
    if (hit.zone === HitZone.NURSERY && hit.btnIndex >= 0 && hit.btnIndex < this.buttons.length) {
      this.pressGid = this.buttons[hit.btnIndex].gid;
    }
    // 边缘抑触：u > 0.90 事件直接忽略（EC-05 / UX-E01），不计灰闪
    return false;
  }

  private onUp(p: PointerSample): boolean {
    const dur: number = p.timeMs - this.pressDownMs;
    const dx: number = p.x - this.pressX;
    const dy: number = p.y - this.pressY;
    const moved: boolean = Math.sqrt(dx * dx + dy * dy) > TAP_SLOP_VP;
    const longPress: boolean = dur >= LONG_PRESS_MS && !moved;
    const zone: HitZone = this.pressZone;
    const cell: number = this.pressCell;
    const btn: number = this.pressBtn;
    const gid: string = this.pressGid;
    this.cancelPress();

    // 浮层按钮（含二次确认）
    // BUG-10：只认「按下时记录的那个按钮」。抬手点若仍落在其 hotRho（含 TAP_SLOP_VP
    // 容差）内才优先执行该按钮；否则忽略，避免手指滑动到相邻按钮造成误触发。
    const overlays: OverlayButton[] = this.getOverlayButtons();
    if (overlays.length > 0) {
      let pressed: OverlayButton | undefined = undefined;
      for (let i = 0; i < overlays.length; i++) {
        if (overlays[i].id === gid) { pressed = overlays[i]; break; }
      }
      let id: string = '';
      if (pressed !== undefined && gid.length > 0) {
        const r: number = (pressed.hotRho > 0 ? pressed.hotRho : pressed.rho) + TAP_SLOP_VP;
        const ox: number = p.x - pressed.cx;
        const oy: number = p.y - pressed.cy;
        if (ox * ox + oy * oy <= r * r) { id = pressed.id; }
      }
      if (id.length === 0) { return false; }
      if (id === 'START') { return this.push(cmd(InputCmdKind.START_GAME)); }
      if (id === 'RESUME') { return this.push(cmd(InputCmdKind.RESUME)); }
      // R-01：设置浮层入口 / 返回 / 四个开关（与 overlay.ts 的 id 一一对应）
      if (id === 'OPEN_SETTINGS') { return this.push(cmd(InputCmdKind.OPEN_SETTINGS)); }
      if (id === 'CLOSE_SETTINGS') { return this.push(cmd(InputCmdKind.CLOSE_SETTINGS)); }
      if (id === 'CYCLE_TEXT_SCALE') { return this.push(cmd(InputCmdKind.CYCLE_TEXT_SCALE)); }
      if (id === 'TOGGLE_REDUCE_MOTION') { return this.push(cmd(InputCmdKind.TOGGLE_REDUCE_MOTION)); }
      if (id === 'TOGGLE_HAPTICS') { return this.push(cmd(InputCmdKind.TOGGLE_HAPTICS)); }
      if (id === 'TOGGLE_AOD') { return this.push(cmd(InputCmdKind.TOGGLE_AOD)); }
      if (id === 'CONFIRM') {
        // 二次确认须执行「待确认的那个动作」，不能固定为重开（ux §6.4）
        const pending: string = this.state.confirmPending;
        if (pending === 'TO_MENU') { return this.push(cmd(InputCmdKind.TO_MENU)); }
        return this.push(cmd(InputCmdKind.RESTART));
      }
      if (id === 'CANCEL') {
        // 取消二次确认：回到暂停浮层
        const c: InputCommand = cmd(InputCmdKind.CANCEL_CONFIRM);
        return this.push(c);
      }
      if (id === 'RESTART') { return this.push(cmd(InputCmdKind.RESTART)); }
      if (id === 'TO_MENU') { return this.push(cmd(InputCmdKind.TO_MENU)); }
      return false;
    }

    // UX-E04：长按过程中状态切换（如切到 PAUSED）→ 取消长按，不触发任何语义
    if (this.state.topState !== TopState.RUNNING) { return false; }

    // EC-04：落子后 150 ms 输入锁（由唯一 tick 递减），忽略后续点按
    if (this.state.inputLockLeft > 0) { return false; }

    if (zone === HitZone.EDGE || zone === HitZone.NONE) {
      return false; // 直接忽略，不计灰闪
    }

    // 长按语义（ux §6.1）
    if (longPress) {
      if (zone === HitZone.CORE) {
        return this.push(cmd(InputCmdKind.PAUSE));
      }
      if (this.state.subState === SubState.WAVE_INTERMISSION) {
        return this.push(cmd(InputCmdKind.SKIP_INTERMISSION)); // 无额外奖励 W-E02
      }
      if (zone === HitZone.CELL && cell >= 0) {
        return this.pushLongUndo(cell);
      }
      if (zone === HitZone.NURSERY) {
        // 长按育苗环按钮 → 1 行说明卡（松手即消），不撤销
        return this.pushHint(gid);
      }
      return false;
    }

    // 短按（Tap）
    if (zone === HitZone.NURSERY && btn >= 0) {
      const c: InputCommand = cmd(InputCmdKind.SELECT_GUARD);
      c.gid = gid;
      c.btnIndex = btn;
      c.zone = HitZone.NURSERY;
      return this.push(c);
    }
    if (zone === HitZone.CELL && cell >= 0) {
      // F-A：结晶只出现在已占用的守卫环格，不与部署冲突；短按该格优先收取凝晶。
      // 长按仍为撤销 / 说明卡（长按分支在本段之前已 return），语义不变。
      let hasDew: boolean = false;
      for (let i = 0; i < this.state.dews.length; i++) {
        if (this.state.dews[i].cellIndex === cell) { hasDew = true; break; }
      }
      const c: InputCommand = cmd(hasDew ? InputCmdKind.COLLECT_DEW : InputCmdKind.PLACE_AT);
      c.cellIndex = cell;
      c.zone = HitZone.CELL;
      return this.push(c);
    }
    if (zone === HitZone.CORE) {
      return false; // 短按芯灯无操作（避免误暂停）
    }
    // 点空白 → 取消选中
    return this.push(cmd(InputCmdKind.CANCEL_SELECT));
  }

  /** 3 s 内撤销返还 floor(0.7·cost)；超时改为说明卡（EC-06） */
  private pushLongUndo(cellIndex: number): boolean {
    const cell: CellState = this.state.cells[cellIndex];
    const age: number = this.state.sessionTime - cell.placedAt;
    if (cell.occupantUid === 0) { return false; }
    if (age > T_UNDO) {
      // 超 3 s 不撤销；显示该守卫 1 行说明卡
      const gi: number = this.state.guardIndexAt(cellIndex);
      const gid: string = gi >= 0 ? this.state.guards[gi].gid : '';
      return this.pushHint(gid);
    }
    const c2: InputCommand = cmd(InputCmdKind.UNDO_AT);
    c2.cellIndex = cellIndex;
    c2.zone = HitZone.CELL;
    return this.push(c2);
  }

  private pushHint(gid: string): boolean {
    const c: InputCommand = cmd(InputCmdKind.SHOW_HINT);
    c.gid = gid; // gameLoop 读取后生成说明卡文本
    return this.push(c);
  }

  private push(c: InputCommand): boolean {
    this.state.pendingCommands.push(c);
    return true; // 有命令 → GameController 立即 requestSingleFrame()，保证 ≤100 ms 反馈
  }

  private cancelPress(): void {
    this.activeFinger = -1;
    this.pressing = false;
    this.pressZone = HitZone.NONE;
    this.pressCell = -1;
    this.pressBtn = -1;
    this.pressGid = '';
  }

  /** 供 GameController 在状态切换时清理长按（UX-E04） */
  reset(): void { this.cancelPress(); }
}
