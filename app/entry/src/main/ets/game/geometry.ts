/**
 * 《夜圃》S0 · 几何与安全圆适配（唯一坐标来源）
 *
 * 权威来源：design/gdd/00-system-map.md §1.5 / §3.4
 *           design/ux/01-round-screen-ux.md §3 / §4.2 / §10.3 / §10.4 / **§10.7 工程实现契约**
 *           design/art/03-round-screen-layout.md §4（绘制侧 10 条裁切规则）
 *           G1 裁决 A2（蚀体 u=0.86 细线涟漪淡入、u≤0.80 才展开体块）
 *
 * 【符号契约 · art v0.2 已闭环】
 *   u = r / R 是无量纲归一化极径（GDD 唯一权威）；本文件只用 u 表示极径。
 *   q = 0.078·Rs ≈ 0.0671R 是美术侧局部绘制基准（有量纲，单位 vp），
 *   工程侧常量 Q_RATIO ≡ q，只在 shapes.ts / render.ts 的 ctx.scale 中出现。
 *   **禁止用裸 u 表示长度或缩放基准**（team-lead 绘制实现依据 ①）。
 *
 * 【坐标单位】全部为 vp。onAreaChange 给 vp、onTouch 给 vp、Canvas 绘制吃 vp，
 *   三者天然一致（ADR-002）。契约 §10.3 的 d_vp = d_px / density 与本工程
 *   d_vp = 0.20·R_vp 恒等：R_vp = R_px / density ⇒ 0.20·R_px/density = 0.20·R_vp。
 *
 * 【零硬编码】本文件不出现任何具体分辨率常量 / 基准半径常量。
 *   美术侧基准缩放因子 s 改写为纯相对量；换分辨率只需 configure()。
 */
import {
  Point, CellDef, BtnDef, HitResult, TouchReport, Ring, HitZone
} from './types';
import {
  K_S_DEFAULT, K_S_MIN, K_S_MAX, U_CORE, U_NURSERY_CENTER, U_FIELD_INNER,
  U_RING_SPLIT, U_FIELD_OUTER, U_INNER_CENTER, U_OUTER_CENTER, U_EDGE_IGNORE,
  Q_RATIO, D_MIN_VP, FONT_MIN_RATIO
} from './palette';

/** 弧道数（MVP 固定 6×2 = 12 格；§10.4 第 3 步禁止擅改此结构） */
const LANE_COUNT: number = 6;
/** 每弧道 60°（扇区宽度，非相位） */
const LANE_SPAN_DEG: number = 60;
/** 文本两端各留 4·s px 合计 8·s px；归一化约为 0.034·R（纯相对量） */
const TEXT_PAD_R: number = 0.034;
/** 热区边界暗隙（vp），art/03 §4 规则 3 / §2 */
const HOT_GAP_VP: number = 2;

/**
 * 弧道相位（team-lead GAP-12 / R-01 缓解项）。
 * 默认 30° 与 GDD `00 §1.5` / ux §4.2 / §10.7(a) 完全一致：
 *   θ_i = LANE_PHASE_DEG + 60·i
 * 真机确认握持死角（3 点 / 9 点方向 u>0.80 外沿带）后可调整此值；
 * **本轮不改**：相位变更会牵动 12 格坐标、5 波 spawn 表与全部编排。
 * 所有下游（rebuildCells / laneAxisDeg / gameLoop / render）必须从本常量推导，
 * 不留第二处字面量 30。
 */
export const LANE_PHASE_DEG: number = 30;

/** 常规育苗环按钮半径（相对 R）。G1 补充裁决①：恒 0.10R，n 只改角间距。 */
const BTN_R_U: number = 0.10;
/** k_s 配置键名（ux §10.7(c) `screen.safeCircleK`，工程侧可改名） */
export const SAFE_CIRCLE_K_KEY: string = 'screen.safeCircleK';

