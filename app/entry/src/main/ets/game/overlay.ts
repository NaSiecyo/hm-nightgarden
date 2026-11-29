/**
 * 《夜圃》模态浮层按钮布局（纯函数，S0 几何的下游）
 *
 * 权威来源：design/ux/01-round-screen-ux.md §5.3（浮层规则）/ §6.4（二次确认）/
 *           §6.2（最小触控目标）/ design/gdd/01-core-loop.md §6.1
 *
 * 所有浮层按钮为圆形 / 圆弧卡片，落在 r ≤ Rs 内（零裁切），
 * 中心 r_c = 0.60R、外接半径 ρ = 0.115R → r_c + ρ = 0.715R ≤ 0.86R ✓。
 * 相邻按钮中心距 ≈ 0.60R（基准屏约 140 px）≫ 2ρ，互不重叠且默认焦点在「取消」。
 * 禁用横贯全宽弹窗；握持死角 θ∈[75°,105°]∪[255°,285°] 不放按钮（避表冠）。
 *
 * 【BUG-02(c)】命中半径 hotRho 与绘制半径 rho 解耦：弧按钮 max(rho·1.35, 0.14R)、
 *   主菜单 START 0.26R；hitOverlay() 用 hotRho 并做最近圆心裁决 → 小屏真实放大可点区。
 * 【BUG-09】按 (W,H,ks,topState,confirmPending) 显式 key 缓存，复用数组；
 *   render.drawOverlay() 与 InputRouter.getOverlayButtons() 每帧各调一次均命中缓存。
 * 【F-C】按钮文案 ≤3 字，避免 130% 文本档被 fitText 截断。
 */
import { Point, TopState } from './types';
import { Geometry } from './geometry';

export interface OverlayButton {
  id: string;       // START / RESUME / RESTART / TO_MENU / CONFIRM / CANCEL
  cx: number;
  cy: number;
  rho: number;      // 绘制外接半径 (vp)
  hotRho: number;   // 命中热区半径 (vp)，与绘制半径解耦（BUG-02(c)）
  label: string;
}

const BTN_R_U: number = 0.60;      // 按钮中心极径
const BTN_RHO_U: number = 0.115;   // 按钮外接半径

function makeButton(geom: Geometry, id: string, label: string, thetaDeg: number): OverlayButton {
  const p: Point = geom.polar(BTN_R_U, thetaDeg);
  const rho: number = BTN_RHO_U * geom.getR();
  const b: OverlayButton = {
    id: id, cx: p.x, cy: p.y, rho: rho,
    hotRho: Math.max(rho * 1.35, 0.14 * geom.getR()), label: label
  };
  return b;
}

/** BUG-09：显式 key 缓存（同一 Geometry 尺寸 / k_s / 状态组合复用同一数组，只读） */
let cachedKey: string = '';
let cachedButtons: OverlayButton[] = [];

/**
 * 按顶层状态与二次确认态返回浮层按钮。
 * RUNNING 时返回空数组（浮层不出现，底层三区可点）。
 */
export function overlayButtons(geom: Geometry, topState: TopState,
                               confirmPending: string): OverlayButton[] {
  const key: string = geom.getW().toFixed(1) + '|' + geom.getH().toFixed(1) + '|' +
    geom.getKs().toFixed(3) + '|' + topState + '|' + confirmPending;
  if (key === cachedKey) { return cachedButtons; }

  const out: OverlayButton[] = [];
  if (topState === TopState.MAIN_MENU || topState === TopState.BOOT) {
    // 主菜单：圆心一个大按钮（ρ=0.20R ≥ 44vp）；命中热区放大到 0.26R
    const b: OverlayButton = {
      id: 'START', cx: geom.getCx(), cy: geom.getCy(),
      rho: 0.20 * geom.getR(), hotRho: 0.26 * geom.getR(), label: '开始'
    };
    out.push(b);
    // R-01：设置入口（θ=150°，避开握持死角 [75,105]∪[255,285]）；
    // 与主按钮中心距 0.60R，hotRho 0.26R + 0.155R < 0.60R，互不重叠。
    out.push(makeButton(geom, 'OPEN_SETTINGS', '设置', 150));
  } else if (topState === TopState.SETTINGS) {
    // R-01：设置浮层四个开关环列 + 圆心「返回」。环列角避开死角带；
    // 相邻角距 ≥60°、中心距 0.60R > 2·hotRho(0.155R)，最近圆心裁决无歧义。
    out.push(makeButton(geom, 'CYCLE_TEXT_SCALE', '字号', 30));
    out.push(makeButton(geom, 'TOGGLE_REDUCE_MOTION', '动效', 150));
    out.push(makeButton(geom, 'TOGGLE_HAPTICS', '振动', 210));
    out.push(makeButton(geom, 'TOGGLE_AOD', '常亮', 315));
    out.push({
      id: 'CLOSE_SETTINGS', cx: geom.getCx(), cy: geom.getCy(),
      rho: 0.16 * geom.getR(), hotRho: 0.22 * geom.getR(), label: '返回'
    });
  } else if (confirmPending.length > 0) {
    // 二次确认浮层：默认焦点「取消」（防误触确认，ux §6.4）
    out.push(makeButton(geom, 'CONFIRM', '确认', 150));
    out.push(makeButton(geom, 'CANCEL', '取消', 300));
  } else if (topState === TopState.PAUSED) {
    out.push(makeButton(geom, 'RESUME', '继续', 150));
    out.push(makeButton(geom, 'RESTART', '重开', 225));
    out.push(makeButton(geom, 'TO_MENU', '主菜单', 300));
    // R-01：暂停态设置入口（θ=30°，与其余三角相邻距 ≥75°，避开死角带）
    out.push(makeButton(geom, 'OPEN_SETTINGS', '设置', 30));
  } else if (topState === TopState.RESULT) {
    out.push(makeButton(geom, 'RESTART', '重开', 150));
    out.push(makeButton(geom, 'TO_MENU', '主菜单', 300));
  }
  cachedKey = key;
  cachedButtons = out;
  return out;
}

/**
 * 命中浮层按钮（圆形距离判定，禁用 AABB）。
 * BUG-02(c)/BUG-10：用 hotRho 而非 rho，且做最近圆心裁决；找到返回 id，否则返回 ''。
 */
export function hitOverlay(buttons: OverlayButton[], x: number, y: number): string {
  let best: string = '';
  let bestD2: number = 0;
  for (let i = 0; i < buttons.length; i++) {
    const b: OverlayButton = buttons[i];
    const r: number = b.hotRho > 0 ? b.hotRho : b.rho;
    const dx: number = x - b.cx;
    const dy: number = y - b.cy;
    const d2: number = dx * dx + dy * dy;
    if (d2 <= r * r && (best.length === 0 || d2 < bestD2)) {
      best = b.id;
      bestD2 = d2;
    }
  }
  return best;
}
