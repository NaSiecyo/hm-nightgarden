/**
 * 《夜圃》配色令牌与绘制常量
 *
 * 唯一来源：design/art/01-art-bible.md §3.1（Token 表）、§4（发光层级）、
 *           design/art/02-original-character-design.md §1.1（线宽归一化常量）
 * 全部色值必须来自 art/01 §3.1 登记表；禁用纯白；禁绿色系主色。
 * 本文件为纯常量，零 import、零平台 API。
 */

export interface Palette {
  bgVoid: string;
  bgPanel: string;
  bgTrack: string;
  lineGrid: string;
  lineStruct: string;
  inkEdge: string;
  glowTeal: string;
  glowIce: string;
  glowLilac: string;
  dew: string;
  dewEdge: string;
  erosionDeep: string;
  erosion: string;
  warn: string;
  text1: string;
  text2: string;
}

/** art/01 §3.1 色彩令牌（工程侧常量名照抄） */
export const C: Palette = {
  bgVoid: '#05080E',        // 全局底色，≥88% 安全圆
  bgPanel: '#0C1420',
  bgTrack: '#132236',
  lineGrid: '#24405F',      // 装饰性栅格（非信息）
  lineStruct: '#3E5F8A',    // 功能性分隔线
  inkEdge: '#334A6B',
  glowTeal: '#4FE3C1',      // 产能 / 阻挡
  glowIce: '#5BB8FF',       // 直射 / 控制
  glowLilac: '#B18CFF',     // 范围（P1）
  dew: '#F0E9FF',           // 光露结晶的珠白
  dewEdge: '#C9B6FF',
  erosionDeep: '#2A1A38',   // 墨蚀暗体
  erosion: '#FF5E9A',       // 亮缝 / 威胁
  warn: '#FFB454',          // 仅 ≤0.5% 面积
  text1: '#E6F0FF',         // 主文字（非纯白，防烧屏）
  text2: '#8FA8C4'
};

/** 省电 / AOD 档把留白改纯黑（art/04 §5.1 / §5.3） */
export const VOID_PURE_BLACK: string = '#000000';

/**
 * 线宽归一化常量（art/02 §1.1）。
 * 单位：UNIT_RHO 的倍数；在 shapes.ts 中因已 ctx.scale(UNIT_RHO, -UNIT_RHO)，
 * 这些值直接作为线宽传入，与分辨率解耦。
 */
export const LW_BG: number = 0.190;    // 暗底描边（辉光三件套第 1 层）
export const LW_FG: number = 0.100;    // 主亮线（第 2 层）
export const LW_TX: number = 0.075;    // 纹理 / 虚线
export const LW_CORE: number = 0.085;  // 中心核描边

/** 相对量常量（全部以 u = r/R 或 Rs 表达，零像素硬编码） */
export const K_S_DEFAULT: number = 0.86;      // 安全圆系数（可配置，不得下调）
export const K_S_MIN: number = 0.86;
export const K_S_MAX: number = 0.90;
export const U_CORE: number = 0.28;           // 核心区上界
export const U_NURSERY_CENTER: number = 0.38; // 育苗环中心
export const U_FIELD_INNER: number = 0.48;    // 战场环带内缘
export const U_RING_SPLIT: number = 0.67;     // 内外格分界
export const U_FIELD_OUTER: number = 0.86;    // 战场环带 / 安全圆
export const U_INNER_CENTER: number = 0.575;
export const U_OUTER_CENTER: number = 0.765;
export const U_SPAWN: number = 0.86;          // 蚀体逻辑起点
export const U_BREAK: number = 0.28;          // 抵达芯灯
export const U_EXPAND: number = 0.80;         // G1 裁决 A2：体块展开阈值
export const U_EDGE_IGNORE: number = 0.90;    // 边缘抑触
export const DELTA_R: number = 0.58;          // Δr = 0.86 - 0.28 [R]
/**
 * 美术侧局部绘制基准（art v0.2 定名 `q`）：q = 0.078·Rs ≈ 0.0671R（vp，有量纲）。
 * 工程侧主名 Q_RATIO（= q）；u 专属 GDD 归一化极径 r/R，禁止混用
 * （art/02 §0 / §1.1、art/04 §0；QA GAP-01 已双向闭环；team-lead 绘制依据①）。
 */
export const Q_RATIO: number = 0.078;
/** 兼容别名，数值等同 Q_RATIO（早期命名，保留避免破坏引用） */
export const UNIT_RHO_RATIO: number = Q_RATIO;

/**
 * 文本缩放 3 档（ux §9.3(a) C2 硬要求）：k_text ∈ {1.00, 1.15, 1.30}。
 * 130% 档若 HUD 文字外接圆越界，自动隐藏次要项「波次」（UX-E16）。
 */
export const TEXT_SCALES: number[] = [1.00, 1.15, 1.30];
export const TEXT_SCALE_LARGE: number = 1.30;

/** 触控 / 字号硬约束（44 vp 是密度无关量，见 ux/01 §10.3） */
export const D_MIN_VP: number = 44;
export const FONT_MIN_RATIO: number = 0.060;  // f ≥ 0.06R（art/01 §8 / ux/01 §7.2）
export const LINE_MIN_RATIO: number = 0.008;  // 线宽 ≥ 1.8·s px ≈ 0.009Rs 的相对表达

/** 帧预算（art/04 §5.1） */
export const MAX_DRAW_PER_FRAME: number = 220;
export const MAX_PATH_POINTS: number = 1200;
export const MAX_DYNAMIC_OBJECTS: number = 20;
export const MAX_L3_HIGHLIGHTS: number = 4;
export const MAX_PARTICLES: number = 40;
export const MAX_FX: number = 24;
export const MAX_ALPHA_LAYERS: number = 3;
export const ANIM_MAX_MS: number = 180;
export const WAVE_HINT_MS: number = 260;
export const PARTICLE_TTL_MS: number = 300;
export const FPS_NORMAL: number = 30;
export const FPS_POWER_SAVE: number = 20;
export const FPS_AOD: number = 5;
/** 安静帧：波次进行但场上无蚀体 / 特效 / 凝晶时的帧率（BUG-07，有战斗即恢复 30fps） */
export const QUIET_FPS: number = 15;
export const STATIC_REFRESH_MS: number = 500;

/**
 * 光露凝晶（F-A）：纯增量奖励，不改 p_base=0.5 / G01=2.0 光露·s⁻¹ 与 GDD 全部经济论证。
 * 结晶原位凝出、不位移、菱形、非黄色；点按守卫所在环格收取。
 */
export const DEW_INTERVAL_S: number = 6.0;   // 每株产光守卫的凝晶周期 [s]
export const DEW_TTL_S: number = 5.0;        // 结晶存续 [s]，过期移除且无惩罚
export const DEW_AMOUNT: number = 5;         // 单枚结晶收取的光露
export const MAX_DEW: number = 6;            // 同屏结晶上限，超限淘汰最旧一枚

/** 防烧屏（art/04 §5.4） */
export const HUD_SHIFT_PERIOD_S: number = 90;  // 60–120s 取中值
export const HUD_SHIFT_VP: number = 2;         // ±2 vp（≤0.01R）