export class Geometry {
  private W: number = 0;
  private H: number = 0;
  private R: number = 0;
  private Rs: number = 0;
  private cx: number = 0;
  private cy: number = 0;
  private ks: number = K_S_DEFAULT;
  private density: number = 1.0;       // px/vp，真机注入（M-04）
  private cells: CellDef[] = [];
  /** BUG-09：育苗环按钮数组缓存（key = W|H|ks|n|gids 签名），避免每 tick 新建对象 */
  private btnCacheKey: string = '';
  private btnCache: BtnDef[] = [];
  private layoutDegraded: boolean = false;
  private lastKsReject: string = '';
  private degradeStep: number = 0;     // 0 = 常规；1..4 = ux §10.4 降级步
  private degradeReport: string = '';

  /**
   * 唯一尺寸入口（BOOT 时由 S0 一次性生成 cells[12] 并缓存，ux §10.7(a)）。
   * W/H 单位 vp；density 为 px/vp；ksAtBoot 为设备遮罩表覆写（允许 0.86–0.90）。
   * 非 1:1 画布：R = min(W,H)/2，多出部分填 --bg-void，不拉伸不裁切（SM-R4）。
   */
  configure(W: number, H: number, density: number, ksAtBoot: number): void {
    this.W = W > 0 ? W : 1;
    this.H = H > 0 ? H : 1;
    this.density = density > 0 ? density : 1.0;
    this.R = Math.min(this.W, this.H) / 2;
    this.cx = this.W / 2;
    this.cy = this.H / 2;
    // k_s 在 BOOT 时读取一次 → 重算 R/O/Rs/cells[12]；运行期不变（ux §10.7(c)）
    if (ksAtBoot >= K_S_MIN && ksAtBoot <= K_S_MAX) {
      this.ks = ksAtBoot;
    } else if (ksAtBoot > 0) {
      this.lastKsReject = 'k_s=' + ksAtBoot.toFixed(3) + ' 越界 [' + K_S_MIN.toFixed(2) +
        ',' + K_S_MAX.toFixed(2) + ']，BOOT 拒绝并沿用默认 0.86；须上报 G1 裁决' +
        '（下调会改变 Δr=0.58R 与全部 T_cross，ux §10.7(c) 越界上报）';
    }
    this.Rs = this.ks * this.R;
    this.rebuildCells();
    this.evaluateTouchTargets();
  }

  /**
   * k_s 设备遮罩覆写（M-02 / EC-11 / SM-K1 / ux §10.7(c)）。
   * 允许范围 [0.86, 0.90]，**k_s < 0.86 必须拒绝并上报**（不得静默生效）。
   * 契约要求「BOOT 时生效、运行期不变」；本方法供 BOOT / 尺寸变化重算使用，
   * 业务层不调用。只重算几何，波次 / 经济 / 胜负逻辑完全不依赖像素（W-E11）。
   */
  setKs(ks: number): boolean {
    if (ks < K_S_MIN || ks > K_S_MAX) {
      this.lastKsReject = 'k_s=' + ks.toFixed(3) + ' 越界，拒绝生效。' +
        (ks < K_S_MIN ? '下调会收缩战场外缘 0.86R，改变 Δr=0.58R 与全部 T_cross/TTK，' +
          '必须上报 G1 裁决（跨 GDD 一致性风险，ux §10.7(c) / §10.4 第 4 步）。' :
          '超过 0.90 不在美术侧允许范围。');
      return false;
    }
    this.ks = ks;
    this.Rs = ks * this.R;
    this.lastKsReject = '';
    this.rebuildCells();
    this.evaluateTouchTargets();
    return true;
  }

