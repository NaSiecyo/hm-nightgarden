/**
 * 《夜圃》S8 · 渲染层（静态层离屏缓存 + 动态层 + 事件层 + HUD + 浮层）
 *
 * 权威来源：design/art/04-asset-spec-and-audio.md §5.1–§5.4（帧预算 / 分层 / 三档 / 烧屏）
 *           design/art/03-round-screen-layout.md §4（10 条裁切规则）
 *           design/art/01-art-bible.md §3（配色）/ §4（辉光）/ §8（字体）
 *           design/gdd/01-core-loop.md §6.1（状态 → 屏幕元素映射）
 *           G1 裁决 A2（u=0.86 细线涟漪淡入、u≤0.80 才展开体块）
 *
 * 【ADR-006】IDraw2D 抽象把 ArkUI Canvas 具体签名收敛在 CanvasDraw / OffscreenDraw
 *   两个适配器内；shapes.ts 是纯函数。静态层位图缓存 + 三级降级（BUG-08）：
 *     drawImage(staticBitmap) → 现场 transfer + transferFromImageBitmap → 直接重绘静态层，
 *   任一失败都不白屏；正常路径每帧零 ImageBitmap 分配。
 *
 * 【零裁切】逐帧对每个动态元素做外接圆判定 r_i + ρ_i ≤ Rs（禁 AABB），
 *   越界直接不绘制 / 回收，不 clamp 贴边；文本水平排布且宽度过 textMaxWidth()。
 *
 * 【AOD / 防烧屏】AOD 档 1-bit 近似只画芯焰 + 波次 + 倒计时；HUD 每 60–120 s
 *   在 ±2 vp 内循环微移；常驻文字用 --text-1 而非纯白（防烧屏）。
 */
import {
  IDraw2D, SessionSnapshot, GuardInstance, EroderInstance, FxInstance, CellDef,
  BtnDef, ShapeState, TopState, SubState, QualityProfile, Outcome, FxKind, Point,
  Ring, EroderPhase, EroderDef, GuardDef, WaveDef, DewInstance
} from './types';
import {
  C, VOID_PURE_BLACK, LW_FG, LW_TX, U_CORE, U_NURSERY_CENTER, U_FIELD_INNER,
  U_RING_SPLIT, U_FIELD_OUTER, U_EXPAND, MAX_L3_HIGHLIGHTS, HUD_SHIFT_VP,
  TEXT_SCALE_LARGE
} from './palette';
import { Geometry } from './geometry';
import { FrameBudget } from './gameLoop';
import {
  drawGuardById, drawEroderById, drawSlowRing, drawProjectile, drawDew
} from './shapes';
import { findGuard, findEroder, shapeOfGuard } from './units';
import { overlayButtons, OverlayButton } from './overlay';
import { WAVE_COUNT, waveAt } from './waves';

/** ease-out（art/01 §6：1-(1-t)²，禁线性与回弹） */
function easeOut(t: number): number {
  const c: number = t < 0 ? 0 : (t > 1 ? 1 : t);
  return 1 - (1 - c) * (1 - c);
}

// ---------------------------------------------------------------------------
// IDraw2D 适配器（ArkUI Canvas 具体签名的唯一收敛点）
// ---------------------------------------------------------------------------

class CanvasDraw implements IDraw2D {
  protected ctx: CanvasRenderingContext2D;
  protected budget: FrameBudget;
  protected alphaDepth: number = 0;

  constructor(ctx: CanvasRenderingContext2D, budget: FrameBudget) {
    this.ctx = ctx;
    this.budget = budget;
    this.setLineCapRound();
  }
  beginPath(): void { this.ctx.beginPath(); }
  moveTo(x: number, y: number): void { this.ctx.moveTo(x, y); this.budget.countPath(1); }
  lineTo(x: number, y: number): void { this.ctx.lineTo(x, y); this.budget.countPath(1); }
  arc(x: number, y: number, r: number, a0: number, a1: number): void {
    this.ctx.arc(x, y, r, a0, a1); this.budget.countPath(2);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.ctx.quadraticCurveTo(cx, cy, x, y); this.budget.countPath(2);
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y); this.budget.countPath(3);
  }
  closePath(): void { this.ctx.closePath(); }
  fill(color: string): void {
    this.ctx.fillStyle = color; this.ctx.fill(); this.budget.countDraw();
  }
  stroke(color: string, width: number, alpha: number, dash: number[]): void {
    // globalAlpha 叠加 ≤3 层（art/04 §5.1）：超层直接忽略
    this.alphaDepth += 1;
    if (this.alphaDepth > 3) { this.alphaDepth -= 1; return; }
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.globalAlpha = alpha;
    this.ctx.setLineDash(dash);
    this.ctx.stroke();
    this.ctx.globalAlpha = 1.0;
    this.ctx.setLineDash([]);
    this.alphaDepth -= 1;
    this.budget.countDraw();
  }
  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color; this.ctx.fillRect(x, y, w, h); this.budget.countDraw();
  }
  clearRect(x: number, y: number, w: number, h: number): void { this.ctx.clearRect(x, y, w, h); }
  fillText(text: string, x: number, y: number, size: number, color: string, align: string): void {
    this.ctx.font = size.toString() + 'vp sans-serif';
    this.ctx.fillStyle = color;
    // ArkUI 的 textAlign 是字面量联合类型，不能直接赋 string → 显式归一
    this.ctx.textAlign = align === 'left' ? 'left' : (align === 'right' ? 'right' : 'center');
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x, y);
    this.budget.countDraw();
  }
  save(): void { this.ctx.save(); }
  restore(): void { this.ctx.restore(); this.alphaDepth = 0; }
  translate(x: number, y: number): void { this.ctx.translate(x, y); }
  scale(x: number, y: number): void { this.ctx.scale(x, y); }
  rotate(rad: number): void { this.ctx.rotate(rad); }
  ellipsePath(cx: number, cy: number, rx: number, ry: number): void {
    const k: number = 0.5522847498;
    this.beginPath();
    this.moveTo(cx + rx, cy);
    this.bezierCurveTo(cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry);
    this.bezierCurveTo(cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy);
    this.bezierCurveTo(cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry);
    this.bezierCurveTo(cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy);
    this.closePath();
  }
  setLineCapRound(): void {
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.shadowBlur = 0; // art/04 §5.1：默认 0
  }
}

