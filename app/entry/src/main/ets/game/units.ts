/**
 * 《夜圃》S4 · 单位数据表（纯数据，零 import 运行时模块）
 *
 * 权威来源：design/gdd/02-units.md §3.1（守卫）/ §4.1（蚀体）/ §2.4（解锁节奏）
 *           design/gdd/00-system-map.md §1.3 / §1.4（ID 唯一权威）
 *           design/art/02-original-character-design.md §9.1（造型 ↔ 单位映射）
 *
 * 全部数值为 GDD 设计初值（待 PH4 playtest 回填，M-01），本文件逐项照抄，零改写。
 * 造型 ID（D* / E*）与 draw* 例程名冻结不变；GDD 单位 ID 通过显式映射表关联，
 * 禁止按序号硬推（注意 G03↔D4、G04↔D3 是交叉映射）。
 */
import { GuardDef, EroderDef, GuardRole, EroderKind } from './types';
import { C } from './palette';

/** MVP 四守卫（02-units.md §3.1） */
export const GUARDS: GuardDef[] = [
  {
    gid: 'G01', name: '露盏菌', role: GuardRole.PROD,
    cost: 25, cdPlant: 6, hp: 40, dmg: 0, atkRate: 0, produce: 2.0,
    slowFactor: 0, slowSeconds: 0, shapeId: 'D1', color: C.glowTeal,
    hint: '露盏菌·原位凝晶'
  },
  {
    gid: 'G02', name: '孢灯苔', role: GuardRole.SHOT,
    cost: 50, cdPlant: 4, hp: 60, dmg: 12, atkRate: 1.0, produce: 0,
    slowFactor: 0, slowSeconds: 0, shapeId: 'D2', color: C.glowIce,
    hint: '孢灯苔·同弧道直射'
  },
  {
    gid: 'G03', name: '韧壳藓', role: GuardRole.BLOCK,
    cost: 25, cdPlant: 8, hp: 220, dmg: 0, atkRate: 0, produce: 0,
    slowFactor: 0, slowSeconds: 0, shapeId: 'D4', color: C.glowTeal,
    hint: '韧壳藓·拦停承伤'
  },
  {
    gid: 'G04', name: '凝霜茸', role: GuardRole.SLOW,
    cost: 40, cdPlant: 6, hp: 50, dmg: 4, atkRate: 0.5, produce: 0,
    slowFactor: 0.4, slowSeconds: 3, shapeId: 'D3', color: C.glowIce,
    hint: '凝霜茸·同弧道减速'
  }
];

/** MVP 四蚀体（02-units.md §4.1）；E04 组由 waves.ts 的 count=3 生成 3 个独立实例 */
export const ERODERS: EroderDef[] = [
  {
    eid: 'E01', name: '渗墨', kind: EroderKind.SEEP,
    hp: 40, speed: 0.055, erodeDps: 8, breakDamage: 1, refund: 5,
    directReduction: 0, shapeId: 'E1', rho: 1.10
  },
  {
    eid: 'E02', name: '甲蚀', kind: EroderKind.ARMOR,
    hp: 120, speed: 0.035, erodeDps: 12, breakDamage: 2, refund: 10,
    directReduction: 0.5, shapeId: 'E2', rho: 1.10 // 对直射减伤 50%（02 §2.3 第 7 条）
  },
  {
    eid: 'E03', name: '疾洇', kind: EroderKind.SWIFT,
    hp: 25, speed: 0.100, erodeDps: 5, breakDamage: 1, refund: 6,
    directReduction: 0, shapeId: 'E3', rho: 1.10
  },
  {
    eid: 'E04', name: '絮群', kind: EroderKind.SWARM,
    hp: 20, speed: 0.060, erodeDps: 4, breakDamage: 1, refund: 3,
    directReduction: 0, shapeId: 'E4', rho: 1.10
  }
];

/** 守卫 ID → 定义；未找到返回 undefined（调用方必须判空） */
export function findGuard(gid: string): GuardDef | undefined {
  for (let i = 0; i < GUARDS.length; i++) {
    if (GUARDS[i].gid === gid) { return GUARDS[i]; }
  }
  return undefined;
}

/** 蚀体 ID → 定义 */
export function findEroder(eid: string): EroderDef | undefined {
  for (let i = 0; i < ERODERS.length; i++) {
    if (ERODERS[i].eid === eid) { return ERODERS[i]; }
  }
  return undefined;
}

/** 守卫 ID → 冻结造型 ID（显式映射表，禁止按序号硬推） */
export function shapeOfGuard(gid: string): string {
  const g: GuardDef | undefined = findGuard(gid);
  return g !== undefined ? g.shapeId : 'D1';
}

/** 蚀体 ID → 冻结造型 ID */
export function shapeOfEroder(eid: string): string {
  const e: EroderDef | undefined = findEroder(eid);
  return e !== undefined ? e.shapeId : 'E1';
}

/**
 * 解锁节奏（02-units.md §2.4 / QA TS-03）：
 * 波1=2 种（G01,G02）/ 波2=3 种（+G03）/ 波3=4 种（+G04，MVP 上限）/
 * 波4=4 / 波5=4（P1 的 G05/G06 不进入 MVP）。
 */
export function unlockedGidsForWave(waveIndex: number): string[] {
  const all: string[] = ['G01', 'G02', 'G03', 'G04'];
  let n: number = 2;
  if (waveIndex === 1) { n = 2; }
  else if (waveIndex === 2) { n = 3; }
  else { n = 4; }
  const out: string[] = [];
  for (let i = 0; i < n && i < all.length; i++) { out.push(all[i]); }
  return out;
}

/** 克制矩阵是否可复算的静态断言数据（02 §4.4 / TS-08）：G02 对 E02 为 △（−50%） */
export const DOMINANCE_CHECK: string =
  'TTK(G02 vs E02) = 120 / (12 × 0.5) = 20.00 s > T_cross 16.57 s → 单株直射无法守住，主导策略防线成立';