  /** 越界上报文本（供 GameController / QA 读取；空串表示无拒绝） */
  getKsRejectReport(): string { return this.lastKsReject; }
  getKs(): number { return this.ks; }
  getR(): number { return this.R; }
  getRs(): number { return this.Rs; }
  getCx(): number { return this.cx; }
  getCy(): number { return this.cy; }
  getW(): number { return this.W; }
  getH(): number { return this.H; }
  getDensity(): number { return this.density; }
  /** 局部绘制基准 q (vp)，= 0.078·Rs（art v0.2 定名） */
  getQ(): number { return Q_RATIO * this.Rs; }
  /** 兼容别名，语义等同 getQ() */
  getUnitRho(): number { return this.getQ(); }
  /** 字号下限 f = max(0.06R, 12vp)（ux/01 §10.1 / art/01 §8） */
  getMinFontVp(): number { return Math.max(FONT_MIN_RATIO * this.R, 12 * 1.0); }
  isLayoutDegraded(): boolean { return this.layoutDegraded; }
  getDegradeStep(): number { return this.degradeStep; }
  getDegradeReport(): string { return this.degradeReport; }

  /** 弧道中轴角 θ_i = LANE_PHASE_DEG + 60·i（唯一推导点，消除下游字面量 30） */
  laneAxisDeg(lane: number): number {
    return LANE_PHASE_DEG + LANE_SPAN_DEG * lane;
  }

  /**
   * F-1 极坐标 → 屏幕坐标（ux §10.7(a) / §10.1）。
   * P(u,θ) = ( O_x + u·R·sinθ , O_y − u·R·cosθ )，θ 自 12 点起顺时针、单位度。
   */
  polar(u: number, thetaDeg: number): Point {
    const rad: number = thetaDeg * Math.PI / 180;
    const p: Point = {
      x: this.cx + u * this.R * Math.sin(rad),
      y: this.cy - u * this.R * Math.cos(rad)
    };
    return p;
  }

  /**
   * 由屏幕点反算 (u, θ°)，与 polar() 严格互逆（ux §10.7(b)）。
   * dx = P.x − O.x ; dy = O.y − P.y ; θ = normalize_0_360(deg(atan2(dx, dy)))
   * atan2 两参数依次为「sin 分量 dx」「cos 分量 dy」。
   */
  unpolar(x: number, y: number): Point {
    const dx: number = x - this.cx;
    const dy: number = this.cy - y;   // = O.y − P.y
    const r: number = Math.sqrt(dx * dx + dy * dy);
    let theta: number = Math.atan2(dx, dy) * 180 / Math.PI;
    if (theta < 0) { theta += 360; }
    const res: Point = { x: r / this.R, y: theta }; // x=u, y=θ°
    return res;
  }

  /** 12 格中心坐标表（只读；BOOT 时一次性生成缓存） */
  getCells(): CellDef[] { return this.cells; }

