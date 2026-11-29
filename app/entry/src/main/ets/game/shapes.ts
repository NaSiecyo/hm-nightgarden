/**
 * 《夜圃》S8 · 程序化自绘造型（D1–D4 / E1–E4，MVP 4+4）
 *
 * 权威来源：design/art/02-original-character-design.md §1–§4 / §6 / §8
 *           design/art/01-art-bible.md §2（轮廓语言）/ §4（辉光三件套）/ §5（纹理）
 *           design/art/05-accessibility-and-copyright.md B3（黑名单）/ B6（自检）
 *
 * 【冻结项】造型 ID D* / E* 与 draw* 例程名不变（art/02 §9）；GDD 单位改名不改代码，
 *   映射由 units.ts 显式完成。P1 的 D5/E5 停用即可，其余 8 个例程零改动。
 *
 * 【纯函数契约 art/04 §1.2】每个 draw* 不读全局可变状态、不加载资源、不起定时器，
 *   只依赖 IDraw2D 抽象（ADR-006）→ 可注入 mock 做无真机单测。
 *
 * 【坐标 / 符号】art v0.2：`u` 专属 GDD 归一化极径 r/R；本文件局部绘制基准为
 *   **`q` = 0.078·Rs ≈ 0.0671R**（工程侧常量 Q_RATIO）。调用方在 render.ts 完成
 *   translate(cx,cy) + scale(q·k, −q·k)；本文件内部一律用 q 归一化单位
 *   （1.0 = 单位外接圆半径，+y 向上），**绝不用 u 表示长度或缩放基准**。
 *   文字一律在 restore() 之后、未翻转坐标系中绘制（故本文件不画文字）。
 *
 * 【版权红线】全阵营无眼 / 口 / 表情 / 四肢；守卫辐射对称 + 菌丝底盘 + 单一几何核；
 *   蚀体严格非对称 + 拖尾 + 蚀缝，永不闭合规则对称轮廓；无绿色 / 黄色圆盘 / 放射花瓣。
 *
 * 【art v0.2 终版收敛 · 已逐项回归核对 §7.2 映射表】
 *   D4(U03/G03) 圆角盾形核 + 同心生长纹 TX-RING 替代方核 / TX-MESH（退役）；
 *   D1(U01/G01) 产光为「盏心菱形核涨落 + HUD 数值跳动」，取消上浮产出物（A4）；
 *   E4(U10/E04) 子圆 3 个对齐 GDD「3 只 / 组」；u 专属极径，局部长度基准为 q（= Q_RATIO）。
 */
import { IDraw2D, ShapeState } from './types';
import { C, LW_BG, LW_FG, LW_TX, LW_CORE } from './palette';

/** 椭圆（4 段三次贝塞尔），不依赖 ctx.ellipse 可用性 */
function ellipsePath(d: IDraw2D, cx: number, cy: number, rx: number, ry: number): void {
  const k: number = 0.5522847498;
  d.moveTo(cx + rx, cy);
  d.bezierCurveTo(cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry);
  d.bezierCurveTo(cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy);
  d.bezierCurveTo(cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry);
  d.bezierCurveTo(cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy);
  d.closePath();
}

/** 正 n 边形路径（顶点朝上，+y 向上） */
function polygonPath(d: IDraw2D, cx: number, cy: number, r: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a: number = Math.PI / 2 + i * 2 * Math.PI / n;
    const x: number = cx + r * Math.cos(a);
    const y: number = cy + r * Math.sin(a);
    if (i === 0) { d.moveTo(x, y); } else { d.lineTo(x, y); }
  }
  d.closePath();
}

/**
 * 辉光三件套（art/01 §4 / art/02 §1.2）：暗底描边 → 亮线 → 可选 1 圈半透明外扩。
 * 禁止 shadowBlur；globalAlpha 层数 ≤3。
 */
function glow(d: IDraw2D, color: string, alpha: number, withOuter: boolean): void {
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(color, LW_FG, alpha, []);
  if (withOuter) { d.stroke(color, LW_FG * 1.6, 0.30, []); }
}

/** 冷却 / 不可用：轮廓改虚线 + TX-HATCH 斜线覆盖（形状编码，非仅颜色） */
function cdDash(): number[] { return [0.10, 0.08]; }

