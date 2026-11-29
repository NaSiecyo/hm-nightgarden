/**
 * 《夜圃》S6 · 5 波固定编排（纯数据表，零随机项）
 *
 * 权威来源：design/gdd/03-economy-waves.md §4.1–§4.7、§12 WA-01
 *           design/gdd/00-system-map.md §7 M-06（固定编排优先，便于 QA 复现）
 *
 * 逐行照抄，MVP 合计 47 体 / 潜在扣焰 49 / 波时长 24+26+28+30+42 = 150 s。
 * t 为该波 spawn 窗口内的相对秒；lane 绑定 A0…A5，全程不变；
 * count 为生成的独立蚀体实例数：E04 絮群「1 组 = 3 体」用 count=3，
 * 三体分别结算击退返还与突破扣焰（W-E14 / U-E10），不按「组」整体判定。
 *
 * 波 5 中标注 P1 的 E05 隐墨 / E06 蚀核三行**不进入 MVP 表**（02 §9.1）。
 */
import { WaveDef } from './types';

export const WAVE_COUNT: number = 5;

/** 波间喘息 [s]（03 §2.1 / 01 §3.1） */
export const T_INTERMISSION: number = 3;
/** 波次完成奖励 [光露] */
export const L_WAVE: number = 10;

export const WAVES: WaveDef[] = [
  {
    // §4.2 波 1「初渗」· 24 s · 教学：先产光，再布防
    index: 1, name: '初渗', duration: 24, unlockCount: 2,
    spawns: [
      { t: 0, lane: 2, eid: 'E01', count: 1 },
      { t: 6, lane: 4, eid: 'E01', count: 1 },
      { t: 12, lane: 2, eid: 'E01', count: 1 },
      { t: 18, lane: 4, eid: 'E01', count: 1 }
    ]
  },
  {
    // §4.3 波 2「沉甲」· 26 s · 质变：护甲 E02（单株 G02 打不动）
    index: 2, name: '沉甲', duration: 26, unlockCount: 3,
    spawns: [
      { t: 0, lane: 1, eid: 'E02', count: 1 },
      { t: 3, lane: 3, eid: 'E01', count: 1 },
      { t: 8, lane: 1, eid: 'E01', count: 1 },
      { t: 12, lane: 5, eid: 'E02', count: 1 },
      { t: 17, lane: 3, eid: 'E01', count: 1 },
      { t: 22, lane: 5, eid: 'E01', count: 1 }
    ]
  },
  {
    // §4.4 波 3「疾洇」· 28 s · 质变：并发 / 速度，最多 4 弧道同时活跃
    index: 3, name: '疾洇', duration: 28, unlockCount: 4,
    spawns: [
      { t: 0, lane: 0, eid: 'E03', count: 2 },
      { t: 0, lane: 3, eid: 'E03', count: 2 },
      { t: 5, lane: 1, eid: 'E03', count: 2 },
      { t: 5, lane: 5, eid: 'E03', count: 2 },
      { t: 12, lane: 2, eid: 'E01', count: 1 },
      { t: 18, lane: 4, eid: 'E01', count: 1 },
      { t: 24, lane: 0, eid: 'E01', count: 1 }
    ]
  },
  {
    // §4.5 波 4「絮涌」· 30 s · 群体 + 混合（E04 两组各 3 体）
    index: 4, name: '絮涌', duration: 30, unlockCount: 4,
    spawns: [
      { t: 0, lane: 2, eid: 'E04', count: 3 },
      { t: 4, lane: 5, eid: 'E02', count: 1 },
      { t: 9, lane: 0, eid: 'E04', count: 3 },
      { t: 14, lane: 3, eid: 'E01', count: 1 },
      { t: 18, lane: 1, eid: 'E02', count: 1 },
      { t: 24, lane: 4, eid: 'E01', count: 1 }
    ]
  },
  {
    // §4.6 波 5「墨潮 · 终夜」· 42 s · 收束峰值（MVP 9 条 spawn / 16 体）
    // P1 行（t=22 A5 E06、t=28 A3 E05、t=34 A1 E05）按 02 §9.1 不进入 MVP。
    index: 5, name: '墨潮 · 终夜', duration: 42, unlockCount: 4,
    spawns: [
      { t: 0, lane: 0, eid: 'E02', count: 1 },
      { t: 0, lane: 4, eid: 'E03', count: 2 },
      { t: 5, lane: 2, eid: 'E04', count: 3 },
      { t: 10, lane: 5, eid: 'E01', count: 1 },
      { t: 10, lane: 1, eid: 'E03', count: 2 },
      { t: 16, lane: 3, eid: 'E02', count: 1 },
      { t: 20, lane: 0, eid: 'E04', count: 3 },
      { t: 26, lane: 4, eid: 'E01', count: 2 },
      { t: 32, lane: 2, eid: 'E01', count: 1 }
    ]
  }
];

/** 按波号取定义（1..5），越界返回 undefined */
export function waveAt(index: number): WaveDef | undefined {
  for (let i = 0; i < WAVES.length; i++) {
    if (WAVES[i].index === index) { return WAVES[i]; }
  }
  return undefined;
}

/** 该波 MVP 体数（E04 按 count 计 3 体），供 QA TS-03 / WA-01 静态核对 */
export function waveBodyCount(w: WaveDef): number {
  let n: number = 0;
  for (let i = 0; i < w.spawns.length; i++) { n += w.spawns[i].count; }
  return n;
}

/** 全编排合计体数（期望 47） */
export function totalBodyCount(): number {
  let n: number = 0;
  for (let i = 0; i < WAVES.length; i++) { n += waveBodyCount(WAVES[i]); }
  return n;
}

/** 单局时长预算 E-5：150 + 4×3 + 10 + 8 = 180 s（∈[120,240]） */
export function sessionBudgetSeconds(): number {
  let waves: number = 0;
  for (let i = 0; i < WAVES.length; i++) { waves += WAVES[i].duration; }
  return waves + (WAVE_COUNT - 1) * T_INTERMISSION + 10 + 8;
}