  private rebuildCells(): void {
    const out: CellDef[] = [];
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const theta: number = this.laneAxisDeg(lane);
      // 顺序与 ux/01 §4.2 表一致：每道先 OUTER 后 INNER
      const outer: Point = this.polar(U_OUTER_CENTER, theta);
      const oc: CellDef = {
        id: 'A' + lane + '-OUTER', lane: lane, ring: Ring.OUTER,
        uCenter: U_OUTER_CENTER, thetaDeg: theta, cx: outer.x, cy: outer.y
      };
      out.push(oc);
      const inner: Point = this.polar(U_INNER_CENTER, theta);
      const ic: CellDef = {
        id: 'A' + lane + '-INNER', lane: lane, ring: Ring.INNER,
        uCenter: U_INNER_CENTER, thetaDeg: theta, cx: inner.x, cy: inner.y
      };
      out.push(ic);
    }
    this.cells = out;
  }

  /** 格 ID → 索引；A<lane>-OUTER = lane*2，A<lane>-INNER = lane*2+1 */
  cellIndex(lane: number, ring: Ring): number {
    return lane * 2 + (ring === Ring.OUTER ? 0 : 1);
  }

  /**
   * 育苗环按钮半径 —— 常规路径**恒 0.10R**（G1 补充裁决① / ux §4.3 / §10.7(b)）。
   * n = 2/3/4（MVP）、5/6（P1）只改角间距 θ_btn,j = j·360°/n，半径不缩。
   * **主流程不实现动态半径**：`b = min(0.12R, c−a, m−c)` 的动态能力仅存在于
   * ux §10.4 降级流程（见 resolveTouchDegrade），且须逐级降级 + 上报。
   */
  nurseryDrawRadius(n: number): number {
    return BTN_R_U * this.R;
  }

  /**
   * 育苗环按钮位置（ux §4.3 / §10.7(b)）。
   * BUG-02(a)：绘制半径恒 0.10R（视觉半径与 12 格结构不变、不静默缩小目标），
   *   **命中热区与绘制半径解耦**：hotRadius = max(drawRadius, 0.135R)，小屏真实放大可点区。
   * 圆形热区命中做「最近圆心」裁决；带内圆形热区全部未命中时，由 hitTest() 的
   * 角扇区兜底按 θ 映射到角距最近的按钮，使育苗环带内任意点按都有效（44vp 适配不再空转）。
   * BUG-09：按 (W,H,ks,n,gids 签名) 显式 key 缓存，复用同一数组（只读，调用方不修改）。
   */
  nurseryButtons(n: number, gids: string[]): BtnDef[] {
    const out: BtnDef[] = [];
    if (n <= 0) { return out; }
    let sig: string = '';
    for (let i = 0; i < gids.length; i++) { sig += gids[i] + ','; }
    const key: string = this.W.toFixed(1) + '|' + this.H.toFixed(1) + '|' +
      this.ks.toFixed(3) + '|' + n.toString() + '|' + sig;
    if (key === this.btnCacheKey && this.btnCache.length === n) {
      return this.btnCache;
    }
    const b: number = this.nurseryDrawRadius(n);
    const hot: number = Math.max(b, 0.135 * this.R);
    for (let j = 0; j < n; j++) {
      const theta: number = j * 360 / n;
      const p: Point = this.polar(U_NURSERY_CENTER, theta);
      const gid: string = j < gids.length ? gids[j] : '';
      const btn: BtnDef = {
        gid: gid, index: j, cx: p.x, cy: p.y, drawRadius: b, hotRadius: hot
      };
      out.push(btn);
    }
    this.btnCacheKey = key;
    this.btnCache = out;
    return out;
  }

  /**
   * 极坐标扇形 + 环带双重命中判定（ux **§10.7(b)** 完整伪码）。
   * 顺序：先半径带、后扇区；禁用 AABB。
   *  1) u > 0.90 → 忽略（EC-05 / UX-E01 边缘抑触 / 四角 / 物理圆外）
   *  2) u ≤ 0.28 → 核心区（长按芯灯 = 暂停；浮层主按钮由 input.ts 优先判）
   *  3) 0.28 < u ≤ 0.48 → 育苗环（圆形按钮热区 argmin 圆心距 + 角扇区兜底，带内任点有效）
   *  4) 0.48 < u ≤ 0.86 → 战场（i = floor(θ/60) mod 6；ring = u≥0.67 ? OUTER : INNER）
   *  5) 0.86 < u ≤ 0.90 → 呼吸带（仅装饰）→ 忽略
   * 扇区边界归顺时针下一弧道（UX-E11）。
   */
  hitTest(x: number, y: number, buttons: BtnDef[]): HitResult {
    const res: HitResult = {
      zone: HitZone.NONE, lane: -1, ring: Ring.INNER,
      cellIndex: -1, btnIndex: -1, u: 0, thetaDeg: 0
    };
    // BUG-02(d)：configureSize() 之前 R / Rs 可能为 0，unpolar 会除零得到 NaN / Infinity
    if (this.R <= 0 || this.Rs <= 0) { return res; }
    const polar: Point = this.unpolar(x, y);
    const u: number = polar.x;
    const theta: number = polar.y;
    res.u = u;
    res.thetaDeg = theta;

    // 1) 边缘抑触
    // FIX-3 / QA-OBS-01：polar(0.90,30°)→unpolar 往返得 0.90000000000000024（1 ULP），
    // 严格 > 0.90 会把精确边界误判 EDGE；加 1e-9 容差使 u=0.90 边界按「不抑触」一致处理。
    // 0.901 / 0.95 仍 EDGE，0.899 / 0.88 仍非 EDGE，测试 ⑨-4 语义保持不变。
    if (u > U_EDGE_IGNORE + 1e-9) {
      res.zone = HitZone.EDGE;
      return res;
    }
    // 2) 核心区
    if (u <= U_CORE) {
      res.zone = HitZone.CORE;
      return res;
    }
    // 3) 育苗环（带内 + 圆形按钮热区，argmin 圆心距）
    if (u > U_CORE && u <= U_FIELD_INNER) {
      let best: number = -1;
      let bestD2: number = 0;
      for (let i = 0; i < buttons.length; i++) {
        const b: BtnDef = buttons[i];
        const dx: number = x - b.cx;
        const dy: number = y - b.cy;
        const d2: number = dx * dx + dy * dy;
        if (d2 <= b.hotRadius * b.hotRadius && (best === -1 || d2 < bestD2)) {
          best = i;
          bestD2 = d2;
        }
      }
      if (best >= 0) {
        res.zone = HitZone.NURSERY;
        res.btnIndex = best;
        return res;
      }
      // BUG-02(b) 角扇区兜底：圆形热区全部未命中时，按 unpolar 得到的 θ 映射到
      // 角距最近的按钮，使育苗环带内任意点按都有效；视觉半径与 12 格结构不变。
      if (buttons.length > 0) {
        let nearest: number = 0;
        let nearestDelta: number = 361;
        for (let i = 0; i < buttons.length; i++) {
          const btnTheta: number = i * 360 / buttons.length;
          let delta: number = Math.abs(theta - btnTheta);
          if (delta > 180) { delta = 360 - delta; }
          if (delta < nearestDelta) { nearestDelta = delta; nearest = i; }
        }
        res.zone = HitZone.NURSERY;
        res.btnIndex = nearest;
        return res;
      }
      res.zone = HitZone.BLANK;
      return res;
    }
    // 4) 战场环带：扇区 + 环带双重判定
    if (u > U_FIELD_INNER && u <= U_FIELD_OUTER) {
      let lane: number = Math.floor(theta / LANE_SPAN_DEG) % LANE_COUNT;
      if (lane < 0) { lane += LANE_COUNT; }
      const ring: Ring = u >= U_RING_SPLIT ? Ring.OUTER : Ring.INNER;
      res.zone = HitZone.CELL;
      res.lane = lane;
      res.ring = ring;
      res.cellIndex = this.cellIndex(lane, ring);
      return res;
    }
    // 5) 呼吸带：仅极淡装饰，不可交互
    res.zone = HitZone.BLANK;
    return res;
  }

  /**
   * 零裁切硬规则（art/03 §4 规则 1 / EC-15 / UX-E15）：
   * 外接圆判定 r_i + ρ_i ≤ Rs，禁用 AABB。
   * 旋转元素由调用方传入旋转后的包围半径 ρ = √((w/2)²+(h/2)²)。
   * 出生点 u=0.86 时以 ρ=0 细线涟漪绘制（G1 裁决 A2），体块 ρ=1.10q
   * 仅在 u≤0.80 后才允许展开，由 render.ts 逐帧调用本方法校验。
   */
  withinSafeCircle(cx: number, cy: number, rho: number): boolean {
    const r: number = this.radiusOf(cx, cy);
    return r + rho <= this.Rs;
  }

  /** 元素中心极径（供越界回收 / 生成点约束 r ≤ 0.90Rs 复用） */
  radiusOf(cx: number, cy: number): number {
    const dx: number = cx - this.cx;
    const dy: number = cy - this.cy;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** art/03 §4 规则 5：单行文本水平可用宽 ≤ 2√(Rs²−y²) − 8·s（相对量表达） */
  textMaxWidth(y: number): number {
    const dy: number = y - this.cy;
    const inner: number = this.Rs * this.Rs - dy * dy;
    if (inner <= 0) { return 0; }
    return 2 * Math.sqrt(inner) - TEXT_PAD_R * this.R;
  }

  /** 文字外接圆校验 r_text_center + ρ_text ≤ Rs（ux §9.3(a) / UX-E16） */
  textWithinSafeCircle(cx: number, cy: number, w: number, h: number): boolean {
    const rho: number = Math.sqrt((w / 2) * (w / 2) + (h / 2) * (h / 2));
    return this.withinSafeCircle(cx, cy, rho);
  }

  /** 粒子 / 分裂小滴生成点上限 r ≤ 0.90·Rs（art/03 §4 规则 7） */
  maxSpawnRadius(): number { return 0.90 * this.Rs; }

  /**
   * 密度校正诊断（M-04 / ux §10.3 / SM-TT4）。
   * 契约 d_vp = d_px / density；本工程坐标即 vp，无需二次换算。
   *
   * 【收尾 II ① · 诊断口径修正】BUG-02 后命中热区已从绘制半径 0.10R 解耦为
   *   hotRadius = max(0.10R, 0.135R)，且 hitTest() 的**角扇区兜底**使育苗环带 /
   *   战场环带内任意点按都有效（极坐标扇区命中，非 AABB 圆形按钮）。若仍按绘制直径
   *   0.20R（≈23vp @466）判 ok，466 / 390 手表会 layoutDegraded 恒 true、
   *   degradeReport 恒有内容 → QA 报表永久误报降级。
   * 现按「有效热区」判定：有效半径 = max(放大后 hotRadius, 扇区中心极径 × sin(π/n))；
   *   n 取 MVP 上限 4（扇区最窄、最不利），战场取 6 弧道 INNER 格中心、半扇角 30°。
   * 判据随 R 线性缩放：466 / 390 达标，确实过小的屏仍如实报 degraded。
   * resolveTouchDegrade() 仍只上报、不自动改 12 格结构（§10.4 第③步）。
   */
  evaluateTouchTargets(): TouchReport {
    const nWorst: number = 4;                                  // MVP 最大按钮数（扇区最窄）
    const drawD: number = 2 * this.nurseryDrawRadius(nWorst);  // 绘制直径，仅供报表对比
    const hot: number = Math.max(this.nurseryDrawRadius(nWorst), 0.135 * this.R);
    // 角扇区兜底：带内任意点按有效 → 有效热区至少覆盖 360/n 扇区中心处的半弦长
    const sectorHalfChord: number = U_NURSERY_CENTER * this.R * Math.sin(Math.PI / nWorst);
    const effectiveHotR: number = Math.max(hot, sectorHalfChord);
    const effectiveHotD: number = 2 * effectiveHotR;
    // 战场环格：6 弧道 × 60° 扇区 + 环带，带内任点同样有效
    const cellW: number = (U_RING_SPLIT - U_FIELD_INNER) * this.R;
    const cellSectorHalfChord: number = U_INNER_CENTER * this.R * Math.sin(Math.PI / LANE_COUNT);
    const effectiveCellD: number = 2 * Math.max(cellW / 2, cellSectorHalfChord);
    const ok: boolean = effectiveHotD >= D_MIN_VP && effectiveCellD >= D_MIN_VP;
    this.layoutDegraded = !ok;
    const rep: TouchReport = {
      ok: ok,
      btnDiameterVp: drawD,
      effectiveHotDiameterVp: effectiveHotD,
      cellWidthVp: cellW,
      degraded: !ok,
      suggestion: ok ? '' : '按 ux/01 §10.4 逐级降级（见 resolveTouchDegrade）',
      density: this.density,
      dVp: effectiveHotD,
      dPx: effectiveHotD * this.density,
      degradeStep: 0,
      reportRequired: false,
      reportText: ''
    };
    if (ok) {
      this.degradeStep = 0;
      this.degradeReport = '';
    } else {
      this.resolveTouchDegrade(rep);
    }
    return rep;
  }

  /**
   * ux §10.4 触控目标不达标时的**逐级降级优先级**（严禁静默缩小 / 严禁擅改 12 格结构）。
   * 按序尝试，任一步满足 d_vp ≥ 44 即停止：
   *  ① 扩大育苗环带宽：a 0.28→0.24R、m 0.48→0.50R、c 0.38→0.36R，
   *     b = min(0.12R, c−a, m−c) = 0.12R（d=0.24R）；复核两环格各 0.18R。
   *  ② 减少育苗环按钮数 6→5→4（不改变按钮直径，释放角间距余量）。
   *  ③ 减少弧道数 6→5 —— ⚠️ **会改变 12 格结构**：本工程**不自动执行**，
   *     直接登记为「需 G1 裁决的结构变更」，跳到第 ④ 步。
   *  ④ 上报裁决：该分辨率不纳入 MVP 支持范围，上报 team-lead / engineering-lead。
   * 返回经填充的 TouchReport（degradeStep / reportRequired / reportText 已写入）。
   */
  resolveTouchDegrade(rep: TouchReport): TouchReport {
    const a0: number = U_CORE;                 // 0.28
    const c0: number = U_NURSERY_CENTER;       // 0.38
    const m0: number = U_FIELD_INNER;          // 0.48
    const a1: number = 0.24;
    const c1: number = 0.36;
    const m1: number = 0.50;
    const bStep1: number = Math.min(0.12 * this.R, (c1 - a1) * this.R, (m1 - c1) * this.R);
    const dStep1: number = 2 * bStep1;        // 0.24R

    // ① 扩大育苗环带宽
    if (dStep1 >= D_MIN_VP && (m1 - a1) * this.R >= D_MIN_VP) {
      this.degradeStep = 1;
      this.degradeReport = 'ux §10.4 第①步：扩大育苗环带宽（a→0.24R, m→0.50R, c→0.36R, ' +
        'b=min(0.12R,c−a,m−c)=0.12R，d=0.24R）；需复核两环格各 0.18R。' +
        '该步改变三区边界，须 G1 确认后由 BOOT 应用，运行期不自动生效。';
      rep.degradeStep = 1;
      rep.suggestion = this.degradeReport;
      rep.reportRequired = true; // 三区边界变更属跨 GDD 影响，需上报
      rep.reportText = rep.suggestion;
      return rep;
    }
    // ② 减少按钮数（MVP 本就是 4；直径不变，仅释放角间距）
    this.degradeStep = 2;
    this.degradeReport = 'ux §10.4 第②步：减少育苗环按钮数 6→5→4（不改变按钮直径）；' +
      'MVP 常规即 4 钮，若仍不满足转第④步上报。';
    rep.degradeStep = 2;
    rep.suggestion = this.degradeReport;
    // ③ 减少弧道数：会改 12 格结构，禁止自动执行
    this.degradeStep = 4;
    this.degradeReport = 'ux §10.4 第③步「减少弧道数 6→5」会改变 12 格结构，' +
      '牵动 02-units / 03-economy-waves / 00-system-map §1.5，**本工程不自动执行**；' +
      '按第④步上报裁决：该分辨率不纳入 MVP 支持范围，请 team-lead 与 G1 定夺。';
    rep.degradeStep = 4;
    rep.suggestion = this.degradeReport;
    rep.reportRequired = true;
    rep.reportText = this.degradeReport;
    return rep;
  }
}