function isCD(s: ShapeState): boolean { return s === ShapeState.CD; }
function lwu(s: ShapeState): number { return s === ShapeState.HIT ? 0.85 : 1.0; }

/** B · 菌丝底盘：3 段虚线弧，全守卫阵营签名（art/02 §1.3） */
export function drawGuardBase(d: IDraw2D, wide: boolean): void {
  const r: number = wide ? 0.56 : 0.44;
  const cy: number = wide ? -0.40 : -0.50;
  d.beginPath();
  d.arc(0, cy, r, Math.PI * 1.15, Math.PI * 1.85);
  d.stroke(C.lineStruct, LW_TX, 0.6, [0.10, 0.07]);
}

/** N · 中心几何核（职能身份证，art/02 §1.7 / §6） */
export function drawNucleus(d: IDraw2D, shape: string, color: string,
                            state: ShapeState, phase: number): void {
  const pulse: number = 1 + 0.06 * Math.sin(phase * Math.PI * 2);
  const grow: number = state === ShapeState.ACT ? 1.24 : pulse;
  d.save();
  d.scale(grow, grow);
  if (shape === 'diamond') {
    d.beginPath();
    d.moveTo(0, 0.34); d.lineTo(0.16, 0.10); d.lineTo(0, -0.14);
    d.lineTo(-0.16, 0.10); d.closePath();
    d.fill(color);
    d.stroke(color, LW_CORE, 0.30, []);
  } else if (shape === 'triangle') {
    d.beginPath();
    d.moveTo(0, 0.30); d.lineTo(-0.18, -0.04); d.lineTo(0.18, -0.04); d.closePath();
    d.fill(color);
    d.stroke(color, LW_CORE, 0.30, []);
  } else if (shape === 'ring') {
    d.beginPath(); d.arc(0, 0.10, 0.20, 0, Math.PI * 2);
    d.stroke(color, LW_CORE * 1.6, 0.9, []);
  } else if (shape === 'shield') {
    // 圆角盾形核（圆 + 弧构成，非方形，消解 GDD「无方形网格」冲突）
    d.beginPath();
    d.moveTo(-0.18, 0.20);
    d.quadraticCurveTo(0, 0.40, 0.18, 0.20);
    d.lineTo(0.16, -0.04);
    d.quadraticCurveTo(0, -0.24, -0.16, -0.04);
    d.closePath();
    d.fill(color);
    d.stroke(color, LW_CORE, 0.30, []);
  } else {
    // hex（P1 D5 预留）；MVP 不调用
    d.beginPath(); polygonPath(d, 0, 0.10, 0.20, 6);
    d.fill(color);
  }
  d.restore();
}

/** TX-HATCH 45° 斜线（冷却 / 禁用语义） */
function hatch(d: IDraw2D, halfW: number, halfH: number): void {
  d.beginPath();
  let i: number = -halfW - halfH;
  while (i <= halfW + halfH) {
    d.moveTo(i - halfH, -halfH);
    d.lineTo(i + halfH, halfH);
    i += 0.16;
  }
  d.stroke(C.text2, LW_TX, 0.5, []);
}

/** TX-RING 同心生长纹（D1 鳃纹 / D4 盾纹，替代 TX-MESH 方形网格） */
function ringTexture(d: IDraw2D, color: string, count: number): void {
  d.beginPath();
  for (let i = 0; i < count; i++) {
    const r: number = 0.22 + 0.12 * i;
    d.moveTo(r, 0);
    d.arc(0, 0, r, 0, Math.PI);
  }
  d.stroke(color, LW_TX, 0.45, []);
}

// ---------------------------------------------------------------------------
// 防守单位 D1–D4
// ---------------------------------------------------------------------------