/** 离屏静态层适配器（OffscreenCanvasRenderingContext2D 与主 ctx 接口相同，官方 C4/C5） */
class OffscreenDraw implements IDraw2D {
  private ctx: OffscreenCanvasRenderingContext2D;
  private budget: FrameBudget;
  constructor(ctx: OffscreenCanvasRenderingContext2D, budget: FrameBudget) {
    this.ctx = ctx; this.budget = budget;
    this.ctx.lineCap = 'round'; this.ctx.lineJoin = 'round'; this.ctx.shadowBlur = 0;
  }
  beginPath(): void { this.ctx.beginPath(); }
  moveTo(x: number, y: number): void { this.ctx.moveTo(x, y); this.budget.countPath(1); }
  lineTo(x: number, y: number): void { this.ctx.lineTo(x, y); this.budget.countPath(1); }
  arc(x: number, y: number, r: number, a0: number, a1: number): void {
    this.ctx.arc(x, y, r, a0, a1); this.budget.countPath(2);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.ctx.quadraticCurveTo(cx, cy, x, y); this.budget.countPath(2);
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.ctx.bezierCurveTo(c1x, c1y, c2x, c2y, x, y); this.budget.countPath(3);
  }
  closePath(): void { this.ctx.closePath(); }
  fill(color: string): void { this.ctx.fillStyle = color; this.ctx.fill(); this.budget.countDraw(); }
  stroke(color: string, width: number, alpha: number, dash: number[]): void {
    this.ctx.strokeStyle = color; this.ctx.lineWidth = width;
    this.ctx.globalAlpha = alpha; this.ctx.setLineDash(dash);
    this.ctx.stroke(); this.ctx.globalAlpha = 1.0; this.ctx.setLineDash([]);
    this.budget.countDraw();
  }
  fillRect(x: number, y: number, w: number, h: number, color: string): void {
    this.ctx.fillStyle = color; this.ctx.fillRect(x, y, w, h); this.budget.countDraw();
  }
  clearRect(x: number, y: number, w: number, h: number): void { this.ctx.clearRect(x, y, w, h); }
  fillText(text: string, x: number, y: number, size: number, color: string, align: string): void {
    this.ctx.font = size.toString() + 'vp sans-serif';
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align === 'left' ? 'left' : (align === 'right' ? 'right' : 'center');
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(text, x, y); this.budget.countDraw();
  }
  save(): void { this.ctx.save(); }
  restore(): void { this.ctx.restore(); }
  translate(x: number, y: number): void { this.ctx.translate(x, y); }
  scale(x: number, y: number): void { this.ctx.scale(x, y); }
  rotate(rad: number): void { this.ctx.rotate(rad); }
  ellipsePath(cx: number, cy: number, rx: number, ry: number): void {
    const k: number = 0.5522847498;
    this.beginPath(); this.moveTo(cx + rx, cy);
    this.bezierCurveTo(cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry);
    this.bezierCurveTo(cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy);
    this.bezierCurveTo(cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry);
    this.bezierCurveTo(cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy);
    this.closePath();
  }
  setLineCapRound(): void { this.ctx.lineCap = 'round'; this.ctx.lineJoin = 'round'; }
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

export class Renderer {
  private geom: Geometry;
  private budget: FrameBudget;
  private main: CanvasDraw;
  private mainCtx: CanvasRenderingContext2D;
  private settings: RenderingContextSettings;
  private offCanvas: OffscreenCanvas | undefined = undefined;
  private offCtx: OffscreenCanvasRenderingContext2D | undefined = undefined;
  private offDraw: OffscreenDraw | undefined = undefined;
  private offReady: boolean = false;
  /**
   * BUG-08：静态层在 rebuildStatic() 里**一次性** transferToImageBitmap() 得到的位图缓存，
   * 每帧只 mainCtx.drawImage(staticBitmap, 0, 0)，不再 30 次/秒分配 ImageBitmap。
   */
  private staticBitmap: ImageBitmap | undefined = undefined;
  /** 静态层版本号：尺寸 / k_s / 档位变化时 ++（不影响 drawStaticWorld 的量不入缓存键） */
  private staticVersion: number = -1;
  private lastKey: string = '';

  constructor(geom: Geometry, ctx: CanvasRenderingContext2D, budget: FrameBudget) {
    this.geom = geom;
    this.budget = budget;
    this.mainCtx = ctx;
    this.main = new CanvasDraw(ctx, budget);
    this.settings = new RenderingContextSettings(true);
  }

  /**
   * BUG-08：释放静态层位图缓存引用。
   * ArkUI 的 ImageBitmap 若提供 close() 则主动关闭；未核实的 SDK 签名一律包 try/catch
   * 静默降级。无论 close() 是否可用，置空引用已足以让 GC 回收（不影响功能）。
   */
  private releaseBitmap(): void {
    const bmp: ImageBitmap | undefined = this.staticBitmap;
    this.staticBitmap = undefined;
    if (bmp === undefined) { return; }
    try {
      bmp.close();
    } catch (e) {
      // 本机 SDK 未声明 close() 或调用失败：置空引用即可，不阻断重建
    }
  }

  /** 尺寸变化时重建离屏画布（单位 vp，与主画布同坐标系） */
  onResize(): void {
    const w: number = this.geom.getW();
    const h: number = this.geom.getH();
    if (w <= 0 || h <= 0) { return; }
    // BUG-08：尺寸变化必须释放旧位图并强制重建，否则 drawImage 会贴旧尺寸画面
    this.releaseBitmap();
    this.lastKey = '';
    try {
      this.offCanvas = new OffscreenCanvas(w, h);
      const ctx: OffscreenCanvasRenderingContext2D | undefined =
        this.offCanvas.getContext('2d', this.settings);
      if (ctx === undefined || ctx === null) {
        this.offReady = false;
      } else {
        this.offCtx = ctx;
        this.offDraw = new OffscreenDraw(ctx, this.budget);
        this.offReady = true;
      }
    } catch (e) {
      this.offReady = false; // 降级为直接重绘静态层
    }
    this.staticVersion = -1;
  }

  /** 主入口：只读快照（ADR-005，render 不回写状态） */
  drawFrame(s: SessionSnapshot): void {
    // BUG-08 / BUG-02(d)：configureSize() 之前几何未就绪，避免 NaN 坐标进入绘制
    if (this.geom.getR() <= 0) { return; }
    this.budget.reset();
    const key: string = this.staticKey(s);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.rebuildStatic(s);
    }
    this.blitStatic(s);

    if (s.profile === QualityProfile.AOD) {
      this.drawAod(s);
      // ART-08：AOD 只跳过动态战场层；MAIN_MENU / PAUSED / RESULT 的浮层按钮是
      // 静态 1-bit 信息，必须照常绘制，否则命中区存在却无可见按钮（点按无反馈）。
      // 命中路由由 overlay.ts 统一提供，AOD 不改变任何按钮集合 / 坐标。
      if (s.topState !== TopState.RUNNING) { this.drawOverlay(s); }
      return;
    }
    this.drawCells(s);
    this.drawGuards(s);
    this.drawDewCrystals(s); // F-A：原位菱形光露凝晶（守卫上方）
    this.drawEroders(s);
    this.drawFx(s);
    this.drawNursery(s);
    this.drawHud(s);
    this.drawOverlay(s);
    this.drawLegend(s);
  }

  /**
   * ux §9.3(d) 首次进入状态图例：5 组「形状 → 含义」圆形浮层，落在 r≤Rs 内。
   * R-04 / art/06 §8.2 E7 / 05 §A3 #17：补「可结算结晶」一组；每组 ≤6 字、合计
   *   27 字（≤30 字本轮目标、≤32 字绝对上限）；操作提示「点按继续」4 字不计入图例配额。
   * 6 行 y 等距重排（最大 |y| = 0.33R），逐行过 safeText 的 r_text + ρ_text ≤ Rs 校验；
   * 130% 文本档按既有 UX-E16 隐藏次要项「光露 · 数字短标」（该行留白给大字号）。
   * 不使用矩形全宽弹窗、不出现数值表 / 克制矩阵 / 图鉴；不阻塞开局教学短句。
   */
  private drawLegend(s: SessionSnapshot): void {
    if (s.legendLeft <= 0 || s.topState !== TopState.RUNNING) { return; }
    const d: IDraw2D = this.main;
    const cx: number = this.geom.getCx();
    const cy: number = this.geom.getCy();
    const R: number = this.geom.getR();
    const fontVp: number = Math.max(this.geom.getMinFontVp(), 0.06 * R) * s.textScale;
    const compact: boolean = s.textScale >= TEXT_SCALE_LARGE;
    // 圆形底板（描边而非实心亮底，防烧屏）
    d.beginPath(); d.arc(cx, cy, 0.72 * this.geom.getRs(), 0, Math.PI * 2);
    d.fill(C.bgVoid);
    d.stroke(C.lineStruct, 1.2, 0.6, []);
    // 5 组短标，每组 ≤6 字：守卫 / 蚀体 / 芯焰 / 光露 / 凝晶（R-04 新增）
    const rows: string[] = [
      '守卫 · 自发光',
      '蚀体 · 近黑负形',
      '芯焰 · 5 段环',
      '光露 · 数字短标',
      '凝晶 · 点格收取'
    ];
    const colors: string[] = [C.glowTeal, C.erosion, C.text1, C.dew, C.dewEdge];
    // 6 行 y 坐标（×R）：5 组 + 1 操作提示行，最大 |y|=0.33R，逐行过安全圆校验
    const ys: number[] = [-0.32, -0.19, -0.06, 0.07, 0.20, 0.33];
    for (let i = 0; i < rows.length; i++) {
      if (compact && i === 3) { continue; } // 130% 档隐藏次要项，位置留白
      this.safeText(d, rows[i], cx, cy + ys[i] * R, fontVp * 0.78, colors[i]);
    }
    this.safeText(d, '点按继续', cx, cy + ys[5] * R, fontVp * 0.68, C.text2);
  }