/** D1 · 杯族 · 菱形核 · 产光（G01 露盏菌）。ACT 仅盏心核涨落，无下落产出物。 */
export function drawD1(d: IDraw2D, state: ShapeState, phase: number): void {
  const dash: number[] = isCD(state) ? cdDash() : [];
  d.save(); d.scale(lwu(state), lwu(state));
  drawGuardBase(d, false);
  // 杯壁左 / 右
  d.beginPath();
  d.moveTo(-0.72, 0.55); d.quadraticCurveTo(-0.86, -0.10, 0, -0.45);
  d.moveTo(0.72, 0.55); d.quadraticCurveTo(0.86, -0.10, 0, -0.45);
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.glowTeal, LW_FG, 0.55, dash);
  // 杯口椭圆
  d.beginPath(); ellipsePath(d, 0, 0.55, 0.72, 0.20);
  d.fill(C.bgTrack);
  d.stroke(C.glowTeal, LW_FG, 0.9, dash);
  // 鳃纹
  ringTexture(d, C.glowTeal, 3);
  drawNucleus(d, 'diamond', C.glowTeal, state, phase);
  if (isCD(state)) { hatch(d, 0.72, 0.55); }
  d.restore();
}

/** D2 · 垫族 · 三角核 · 直射（G02 孢灯苔）。5 根苔棘，ACT 中央棘伸长。 */
export function drawD2(d: IDraw2D, state: ShapeState, phase: number): void {
  const dash: number[] = isCD(state) ? cdDash() : [];
  d.save(); d.scale(lwu(state), lwu(state));
  drawGuardBase(d, false);
  d.beginPath();
  d.moveTo(-0.82, -0.10);
  d.arc(0, -0.10, 0.82, 0, Math.PI);
  d.lineTo(0.70, -0.44);
  d.quadraticCurveTo(0, -0.56, -0.70, -0.44);
  d.closePath();
  d.fill(C.bgTrack);
  glow(d, C.glowIce, 0.55, false);
  // 5 根苔棘
  d.beginPath();
  for (let i = 0; i < 5; i++) {
    const x: number = -0.60 + i * 0.30;
    const dx: number = 0.18 * x;
    const top: number = (state === ShapeState.ACT && i === 2) ? 0.95 : 0.62 + 0.10 * (1 - Math.abs(x) / 0.6);
    d.moveTo(x, -0.02);
    d.quadraticCurveTo(x + dx, 0.30, x + 2 * dx, top);
  }
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.glowIce, LW_FG, 0.85, dash);
  // TX-DOT 点阵
  d.beginPath();
  for (let j = -2; j <= 2; j++) {
    d.moveTo(j * 0.24, 0.02); d.arc(j * 0.24, 0.02, 0.035, 0, Math.PI * 2);
  }
  d.stroke(C.glowIce, LW_TX, 0.35, []);
  drawNucleus(d, 'triangle', C.glowIce, state, phase);
  if (isCD(state)) { hatch(d, 0.82, 0.42); }
  d.restore();
}

/** D3 · 环族 · 圆环核 · 减速（G04 凝霜茸）。线框扇环瓣，非放射花瓣圆盘。 */
export function drawD3(d: IDraw2D, state: ShapeState, phase: number): void {
  const dash: number[] = isCD(state) ? cdDash() : [];
  d.save(); d.scale(lwu(state), lwu(state));
  drawGuardBase(d, false);
  d.beginPath(); d.arc(0, 0, 0.80, 0, Math.PI * 2);
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.glowIce, LW_FG, 0.85, dash);
  d.beginPath(); d.arc(0, 0, 0.58, 0, Math.PI * 2);
  d.stroke(C.glowIce, LW_TX, 0.6, []);
  // 6 片线框扇环瓣，瓣间留 15° 空隙；HIT 缺 1 段
  const petals: number = state === ShapeState.HIT ? 5 : 6;
  for (let i = 0; i < petals; i++) {
    const a0: number = i * Math.PI / 3 + 0.07;
    const a1: number = a0 + Math.PI / 4;
    d.beginPath();
    d.arc(0, 0, 0.80, a0, a1);
    d.arc(0, 0, 0.58, a1, a0);
    d.closePath();
    d.stroke(C.glowIce, LW_TX, 0.5, []);
  }
  ringTexture(d, C.glowIce, 2);
  drawNucleus(d, 'ring', C.glowIce, state, phase);
  if (isCD(state)) { hatch(d, 0.80, 0.80); }
  d.restore();
}

/** D4 · 罩族 · 圆角盾形核 · 阻挡（G03 韧壳藓）。同心生长纹，IDLE 完全静止。 */
export function drawD4(d: IDraw2D, state: ShapeState, phase: number): void {
  const dash: number[] = isCD(state) ? cdDash() : [];
  d.save(); d.scale(lwu(state), lwu(state));
  drawGuardBase(d, true);
  d.beginPath();
  d.moveTo(-0.70, -0.30);
  d.bezierCurveTo(-0.78, 0.50, -0.40, 0.82, 0, 0.82);
  d.bezierCurveTo(0.40, 0.82, 0.78, 0.50, 0.70, -0.30);
  d.closePath();
  d.fill(C.bgPanel);
  glow(d, C.glowTeal, 0.55, false);
  // 同心生长纹（压实质感），不发光
  d.beginPath();
  for (let i = 0; i < 3; i++) {
    const r: number = 0.24 + 0.14 * i;
    d.moveTo(r, 0.10); d.arc(0, 0.10, r, 0, Math.PI);
  }
  d.stroke(C.lineStruct, LW_TX, 0.55, []);
  // 底沿
  d.beginPath(); d.moveTo(-0.78, -0.32); d.lineTo(0.78, -0.32);
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.glowTeal, LW_FG, 0.9, []);
  // HIT：罩面 TX-CRACK 累加 1 段（形状编码耐久，不用血条）
  if (state === ShapeState.HIT) {
    d.beginPath();
    d.moveTo(-0.30, 0.60); d.lineTo(-0.10, 0.34); d.lineTo(-0.22, 0.10);
    d.stroke(C.erosion, LW_FG, 0.8, []);
  }
  drawNucleus(d, 'shield', C.glowTeal, state, phase);
  if (isCD(state)) { hatch(d, 0.70, 0.80); }
  d.restore();
}

// ---------------------------------------------------------------------------
// 进攻单位 E1–E4（严格非对称、无底盘、无核、拖尾 + 蚀缝）
// ---------------------------------------------------------------------------

/** 敌方通用：非对称墨体描边 + 拖尾丝 + 蚀缝（art/02 §1.4） */
function erosionBody(d: IDraw2D, state: ShapeState, phase: number,
                      tailCount: number, crack: number[][]): void {
  const alpha: number = state === ShapeState.HIT ? 0.35 : 0.5;
  d.beginPath();
  d.moveTo(0.10, 0.72);
  d.bezierCurveTo(0.62, 0.60, 0.66, 0.02, 0.40, -0.52);
  d.bezierCurveTo(0.10, -0.70, -0.48, -0.60, -0.48, -0.44);
  d.bezierCurveTo(-0.72, -0.10, -0.60, 0.48, 0.10, 0.72);
  d.closePath();
  d.fill(C.erosionDeep);
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.erosion, LW_FG, alpha, []);
  // 拖尾丝（−y 侧，长度不等，渐细）
  d.beginPath();
  for (let i = 0; i < tailCount; i++) {
    const sx: number = -0.30 + i * 0.22;
    const ex: number = -0.55 + i * 0.26;
    d.moveTo(sx, -0.40);
    d.quadraticCurveTo(sx - 0.10, -0.70, ex, -0.90 - i * 0.06);
  }
  d.stroke(C.erosion, LW_TX, 0.35, []);
  // 蚀缝 TX-CRACK
  d.beginPath();
  for (let i = 0; i < crack.length; i++) {
    d.moveTo(crack[i][0], crack[i][1]);
    d.lineTo(crack[i][2], crack[i][3]);
  }
  d.stroke(C.erosion, LW_FG, state === ShapeState.ACT ? 0.9 : 0.7, []);
}

function crackBase(): number[][] {
  const c: number[][] = [
    [-0.20, 0.55, 0.02, 0.20],
    [0.02, 0.20, -0.08, -0.10],
    [-0.08, -0.10, 0.18, -0.35]
  ];
  return c;
}

/** E1 · 渗滴（E01 渗墨）基础渗：单水滴 + 2 尾丝 + 中央蚀缝 */
export function drawE1(d: IDraw2D, state: ShapeState, phase: number): void {
  d.save();
  if (state === ShapeState.FADE) { d.scale(0.6, 0.6); }
  erosionBody(d, state, phase, 2, crackBase());
  d.restore();
}