  /**
   * BUG-08 精简缓存键：drawStaticWorld 只依赖几何 (W/H/ks) 与 bgColor(profile)；
   * hpCore / waveIndex / topState / textScale 都不影响静态层，不再触发整层重建。
   * 静态层缓存键 = W|H|ks|profile（art/04 §5.2 最大省电点）。
   */
  private staticKey(s: SessionSnapshot): string {
    return this.geom.getW().toFixed(1) + '|' + this.geom.getH().toFixed(1) + '|' +
      this.geom.getKs().toFixed(3) + '|' + s.profile;
  }

  private bgColor(s: SessionSnapshot): string {
    return (s.profile === QualityProfile.POWER_SAVE || s.profile === QualityProfile.AOD) ?
      VOID_PURE_BLACK : C.bgVoid;
  }

  /** 静态层的一次完整绘制（清屏 + 底色 + L0 世界），供 rebuild / 降级复用 */
  private paintStatic(d: IDraw2D, s: SessionSnapshot): void {
    const w: number = this.geom.getW();
    const h: number = this.geom.getH();
    d.clearRect(0, 0, w, h);
    d.fillRect(0, 0, w, h, this.bgColor(s));
    this.drawStaticWorld(d, s);
  }

  /**
   * BUG-08：绘制完静态层后**一次性** transferToImageBitmap() 存为 staticBitmap。
   * transferToImageBitmap 会换空离屏缓冲，故 transfer 之后再重绘一次静态层，
   * 保证第二级降级（现场 transfer + transferFromImageBitmap）能拿到有效内容；
   * 每次 rebuild 都从空缓冲完整重绘，不依赖上一次残留（现有逻辑已如此）。
   */
  private rebuildStatic(s: SessionSnapshot): void {
    if (!this.offReady || this.offDraw === undefined || this.offCanvas === undefined) { return; }
    this.releaseBitmap();
    const d: IDraw2D = this.offDraw;
    this.paintStatic(d, s);
    try {
      this.staticBitmap = this.offCanvas.transferToImageBitmap();
    } catch (e) {
      this.staticBitmap = undefined; // 降级：blitStatic 走二 / 三级
    }
    this.paintStatic(d, s); // 换空缓冲后回补，供二级降级现场 transfer
    this.staticVersion += 1;
  }

  /**
   * BUG-08 三级降级 blit（全部 try/catch，任一环节失败都不白屏，ADR-006 / C4）：
   *   ① 缓存位图 mainCtx.drawImage(staticBitmap, 0, 0) —— 正常路径，每帧零 ImageBitmap 分配；
   *   ② 现场 transfer + transferFromImageBitmap（并回补离屏缓冲）；
   *   ③ 直接在主画布重绘静态层。
   */
  private blitStatic(s: SessionSnapshot): void {
    // ① 缓存位图
    if (this.staticBitmap !== undefined) {
      try {
        this.mainCtx.drawImage(this.staticBitmap, 0, 0);
        return;
      } catch (e) { /* 下一级 */ }
    }
    // ② 现场 transfer + transferFromImageBitmap
    if (this.offReady && this.offCanvas !== undefined && this.offDraw !== undefined) {
      try {
        const bmp: ImageBitmap = this.offCanvas.transferToImageBitmap();
        this.mainCtx.transferFromImageBitmap(bmp);
        this.paintStatic(this.offDraw, s); // transfer 换空缓冲 → 重绘回补
        return;
      } catch (e) { /* 下一级 */ }
    }
    // ③ 兜底：直接重绘静态层（功能不受影响）
    this.main.fillRect(0, 0, this.geom.getW(), this.geom.getH(), this.bgColor(s));
    this.drawStaticWorld(this.main, s);
  }

  /** L0 静态层：极坐标栅格 / 环带轨道 / 12 格空槽 / 核心区底板 / 弧道分隔 */
  private drawStaticWorld(d: IDraw2D, s: SessionSnapshot): void {
    const R: number = this.geom.getR();
    const cx: number = this.geom.getCx();
    const cy: number = this.geom.getCy();
    // 呼吸带 u∈[0.86,1.00]：art/03 v0.2 §3.3 / §4 规定纯 --bg-void、零信息零装饰零发光
    // （G1 补充裁决② 后不再画 0.98R 装饰轨道弧；近黑改由双指标计量）
    // BUG-05：四个同心圆必须各自 beginPath/arc/stroke；共用一次 beginPath 且未 moveTo
    // 会让 Canvas 在相邻圆之间补出连接直线（圆屏上可见伪影）。
    const bands: number[] = [U_CORE, U_FIELD_INNER, U_RING_SPLIT, U_FIELD_OUTER];
    for (let i = 0; i < bands.length; i++) {
      d.beginPath();
      d.arc(cx, cy, bands[i] * R, 0, Math.PI * 2);
      d.stroke(C.lineStruct, 1, 0.55, []);
    }
    // 6 条弧道分隔（每 60° 一条径向细线，从 0.48R 到 0.86R）
    d.beginPath();
    for (let lane = 0; lane < 6; lane++) {
      const a: number = lane * 60 * Math.PI / 180;
      const sin: number = Math.sin(a);
      const cos: number = Math.cos(a);
      d.moveTo(cx + U_FIELD_INNER * R * sin, cy - U_FIELD_INNER * R * cos);
      d.lineTo(cx + U_FIELD_OUTER * R * sin, cy - U_FIELD_OUTER * R * cos);
    }
    d.stroke(C.lineGrid, 1, 0.5, []);
    // 12 格空槽（扇环轮廓，极坐标而非矩形 AABB）
    const cells: CellDef[] = this.geom.getCells();
    for (let i = 0; i < cells.length; i++) {
      const c: CellDef = cells[i];
      // G1 补充裁决②（art/03 v0.2 §2.4 / §4）：6 弧道各 60° 完整扇区，
      // 不设侧向留白扇区、不虚构 6° 视觉暗隙；相邻格位以径向结构线分界。
      const a0: number = (c.thetaDeg - 30) * Math.PI / 180 - Math.PI / 2;
      const a1: number = (c.thetaDeg + 30) * Math.PI / 180 - Math.PI / 2;
      const rIn: number = (c.ring === Ring.OUTER ? U_RING_SPLIT : U_FIELD_INNER) * R;
      const rOut: number = (c.ring === Ring.OUTER ? U_FIELD_OUTER : U_RING_SPLIT) * R;
      d.beginPath();
      d.arc(cx, cy, rOut, a0, a1);
      d.arc(cx, cy, rIn, a1, a0);
      d.closePath();
      d.stroke(C.lineGrid, 1, 0.6, []);
    }
    // 核心区底板（描边优先，非实心填充，防烧屏）
    d.beginPath(); d.arc(cx, cy, U_CORE * R, 0, Math.PI * 2);
    d.stroke(C.lineStruct, 1, 0.7, []);
  }

  // -------------------------------------------------------------------------
  // 动态层
  // -------------------------------------------------------------------------

  /** 12 格状态：SELECTING 时合法空格微亮；越界元素不绘制 */
  private drawCells(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    const cells: CellDef[] = s.cellDefs;
    const selecting: boolean = s.subState === SubState.SELECTING;
    const R: number = this.geom.getR();
    const cx: number = this.geom.getCx();
    const cy: number = this.geom.getCy();
    for (let i = 0; i < cells.length; i++) {
      const c: CellDef = cells[i];
      if (!this.geom.withinSafeCircle(c.cx, c.cy, 0.11 * R)) { continue; }
      const occupied: boolean = s.cells[i].occupantUid !== 0;
      if (!selecting || occupied) { continue; }
      // 完整 60° 扇区微亮（不设暗扇区，G1 补充裁决②）
      const a0: number = (c.thetaDeg - 30) * Math.PI / 180 - Math.PI / 2;
      const a1: number = (c.thetaDeg + 30) * Math.PI / 180 - Math.PI / 2;
      const rIn: number = (c.ring === Ring.OUTER ? U_RING_SPLIT : U_FIELD_INNER) * R;
      const rOut: number = (c.ring === Ring.OUTER ? U_FIELD_OUTER : U_RING_SPLIT) * R;
      d.beginPath();
      d.arc(cx, cy, rOut, a0, a1);
      d.arc(cx, cy, rIn, a1, a0);
      d.closePath();
      d.stroke(C.glowTeal, 1.5, 0.35, []); // 合法空格微亮（L1，非 L3）
    }
  }