/** E2 · 裂壳（E02 甲蚀）：扁体 + 3 片破碎壳（片数即护甲档），片间留缺口 */
export function drawE2(d: IDraw2D, state: ShapeState, phase: number): void {
  d.save();
  d.scale(1.0, 0.80);
  erosionBody(d, state, phase, 1, crackBase());
  d.restore();
  const shells: number = state === ShapeState.HIT ? 2 : 3; // 掉片 = 护甲破损（形状编码）
  for (let i = 0; i < shells; i++) {
    const a: number = (20 + i * 130) * Math.PI / 180;
    const sx: number = 0.55 * Math.cos(a);
    const sy: number = 0.55 * Math.sin(a);
    d.beginPath();
    d.moveTo(sx + 0.20, sy + 0.10);
    d.lineTo(sx + 0.06, sy + 0.26);
    d.lineTo(sx - 0.20, sy + 0.14);
    d.lineTo(sx - 0.14, sy - 0.12);
    d.closePath();
    d.fill(C.bgPanel);
    d.stroke(C.lineStruct, LW_TX, 0.8, []);
  }
}

/** E3 · 疾蚀（E03 疾洇）：唯一细长纺锤 + 3 长尾丝（形状表达速度） */
export function drawE3(d: IDraw2D, state: ShapeState, phase: number): void {
  d.save();
  d.scale(0.55, 1.10);
  d.beginPath();
  d.moveTo(0.02, 0.95);
  d.quadraticCurveTo(0.62, 0.30, 0.36, -0.45);
  d.quadraticCurveTo(0, -0.70, -0.44, -0.40);
  d.quadraticCurveTo(-0.55, 0.28, 0.02, 0.95);
  d.closePath();
  d.fill(C.erosionDeep);
  d.stroke(C.bgVoid, LW_BG, 1.0, []);
  d.stroke(C.erosion, LW_FG, 0.5, []);
  d.restore();
  d.beginPath();
  for (let i = 0; i < 3; i++) {
    d.moveTo(-0.12 + i * 0.12, -0.38);
    d.quadraticCurveTo(-0.20 + i * 0.10, -0.70, -0.30 + i * 0.16, -0.90 - i * 0.07);
  }
  d.stroke(C.erosion, LW_TX, 0.35, []);
  d.beginPath();
  d.moveTo(0.05, 0.70); d.lineTo(-0.04, 0.20); d.lineTo(0.06, -0.25);
  d.stroke(C.erosion, LW_FG, 0.7, []);
}

/** E4 · 群孢（E04 絮群）：3 个子圆团块（对齐 GDD「3 只 / 组」），非单一 blob */
export function drawE4(d: IDraw2D, state: ShapeState, phase: number): void {
  const rs: number[] = [0.42, 0.34, 0.30];
  const xs: number[] = [0.20, -0.34, 0.10];
  const ys: number[] = [0.28, 0.02, -0.38];
  const n: number = state === ShapeState.HIT ? 2 : 3; // 子圆数递减
  for (let i = 0; i < n; i++) {
    d.beginPath(); d.arc(xs[i], ys[i], rs[i], 0, Math.PI * 2);
    d.fill(C.erosionDeep);
    d.stroke(C.erosion, LW_TX, 0.5, []);
  }
  d.beginPath();
  d.moveTo(-0.10, 0.40); d.lineTo(0.18, 0.10); d.lineTo(-0.06, -0.20);
  d.stroke(C.erosion, LW_FG, 0.65, []);
  d.beginPath();
  for (let i = 0; i < n; i++) {
    d.moveTo(xs[i], ys[i] - rs[i]);
    d.quadraticCurveTo(xs[i] - 0.10, ys[i] - rs[i] - 0.25, xs[i] - 0.16, ys[i] - rs[i] - 0.40);
  }
  d.stroke(C.erosion, LW_TX, 0.3, []);
}

/** 按冻结造型 ID 分派守卫绘制（units.ts 提供映射） */
export function drawGuardById(d: IDraw2D, shapeId: string, state: ShapeState, phase: number): void {
  if (shapeId === 'D1') { drawD1(d, state, phase); }
  else if (shapeId === 'D2') { drawD2(d, state, phase); }
  else if (shapeId === 'D3') { drawD3(d, state, phase); }
  else if (shapeId === 'D4') { drawD4(d, state, phase); }
  else { drawD1(d, state, phase); }
}