  /** 守卫：程序化自绘，状态四重编码（形状 / 线型 / 明度 / 颜色） */
  private drawGuards(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    const q: number = this.geom.getQ();
    for (let i = 0; i < s.guards.length; i++) {
      const g: GuardInstance = s.guards[i];
      const c: CellDef = s.cellDefs[g.cellIndex];
      if (c === undefined) { continue; }
      if (!this.geom.withinSafeCircle(c.cx, c.cy, q * 1.05)) { continue; }
      const def: GuardDef | undefined = findGuard(g.gid);
      if (def === undefined) { continue; }
      let st: ShapeState = ShapeState.IDLE;
      if (g.hitFlash > 0) { st = ShapeState.HIT; }
      else if (g.actFlash > 0 && !s.reduceMotion) { st = ShapeState.ACT; }
      const hpRatio: number = g.hp / g.hpMax;
      if (hpRatio < 0.34) { st = ShapeState.HIT; } // 耐久档：形状缺口 + 明度
      // ART-05：POWER_SAVE 与 reduceMotion 均钉死呼吸相位为 0（省电档不跑动画相位）
      const phase: number = (s.reduceMotion || s.profile === QualityProfile.POWER_SAVE) ?
        0 : (s.sessionTime % 3.3) / 3.3; // 呼吸 ≤0.3 Hz
      d.save();
      d.translate(c.cx + s.hudShiftX * 0, c.cy); // 微移只作用于 HUD，不作用于单位
      d.scale(q, -q);
      drawGuardById(d, shapeOfGuard(g.gid), st, phase);
      d.restore();
      // 撤销窗口倒计时细弧（落子后 3 s，极淡，不额外加文字）
      const age: number = s.sessionTime - g.placedAt;
      if (age < 3) {
        const frac: number = 1 - age / 3;
        d.beginPath();
        d.arc(c.cx, c.cy, q * 1.15, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        d.stroke(C.lineStruct, 1, 0.45, []);
      }
    }
  }

  /**
   * F-A 原位菱形光露凝晶：在守卫上方偏移约 0.6q 处用 drawDew 画菱形，外圈画 ttl 细弧。
   * 结晶不位移、不下落、非圆形、非黄色（版权红线 B-05）；逐帧外接圆校验 r + ρ ≤ Rs。
   * 纯增量奖励，不改基础产光 / GDD 经济数值；结晶原位凝出、点按环格收取，无位移产出物。
   */
  private drawDewCrystals(s: SessionSnapshot): void {
    if (s.topState !== TopState.RUNNING) { return; }
    const d: IDraw2D = this.main;
    const q: number = this.geom.getQ();
    const k: number = 0.62;                   // art/06 §1.2 场景缩放定案 k_c
    const yC: number = 0.34 + 0.42 * k;       // 0.6004q：绘制锚点上移（零重叠条件）
    const rhoC: number = 0.42 * k * q;        // 0.2604q：凝晶真实外接圆半径 ρ_c
    for (let i = 0; i < s.dews.length; i++) {
      const dew: DewInstance = s.dews[i];
      const cx: number = dew.cx;
      const cy: number = dew.cy - yC * q;     // 数据锚点=格心；绘制锚点=盏心上方
      // 修正：旧版取 ρ=0.9q，OUTER 格最坏帧 r+ρ≈0.865R > Rs=0.86R → 误判越界漏绘。
      // 改用真实 ρ_c=0.2604q（最坏 0.8228R ≤ 0.86R），结晶按规格正常显示。
      if (!this.geom.withinSafeCircle(cx, cy, rhoC)) { continue; }
      d.save();
      d.translate(cx, cy);
      d.scale(q * k, -q * k);
      drawDew(d, 1, 1 / k);                   // 线宽补偿 1/k，几何路径不变
      d.restore();
      // ttl 细弧：弧长编码剩余时间；半径按本帧安全圆余量钳制（上限 q·0.62），
      // 保证弧自身也不越 Rs；低 alpha 描边、不填实心。
      const avail: number = Math.max(0, this.geom.getRs() - this.geom.radiusOf(cx, cy));
      const arcR: number = Math.min(q * 0.62, avail * 0.95);
      if (arcR > 0) {
        const frac: number = dew.ttlMax > 0 ? dew.ttl / dew.ttlMax : 0;
        d.beginPath();
        d.arc(cx, cy, arcR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        d.stroke(C.dewEdge, 1, 0.6, []);
      }
    }
  }

  /**
   * 蚀体：G1 裁决 A2 / EC-15 / UX-E15 ——
   *   u=0.86（=Rs）以 ρ=0 细线涟漪淡入（≤200 ms），推进到 u≤0.80 才展开体块；
   *   **逐帧外接圆判定 r + ρ ≤ Rs**（禁用 AABB）；涟漪 ρ: 0 → 1.10q 的插值
   *   受「安全圆余量 avail = Rs − r」约束，任何一帧都不得越界；
   *   逻辑计时仍从 u=0.86 起，Δr / v / T_cross / TTK / u_stop / 波次表全部不变。
   * 同弧道同 u 的 E04 三体用 visualSlot 切向错开（纯绘制元数据，不改玩法）。
   */
  private drawEroders(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    const q: number = this.geom.getQ();
    const simple: boolean = s.profile === QualityProfile.POWER_SAVE;
    for (let i = 0; i < s.eroders.length; i++) {
      const e: EroderInstance = s.eroders[i];
      // 同组多体（E04 三体）沿切向对称错开，避免重叠绘制；纯绘制元数据
      const spread: number = e.visualTotal > 1 ?
        (e.visualSlot - (e.visualTotal - 1) / 2) * 9 : 0;
      const theta: number = this.geom.laneAxisDeg(e.lane) + spread;
      const p: Point = this.geom.polar(e.u, theta);
      const edef: EroderDef | undefined = findEroder(e.eid);
      const rhoFull: number = q * (edef !== undefined ? edef.rho : 1.10); // 1.10q
      const rCenter: number = this.geom.radiusOf(p.x, p.y);
      const avail: number = this.geom.getRs() - rCenter; // 本帧可用于外接圆的余量
      // 逐帧判定：avail≤0 或 u>0.80 → 只允许 ρ=0 细线涟漪（不做体块绘制）
      if (avail <= 0 || e.u > U_EXPAND) {
        // ART-07：涟漪 / 标记同样受零裁切硬不变量约束。旧代码固定 2+6vp 圆环 + 3vp
        // 标记在 u=0.86 出生帧（avail≈0）会越入呼吸带；改为朝内细弧，ρ 按本帧
        // avail = Rs−r 钳制，任何帧 r+ρ ≤ Rs。逻辑起点 u=0.86 / Δr / T_cross 不动。
        const t: number = e.fadeIn > 0 ? 1 - e.fadeIn / 0.2 : 1;
        const rho: number = Math.min(2 + 6 * easeOut(t), avail * 0.9);
        if (rho > 0) {
          const inward: number = Math.atan2(this.geom.getCy() - p.y, this.geom.getCx() - p.x);
          d.beginPath(); d.arc(p.x, p.y, rho, inward - 0.9, inward + 0.9);
          d.stroke(C.erosion, 1.2, 0.35 + 0.4 * easeOut(t), [0.08, 0.06]);
        }
        const tick: number = Math.min(3, avail * 0.6);
        if (tick > 0) {
          d.beginPath();
          d.moveTo(p.x - tick, p.y - tick * 0.6);
          d.lineTo(p.x + tick * 0.3, p.y + tick * 0.3);
          d.lineTo(p.x + tick, p.y - tick * 0.3);
          d.stroke(C.erosion, 1.2, 0.7, []);
        }
        continue;
      }
      // ρ 插值：0 → 1.10q，且钳制到本帧余量（不是位置 clamp，不改玩法坐标）
      const rho: number = Math.min(rhoFull, avail);
      if (!this.geom.withinSafeCircle(p.x, p.y, rho)) { continue; } // 越界直接不绘制
      const shrink: number = rho / rhoFull; // 体块按可用外接圆等比收缩

      let st: ShapeState = ShapeState.IDLE;
      if (e.hitFlash > 0) { st = ShapeState.HIT; }
      else if (e.phase === EroderPhase.ERODING) { st = ShapeState.ACT; }
      // ART-05：POWER_SAVE / reduceMotion 钉死呼吸相位，省电档不做逐帧相位推进
      const phase: number = (s.reduceMotion || s.profile === QualityProfile.POWER_SAVE) ?
        0 : (s.sessionTime % 4) / 4;
      d.save();
      d.translate(p.x, p.y);
      d.scale(q * shrink, -q * shrink);
      // 旋转推导：局部 +y（向上）须指向屏幕向心方向 (-sinθ, cosθ)
      //   → rotate(a) with a = π − θ（详见 01-architecture.md §2.5）
      d.rotate(Math.PI - theta * Math.PI / 180);
      if (simple) {
        this.drawEroderSimple(d, edef !== undefined ? edef.shapeId : 'E1', st);
      } else {
        drawEroderById(d, edef !== undefined ? edef.shapeId : 'E1', st, phase);
      }
      d.restore();
      // 减速：六边虚线环（静态零动画，形状编码，非仅蓝色）；同样按 shrink 收缩，
      // 保证叠加后外接圆仍满足 r + ρ ≤ Rs（EC-15 逐帧判定）
      if (e.slowLeft > 0 && shrink > 0.6) {
        d.save(); d.translate(p.x, p.y); d.scale(q * shrink, -q * shrink);
        drawSlowRing(d);
        d.restore();
      }
    }
  }

  /**
   * ART-02：省电档简化绘制仍保留 E1–E4 类别签名（E2 壳片数 / E3 纺锤 / E4 三子圆）；
   * HIT 用「掉片 / 减子圆 / 断尾缺口」的形状差异，不再只靠 alpha 0.35
   * （art/05 A3 #4/#6：状态不得只依赖颜色 / 明度）。只画轮廓，跳过拖尾丝与蚀缝细节。
   */
  private drawEroderSimple(d: IDraw2D, shapeId: string, st: ShapeState): void {
    const hit: boolean = st === ShapeState.HIT;
    if (shapeId === 'E3') {
      // E3 唯一细长纺锤；HIT 断尾丝形成缺口
      d.save(); d.scale(0.55, 1.10);
      d.beginPath();
      d.moveTo(0.02, 0.95);
      d.quadraticCurveTo(0.55, 0.25, 0.02, -0.72);
      d.quadraticCurveTo(-0.50, 0.25, 0.02, 0.95);
      d.closePath();
      d.fill(C.erosionDeep); d.stroke(C.erosion, LW_FG, 0.8, []);
      d.restore();
      if (!hit) {
        d.beginPath(); d.moveTo(0, -0.72); d.lineTo(-0.12, -0.96);
        d.stroke(C.erosion, LW_TX, 0.6, []);
      }
      return;
    }
    if (shapeId === 'E4') {
      // E4 三子圆团块；HIT 减为 2 个（形状编码，非仅明度）
      const xs: number[] = [0.20, -0.34, 0.10];
      const ys: number[] = [0.28, 0.02, -0.38];
      const rs: number[] = [0.42, 0.34, 0.30];
      const n: number = hit ? 2 : 3;
      for (let i = 0; i < n; i++) {
        d.beginPath(); d.arc(xs[i], ys[i], rs[i], 0, Math.PI * 2);
        d.fill(C.erosionDeep); d.stroke(C.erosion, LW_TX, 0.7, []);
      }
      return;
    }
    if (shapeId === 'E2') {
      // E2 扁体 + 3 片壳；HIT 掉 1 片（片数即护甲档）
      d.save(); d.scale(1.0, 0.80);
      d.beginPath();
      d.moveTo(0.10, 0.72);
      d.bezierCurveTo(0.62, 0.60, 0.66, 0.02, 0.40, -0.52);
      d.bezierCurveTo(0.10, -0.70, -0.48, -0.60, -0.48, -0.44);
      d.bezierCurveTo(-0.72, -0.10, -0.60, 0.48, 0.10, 0.72);
      d.closePath();
      d.fill(C.erosionDeep); d.stroke(C.erosion, LW_FG, 0.8, []);
      d.restore();
      const shells: number = hit ? 2 : 3;
      for (let i = 0; i < shells; i++) {
        const a: number = (20 + i * 130) * Math.PI / 180;
        const sx: number = 0.55 * Math.cos(a);
        const sy: number = 0.55 * Math.sin(a);
        d.beginPath();
        d.moveTo(sx + 0.20, sy + 0.10); d.lineTo(sx + 0.06, sy + 0.26);
        d.lineTo(sx - 0.20, sy + 0.14); d.closePath();
        d.stroke(C.lineStruct, LW_TX, 0.8, []);
      }
      return;
    }
    // E1 单水滴 + 尾丝；HIT 断尾形成缺口
    d.beginPath();
    d.moveTo(0.10, 0.72);
    d.bezierCurveTo(0.62, 0.60, 0.66, 0.02, 0.40, -0.52);
    d.bezierCurveTo(0.10, -0.70, -0.48, -0.60, -0.48, -0.44);
    d.bezierCurveTo(-0.72, -0.10, -0.60, 0.48, 0.10, 0.72);
    d.closePath();
    d.fill(C.erosionDeep); d.stroke(C.erosion, LW_FG, 0.8, []);
    if (!hit) {
      d.beginPath();
      d.moveTo(-0.30, -0.40); d.lineTo(-0.55, -0.90);
      d.moveTo(-0.08, -0.40); d.lineTo(-0.29, -0.96);
      d.stroke(C.erosion, LW_TX, 0.6, []);
    }
  }

  /** L2 事件层：L3 高亮 ≤4 处，粒子 ≤40，单动效 ≤180 ms，越界即回收 */
  private drawFx(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    let l3: number = 0;
    // ART-06 省电口径：L3 上限由既有 MAX_L3_HIGHLIGHTS 折半得出，不新造数字；
    // 预算仅作只读诊断，超限不中断绘制（可玩性优先）。
    const l3Max: number = s.profile === QualityProfile.POWER_SAVE ?
      Math.floor(MAX_L3_HIGHLIGHTS / 2) : MAX_L3_HIGHLIGHTS;
    if (s.reduceMotion) {
      // ART-04：停动画 / 位移，但保留 '+5' 静态短标一帧（art/06 §6.5），信息不丢。
      for (let i = 0; i < s.fx.length; i++) {
        const f: FxInstance = s.fx[i];
        if (f.kind === FxKind.DEW) { this.drawDewText(d, s, f.text); }
      }
      return;
    }
    for (let i = 0; i < s.fx.length; i++) {
      const f: FxInstance = s.fx[i];
      if (!this.geom.withinSafeCircle(f.cx, f.cy, f.rho)) { continue; }
      const t: number = 1 - f.ttl / f.ttlMax;
      const e: number = easeOut(t);
      if (f.kind === FxKind.REJECT) {
        d.beginPath(); d.arc(f.cx, f.cy, f.rho * (1 + e), 0, Math.PI * 2);
        d.stroke(C.text2, 1.2, 0.5 * (1 - e), [0.06, 0.05]);
        continue;
      }
      // F-A：ICO.DEW 的 COLLECT 态 —— 菱形收缩 1.0→0（≤180 ms）+ '+5' 短标；
      // 不占 L3 高亮名额，短标经 fitText 水平宽度校验，不越安全圆。
      if (f.kind === FxKind.DEW) {
        const k: number = Math.max(0, 1 - e) * 0.9;
        if (k > 0.02) {
          d.save();
          d.translate(f.cx, f.cy);
          d.scale(this.geom.getQ() * k, -this.geom.getQ() * k);
          drawDew(d, 1);
          d.restore();
        }
        // ART-03：130% 档隐藏 '+5' 次要短标（与「波次」「凝晶计数」同一判定口径）；
        // ART-04：reduceMotion 分支在方法开头复用同一绘制口，保留静态文本。
        this.drawDewText(d, s, f.text);
        continue;
      }
      if (l3 >= l3Max) { continue; } // 超出上限起不画 L3（语义由线型保留）
      l3 += 1;
      this.budget.l3Count += 1; // ART-09：L3 高亮实际绘制数进入帧预算诊断
      if (f.kind === FxKind.BREAK) {
        // 顶部小三角（形状，非仅颜色）+ warn（≤0.5% 面积）
        d.beginPath();
        d.moveTo(f.cx, f.cy - 4); d.lineTo(f.cx - 3, f.cy + 2); d.lineTo(f.cx + 3, f.cy + 2);
        d.closePath(); d.fill(C.warn);
      } else if (f.kind === FxKind.HIT) {
        d.save(); d.translate(f.cx, f.cy); d.scale(this.geom.getQ(), -this.geom.getQ());
        drawProjectile(d, f.color); d.restore();
      } else {
        d.beginPath();
        d.arc(f.cx, f.cy, Math.max(1, f.rho * (0.3 + 0.7 * e)), 0, Math.PI * 2);
        d.stroke(f.color, 1.2, 0.7 * (1 - e), []);
      }
    }
  }

  /**
   * ART-03/04：'+5' 短标唯一绘制口。art/06 §2.2 / §4.2：锚定核心区光露读数旁（u≤0.28），
   * 不放在凝晶上方（OUTER 格 u≈0.82 + ρ_text 逼近 / 越过 Rs）；safeText 做外接圆校验。
   * 130% 档按优先级 3/4 隐藏；reduceMotion 下仍静态可见（停动画不停信息）。
   */
  private drawDewText(d: IDraw2D, s: SessionSnapshot, text: string): void {
    if (text.length === 0 || s.textScale >= TEXT_SCALE_LARGE) { return; }
    const pDew: Point = this.geom.polar(0.22, 120);
    this.safeText(d, text, pDew.x + s.hudShiftX,
      pDew.y + s.hudShiftY - this.geom.getQ() * 0.9,
      Math.max(this.geom.getMinFontVp(), 0.06 * this.geom.getR()) * 0.68 * s.textScale,
      C.text1);
  }

  /** 育苗环按钮：造型缩略 + 成本数字 + 部署冷却环 + 置灰 / 锁定 / 选中辉光 */
  private drawNursery(s: SessionSnapshot): void {
    if (s.topState !== TopState.RUNNING) { return; }
    const d: IDraw2D = this.main;
    const q: number = this.geom.getQ();
    const fontVp: number = Math.max(this.geom.getMinFontVp(), 0.06 * this.geom.getR()) * s.textScale;
    for (let i = 0; i < s.buttons.length; i++) {
      const b: BtnDef = s.buttons[i];
      if (!this.geom.withinSafeCircle(b.cx, b.cy, b.drawRadius)) { continue; }
      const def: GuardDef | undefined = findGuard(b.gid);
      const cd: number = i < s.cooldowns.length ? s.cooldowns[i] : 0;
      const affordable: boolean = def !== undefined && s.L >= def.cost;
      const selected: boolean = s.selectedGid === b.gid;
      const disabled: boolean = def === undefined || !affordable || cd > 0;

      // 按钮底（描边而非实心，防烧屏）
      d.beginPath(); d.arc(b.cx, b.cy, b.drawRadius, 0, Math.PI * 2);
      d.fill(C.bgPanel);
      d.stroke(selected ? C.glowTeal : C.lineStruct, selected ? 2 : 1.2,
        disabled ? 0.4 : 0.9, []);
      // 选中辉光（≤100 ms 反馈）
      if (selected) {
        d.beginPath(); d.arc(b.cx, b.cy, b.drawRadius + 2, 0, Math.PI * 2);
        d.stroke(C.glowTeal, 1.2, 0.8, []);
      }
      // 造型缩略（程序化自绘）
      if (def !== undefined) {
        const k: number = (b.drawRadius * 0.62) / q;
        d.save(); d.translate(b.cx, b.cy); d.scale(q * k, -q * k);
        drawGuardById(d, def.shapeId, disabled ? ShapeState.CD : ShapeState.IDLE, 0);
        d.restore();
      }
      // 成本短数字（文字水平，restore 之后）
      if (def !== undefined) {
        this.fitText(d, def.cost.toString(), b.cx, b.cy + b.drawRadius * 0.72,
          fontVp * 0.72, disabled ? C.text2 : C.text1);
      }
      // 部署冷却环（弧长编码而非颜色）
      if (cd > 0 && def !== undefined && def.cdPlant > 0) {
        const frac: number = 1 - cd / def.cdPlant;
        d.beginPath();
        d.arc(b.cx, b.cy, b.drawRadius + 3, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        d.stroke(C.glowIce, 1.2, 0.7, [0.06, 0.05]);
      }
      // 禁用：TX-HATCH 斜线覆盖（形状编码，灰度可辨）
      if (disabled) {
        d.beginPath();
        d.moveTo(b.cx - b.drawRadius, b.cy - b.drawRadius * 0.3);
        d.lineTo(b.cx + b.drawRadius, b.cy + b.drawRadius * 0.3);
        d.stroke(C.text2, 1, 0.45, [0.06, 0.05]);
      }
    }
    // 未解锁位：锁定态灰点（不响应点按）
    const allCount: number = 4;
    for (let j = s.buttons.length; j < allCount; j++) {
      const p: Point = this.geom.polar(U_NURSERY_CENTER, j * 360 / allCount);
      d.beginPath(); d.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      d.fill(C.lineGrid);
    }
  }

  /** 圆心 HUD：芯焰 5 段环 / 光露 / 波次 + 波时细弧（弧非横贯长条） */
  private drawHud(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    const cx: number = this.geom.getCx() + s.hudShiftX;
    const cy: number = this.geom.getCy() + s.hudShiftY;
    const R: number = this.geom.getR();
    const fontVp: number = Math.max(this.geom.getMinFontVp(), 0.06 * R) * s.textScale;

    // 波时进度：核心区外沿一圈细弧（非横贯长条）
    const w: WaveDef | undefined = waveAt(s.waveIndex);
    if (w !== undefined && w.duration > 0) {
      const frac: number = s.waveTimeLeft / w.duration;
      d.beginPath();
      d.arc(cx, cy, U_CORE * R + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      d.stroke(C.glowIce, 1.5, 0.7, []);
    }

    // 【GAP-12 / R-01 缓解项】活跃来袭弧道方位短弧冗余指示。
    // 当某弧道有蚀体活跃时，在核心区外沿对应角度画一段细弧；用 art 描边（非实心
    // 发光）、低 alpha、线宽 1.2，遵守发光 ≤8% A 与防烧屏约束；
    // 使 A1(90°)/A4(270°) 被表冠 / 手腕物理遮挡时仍可从圆心读出方位。
    // 这是纯 UX 冗余，不改任何玩法数值 / tick / 命中判定。
    const activeLanes: boolean[] = [false, false, false, false, false, false];
    for (let i = 0; i < s.eroders.length; i++) {
      const lane: number = s.eroders[i].lane;
      if (lane >= 0 && lane < activeLanes.length) { activeLanes[lane] = true; }
    }
    for (let lane = 0; lane < activeLanes.length; lane++) {
      if (!activeLanes[lane]) { continue; }
      const axis: number = this.geom.laneAxisDeg(lane);
      // P(u,θ) 与 Canvas arc 角度换算：a = θ_rad − π/2（θ 自 12 点起顺时针）
      const a0: number = (axis - 14) * Math.PI / 180 - Math.PI / 2;
      const a1: number = (axis + 14) * Math.PI / 180 - Math.PI / 2;
      d.beginPath(); d.arc(cx, cy, U_CORE * R + 1, a0, a1);
      d.stroke(C.lineStruct, 1.2, 0.55, []); // 结构线描边，非实心发光
    }

    // 芯焰 5 段生命环（段数 = 耐久档，形状编码；相位轮转防烧屏）
    const seg: number = Math.PI * 2 / 5;
    // ART-04 / XA-19：reduceMotion 下冻结相位轮转，避免静态帧仍有缓慢转动
    const rot: number = s.reduceMotion ? 0 : (s.sessionTime * 0.05) % seg;
    for (let i = 0; i < 5; i++) {
      const lit: boolean = i < s.hpCore;
      const a0: number = -Math.PI / 2 + i * seg + rot;
      d.beginPath(); d.arc(cx, cy, 0.15 * R, a0, a0 + seg * 0.72);
      d.stroke(lit ? C.glowTeal : C.lineGrid, 2.2, lit ? 0.9 : 0.4, []);
    }
    // 芯灯本体（中心自发光点，r ≤ 0.10R，描边非实心）
    d.beginPath(); d.arc(cx, cy, 0.08 * R, 0, Math.PI * 2);
    d.stroke(s.hpCore <= 1 ? C.warn : C.dew, 1.5, 0.9, []);

    // 三组短数字沿 0.16–0.28R 圆周分布（水平排布，不与弧弯排）
    // UX-E16 / §9.3(a) / F-C：130% 档自动隐藏次要项「波次」与「凝晶计数」，
    // 只保留「芯焰 / 光露」；不得缩小字号到 < 0.06R、不得把文字推入呼吸带。
    const hideSecondary: boolean = s.textScale >= TEXT_SCALE_LARGE;
    const pWave: Point = this.geom.polar(0.22, 0);
    const pDew: Point = this.geom.polar(0.22, 120);
    const pCore: Point = this.geom.polar(0.22, 240);
    if (!hideSecondary) {
      this.safeText(d, s.waveIndex.toString() + '/' + WAVE_COUNT.toString(),
        pWave.x + s.hudShiftX, pWave.y + s.hudShiftY, fontVp * 0.85, C.text1);
    }
    this.safeText(d, '光 ' + Math.floor(s.L).toString(),
      pDew.x + s.hudShiftX, pDew.y + s.hudShiftY, fontVp * 0.85, C.text1);
    this.safeText(d, s.hpCore.toString() + ' 焰',
      pCore.x + s.hudShiftX, pCore.y + s.hudShiftY, fontVp * 0.85,
      s.hpCore <= 1 ? C.warn : C.text1);

    // F-B 波次来袭预告：外沿 u≈0.83 的低 alpha 细弧 + ≤6 字短横幅。
    // 预告**非模态**，这里只绘制，点按穿透照常生效。
    if (s.waveIntroLeft > 0) {
      const rHint: number = 0.83 * R;
      // art/06 §8.2 E4 / 03 §4 规则 6：θ∈[75°,105°]∪[255°,285°] 的 u>0.80 带
      // 禁新增信息 → A1(90°)/A4(270°) 不画外沿弧，由核心区 activeLanes 短弧冗余承接。
      // 弧段合并进一个 path 单次 stroke（§3.1）；每段前 moveTo 断开，避免连接直线。
      d.beginPath();
      for (let lane = 0; lane < s.waveIntroLanes.length; lane++) {
        if (!s.waveIntroLanes[lane]) { continue; }
        const axis: number = this.geom.laneAxisDeg(lane);
        if ((axis >= 75 && axis <= 105) || (axis >= 255 && axis <= 285)) { continue; }
        const a0: number = (axis - 20) * Math.PI / 180 - Math.PI / 2;
        const a1: number = (axis + 20) * Math.PI / 180 - Math.PI / 2;
        d.moveTo(cx + rHint * Math.cos(a0), cy + rHint * Math.sin(a0));
        d.arc(cx, cy, rHint, a0, a1);
      }
      d.stroke(C.glowIce, 1.2, 0.38, []); // 波次语义色，L1 微光轮廓，低 alpha ≤0.45
      // 端点小三角：形状编码（非仅颜色），用结构色 C.lineStruct，不占用 C.warn / L3 配额。
      d.beginPath();
      for (let lane = 0; lane < s.waveIntroLanes.length; lane++) {
        if (!s.waveIntroLanes[lane]) { continue; }
        const axis: number = this.geom.laneAxisDeg(lane);
        if ((axis >= 75 && axis <= 105) || (axis >= 255 && axis <= 285)) { continue; }
        for (let e = 0; e < 2; e++) {
          const a: number = (axis + (e === 0 ? -20 : 20)) * Math.PI / 180 - Math.PI / 2;
          const px: number = cx + rHint * Math.cos(a);
          const py: number = cy + rHint * Math.sin(a);
          const t: number = 3;
          d.moveTo(px, py - t);
          d.lineTo(px - t * 0.7, py + t * 0.6);
          d.lineTo(px + t * 0.7, py + t * 0.6);
          d.closePath();
        }
      }
      d.fill(C.lineStruct);
      // 横幅：实际值 ≤6 字、12 字为绝对上限；130% 档按 art/06 §4.3 优先隐藏，
      // 语义由细弧 + 端点三角 + 波次读数承接（信息不丢）。
      if (s.waveIntroText.length > 0 && !hideSecondary) {
        this.safeText(d, s.waveIntroText, cx, cy - 0.42 * R, fontVp * 0.8, C.text1);
      }
    }

    // 波间提示（≤12 字）/ 教学短句 / 说明卡：临时浮层，点击穿透，≤2 s 消隐
    if (s.subState === SubState.WAVE_INTERMISSION) {
      this.safeText(d, '长按跳过 · ' + Math.ceil(s.intermissionLeft).toString() + 's',
        cx, cy + 0.40 * R, fontVp * 0.8, C.text2);
    }
    // F-B：预告横幅与 teachingText 同在 cy−0.42R，预告期间不重复画，避免叠字
    if (s.teachingText.length > 0 && s.waveIntroLeft <= 0) {
      this.safeText(d, s.teachingText, cx, cy - 0.42 * R, fontVp * 0.8, C.text2);
    }
    // F-A：光露凝晶计数短标（次要项，130% 档按 UX-E16 隐藏；safeText 校验外接圆）
    if (s.dews.length > 0 && !hideSecondary) {
      this.safeText(d, '凝晶 ×' + s.dews.length.toString(),
        cx, cy + 0.52 * R, fontVp * 0.72, C.dewEdge);
    }
    // 灰闪（非法操作，≤180 ms，不扣费）
    if (s.rejectFlash > 0) {
      d.beginPath(); d.arc(cx, cy, 0.30 * R, 0, Math.PI * 2);
      d.stroke(C.text2, 1.5, 0.4 * (s.rejectFlash / 0.18), [0.06, 0.05]);
    }
  }

  /** 文字外接圆校验 r_text + ρ_text ≤ Rs（ux §9.3(a) / UX-E16），不通过则不绘制 */
  private safeText(d: IDraw2D, text: string, x: number, y: number,
                   size: number, color: string): void {
    let w: number = 0;
    for (let i = 0; i < text.length; i++) {
      w += text.charCodeAt(i) > 127 ? size : size * 0.6;
    }
    const h: number = size * 1.2;
    if (!this.geom.textWithinSafeCircle(x, y, w, h)) { return; }
    this.fitText(d, text, x, y, size, color);
  }

  /** 文本水平可用宽校验；超宽缩写而非压缩字号（art/03 §4 规则 5 / SM-T 系列） */
  private fitText(d: IDraw2D, text: string, x: number, y: number,
                  size: number, color: string): void {
    const maxW: number = this.geom.textMaxWidth(y);
    let out: string = text;
    // 估算：中文约 1.0em、数字 / 拉丁约 0.6em；超宽则截断
    let est: number = 0;
    for (let i = 0; i < out.length; i++) {
      const code: number = out.charCodeAt(i);
      est += code > 127 ? size : size * 0.6;
    }
    while (est > maxW && out.length > 1) {
      out = out.substring(0, out.length - 1);
      est = 0;
      for (let i = 0; i < out.length; i++) {
        const code: number = out.charCodeAt(i);
        est += code > 127 ? size : size * 0.6;
      }
    }
    d.fillText(out, x, y, size, color, 'center');
  }

  /** 模态浮层：主菜单 / 暂停 / 结算 / 二次确认（圆形或圆弧卡片，不越 Rs） */
  private drawOverlay(s: SessionSnapshot): void {
    const buttons: OverlayButton[] = overlayButtons(this.geom, s.topState, s.confirmPending);
    if (buttons.length === 0) { return; }
    const d: IDraw2D = this.main;
    const cx: number = this.geom.getCx();
    const cy: number = this.geom.getCy();
    const R: number = this.geom.getR();
    const fontVp: number = Math.max(this.geom.getMinFontVp(), 0.06 * R) * s.textScale;
    // ART-03：130% 档按 art/06 §4.3 优先级 3/4 隐藏浮层说明短句；
    // 标题 / 结算关键读数 / 按钮标签保留，语义不丢（与「波次」隐藏同一口径）。
    const compact: boolean = s.textScale >= TEXT_SCALE_LARGE;

    // 半透明圆形底板（仍用 --bg-void，不用大面积亮底）
    d.beginPath(); d.arc(cx, cy, 0.76 * this.geom.getRs(), 0, Math.PI * 2);
    d.fill(C.bgVoid);
    d.beginPath(); d.arc(cx, cy, 0.76 * this.geom.getRs(), 0, Math.PI * 2);
    d.stroke(C.lineStruct, 1, 0.6, []);

    if (s.topState === TopState.MAIN_MENU || s.topState === TopState.BOOT) {
      this.fitText(d, '夜圃', cx, cy - 0.34 * R, fontVp * 1.6, C.text1);
      if (!compact) { this.fitText(d, '守到黎明', cx, cy - 0.20 * R, fontVp * 0.8, C.text2); }
    } else if (s.topState === TopState.PAUSED) {
      this.fitText(d, '已暂停', cx, cy - 0.30 * R, fontVp * 1.2, C.text1);
      if (!compact) {
        this.fitText(d, '放下即走 · 无离线收益', cx, cy - 0.18 * R, fontVp * 0.72, C.text2);
      }
    } else if (s.topState === TopState.SETTINGS) {
      // R-01：设置页标题 + 当前档位读数。每项为按钮标签 + 一行状态，
      // 全部走 fitText（宽度校验），130% 档仅隐藏次要状态行、保留按钮标签。
      this.fitText(d, '设置', cx, cy - 0.34 * R, fontVp * 1.2, C.text1);
      if (!compact) { this.fitText(d, '点按调整 · 返回回到原处', cx, cy - 0.22 * R,
        fontVp * 0.66, C.text2); }
      const scalePct: string = Math.round(s.textScale * 100).toString() + '%';
      const motionTxt: string = s.reduceMotion ? '关' : '开';
      const hapticTxt: string = s.hapticsEnabled ? '开' : '关';
      const aodTxt: string = s.aodRequested ? '开' : '关';
      // 四状态读数沿各自按钮的中轴内移（u=0.42R）：环按钮绘制内缘 0.60R−0.115R=
      // 0.485R、圆心返回按钮外缘 0.16R，0.42R 落在两者之间，互不遮挡；逐项过 safeText。
      if (!compact) {
        this.safeText(d, scalePct, cx + 0.21 * R, cy - 0.364 * R, fontVp * 0.62, C.text2);
        this.safeText(d, motionTxt, cx + 0.21 * R, cy + 0.364 * R, fontVp * 0.62, C.text2);
        this.safeText(d, hapticTxt, cx - 0.21 * R, cy + 0.364 * R, fontVp * 0.62, C.text2);
        this.safeText(d, aodTxt, cx - 0.297 * R, cy - 0.297 * R, fontVp * 0.62, C.text2);
      }
    } else if (s.topState === TopState.RESULT) {
      const win: boolean = s.outcome === Outcome.WIN;
      this.fitText(d, win ? '芯灯亮起黎明' : '芯灯熄灭',
        cx, cy - 0.40 * R, fontVp * 1.25, win ? C.glowTeal : C.warn);
      this.fitText(d, '波次 ' + s.waveIndex.toString() + '/' + WAVE_COUNT.toString(),
        cx, cy - 0.26 * R, fontVp * 0.85, C.text1);
      this.fitText(d, '芯焰 ' + s.hpCore.toString() + '/5',
        cx, cy - 0.14 * R, fontVp * 0.85, C.text1);
      this.fitText(d, '光露 ' + Math.floor(s.L).toString(),
        cx, cy - 0.02 * R, fontVp * 0.85, C.text1);
      if (s.resultNote.length > 0 && !compact) {
        this.fitText(d, s.resultNote, cx, cy + 0.10 * R, fontVp * 0.72, C.text2);
      }
    }
    if (s.confirmPending.length > 0 && !compact) {
      this.fitText(d, '会丢失当前进度', cx, cy - 0.16 * R, fontVp * 0.85, C.text2);
    }

    for (let i = 0; i < buttons.length; i++) {
      const b: OverlayButton = buttons[i];
      if (!this.geom.withinSafeCircle(b.cx, b.cy, b.rho)) { continue; }
      const primary: boolean = b.id === 'CANCEL'; // 默认焦点在「取消」（ux §6.4）
      d.beginPath(); d.arc(b.cx, b.cy, b.rho, 0, Math.PI * 2);
      d.fill(C.bgPanel);
      d.stroke(primary ? C.glowTeal : C.lineStruct, primary ? 2 : 1.2, 0.9, []);
      this.fitText(d, b.label, b.cx, b.cy, fontVp * 0.8, C.text1);
    }
  }

  /** AOD 档：1-bit 亮/灭，只画芯焰 + 波次 + 倒计时，不绘制单位；整体 2 vp 位移 */
  private drawAod(s: SessionSnapshot): void {
    const d: IDraw2D = this.main;
    const cx: number = this.geom.getCx() + (s.sessionTime % 120 < 60 ? HUD_SHIFT_VP : -HUD_SHIFT_VP);
    const cy: number = this.geom.getCy();
    const R: number = this.geom.getR();
    // ART-08：AOD 字号沿用现有 textScale 档（与 HUD / 浮层同一口径），不另设字号表
    const fontVp: number = Math.max(this.geom.getMinFontVp(), 0.06 * R) * s.textScale;
    d.fillRect(0, 0, this.geom.getW(), this.geom.getH(), VOID_PURE_BLACK);
    // 仅两色：text1（亮）/ bgVoid（灭）
    const seg: number = Math.PI * 2 / 5;
    for (let i = 0; i < 5; i++) {
      if (i >= s.hpCore) { continue; }
      const a0: number = -Math.PI / 2 + i * seg;
      d.beginPath(); d.arc(cx, cy, 0.15 * R, a0, a0 + seg * 0.72);
      d.stroke(C.text1, 2, 1.0, []);
    }
    this.fitText(d, s.waveIndex.toString() + '/' + WAVE_COUNT.toString(),
      cx, cy - 0.26 * R, fontVp, C.text1);
    const left: number = s.subState === SubState.WAVE_INTERMISSION ?
      Math.ceil(s.intermissionLeft) : Math.ceil(s.waveTimeLeft);
    this.fitText(d, left.toString() + 's', cx, cy + 0.26 * R, fontVp * 0.85, C.text1);
  }

  /** 供 GameController 在销毁时释放缓存引用（D-10 内存审查点 / BUG-08 位图缓存） */
  release(): void {
    this.releaseBitmap();
    this.lastKey = '';
    this.offCanvas = undefined;
    this.offCtx = undefined;
    this.offDraw = undefined;
    this.offReady = false;
  }
}