/** 按冻结造型 ID 分派蚀体绘制 */
export function drawEroderById(d: IDraw2D, shapeId: string, state: ShapeState, phase: number): void {
  if (shapeId === 'E1') { drawE1(d, state, phase); }
  else if (shapeId === 'E2') { drawE2(d, state, phase); }
  else if (shapeId === 'E3') { drawE3(d, state, phase); }
  else if (shapeId === 'E4') { drawE4(d, state, phase); }
  else { drawE1(d, state, phase); }
}

// ---------------------------------------------------------------------------
// 资源 / HUD / 特效
// ---------------------------------------------------------------------------

/**
 * ICON.DEW 光露：菱形结晶 + 短竖线（无圆轮廓 / 无射线 / 非黄色）。
 *
 * lwScale：可选线宽补偿系数（默认 1.0，既有调用零影响）。调用侧用
 * d.scale(q·k, −q·k) 缩小几何时，归一化线宽 LW_FG / LW_TX 会被同步缩到
 * 0.100·q·0.62 ≈ 0.97 vp，低于 art/01 §8 的 ≥1.8·s px 下限；传 1/k 即可
 * 把线宽补偿回 LW_*·q。**只补偿线宽，几何路径 / 填充 / 内部线零改动**。
 */
export function drawDew(d: IDraw2D, scale: number, lwScale: number = 1.0): void {
  d.save(); d.scale(scale, scale);
  d.beginPath();
  d.moveTo(0, 0.42); d.lineTo(0.30, 0); d.lineTo(0, -0.42); d.lineTo(-0.30, 0); d.closePath();
  d.fill(C.dew);
  d.stroke(C.dewEdge, LW_FG * lwScale, 0.9, []);
  d.beginPath();
  d.moveTo(-0.30, 0); d.lineTo(-0.12, 0.14); d.lineTo(0, 0.42);
  d.lineTo(0.12, 0.14); d.lineTo(0.30, 0);
  d.moveTo(0, -0.22); d.lineTo(0, 0.20);
  d.stroke(C.dewEdge, LW_TX * lwScale, 0.8, []);
  d.restore();
}

/** FX.PROJ 通用菱形弹体（r=0.10u，与资源同形但 1/2 尺寸） */
export function drawProjectile(d: IDraw2D, color: string): void {
  d.beginPath();
  d.moveTo(0, 0.10); d.lineTo(0.10, 0); d.lineTo(0, -0.10); d.lineTo(-0.10, 0); d.closePath();
  d.fill(color);
}

/** HUD.SLOW 六边虚线环（叠在蚀体外，静态零动画；形状编码，不用蓝色作唯一编码） */
export function drawSlowRing(d: IDraw2D): void {
  d.beginPath(); polygonPath(d, 0, 0, 0.55, 6);
  d.stroke(C.glowIce, LW_TX, 0.6, [0.10, 0.08]);
}

/** HUD 线性图标（art/02 §5.2）；比例已按归一化单位给出 */
export function drawHudIcon(d: IDraw2D, id: string): void {
  if (id === 'HUD_WAVE') {
    d.beginPath();
    for (let i = 0; i < 3; i++) {
      const r: number = 0.20 + 0.12 * i;
      d.moveTo(r, 0); d.arc(0, 0, r, -Math.PI * 0.8, -Math.PI * 0.2);
    }
    d.stroke(C.glowIce, LW_FG, 0.85, []);
  } else if (id === 'HUD_CORE') {
    d.beginPath(); polygonPath(d, 0, 0, 0.34, 6);
    d.stroke(C.glowTeal, LW_FG, 0.9, []);
    d.beginPath(); d.arc(0, 0, 0.46, 0, Math.PI * 2);
    d.stroke(C.glowTeal, LW_FG, 0.6, [0.08, 0.06]); // 分段环（段数由调用方裁切）
  } else if (id === 'HUD_PAUSE') {
    d.beginPath();
    d.moveTo(-0.14, -0.28); d.lineTo(-0.14, 0.28);
    d.moveTo(0.14, -0.28); d.lineTo(0.14, 0.28);
    d.stroke(C.text1, LW_FG, 0.9, []);
  } else if (id === 'HUD_CD') {
    d.beginPath(); d.arc(0, 0, 0.30, 0, Math.PI * 1.5);
    d.stroke(C.glowIce, LW_FG, 0.85, [0.08, 0.06]);
  } else {
    drawDew(d, 0.7);
  }
}
