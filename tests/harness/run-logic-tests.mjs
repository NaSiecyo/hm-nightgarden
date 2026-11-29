/**
 * 《夜圃》QA · Headless 逻辑回归（T-Q01 / GATE-L1 无 SDK 子集）
 *
 * 运行：
 *   node --experimental-transform-types tests/harness/run-logic-tests.mjs
 *   （工作目录不限；路径由 import.meta.url 相对解析）
 *
 * 设计纪律：
 *  - 零 npm 依赖、零 DevEco SDK、零真机；只依赖 Node 22 的 TS 类型擦除。
 *  - 全部时间由「虚拟 Δt 注入」推进，禁止 Date.now()/sleep()；FrameScheduler
 *    实例方法被替换为 no-op，杜绝真实 setTimeout 递归污染确定性。
 *  - 每条断言输出 PASS / FAIL / SKIP + 原因；无法加载的模块逐组标 SKIP，
 *    不伪造通过。
 *  - 本脚本只求值纯逻辑模块（见 loader.mjs LOGIC_MODULES）。render/shapes/
 *    game/Index.ets/EntryAbility.ets 因平台类型 / 装饰器 / @kit 不可加载，
 *    仅做「静态源码探针」（第 ⑪ 组，信息性，不计入 L1 通过率）。
 *  - PH6 收尾追加 ⑭（反馈事件补齐）/ ⑮（凝晶随守卫消失清理）/ ⑯（u=0.90 边界容差）
 *    三组回归；断言按 team-lead 下发规格写死，修复未落盘即如实 FAIL，不放宽、不跳过。
 */

import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import * as L from './loader.mjs';

// ---------------------------------------------------------------------------
// 0. 输出与断言基础设施
// ---------------------------------------------------------------------------

const results = [];
let groupId = '';

function banner(line) { console.log(line); }
function group(gid, title) { groupId = gid; console.log(`\n### ${gid} ${title}`); }

function record(gid, id, desc, status, detail) {
  const d = String(detail || '').replace(/\s+/g, ' ').trim();
  results.push({ gid, id, desc, status, detail: d });
  console.log(`[${status}] ${id} ${desc}${d ? ' — ' + d : ''}`);
}

function check(gid, id, desc, fn) {
  try {
    const r = fn();
    if (r && typeof r === 'object' && 'ok' in r) {
      record(gid, id, desc, r.ok ? 'PASS' : 'FAIL', r.detail || '');
    } else {
      record(gid, id, desc, r ? 'PASS' : 'FAIL', '返回非对象结果，按真值判定');
    }
  } catch (e) {
    const msg = e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : String(e);
    record(gid, id, desc, 'FAIL', 'EXCEPTION: ' + msg);
  }
}

function skip(gid, id, desc, reason) { record(gid, id, desc, 'SKIP', reason); }

function approx(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }

/** 组级守卫：缺任一模块则整组 SKIP，并登记原因。 */
function runGroup(gid, title, names, fn) {
  group(gid, title);
  const missing = names.filter((n) => !mods[n]);
  if (missing.length > 0) {
    skip(gid, `${gid}-LOAD`, '模块加载', `缺少 ${missing.join(', ')}；原因：${missing.map((n) => loadErrors[n] || '未知').join(' ; ')}`);
    return;
  }
  try { fn(); }
  catch (e) {
    record(gid, `${gid}-EX`, '组内未捕获异常', 'FAIL', e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e));
  }
}

// ---------------------------------------------------------------------------
// 1. 生成工作副本 + 动态 import
// ---------------------------------------------------------------------------

banner('='.repeat(78));
banner('《夜圃》Headless 逻辑回归 · run-logic-tests.mjs');
banner('='.repeat(78));
banner(`命令      : node --experimental-transform-types tests/harness/run-logic-tests.mjs`);
banner(`Node      : ${process.version}  (${process.platform} ${process.arch}, ${os.release()})`);
banner(`运行时刻  : ${new Date().toISOString()}`);
banner(`工程根    : ${L.PROJECT_ROOT}`);
banner(`工作副本  : ${L.WORK_DIR} （每次运行重建）`);

let prep;
try {
  prep = L.prepare();
} catch (e) {
  console.log(`[FATAL] 生成工作副本失败：${e && e.stack ? e.stack : e}`);
  process.exit(2);
}

banner('\n--- 源码指纹（本次实跑所依据的快照，sha256 取前 12 位）---');
for (const [rel, m] of Object.entries(prep.meta)) {
  banner(`  ${rel.padEnd(26)} ${String(m.bytes).padStart(6)} B  ${m.sha256.slice(0, 12)}  ${m.mtime}`);
}
banner(`\n--- 自动识别的 type-only 名字（${prep.typeNames.length} 个，改写为 import type）---`);
banner('  ' + prep.typeNames.join(', '));

const mods = {};
const loadErrors = {};
for (const name of [...L.LOGIC_MODULES, 'haptics']) {
  try {
    mods[name] = await import(pathToFileURL(path.join(L.WORK_DIR, name + '.ts')).href);
  } catch (e) {
    mods[name] = null;
    loadErrors[name] = e && e.message ? e.message : String(e);
  }
}
banner('\n--- 模块加载状态 ---');
for (const name of [...L.LOGIC_MODULES, 'haptics']) {
  banner(`  ${name.padEnd(10)} ${mods[name] ? 'OK' : 'FAIL  ' + (loadErrors[name] || '')}`);
}
banner('  未加载（按设计，仅静态探针）：render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets');

// 特征探测（F-A / F-B 是否落地，决定第 ⑧ 组是实跑还是 SKIP）
const T = mods.types;
const P = mods.palette;
banner('\n--- 新玩法特征探测 ---');
const feat = {
  dewsArray: !!(mods.state && new mods.state.SessionState().dews && Array.isArray(new mods.state.SessionState().dews)),
  collectCmd: !!(T && T.InputCmdKind && T.InputCmdKind.COLLECT_DEW !== undefined),
  dewFx: !!(T && T.FxKind && T.FxKind.DEW !== undefined),
  constants: !!(P && P.DEW_INTERVAL_S !== undefined && P.DEW_TTL_S !== undefined &&
    P.DEW_AMOUNT !== undefined && P.MAX_DEW !== undefined),
  waveIntro: !!(mods.state && 'waveIntroLeft' in new mods.state.SessionState()),
  hotRadius: !!(mods.geometry && 'nurseryButtons' in mods.geometry.Geometry.prototype)
};
for (const [k, v] of Object.entries(feat)) { banner(`  ${k.padEnd(12)} ${v ? 'DETECTED' : 'NOT FOUND'}`); }
if (feat.constants) {
  banner(`  F-A 常量  : DEW_INTERVAL_S=${P.DEW_INTERVAL_S} DEW_TTL_S=${P.DEW_TTL_S} ` +
    `DEW_AMOUNT=${P.DEW_AMOUNT} MAX_DEW=${P.MAX_DEW}`);
}

// ---------------------------------------------------------------------------
// 2. 测试夹具（全部虚拟时钟）
// ---------------------------------------------------------------------------

function cmd(kind, extra) {
  return Object.assign({
    kind: kind, gid: '', cellIndex: -1, btnIndex: -1,
    zone: T.HitZone.NONE, reason: T.RejectReason.NONE
  }, extra || {});
}

function pumpCmds(rig, cmds) {
  rig.state.pendingCommands = cmds;
  rig.loop.pump();               // tick(0)：只处理命令 + 重绘，不推进模拟
}

function makeRig() {
  const geom = new (mods.geometry.Geometry)();
  geom.configure(466, 466, 1.0, 0.86);   // R=233 / Rs=200.38 / 44vp 达标
  const state = new (mods.state.SessionState)();
  const input = new (mods.input.InputRouter)(geom, state);
  const haptics = new (mods.haptics.Haptics)();
  const loop = new (mods.gameLoop.GameLoop)(state, geom, input, haptics);

  // 关键：把帧调度器改成 no-op，禁止真实 setTimeout 递归，保证虚拟 Δt 完全确定。
  const sched = loop.getScheduler();
  sched.start = () => {};
  sched.stop = () => {};
  sched.setFps = () => {};
  sched.isRunning = () => true;

  const rig = { geom, state, input, haptics, loop, lastSnap: null };
  loop.setRenderCallback((snap) => { rig.lastSnap = snap; });
  loop.setSnapshotProvider(() => state.snapshot(
    geom.getCells(), geom.nurseryButtons(state.unlockedGids.length, state.unlockedGids)));
  return rig;
}

/** F-A 专用夹具：1 株 G01 在 0 号格，隔离波次导演（step3Economy 仍照常跑）。 */
function dewRig() {
  const r = makeRig();
  r.state.startRun();
  r.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
  r.state.selectedGid = 'G01';
  r.state.L = 75;
  pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
  r.state.inputLockLeft = 0;
  r.state.waveActive = false;
  r.state.subState = T.SubState.IDLE;
  r.state.eroders = [];
  r.state.fx = [];
  return r;
}

function fakeEroder() {
  return {
    uid: 9999, eid: 'E01', lane: 2, u: 0.86, hp: 40, hpMax: 40,
    phase: T.EroderPhase.ADVANCING, slowLeft: 0, fadeIn: 0, hitFlash: 0,
    pinnedCell: -1, visualSlot: 0, visualTotal: 1
  };
}

// ---------------------------------------------------------------------------
// ① TS-07 顶层状态机迁移矩阵
// ---------------------------------------------------------------------------

runGroup('①', '顶层状态机非法迁移被拒（TS-07）', ['types', 'state'], () => {
  const { TopState, SubState } = T;
  const { SessionState } = mods.state;

  const legal = [
    ['BOOT', 'MAIN_MENU'], ['MAIN_MENU', 'RUNNING'], ['RUNNING', 'PAUSED'],
    ['RUNNING', 'RESULT'], ['PAUSED', 'RUNNING'], ['PAUSED', 'MAIN_MENU'],
    ['RESULT', 'RUNNING'], ['RESULT', 'MAIN_MENU']
  ];
  for (const [a, b] of legal) {
    const s = new SessionState();
    s.topState = TopState[a];
    const ok = s.transition(TopState[b]);
    check('①', `①-L-${a}>${b}`, `合法迁移 ${a}→${b}`, () => ({
      ok: ok === true && s.topState === TopState[b],
      detail: `ret=${ok} now=${s.topState}`
    }));
  }

  const illegal = [
    ['BOOT', 'RUNNING'], ['BOOT', 'RESULT'], ['MAIN_MENU', 'PAUSED'],
    ['RUNNING', 'BOOT'], ['PAUSED', 'RESULT'], ['RESULT', 'PAUSED'],
    ['MAIN_MENU', 'MAIN_MENU'], ['BOOT', 'BOOT']
  ];
  for (const [a, b] of illegal) {
    const s = new SessionState();
    s.topState = TopState[a];
    s.subState = SubState.SELECTING;
    const before = s.topState;
    const ok = s.transition(TopState[b]);
    check('①', `①-I-${a}>${b}`, `非法迁移 ${a}→${b} 被拒且状态不变`, () => ({
      ok: ok === false && s.topState === before && s.subState === SubState.SELECTING,
      detail: `ret=${ok} now=${s.topState} sub=${s.subState}`
    }));
  }

  const s2 = new SessionState();
  s2.startRun();
  check('①', '①-S', 'startRun 走合法链 BOOT→MAIN_MENU→RUNNING 并初始化波 1', () => ({
    ok: s2.topState === TopState.RUNNING && s2.L === 75 && s2.hpCore === 5 &&
      s2.waveIndex === 1 && s2.waveActive === true && s2.waveTimeLeft === 24,
    detail: `top=${s2.topState} L=${s2.L} HP=${s2.hpCore} wave=${s2.waveIndex}`
  }));
});

// ---------------------------------------------------------------------------
// ② 完整重置无残留 + L0=75 / HP=5
// ---------------------------------------------------------------------------

runGroup('②', '完整重置无残留 + L0=75 / HP=5（AC-01 / SM-E2E-12）', ['types', 'state'], () => {
  const S = mods.state;
  const { SessionState } = S;
  const s = new SessionState();

  check('②', '②-1', '初始常量 L0=75 / P_BASE=0.5 / L_MAX=300 / HP_CORE_0=5', () => ({
    ok: S.L0 === 75 && S.P_BASE === 0.5 && S.L_MAX === 300 && S.HP_CORE_0 === 5 &&
      S.T_UNDO === 3 && S.K_UNDO === 0.7 && S.T_INPUTLOCK === 0.150 &&
      S.U_EDGE === 0.90 && S.N_GUARD_MAX === 12 && S.N_ENEMY_MAX === 18 &&
      S.N_ALL_MAX === 54 && S.T_SESSION_MAX === 240,
    detail: `L0=${S.L0} HP0=${S.HP_CORE_0} LMAX=${S.L_MAX} Tlock=${S.T_INPUTLOCK}`
  }));

  check('②', '②-2', '构造期初始态干净', () => ({
    ok: s.L === 75 && s.hpCore === 5 && s.topState === T.TopState.BOOT &&
      s.outcome === T.Outcome.NONE && s.guards.length === 0 && s.eroders.length === 0 &&
      s.fx.length === 0 && (s.dews ? s.dews.length === 0 : true) &&
      s.cells.length === 12 && s.pendingCommands.length === 0,
    detail: `L=${s.L} HP=${s.hpCore} cells=${s.cells.length}`
  }));

  // 制造上局残留
  s.L = 123.45; s.hpCore = 2; s.waveIndex = 4; s.sessionTime = 99; s.waveElapsed = 7;
  s.spawnCursor = 3; s.selectedGid = 'G02'; s.outcome = T.Outcome.WIN;
  s.topState = T.TopState.RESULT; s.subState = T.SubState.SELECTING; s.waveActive = true;
  s.waveTimeLeft = 12; s.intermissionLeft = 2; s.inputLockLeft = 0.1; s.rejectFlash = 0.1;
  s.lastReject = T.RejectReason.CELL_OCCUPIED; s.teachingText = 'x'; s.teachingLeft = 1;
  s.resultNote = '超时收束'; s.confirmPending = 'RESTART'; s.degradeReport = 'x';
  s.legendLeft = 1; s.hudShiftX = 2; s.hudShiftY = 2;
  s.pendingCommands.push(cmd(T.InputCmdKind.START_GAME));
  s.guards.push({}); s.eroders.push({}); s.fx.push({});
  if (s.dews) { s.dews.push({}); }
  s.cooldowns[0] = 5; s.cells[0].occupantUid = 7; s.cells[0].placedAt = 3; s.cells[0].costPaid = 25;
  s.unlockedGids = ['G04'];
  if ('waveIntroLeft' in s) { s.waveIntroLeft = 1.8; s.waveIntroText = 'x'; s.waveIntroLanes[2] = true; }

  s.reset();
  const cellsClean = s.cells.length === 12 && s.cells.every((c) =>
    c.occupantUid === 0 && c.placedAt === 0 && c.costPaid === 0);
  const cdsClean = s.cooldowns.length === mods.units.GUARDS.length && s.cooldowns.every((v) => v === 0);
  const introClean = !('waveIntroLeft' in s) ||
    (s.waveIntroLeft === 0 && s.waveIntroText === '' && s.waveIntroLanes.every((v) => v === false));

  check('②', '②-3', 'reset() 后实体/粒子/冷却/撤销栈/计时/UI 态全清', () => ({
    ok: s.topState === T.TopState.BOOT && s.subState === T.SubState.IDLE &&
      s.waveActive === false && s.outcome === T.Outcome.NONE && s.L === 75 && s.hpCore === 5 &&
      s.waveIndex === 1 && s.waveTimeLeft === 0 && s.intermissionLeft === 0 &&
      s.sessionTime === 0 && s.waveElapsed === 0 && s.spawnCursor === 0 &&
      s.selectedGid === '' && s.unlockedGids.join(',') === 'G01,G02' &&
      s.guards.length === 0 && s.eroders.length === 0 && s.fx.length === 0 &&
      (!s.dews || s.dews.length === 0) && cellsClean && cdsClean && introClean &&
      s.inputLockLeft === 0 && s.rejectFlash === 0 && s.lastReject === T.RejectReason.NONE &&
      s.teachingText === '' && s.teachingLeft === 0 && s.resultNote === '' &&
      s.confirmPending === '' && s.degradeReport === '' && s.legendLeft === 0 &&
      s.hudShiftX === 0 && s.hudShiftY === 0 && s.pendingCommands.length === 0,
    detail: `L=${s.L} HP=${s.hpCore} cells=${s.cells.length} cds=${s.cooldowns.join(',')} unlocked=${s.unlockedGids.join(',')}`
  }));

  const firstUid = s.nextUid();
  check('②', '②-4', 'uid 序列随 reset 归零（nextUid()===1）', () => ({
    ok: firstUid === 1, detail: `nextUid()=${firstUid}`
  }));
});

// ---------------------------------------------------------------------------
// ③ 经济 clamp + 撤销返还 floor(0.7·cost)
// ---------------------------------------------------------------------------

runGroup('③', '经济 clamp 到 [0,300] + 撤销返还 floor(0.7·cost)（EC-01/02/06）',
  ['types', 'state', 'gameLoop', 'palette', 'units', 'geometry', 'units'], () => {
    const rig = makeRig();

    if (typeof rig.loop.clampLight === 'function') {
      const cl = (v) => rig.loop.clampLight(v);
      check('③', '③-1', 'clampLight 边界值 -1/0/150.5/300/300.1/1e9', () => ({
        ok: cl(-1) === 0 && cl(0) === 0 && cl(150.5) === 150.5 && cl(300) === 300 &&
          cl(300.1) === 300 && cl(1e9) === 300,
        detail: `[-1,0,150.5,300,300.1,1e9] → [${[-1, 0, 150.5, 300, 300.1, 1e9].map(cl).join(',')}]`
      }));
    } else {
      skip('③', '③-1', 'clampLight 直接单测', '私有方法在当前 transform-types 输出下不可直接取用；改由 ③-2/③-3 集成断言覆盖');
    }

    rig.state.startRun();
    rig.state.L = 299.9;
    rig.loop.tick(2.0);
    check('③', '③-2', 'tick 产光溢出被钳到 300（EC-02）', () => ({
      ok: rig.state.L === 300, detail: `299.9 + 0.5×2.0 → ${rig.state.L}`
    }));

    const r2 = makeRig();
    r2.state.startRun();
    r2.state.L = -5;
    r2.loop.tick(0.1);
    check('③', '③-3', '负值经 tick 钳到 0（防御钳制）', () => ({
      ok: r2.state.L === 0, detail: `-5 + 0.5×0.1 → ${r2.state.L}`
    }));

    const cases = [['G01', 25, 17], ['G02', 50, 35], ['G03', 25, 17], ['G04', 40, 28]];
    for (const [gid, cost, refund] of cases) {
      const r = makeRig();
      r.state.startRun();
      r.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
      r.state.L = 75;
      r.state.selectedGid = gid;
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      const afterPlace = r.state.L;
      r.state.inputLockLeft = 0;
      pumpCmds(r, [cmd(T.InputCmdKind.UNDO_AT, { cellIndex: 0 })]);
      check('③', `③-U-${gid}`, `撤销返还 floor(0.7×${cost})=${refund}`, () => ({
        ok: approx(afterPlace, 75 - cost) && approx(r.state.L, 75 - cost + refund) &&
          r.state.guards.length === 0 && r.state.cells[0].occupantUid === 0 &&
          r.state.cells[0].costPaid === 0,
        detail: `L: 75 → ${afterPlace}（部署）→ ${r.state.L}（撤销）`
      }));
    }

    const r3 = makeRig();
    r3.state.startRun();
    r3.state.L = 75;
    r3.state.selectedGid = 'G02';
    pumpCmds(r3, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
    const L0 = r3.state.L;
    r3.state.inputLockLeft = 0;
    r3.state.sessionTime = 3.1;                 // 超 3 s 撤销窗口
    pumpCmds(r3, [cmd(T.InputCmdKind.UNDO_AT, { cellIndex: 0 })]);
    check('③', '③-4', '超 3 s 窗口不撤销、不返还（EC-06）', () => ({
      ok: approx(r3.state.L, L0) && r3.state.guards.length === 1 &&
        r3.state.cells[0].occupantUid !== 0,
      detail: `sessionTime=3.1s L=${r3.state.L} guards=${r3.state.guards.length}`
    }));
  });

// ---------------------------------------------------------------------------
// ④ 5 波编排合计 47 体 / 波时长 / 波间 3s
// ---------------------------------------------------------------------------

runGroup('④', '5 波固定编排 47 体 / 24·26·28·30·42 s / 波间 3 s（WA-01 / TS-03）',
  ['waves', 'units', 'palette', 'types'], () => {
    const W = mods.waves;
    const durations = W.WAVES.map((w) => w.duration);
    const unlocks = W.WAVES.map((w) => w.unlockCount);
    const bodies = W.WAVES.map((w) => W.waveBodyCount(w));

    check('④', '④-1', 'WAVE_COUNT=5 / T_INTERMISSION=3 / L_WAVE=10', () => ({
      ok: W.WAVE_COUNT === 5 && W.T_INTERMISSION === 3 && W.L_WAVE === 10,
      detail: `count=${W.WAVE_COUNT} inter=${W.T_INTERMISSION} L_WAVE=${W.L_WAVE}`
    }));
    check('④', '④-2', '波时长 24/26/28/30/42（合计 150 s）', () => ({
      ok: durations.join(',') === '24,26,28,30,42' &&
        durations.reduce((a, b) => a + b, 0) === 150,
      detail: `[${durations.join(',')}] sum=${durations.reduce((a, b) => a + b, 0)}`
    }));
    check('④', '④-3', '解锁节奏 2/3/4/4/4', () => ({
      ok: unlocks.join(',') === '2,3,4,4,4', detail: `[${unlocks.join(',')}]`
    }));
    check('④', '④-4', '全编排合计 47 体（E04 按 count=3 计）', () => ({
      ok: W.totalBodyCount() === 47 && bodies.reduce((a, b) => a + b, 0) === 47,
      detail: `逐波=[${bodies.join(',')}] total=${W.totalBodyCount()}`
    }));
    check('④', '④-5', '单局时长预算 150+4×3+10+8=180 s', () => ({
      ok: W.sessionBudgetSeconds() === 180, detail: `${W.sessionBudgetSeconds()} s`
    }));
    check('④', '④-6', 'spawn 事件 t/lane/eid/count 全部合法且无越界波时', () => {
      const eids = mods.units.ERODERS.map((e) => e.eid);
      let bad = '';
      for (const w of W.WAVES) {
        for (const ev of w.spawns) {
          if (ev.t < 0 || ev.t > w.duration || ev.lane < 0 || ev.lane > 5 ||
            !eids.includes(ev.eid) || ev.count < 1) {
            bad += ` ${w.index}:${JSON.stringify(ev)}`;
          }
        }
      }
      const ok = bad.length === 0 && W.waveAt(1).name === '初渗' && W.waveAt(6) === undefined;
      return { ok, detail: ok ? '全部 spawn 合法；waveAt(6)=undefined' : '非法项:' + bad };
    });
    check('④', '④-7', 'unlockedGidsForWave 与 unlockCount 一致', () => {
      const got = [1, 2, 3, 4, 5].map((i) => mods.units.unlockedGidsForWave(i).length);
      return { ok: got.join(',') === '2,3,4,4,4', detail: `[${got.join(',')}]` };
    });
  });

// ---------------------------------------------------------------------------
// ⑤ 部署约束 + 150 ms 输入锁
// ---------------------------------------------------------------------------

runGroup('⑤', '部署约束（未解锁/光露不足/占用格/冷却）+ 150 ms 输入锁（EC-01/04/05）',
  ['types', 'state', 'gameLoop', 'units', 'palette', 'geometry', 'input'], () => {
    const R = T.RejectReason;

    {
      const r = makeRig(); r.state.startRun();
      pumpCmds(r, [cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G03' })]);
      check('⑤', '⑤-1', '未解锁守卫选中 → NOT_UNLOCKED 且不选中', () => ({
        ok: r.state.lastReject === R.NOT_UNLOCKED && r.state.selectedGid === '',
        detail: `lastReject=${r.state.lastReject} sel='${r.state.selectedGid}'`
      }));
    }
    {
      const r = makeRig(); r.state.startRun();
      r.state.L = 75; r.state.selectedGid = 'G03';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      check('⑤', '⑤-2', '未解锁守卫部署 → NOT_UNLOCKED 且零扣费', () => ({
        ok: r.state.lastReject === R.NOT_UNLOCKED && r.state.guards.length === 0 && r.state.L === 75,
        detail: `lastReject=${r.state.lastReject} L=${r.state.L} guards=${r.state.guards.length}`
      }));
    }
    {
      const r = makeRig(); r.state.startRun();
      r.state.L = 10;
      pumpCmds(r, [
        cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G01' }),
        cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })
      ]);
      check('⑤', '⑤-3', '光露不足 → INSUFFICIENT_LIGHT，不扣费且保持 SELECTING（EC-01）', () => ({
        ok: r.state.lastReject === R.INSUFFICIENT_LIGHT && r.state.L === 10 &&
          r.state.guards.length === 0 && r.state.selectedGid === 'G01' &&
          r.state.subState === T.SubState.SELECTING,
        detail: `L=${r.state.L} sel=${r.state.selectedGid} sub=${r.state.subState}`
      }));
    }
    {
      const r = makeRig(); r.state.startRun();
      r.state.L = 75; r.state.selectedGid = 'G01';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      const placed = r.state.guards.length === 1;
      r.state.inputLockLeft = 0;
      r.state.selectedGid = 'G01';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      check('⑤', '⑤-4', '已占用格 → CELL_OCCUPIED，不重复扣费', () => ({
        ok: placed && r.state.lastReject === R.CELL_OCCUPIED && r.state.guards.length === 1,
        detail: `lastReject=${r.state.lastReject} guards=${r.state.guards.length}`
      }));
    }
    {
      const r = makeRig(); r.state.startRun();
      r.state.L = 75; r.state.selectedGid = 'G01';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      const cd = r.state.cooldownOf('G01');
      r.state.inputLockLeft = 0;
      r.state.selectedGid = 'G01';
      pumpCmds(r, [
        cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 2 }),
        cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G01' })
      ]);
      check('⑤', '⑤-5', '部署冷却中 → COOLDOWN，空格部署/再次选中均被拒', () => ({
        ok: cd === 6 && r.state.lastReject === R.COOLDOWN && r.state.guards.length === 1,
        detail: `cd=${cd}s lastReject=${r.state.lastReject} guards=${r.state.guards.length}`
      }));
    }
    {
      const r = makeRig(); r.state.startRun();
      r.state.L = 75; r.state.selectedGid = 'G01';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      const lock0 = r.state.inputLockLeft;
      check('⑤', '⑤-6a', '落子成功置 T_INPUTLOCK=0.150 s', () => ({
        ok: approx(lock0, 0.150) && mods.state.T_INPUTLOCK === 0.150,
        detail: `inputLockLeft=${lock0}`
      }));

      pumpCmds(r, [cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G02' })]);
      check('⑤', '⑤-6b', 'tick(0) 锁内 SELECT_GUARD 被忽略', () => ({
        ok: r.state.selectedGid === '', detail: `sel='${r.state.selectedGid}'`
      }));

      r.loop.tick(0.149);
      pumpCmds(r, [cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G02' })]);
      check('⑤', '⑤-6c', '虚拟 Δt=0.149 s 后仍锁内（余 ≈0.001 s）被忽略', () => ({
        ok: r.state.selectedGid === '' && r.state.inputLockLeft > 0,
        detail: `lockLeft=${r.state.inputLockLeft.toFixed(6)} sel='${r.state.selectedGid}'`
      }));

      // 用真实帧量级（10 ms）跨过 150 ms 边界：0.149+0.001 的「精确相等」构造
      // 会留下 8.67e-19 的浮点残差（见 08 报告诊断记录），不是真实帧的行为。
      r.loop.tick(0.010);
      pumpCmds(r, [cmd(T.InputCmdKind.SELECT_GUARD, { gid: 'G02' })]);
      check('⑤', '⑤-6d', '累计 Δt 越过 150 ms（0.149+0.010=0.159 s 虚拟帧）后命令恢复响应（LC-11）', () => ({
        ok: r.state.inputLockLeft === 0 && r.state.selectedGid === 'G02',
        detail: `lockLeft=${r.state.inputLockLeft} sel='${r.state.selectedGid}'`
      }));
    }
  });

// ---------------------------------------------------------------------------
// ⑥ 波次结束条件 / 第 5 波 WIN / EC-12 先 WIN 后 LOSE
// ---------------------------------------------------------------------------

runGroup('⑥', '波次结束条件「cursor 完成 ∧ 蚀体清空」+ W5 清空判 WIN + EC-12 先 WIN 后 LOSE',
  ['types', 'state', 'gameLoop', 'waves', 'units', 'palette'], () => {
    const W = mods.waves;

    const r1 = makeRig();
    r1.state.startRun();
    r1.state.spawnCursor = W.WAVES[0].spawns.length;
    r1.state.waveElapsed = 100;
    r1.state.waveTimeLeft = 0;
    r1.state.eroders.push(fakeEroder());
    r1.loop.tick(0.02);
    check('⑥', '⑥-1', 'cursor 已完成但场上仍有蚀体 → 不结束波次（W-E01）', () => ({
      ok: r1.state.waveActive === true && r1.state.subState !== T.SubState.WAVE_INTERMISSION,
      detail: `waveActive=${r1.state.waveActive} sub=${r1.state.subState} eroders=${r1.state.eroders.length}`
    }));

    r1.state.eroders = [];
    const Lbefore = r1.state.L;
    r1.loop.tick(0.02);
    check('⑥', '⑥-2', 'cursor 完成 ∧ 蚀体清空 → 3 s 波间 + L_WAVE=10', () => ({
      ok: r1.state.subState === T.SubState.WAVE_INTERMISSION &&
        approx(r1.state.intermissionLeft, 3) && r1.state.waveActive === false &&
        approx(r1.state.L - Lbefore, 10.01, 1e-6),
      detail: `sub=${r1.state.subState} interLeft=${r1.state.intermissionLeft} ΔL=${(r1.state.L - Lbefore).toFixed(4)}`
    }));

    r1.loop.tick(3.0);
    check('⑥', '⑥-3', '波间 3 s 倒计时后进入波 2（T_wave=26）', () => ({
      ok: r1.state.waveIndex === 2 && approx(r1.state.waveTimeLeft, 26) &&
        r1.state.waveActive === true,
      detail: `wave=${r1.state.waveIndex} waveTimeLeft=${r1.state.waveTimeLeft}`
    }));

    const r2 = makeRig();
    r2.state.startRun();
    r2.state.enterWave(5);
    r2.state.spawnCursor = W.WAVES[4].spawns.length;
    r2.state.eroders = [];
    r2.state.hpCore = 5;
    r2.state.sessionTime = 0;
    r2.loop.tick(0.02);
    check('⑥', '⑥-4', '第 5 波清空 → WIN / RESULT', () => ({
      ok: r2.state.outcome === T.Outcome.WIN && r2.state.topState === T.TopState.RESULT,
      detail: `outcome=${r2.state.outcome} top=${r2.state.topState}`
    }));

    const r3 = makeRig();
    r3.state.startRun();
    r3.state.enterWave(5);
    r3.state.spawnCursor = W.WAVES[4].spawns.length;
    r3.state.eroders = [];
    r3.state.hpCore = -1;                 // 同帧最后一次突破使 HP≤0
    r3.state.sessionTime = 0;
    r3.loop.tick(0.02);
    check('⑥', '⑥-5', 'EC-12 同帧 W5 清空 ∧ HP≤0 → 先判 WIN（HP 展示值钳 0）', () => ({
      ok: r3.state.outcome === T.Outcome.WIN && r3.state.topState === T.TopState.RESULT &&
        r3.lastSnap !== null && r3.lastSnap.hpCore === 0,
      detail: `outcome=${r3.state.outcome} rawHP=${r3.state.hpCore} displayHP=${r3.lastSnap ? r3.lastSnap.hpCore : 'n/a'}`
    }));

    const r4 = makeRig();
    r4.state.startRun();
    r4.state.hpCore = 0;
    r4.loop.tick(0.02);
    check('⑥', '⑥-6', '波次进行中 HP≤0 → 立即 LOSE（LOSE 立即性）', () => ({
      ok: r4.state.outcome === T.Outcome.LOSE && r4.state.topState === T.TopState.RESULT,
      detail: `outcome=${r4.state.outcome} top=${r4.state.topState}`
    }));

    // BUG-04 补充运行时回归：旧实现无条件 e.u = uStop，会把已越过外沿者向外瞬移。
    {
      const r5 = makeRig();
      r5.state.startRun();
      r5.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
      r5.state.selectedGid = 'G03';          // 格 0 = A0/OUTER，uCenter=0.765，uStop=0.86
      r5.state.L = 300;
      pumpCmds(r5, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      r5.state.inputLockLeft = 0;
      r5.state.waveActive = false;
      r5.state.subState = T.SubState.IDLE;
      r5.state.eroders = [];
      const e = fakeEroder();
      e.lane = 0; e.u = 0.80; e.phase = T.EroderPhase.ADVANCING; e.pinnedCell = -1;
      r5.state.eroders.push(e);
      r5.loop.tick(0.02);
      check('⑥', '⑥-7', 'BUG-04 停驻只许向内贴 uStop：u=0.80 不向外瞬移到 0.86（EC-13）', () => ({
        ok: e.u <= 0.80 + 1e-12 && e.phase === T.EroderPhase.ERODING && e.pinnedCell === 0,
        detail: `u: 0.80 → ${e.u}（uStop=0.86）phase=${e.phase} pinnedCell=${e.pinnedCell}`
      }));
    }
  });

// ---------------------------------------------------------------------------
// ⑦ PAUSED / 后台 / Δt=0 / EC-08 无离线收益（含凝晶）
// ---------------------------------------------------------------------------

runGroup('⑦', 'PAUSED/后台 Δt=0 冻结 · 不产离线光露与凝晶（EC-08 / AC-04）',
  ['types', 'state', 'gameLoop', 'palette', 'geometry'], () => {
    const r = makeRig();
    r.state.startRun();
    r.state.unlockedGids = ['G01', 'G02'];
    r.state.selectedGid = 'G01';
    r.state.L = 75;
    pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
    r.state.inputLockLeft = 0;
    const cd = r.geom.getCells()[0];
    if (typeof r.state.addDew === 'function') { r.state.addDew(0, 'G01', cd.cx, cd.cy, P.DEW_AMOUNT, P.DEW_TTL_S); }

    const before = {
      L: r.state.L, hp: r.state.hpCore, st: r.state.sessionTime,
      wtl: r.state.waveTimeLeft, we: r.state.waveElapsed, sc: r.state.spawnCursor,
      er: r.state.eroders.length, fx: r.state.fx.length,
      dew: r.state.dews ? r.state.dews.length : 0,
      ttl: r.state.dews && r.state.dews[0] ? r.state.dews[0].ttl : null,
      timer: r.state.guards[0].dewTimer,
      cd: r.state.cooldowns[0], lock: r.state.inputLockLeft,
      intro: 'waveIntroLeft' in r.state ? r.state.waveIntroLeft : null
    };

    r.loop.freeze();
    r.loop.tick(120);           // 模拟后台 120 s 的真实时间跳变
    r.loop.tick(0);             // Δt=0 输入唤醒帧

    const frozen =
      approx(r.state.L, before.L) && r.state.hpCore === before.hp &&
      approx(r.state.sessionTime, before.st) && approx(r.state.waveTimeLeft, before.wtl) &&
      approx(r.state.waveElapsed, before.we) && r.state.spawnCursor === before.sc &&
      r.state.eroders.length === before.er && r.state.fx.length === before.fx &&
      r.state.cooldowns[0] === before.cd && approx(r.state.inputLockLeft, before.lock) &&
      r.state.topState === T.TopState.PAUSED;

    check('⑦', '⑦-1', 'freeze 后注入 120 s Δt：六项冻结（L/HP/波时/cursor/实体/冷却）', () => ({
      ok: frozen,
      detail: `L=${r.state.L} st=${r.state.sessionTime} wtl=${r.state.waveTimeLeft} cursor=${r.state.spawnCursor} top=${r.state.topState}`
    }));

    check('⑦', '⑦-2', 'tick(0) 不推进模拟但提交渲染快照', () => ({
      ok: r.lastSnap !== null && approx(r.state.sessionTime, before.st),
      detail: `snapshot=${r.lastSnap ? 'OK' : 'MISSING'} st=${r.state.sessionTime}`
    }));

    const dewFrozen = !r.state.dews ? true :
      (r.state.dews.length === before.dew &&
        (before.ttl === null || approx(r.state.dews[0].ttl, before.ttl)) &&
        approx(r.state.guards[0].dewTimer, before.timer));
    check('⑦', '⑦-3', 'EC-08 新增回归：不产离线凝晶 / ttl 不递减 / dewTimer 不走', () => ({
      ok: dewFrozen && approx(r.state.L, before.L),
      detail: `dews=${r.state.dews ? r.state.dews.length : 'n/a'} ttl=${r.state.dews && r.state.dews[0] ? r.state.dews[0].ttl : 'n/a'} dewTimer=${r.state.guards[0].dewTimer}`
    }));

    const LbeforeResume = r.state.L;
    const stBeforeResume = r.state.sessionTime;
    r.loop.resume();
    r.loop.tick(1.0);
    check('⑦', '⑦-4', '回前台不补算离线 Δt：sessionTime 仅 +1.0 s', () => ({
      ok: r.state.topState === T.TopState.RUNNING &&
        approx(r.state.sessionTime - stBeforeResume, 1.0, 1e-9),
      detail: `ΔsessionTime=${(r.state.sessionTime - stBeforeResume).toFixed(6)}`
    }));

    check('⑦', '⑦-5', '不产离线光露：恢复后 1 s 仅 +2.5（p_base+G01），无 120 s 补算', () => ({
      ok: approx(r.state.L - LbeforeResume, 2.5, 1e-9),
      detail: `ΔL=${(r.state.L - LbeforeResume).toFixed(6)}（期望 2.5）`
    }));
  });

// ---------------------------------------------------------------------------
// ⑧ F-A 光露凝晶（按源码实际常量 DEW_* 断言）
// ---------------------------------------------------------------------------

runGroup('⑧', 'F-A 凝晶：6 s 产出 / 5 s 过期无惩罚 / 收取 +5 且 clamp / 上限 6 / 暂停不产出',
  ['types', 'state', 'gameLoop', 'palette', 'geometry', 'units'], () => {
    if (!feat.constants || !feat.dewsArray || !feat.collectCmd) {
      skip('⑧', '⑧-ALL', 'F-A 整组', '特征探测未通过（常量 / dews 数组 / COLLECT_DEW 命令缺失），按纪律不伪造结果');
      return;
    }

    check('⑧', '⑧-0', '常量 DEW_INTERVAL_S=6 / DEW_TTL_S=5 / DEW_AMOUNT=5 / MAX_DEW=6', () => ({
      ok: P.DEW_INTERVAL_S === 6 && P.DEW_TTL_S === 5 && P.DEW_AMOUNT === 5 && P.MAX_DEW === 6,
      detail: `${P.DEW_INTERVAL_S}/${P.DEW_TTL_S}/${P.DEW_AMOUNT}/${P.MAX_DEW}`
    }));

    const r = dewRig();
    for (let i = 0; i < 5; i++) { r.loop.tick(1.0); }
    const at5s = r.state.dews.length;
    r.loop.tick(1.0);
    const d0 = r.state.dews[0];
    check('⑧', '⑧-1', 'G01 每 6 s 产 1 枚（5 s 时 0 枚 / 6 s 时 1 枚，原位 +5）', () => ({
      ok: at5s === 0 && r.state.dews.length === 1 && !!d0 &&
        d0.amount === 5 && d0.gid === 'G01' && d0.cellIndex === 0 &&
        approx(d0.ttlMax, 5) && approx(d0.cx, r.geom.getCells()[0].cx, 1e-9),
      detail: `dews@5s=${at5s} dews@6s=${r.state.dews.length} amount=${d0 ? d0.amount : 'n/a'} ttlMax=${d0 ? d0.ttlMax : 'n/a'}`
    }));

    const Lbefore = r.state.L, hpBefore = r.state.hpCore;
    const rejBefore = r.state.lastReject, flashBefore = r.state.rejectFlash;
    for (let i = 0; i < 4; i++) { r.loop.tick(1.0); }
    check('⑧', '⑧-2', '5 s 存续到期直接移除，无惩罚（L 仅按基础产光 +10、HP/灰闪不变、不自动收取）', () => ({
      ok: r.state.dews.length === 0 && approx(r.state.L - Lbefore, 10, 1e-9) &&
        r.state.hpCore === hpBefore && r.state.rejectFlash === flashBefore &&
        r.state.lastReject === rejBefore,
      detail: `dews=${r.state.dews.length} ΔL=${(r.state.L - Lbefore).toFixed(4)}（期望 10）`
    }));

    const cd = r.geom.getCells()[0];
    {
      const rc = dewRig();
      rc.state.L = 100;
      rc.state.addDew(0, 'G01', cd.cx, cd.cy, 5, 5);
      pumpCmds(rc, [cmd(T.InputCmdKind.COLLECT_DEW, { cellIndex: 0 })]);
      check('⑧', '⑧-3a', '点按收取 +5 且结晶移除 + FxKind.DEW 短标', () => ({
        ok: approx(rc.state.L, 105) && rc.state.dews.length === 0 &&
          (T.FxKind.DEW === undefined || rc.state.fx.some((f) => f.kind === T.FxKind.DEW)),
        detail: `L=${rc.state.L} dews=${rc.state.dews.length} fx=${rc.state.fx.length}`
      }));
    }
    {
      const rc = dewRig();
      rc.state.L = 298;
      rc.state.addDew(0, 'G01', cd.cx, cd.cy, 5, 5);
      pumpCmds(rc, [cmd(T.InputCmdKind.COLLECT_DEW, { cellIndex: 0 })]);
      check('⑧', '⑧-3b', '收取走 clampLight 单一经济接口：298+5 → 300 不溢出', () => ({
        ok: approx(rc.state.L, 300), detail: `L=${rc.state.L}`
      }));
    }
    {
      const rc = dewRig();
      rc.state.L = 100;
      pumpCmds(rc, [cmd(T.InputCmdKind.COLLECT_DEW, { cellIndex: 0 })]);
      check('⑧', '⑧-3c', '空格收取无副作用', () => ({
        ok: approx(rc.state.L, 100) && rc.state.dews.length === 0,
        detail: `L=${rc.state.L}`
      }));
    }
    {
      const rc = dewRig();
      for (let i = 0; i < 10; i++) { rc.state.addDew(i % 12, 'G01', 0, 0, 5, 5); }
      check('⑧', '⑧-4', '同屏上限 6，超限淘汰最旧一枚（FIFO）', () => ({
        ok: rc.state.dews.length === 6 && rc.state.dews[0].cellIndex === 4 &&
          rc.state.dews[5].cellIndex === 9,
        detail: `len=${rc.state.dews.length} 首=${rc.state.dews[0].cellIndex} 尾=${rc.state.dews[5].cellIndex}`
      }));
    }
    {
      const rp = dewRig();
      rp.state.addDew(0, 'G01', cd.cx, cd.cy, 5, 5);
      const pBefore = {
        L: rp.state.L, dew: rp.state.dews.length, ttl: rp.state.dews[0].ttl,
        timer: rp.state.guards[0].dewTimer, st: rp.state.sessionTime
      };
      rp.state.transition(T.TopState.PAUSED);
      rp.loop.tick(60);
      rp.loop.tick(0);
      check('⑧', '⑧-5', 'PAUSED 注入 60 s 不产结晶 / ttl 不减 / dewTimer 不走 / L 不变', () => ({
        ok: approx(rp.state.L, pBefore.L) && rp.state.dews.length === pBefore.dew &&
          approx(rp.state.dews[0].ttl, pBefore.ttl) &&
          approx(rp.state.guards[0].dewTimer, pBefore.timer) &&
          approx(rp.state.sessionTime, pBefore.st),
        detail: `dews=${rp.state.dews.length} ttl=${rp.state.dews[0].ttl} timer=${rp.state.guards[0].dewTimer}`
      }));

      rp.state.transition(T.TopState.RUNNING);
      rp.state.dews = [];
      for (let i = 0; i < 6; i++) { rp.loop.tick(1.0); }
      check('⑧', '⑧-6', '恢复 RUNNING 后按虚拟 Δt 正常产出 1 枚（无离线补产）', () => ({
        ok: rp.state.dews.length === 1,
        detail: `dews=${rp.state.dews.length}（6×1.0s 虚拟时间）`
      }));
    }
  });

// ---------------------------------------------------------------------------
// ⑨ 命中判定：polar/unpolar 互逆 / 12 格扇区 / u>0.90 边缘抑触
// ---------------------------------------------------------------------------

runGroup('⑨', '命中判定 polar/unpolar 互逆 · 12 格扇区映射 · u>0.90 边缘抑触（EC-05）',
  ['types', 'geometry', 'palette', 'state', 'input'], () => {
    const geom = new (mods.geometry.Geometry)();
    geom.configure(466, 466, 1.0, 0.86);

    let maxDU = 0, maxDT = 0, n = 0;
    for (const u of [0.28, 0.38, 0.5, 0.575, 0.67, 0.765, 0.86, 0.9]) {
      for (const th of [0, 30, 59.9, 60, 90, 150, 210, 270, 330, 359.9]) {
        const p = geom.polar(u, th);
        const b = geom.unpolar(p.x, p.y);
        let dt = Math.abs(b.y - th);
        if (dt > 180) { dt = 360 - dt; }
        maxDU = Math.max(maxDU, Math.abs(b.x - u));
        maxDT = Math.max(maxDT, dt);
        n += 1;
      }
    }
    check('⑨', '⑨-1', `polar/unpolar 严格互逆（${n} 组采样）`, () => ({
      ok: maxDU < 1e-9 && maxDT < 1e-9,
      detail: `maxΔu=${maxDU.toExponential(2)} maxΔθ=${maxDT.toExponential(2)}°`
    }));

    const cells = geom.getCells();
    let allOk = cells.length === 12;
    const bad = [];
    for (let lane = 0; lane < 6; lane++) {
      const oi = geom.cellIndex(lane, T.Ring.OUTER);
      const ii = geom.cellIndex(lane, T.Ring.INNER);
      if (oi !== lane * 2 || ii !== lane * 2 + 1) { allOk = false; bad.push(`idx lane${lane}`); }
      for (const [ci, ring, uC] of [[oi, T.Ring.OUTER, 0.765], [ii, T.Ring.INNER, 0.575]]) {
        const c = cells[ci];
        const p = geom.polar(uC, 30 + 60 * lane);
        const h = geom.hitTest(p.x, p.y, []);
        const ok = c.lane === lane && c.ring === ring && approx(c.uCenter, uC, 1e-12) &&
          approx(c.thetaDeg, 30 + 60 * lane, 1e-9) && approx(c.cx, p.x, 1e-9) &&
          approx(c.cy, p.y, 1e-9) && h.zone === T.HitZone.CELL && h.lane === lane &&
          h.ring === ring && h.cellIndex === ci;
        if (!ok) { allOk = false; bad.push(`lane${lane}/${ring}(ci=${ci},hit=${h.cellIndex},zone=${h.zone})`); }
      }
    }
    check('⑨', '⑨-2', '12 格定义 / 中心坐标 / 扇区命中映射 12/12 一致', () => ({
      ok: allOk, detail: allOk ? 'cells=12, 全部通过' : bad.slice(0, 4).join(' | ')
    }));

    const a = geom.polar(0.70, 59.9);
    const b = geom.polar(0.70, 60.1);
    const ha = geom.hitTest(a.x, a.y, []);
    const hb = geom.hitTest(b.x, b.y, []);
    check('⑨', '⑨-3', '扇区边界归顺时针下一弧道（59.9°→A0 / 60.1°→A1，UX-E11）', () => ({
      ok: ha.lane === 0 && hb.lane === 1,
      detail: `θ=59.9→lane${ha.lane} θ=60.1→lane${hb.lane}`
    }));

    const p901 = geom.polar(0.901, 30);
    const p95 = geom.polar(0.95, 30);
    const p899 = geom.polar(0.899, 30);   // 明确 ≤0.90，避开精确边界的 1 ULP 往返误差
    const p88 = geom.polar(0.88, 30);
    const h901 = geom.hitTest(p901.x, p901.y, []);
    const h95 = geom.hitTest(p95.x, p95.y, []);
    const h899 = geom.hitTest(p899.x, p899.y, []);
    const h88 = geom.hitTest(p88.x, p88.y, []);
    check('⑨', '⑨-4', 'u>0.90 一律 EDGE 抑触；u≤0.90（0.899/0.88）不误判 EDGE（LC-12）', () => ({
      ok: h901.zone === T.HitZone.EDGE && h95.zone === T.HitZone.EDGE &&
        h95.cellIndex === -1 && h899.zone !== T.HitZone.EDGE && h88.zone !== T.HitZone.EDGE,
      detail: `0.901=${h901.zone} 0.95=${h95.zone} 0.899=${h899.zone} 0.88=${h88.zone}`
    }));

    // 精确边界观察（非门控断言，如实记录）：polar(0.90)/unpolar 往返在 θ=30° 会
    // 得到 u=0.9000000000000004 > 0.90 → EDGE；θ=150° 为精确 0.9 → BLANK。
    const pExact = geom.polar(0.90, 30);
    const hExact = geom.hitTest(pExact.x, pExact.y, []);
    banner(`  诊断 QA-OBS-01：u=0.90 精确边界 polar/unpolar 往返得 u=${hExact.u.toFixed(17)} → zone=${hExact.zone}（1 ULP）；` +
      `EDGE/BLANK 均为「忽略、不计灰闪」，仅 CANCEL_SELECT 语义不同；登记为 Minor 观察项，不判门控 FAIL。`);

    const r = makeRig();
    r.state.startRun();
    r.input.setButtons(r.geom.nurseryButtons(2, ['G01', 'G02']));
    const mk = (phase, p, t) => ({ phase, x: p.x, y: p.y, fingerId: 1, timeMs: t, fingerCount: 1 });
    r.input.onPointer(mk(T.PointerPhase.DOWN, p95, 1000));
    r.input.onPointer(mk(T.PointerPhase.UP, p95, 1050));
    check('⑨', '⑨-5', 'EDGE 抬手不派发任何命令（不计灰闪）', () => ({
      ok: r.state.pendingCommands.length === 0,
      detail: `pending=${r.state.pendingCommands.length}`
    }));

    const pc = geom.polar(0.765, 30);
    r.input.onPointer(mk(T.PointerPhase.DOWN, pc, 2000));
    r.input.onPointer(mk(T.PointerPhase.UP, pc, 2050));
    const c0 = r.state.pendingCommands[0];
    check('⑨', '⑨-6', '战场格短按派发 PLACE_AT(cellIndex=0)（UP 事件链路逻辑层）', () => ({
      ok: r.state.pendingCommands.length === 1 && !!c0 &&
        c0.kind === T.InputCmdKind.PLACE_AT && c0.cellIndex === 0,
      detail: `kind=${c0 ? c0.kind : 'n/a'} cell=${c0 ? c0.cellIndex : 'n/a'}`
    }));
  });

// ---------------------------------------------------------------------------
// ⑩ SPAWN 特效生成点 r≤Rs 的条件修复（BUG-06）
// ---------------------------------------------------------------------------

runGroup('⑩', 'SPAWN 特效生成点 r≤Rs 条件修复（BUG-06 / art-04 §4.2 事件⑧）',
  ['types', 'state', 'gameLoop', 'geometry', 'palette', 'units', 'waves'], () => {
    const r = makeRig();
    r.state.startRun();
    r.loop.tick(0.02);
    const spawnFx = r.state.fx.filter((f) => f.kind === T.FxKind.SPAWN);
    check('⑩', '⑩-1', '首波 spawn 实际产生 FxKind.SPAWN 特效（旧实现恒不绘制）', () => ({
      ok: r.state.eroders.length === 1 && spawnFx.length === 1,
      detail: `eroders=${r.state.eroders.length} spawnFx=${spawnFx.length} fxTotal=${r.state.fx.length}`
    }));

    if (spawnFx.length > 0) {
      const f = spawnFx[0];
      const rad = r.geom.radiusOf(f.cx, f.cy);
      // radiusOf 用 Math.sqrt(dx*dx+dy*dy)，在「r 恰等于 Rs」的边界上会高出
      // ~2.84e-14（1 ULP），使 withinSafeCircle(ρ=0) 为 false。产品 spawn() 已
      // 用「withinSafeCircle ∨ U_SPAWN·R ≤ Rs」双判据兜底，故此处按 1e-9 容差判定。
      check('⑩', '⑩-2', '特效中心满足 r + ρ(0) ≤ Rs（1e-9 浮点容差）', () => ({
        ok: rad <= r.geom.getRs() + 1e-9,
        detail: `r=${rad.toFixed(12)} Rs=${r.geom.getRs().toFixed(12)} Δ=${(rad - r.geom.getRs()).toExponential(2)} ρ=0`
      }));
      banner(`  诊断：withinSafeCircle(ρ=0)=${r.geom.withinSafeCircle(f.cx, f.cy, 0)}（精确边界 sqrt 往返 1 ULP）；` +
        `产品 spawn() 第二判据 U_SPAWN·R=${(P.U_SPAWN * r.geom.getR()).toFixed(12)} ≤ Rs=${r.geom.getRs().toFixed(12)} 确定性成立。`);
    } else {
      skip('⑩', '⑩-2', '特效中心零裁切', '本次运行未产生 SPAWN 特效，无可测对象');
    }

    const p = r.geom.polar(P.U_SPAWN, r.geom.laneAxisDeg(2));
    const radP = r.geom.radiusOf(p.x, p.y);
    check('⑩', '⑩-3', '旧判据诊断：radiusOf(0.86R) > 0.90·Rs ⇒ 原条件恒 false', () => ({
      ok: radP > r.geom.maxSpawnRadius(),
      detail: `r(0.86R)=${radP.toFixed(4)} > maxSpawnRadius=0.90Rs=${r.geom.maxSpawnRadius().toFixed(4)}`
    }));
  });

// ---------------------------------------------------------------------------
// ⑫ AOD 档凝晶计时冻结 + 在线实时收益照常入账（最终 R-01 裁决口径）
//
// team-lead 最终裁决：AOD 是 RUNNING 下的 5 fps **渲染档**，不是 PAUSED；
//   step4/5/6/8 无 AOD 分支（波次 / 蚀体 / 伤害照常推进）。`p_base=0.5` 与
//   G01 `2.0` 属实时在线收益，必须按 `produce*dt` 照常入账
//   （design/gdd/03-economy-waves.md §2.3）；冻结它会造成「蚀体照进攻、光露零增长」。
//   AOD 在线实时 tick 不构成 EC-08 禁止的离线收益。
// 产品实现（gameLoop.ts :: step3Economy）：仅把 `dewTimer += dt` 与 `addDew()`
//   包在 `if (s.profile !== AOD)` 内；`s.L = clampLight(s.L + produce*dt)` 无条件执行。
// 早前「AOD 下 L 不增长」的旧预言机已作废，此处按最终裁决重写（不得放宽为凑绿）。
// ---------------------------------------------------------------------------

runGroup('⑫', 'AOD 凝晶计时冻结 + 在线收益照常入账（R-01 最终口径）',
  ['types', 'state', 'gameLoop', 'palette', 'geometry', 'units'], () => {
    const r = dewRig();                    // 1 株 G01（0 号格），waveActive=false 隔离波次导演
    const cd = r.geom.getCells()[0];
    r.state.addDew(0, 'G01', cd.cx, cd.cy, P.DEW_AMOUNT, P.DEW_TTL_S);
    const orig = {
      L: r.state.L, dews: r.state.dews.length, ttl: r.state.dews[0].ttl,
      timer: r.state.guards[0].dewTimer, uid: r.state.dews[0].uid
    };

    // 期望产光速率从数据表推导，不硬编码 2.5：p_base + G01.produce
    const g01 = mods.units.findGuard('G01');
    const produce = mods.state.P_BASE + (g01 !== undefined ? g01.produce : 0);
    const expectedDelta = produce * 60;   // 0.5 + 2.0 = 2.5 → 150（50→200）

    r.loop.setProfileOverride(T.QualityProfile.AOD);
    r.loop.tick(60);                      // 60 s 虚拟 Δt（AOD 档，RUNNING 在线实时 tick）
    const frozen = {
      L: r.state.L, dews: r.state.dews.length,
      ttl: r.state.dews.length > 0 ? r.state.dews[0].ttl : -1,
      timer: r.state.guards[0].dewTimer
    };
    const deltaL = frozen.L - orig.L;
    const residual = deltaL - expectedDelta;
    // ③ 红线：ΔL 必须严格等于 produce*dt，不得混入 +5/+10/+15… 的凝晶自动结算补偿。
    //    （exact equality 已蕴含该结论；下列枚举是显式护栏，防止未来改动把它悄悄替换。）
    const noAutoSettle = [5, 10, 15, 20, 25, 30].every(
      (k) => !approx(deltaL, expectedDelta + k, 1e-9));

    check('⑫', '⑫-1', 'AOD 60 s：凝晶三项冻结 ∧ L 按 produce·dt 在线增长 ∧ 无 +5 自动结算', () => ({
      ok:
        // ① 凝晶计数 / ttl / 产晶计时器三项全冻结
        frozen.dews === orig.dews && approx(frozen.ttl, orig.ttl) &&
        approx(frozen.timer, orig.timer) &&
        // ② L 按 produce*60 正常增长，且仍受 clampLight 上界约束
        approx(deltaL, expectedDelta, 1e-9) && frozen.L <= mods.state.L_MAX &&
        // ③ 增量中不含任何 +5 倍数的凝晶自动结算
        approx(residual, 0, 1e-9) && noAutoSettle,
      detail: `dews ${orig.dews}→${frozen.dews} ttl ${orig.ttl}→${frozen.ttl} ` +
        `timer ${orig.timer}→${frozen.timer} | L ${orig.L}→${frozen.L} ` +
        `ΔL=${deltaL}（期望 produce·60=${expectedDelta}，produce=${produce}，残差=${residual}）` +
        ` 无+5自动结算=${noAutoSettle} profile=${r.state.profile}`
    }));

    r.loop.setProfileOverride(T.QualityProfile.NORMAL);
    r.loop.tick(1.0);
    const ttlAfter1 = r.state.dews.length > 0 ? r.state.dews[0].ttl : -1;
    check('⑫', '⑫-2a', '切回 NORMAL 后 ttl 从冻结原值继续递减（5→4）', () => ({
      ok: approx(ttlAfter1, orig.ttl - 1, 1e-9),
      detail: `ttl ${orig.ttl} → ${ttlAfter1}`
    }));

    for (let i = 0; i < 5; i++) { r.loop.tick(1.0); }
    const producedNew = r.state.dews.some((d) => d.uid !== orig.uid);
    check('⑫', '⑫-2b', '切回 NORMAL 后 6 s 周期正常产出新凝晶（uid 不同于冻结前）', () => ({
      ok: producedNew,
      detail: `dews=${r.state.dews.length} 新实例=${producedNew} dewTimer=${r.state.guards[0].dewTimer}`
    }));
  });

// ---------------------------------------------------------------------------
// ⑬ 触控诊断口径（最终源码 · geometry.ts :: evaluateTouchTargets()）
//
// 【阈值推导 · 避免下次按旧口径选样值】
//   nWorst=4；drawD=0.20R（仅报表对比）；hot=max(0.10R, 0.135R)=0.135R
//   sectorHalfChord = U_NURSERY_CENTER(0.38)·R·sin(π/4) = 0.2687R
//   effectiveHotR   = max(hot, sectorHalfChord) = 0.2687R
//   effectiveHotD   = 2·effectiveHotR ≈ 0.5374R   ← 主导项
//   effectiveCellD  = 2·max(cellW/2=0.095R, 0.575R·sin(π/6)=0.2875R) = 0.575R
//   ok ⇔ effectiveHotD ≥ 44 ∧ effectiveCellD ≥ 44
//   ⇒ 达标临界 0.5374R ≥ 44 → R ≈ 81.9vp → W ≈ 164vp
//   因此 300×300 (R=150, effectiveHotD≈80.6vp) 判 ok=true 是**正确行为**，不是缺陷；
//   旧版 ⑬-2 用 300×300 期望 degraded 属测试预言机过期（已按 team-lead 裁决改用 160×160）。
//   160×160 (R=80) → effectiveHotD≈43.0vp < 44、effectiveCellD≈46.0vp ≥ 44 → degraded=true。
// ---------------------------------------------------------------------------

runGroup('⑬', '触控诊断口径（最终源码）', ['geometry', 'types', 'palette'], () => {
  const g1 = new (mods.geometry.Geometry)();
  g1.configure(466, 466, 2, 0.86);        // density=2
  const rep = g1.evaluateTouchTargets();
  check('⑬', '⑬-1', '466×466 @ density=2：layoutDegraded=false 且 degradeReport 为空', () => ({
    ok: rep.ok === true && g1.isLayoutDegraded() === false && g1.getDegradeReport() === '',
    detail: `ok=${rep.ok} isLayoutDegraded=${g1.isLayoutDegraded()} ` +
      `report='${g1.getDegradeReport()}' btnD=${rep.btnDiameterVp.toFixed(2)} ` +
      `effHotD=${rep.effectiveHotDiameterVp.toFixed(2)} cellW=${rep.cellWidthVp.toFixed(2)}`
  }));

  const g2 = new (mods.geometry.Geometry)();
  g2.configure(160, 160, 2, 0.86);        // R=80 → effHotD≈43.0vp < 44，落入降级区间
  const rep2 = g2.evaluateTouchTargets();
  check('⑬', '⑬-2', '极小屏 160×160：仍如实报 degraded（不静默缩小目标）', () => ({
    ok: rep2.ok === false && (rep2.degraded === true || rep2.reportRequired === true) &&
      g2.isLayoutDegraded() === true,
    detail: `ok=${rep2.ok} degraded=${rep2.degraded} reportRequired=${rep2.reportRequired} ` +
      `step=${rep2.degradeStep} effHotD=${rep2.effectiveHotDiameterVp.toFixed(2)} ` +
      `cellW=${rep2.cellWidthVp.toFixed(2)} isLayoutDegraded=${g2.isLayoutDegraded()}`
  }));
});

// ---------------------------------------------------------------------------
// ⑭ PH6 反馈事件补齐：CORE_LOW / CD_READY / FIRE_SINGLE / SLOW / FIRE_AREA
//
// 事件观测点来自 loader.mjs 生成的 Haptics stub 的 `emitted: string[]`（按 emit 顺序
// 记录 SfxEvent 的字符串值）。真实 haptics.ts 不改。断言按 team-lead 下发规格写死：
// 前四个事件必须在真实触发点发出，FIRE_AREA 保持 P1 占位、不得自动发出。
// ---------------------------------------------------------------------------

runGroup('⑭', 'PH6 反馈事件补齐：CORE_LOW 单次告急 / CD_READY 跨零 / FIRE_SINGLE 实命中 / SLOW 实减速 / FIRE_AREA 不自动发',
  ['types', 'state', 'gameLoop', 'geometry', 'input', 'haptics', 'units', 'palette'], () => {
    const E = mods.haptics.SfxEvent;
    const evCount = (rig, ev) => rig.haptics.emitted.filter((e) => e === ev).length;
    const clearLog = (rig) => { rig.haptics.emitted.length = 0; };

    /** 去掉波次导演与无关实体，避免 spawn / wave_clear 等事件混入事件日志。 */
    const isolate = (rig) => {
      rig.state.waveActive = false;
      rig.state.subState = T.SubState.IDLE;
      rig.state.eroders = [];
      rig.state.fx = [];
      rig.state.dews = [];
      rig.state.inputLockLeft = 0;
    };

    /** 构造一次真实「突破扣焰」：E01 置于 U_BREAK 上方 0.001，下一 tick 越过。 */
    const breakOnce = (rig, hpBefore) => {
      rig.state.hpCore = hpBefore;
      const e = fakeEroder();                 // E01: breakDamage=1 / speed=0.055
      e.lane = 0; e.u = P.U_BREAK + 0.001; e.phase = T.EroderPhase.ADVANCING;
      e.pinnedCell = -1; e.fadeIn = 0;
      rig.state.eroders.push(e);
      rig.loop.tick(0.02);                    // Δu = 0.055 × 0.02 = 0.0011 > 0.001
      return e;
    };

    // ⑭-1 CORE_LOW：跌入低焰区（本构造 2→1）只发一次；持续低焰不重复。
    {
      const r = makeRig();
      r.state.startRun();
      isolate(r);
      clearLog(r);
      const e = breakOnce(r, 2);
      const atCross = evCount(r, E.CORE_LOW);
      const dmgCount = evCount(r, E.CORE_DAMAGE);
      for (let i = 0; i < 5; i++) { r.loop.tick(1.0); }
      const afterIdle = evCount(r, E.CORE_LOW);
      check('⑭', '⑭-1', 'CORE_LOW：hpCore 跌入低焰区仅发一次，持续低焰不重复', () => ({
        ok: r.state.hpCore === 1 && dmgCount >= 1 && atCross === 1 && afterIdle === 1,
        detail: `hp 2→${r.state.hpCore} e.pinnedCell=${e.pinnedCell} ` +
          `CORE_DAMAGE=${dmgCount} CORE_LOW ${atCross}→${afterIdle}（额外 5×1s 低焰）`
      }));
    }

    // ⑭-2 CORE_LOW 随 startRun 复位：新一局可再次告急（走真实 START_GAME 命令路径）。
    {
      const r = makeRig();
      r.state.startRun();
      isolate(r);
      clearLog(r);
      breakOnce(r, 2);
      const first = evCount(r, E.CORE_LOW);
      pumpCmds(r, [cmd(T.InputCmdKind.START_GAME)]);   // dispatch → SessionState.startRun()
      const afterRestart = evCount(r, E.CORE_LOW);     // 日志不清：不得新增 CORE_LOW
      isolate(r);
      clearLog(r);
      breakOnce(r, 2);
      const second = evCount(r, E.CORE_LOW);
      check('⑭', '⑭-2', 'CORE_LOW 随 startRun 复位：新一局再次跌入低焰可再发一次', () => ({
        ok: first === 1 && afterRestart === first && second === 1,
        detail: `首局=${first} startRun 后仍=${afterRestart}（无新增）新局再次告急=${second}`
      }));
    }

    // ⑭-3 CD_READY：冷却 >0→0 跨零点发一次；途中与归零后都不再发。
    {
      const r = makeRig();
      r.state.startRun();
      r.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
      r.state.L = 100;
      r.state.selectedGid = 'G01';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);
      isolate(r);
      clearLog(r);
      const cdIdx = mods.units.GUARDS.findIndex((g) => g.gid === 'G01');
      const cd0 = r.state.cooldowns[cdIdx];
      r.loop.tick(2.0);                       // 6 → 4，仍 > 0
      const mid = evCount(r, E.CD_READY);
      r.loop.tick(4.0);                       // 4 → 0，跨零
      const cross = evCount(r, E.CD_READY);
      r.loop.tick(1.0);                       // 已为 0，不应再发
      const after = evCount(r, E.CD_READY);
      check('⑭', '⑭-3', 'CD_READY：冷却 >0→0 跨零发一次，途中与归零后不发', () => ({
        ok: cd0 === 6 && mid === 0 && cross === 1 && after === 1 &&
          r.state.cooldowns[cdIdx] === 0,
        detail: `cd ${cd0}→${r.state.cooldowns[cdIdx]} CD_READY ${mid}/${cross}/${after}（+2s / +4s / +1s）`
      }));
    }

    // ⑭-4 FIRE_SINGLE：仅 SHOT 真实命中时发；无目标空射不发。
    {
      const r = makeRig();
      r.state.startRun();
      r.state.L = 100;
      r.state.selectedGid = 'G02';            // G02 = SHOT / dmg=12 / atkRate=1.0
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);  // lane 0
      isolate(r);
      clearLog(r);
      r.loop.tick(1.0);                       // atkPhase 归 1 次，但场上无目标
      const noTarget = evCount(r, E.FIRE_SINGLE);
      const e = fakeEroder();
      e.lane = 0; e.u = 0.80; e.hp = 40; e.phase = T.EroderPhase.ADVANCING;
      r.state.eroders.push(e);
      r.loop.tick(1.0);                       // 1 次实命中
      const onHit = evCount(r, E.FIRE_SINGLE);
      check('⑭', '⑭-4', 'FIRE_SINGLE：仅 SHOT 实命中时发；空射不发', () => ({
        ok: noTarget === 0 && onHit === 1 && e.hp < 40,
        detail: `无目标=${noTarget} 实命中=${onHit} e.hp 40→${e.hp}`
      }));
    }

    // ⑭-5 SLOW：仅对同弧道蚀体实际施加减速时发；无目标不发。
    {
      const r = makeRig();
      r.state.startRun();
      r.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
      r.state.L = 100;
      r.state.selectedGid = 'G04';            // G04 = SLOW / atkRate=0.5 / slowSeconds=3
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);  // lane 0
      isolate(r);
      clearLog(r);
      r.loop.tick(2.0);                       // atkPhase 归 1 次，但场上无目标
      const noTarget = evCount(r, E.SLOW);
      const e = fakeEroder();
      e.lane = 0; e.u = 0.80; e.slowLeft = 0;
      r.state.eroders.push(e);
      r.loop.tick(2.0);                       // 0.5 × 2s = 1 次减速
      const onSlow = evCount(r, E.SLOW);
      check('⑭', '⑭-5', 'SLOW：仅实际施加减速时发；无目标不发', () => ({
        ok: noTarget === 0 && onSlow === 1 && e.slowLeft > 0,
        detail: `无目标=${noTarget} 实减速=${onSlow} e.slowLeft=${e.slowLeft}`
      }));
    }

    // ⑭-6 FIRE_AREA 保持 P1 占位：多守卫实命中/实减速全程不得自动发出。
    {
      const r = makeRig();
      r.state.startRun();
      r.state.unlockedGids = ['G01', 'G02', 'G03', 'G04'];
      r.state.L = 200;
      r.state.selectedGid = 'G02';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 0 })]);   // lane 0 SHOT
      r.state.inputLockLeft = 0;
      r.state.selectedGid = 'G04';
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 2 })]);   // lane 1 SLOW
      isolate(r);
      clearLog(r);
      for (let lane = 0; lane < 2; lane++) {
        const e = fakeEroder();
        e.lane = lane; e.u = 0.80; e.hp = 80; e.hpMax = 80;
        r.state.eroders.push(e);
      }
      for (let i = 0; i < 6; i++) { r.loop.tick(1.0); }
      const area = evCount(r, E.FIRE_AREA);
      const single = evCount(r, E.FIRE_SINGLE);
      const slow = evCount(r, E.SLOW);
      check('⑭', '⑭-6', 'FIRE_AREA 保持 P1 占位：多守卫实命中/实减速全程不自动发', () => ({
        ok: area === 0 && single >= 1 && slow >= 1,
        detail: `FIRE_AREA=${area} FIRE_SINGLE=${single} SLOW=${slow}（G02+G04 双弧道 6×1s）`
      }));
    }
  });

// ---------------------------------------------------------------------------
// ⑮ PH6 BUG-12：守卫消失后，其原位凝晶必须同步清除
//
// 两条必清路径：侵蚀击杀（step6Advance/erodePinned）与 3 s 内撤销（undoAt）。
// 「空格无凝晶仍可收取」为反面断言：清理后 collectDew 必须完全无副作用。
// ---------------------------------------------------------------------------

runGroup('⑮', 'PH6 BUG-12：守卫消失后原位凝晶同步清除（侵蚀击杀 / 撤销两路径 + 空格收取无副作用）',
  ['types', 'state', 'gameLoop', 'geometry', 'input', 'units', 'palette'], () => {
    if (!feat.constants || !feat.dewsArray) {
      skip('⑮', '⑮-LOAD', '凝晶特征', 'DEW_* 常量或 dews 数组缺失，按纪律不伪造结果');
      return;
    }
    const dewAt = (rig, ci) => rig.state.dews.filter((d) => d.cellIndex === ci);
    const hasPurge = typeof mods.state.SessionState.prototype.purgeDewAtCell === 'function';

    check('⑮', '⑮-0', 'SessionState.purgeDewAtCell(cellIndex) 接口已落地', () => ({
      ok: hasPurge,
      detail: `typeof purgeDewAtCell=${typeof mods.state.SessionState.prototype.purgeDewAtCell}`
    }));

    // ⑮-1 / ⑮-2：侵蚀击杀路径。
    {
      const r = dewRig();                     // G01 @ cell 0，波次导演已隔离
      for (let i = 0; i < 6; i++) { r.loop.tick(1.0); }
      const before = dewAt(r, 0).length;
      // 注入态：守卫仅剩 1 HP，蚀体已 PINNED 于 cell 0 → 一帧内蚀穿。
      r.state.guards[0].hp = 1;
      const e = fakeEroder();
      e.lane = 0; e.u = 0.80; e.phase = T.EroderPhase.ERODING; e.pinnedCell = 0;
      r.state.eroders.push(e);
      r.loop.tick(0.5);                       // E01 erodeDps=8 × 0.5s = 4 > 1 HP
      const after = dewAt(r, 0).length;
      check('⑮', '⑮-1', '侵蚀击杀守卫后该格凝晶即时清除（BUG-12 路径 A）', () => ({
        ok: before === 1 && r.state.guards.length === 0 &&
          r.state.cells[0].occupantUid === 0 && after === 0,
        detail: `dews@cell0 ${before}→${after} guards=${r.state.guards.length} ` +
          `cell0.uid=${r.state.cells[0].occupantUid}`
      }));

      const L0 = r.state.L, n0 = r.state.dews.length, fx0 = r.state.fx.length;
      r.state.inputLockLeft = 0;
      pumpCmds(r, [cmd(T.InputCmdKind.COLLECT_DEW, { cellIndex: 0 })]);
      check('⑮', '⑮-2', '守卫被侵蚀击杀后空标点按收取：L / dews / fx 全无变化', () => ({
        ok: r.state.L === L0 && r.state.dews.length === n0 && r.state.fx.length === fx0,
        detail: `L ${L0}→${r.state.L} dews ${n0}→${r.state.dews.length} fx ${fx0}→${r.state.fx.length}`
      }));
    }

    // ⑮-3：撤销路径。凝晶在 6 s 时自然产出，已超 3 s 撤销窗口；
    //        把 placedAt 对齐到当前 sessionTime 以构造「窗口内撤销」的注入态。
    {
      const r = dewRig();
      for (let i = 0; i < 6; i++) { r.loop.tick(1.0); }
      const before = dewAt(r, 0).length;
      r.state.cells[0].placedAt = r.state.sessionTime;
      r.state.inputLockLeft = 0;
      pumpCmds(r, [cmd(T.InputCmdKind.UNDO_AT, { cellIndex: 0 })]);
      const after = dewAt(r, 0).length;
      check('⑮', '⑮-3', '3 s 窗口内撤销守卫后该格凝晶即时清除（BUG-12 路径 B）', () => ({
        ok: before === 1 && r.state.guards.length === 0 &&
          r.state.cells[0].occupantUid === 0 && after === 0,
        detail: `sessionTime=${r.state.sessionTime} dews@cell0 ${before}→${after} ` +
          `guards=${r.state.guards.length}`
      }));
    }

    // ⑮-4：未推进时间的干净撤销（placedAt=0 / sessionTime=0），凝晶直接注入。
    {
      const r = dewRig();
      const cd = r.geom.getCells()[0];
      r.state.addDew(0, 'G01', cd.cx, cd.cy, P.DEW_AMOUNT, P.DEW_TTL_S);
      const before = dewAt(r, 0).length;
      r.state.inputLockLeft = 0;
      pumpCmds(r, [cmd(T.InputCmdKind.UNDO_AT, { cellIndex: 0 })]);
      check('⑮', '⑮-4', '无时间推进的 3 s 窗口内撤销同样清除该格凝晶', () => ({
        ok: before === 1 && r.state.guards.length === 0 && dewAt(r, 0).length === 0,
        detail: `dews@cell0 ${before}→${dewAt(r, 0).length} guards=${r.state.guards.length}`
      }));
    }

    // ⑮-5：清理必须按 cellIndex 精确作用，不得「顺手清空全部凝晶」误伤其他守卫。
    {
      const r = dewRig();                     // G01 @ cell 0
      r.state.L = 200;
      r.state.inputLockLeft = 0;
      r.state.selectedGid = 'G03';            // BLOCK，避开 G01 的 6 s 部署冷却
      pumpCmds(r, [cmd(T.InputCmdKind.PLACE_AT, { cellIndex: 2 })]);
      const c0 = r.geom.getCells()[0], c2 = r.geom.getCells()[2];
      r.state.addDew(0, 'G01', c0.cx, c0.cy, P.DEW_AMOUNT, P.DEW_TTL_S);
      r.state.addDew(2, 'G03', c2.cx, c2.cy, P.DEW_AMOUNT, P.DEW_TTL_S);
      const before = [dewAt(r, 0).length, dewAt(r, 2).length];
      r.state.inputLockLeft = 0;
      pumpCmds(r, [cmd(T.InputCmdKind.UNDO_AT, { cellIndex: 0 })]);
      const after = [dewAt(r, 0).length, dewAt(r, 2).length];
      check('⑮', '⑮-5', '清理按 cellIndex 精确作用：撤销 cell0 不误删 cell2 凝晶', () => ({
        ok: before.join(',') === '1,1' && after.join(',') === '0,1' &&
          r.state.guards.length === 1 && r.state.guards[0].cellIndex === 2,
        detail: `dews(cell0,cell2) ${before.join(',')}→${after.join(',')} ` +
          `guards=${r.state.guards.length}`
      }));
    }
  });

// ---------------------------------------------------------------------------
// ⑯ PH6 QA-OBS-01：u=0.90 精确边界容差（U_EDGE_IGNORE + 1e-9）
//
// ⑨-4 的 0.901/0.95/0.899/0.88 语义必须原样保持；本组专门补上「polar(0.90,30°)
// 经 unpolar 往返得 u=0.90000000000000024」这一精确边界：新判据下不得误判 EDGE。
// ---------------------------------------------------------------------------

runGroup('⑯', 'PH6 QA-OBS-01：u=0.90 精确边界 1 ULP 容差修复（+1e-9）',
  ['types', 'geometry', 'palette'], () => {
    const geom = new (mods.geometry.Geometry)();
    geom.configure(466, 466, 1.0, 0.86);

    const pExact = geom.polar(0.90, 30);
    const hExact = geom.hitTest(pExact.x, pExact.y, []);
    const p901 = geom.polar(0.901, 30);
    const p95 = geom.polar(0.95, 30);
    const p899 = geom.polar(0.899, 30);
    const p88 = geom.polar(0.88, 30);
    const h901 = geom.hitTest(p901.x, p901.y, []);
    const h95 = geom.hitTest(p95.x, p95.y, []);
    const h899 = geom.hitTest(p899.x, p899.y, []);
    const h88 = geom.hitTest(p88.x, p88.y, []);

    check('⑯', '⑯-1', 'polar(0.90,30°) 往返有 1 ULP 正偏差但按 u≤0.90 判非 EDGE', () => ({
      ok: hExact.u > P.U_EDGE_IGNORE && hExact.u <= P.U_EDGE_IGNORE + 1e-9 &&
        hExact.zone !== T.HitZone.EDGE,
      detail: `u=${hExact.u.toFixed(17)} zone=${hExact.zone} ` +
        `U_EDGE_IGNORE=${P.U_EDGE_IGNORE} 容差上界=${P.U_EDGE_IGNORE + 1e-9}`
    }));

    check('⑯', '⑯-2', '0.901 / 0.95 仍严格 EDGE（容差不得放宽到 >0.901）', () => ({
      ok: h901.zone === T.HitZone.EDGE && h95.zone === T.HitZone.EDGE &&
        h901.cellIndex === -1 && h95.cellIndex === -1,
      detail: `0.901=${h901.zone}(cell=${h901.cellIndex}) ` +
        `0.95=${h95.zone}(cell=${h95.cellIndex})`
    }));

    check('⑯', '⑯-3', '0.899 / 0.88 仍非 EDGE（⑨-4 语义保持）', () => ({
      ok: h899.zone !== T.HitZone.EDGE && h88.zone !== T.HitZone.EDGE,
      detail: `0.899=${h899.zone} 0.88=${h88.zone}`
    }));
  });

// ---------------------------------------------------------------------------
// ⑰ R-01 设置入口：合法迁移 / 文本档循环 / 三开关 / 浮层按钮 / 单一真值源
//
// 全部只改玩家偏好，不改任何 balance 数值、tick 九步顺序与经济 / 胜负逻辑。
// AOD 开关必须经既有 resolveProfile() 生效，不得绕过档位解析直接改 profile。
// ---------------------------------------------------------------------------

runGroup('⑰', 'R-01 设置入口（状态机 / 文本档 / 三开关 / 浮层按钮 / 真值源）',
  ['types', 'state', 'overlay', 'palette', 'gameLoop'], () => {
    const O = mods.overlay;

    check('⑰', '⑰-1', 'SETTINGS 合法迁移：MAIN_MENU↔SETTINGS / PAUSED↔SETTINGS',
      () => {
        const s = new (mods.state.SessionState)();
        s.reset();
        s.transition(T.TopState.MAIN_MENU);
        const openMenu = s.openSettings();
        const fromMenu = s.settingsReturnState;
        const closeMenu = s.closeSettings();
        const afterMenuClose = s.topState;   // 必须在进入 PAUSED 序列前捕获
        s.transition(T.TopState.RUNNING);
        s.transition(T.TopState.PAUSED);
        const openPause = s.openSettings();
        const fromPause = s.settingsReturnState;
        // 从 PAUSED 返回必须仍为 PAUSED（不误入 RUNNING / MAIN_MENU）
        const closePause = s.closeSettings();
        return {
          ok: openMenu && fromMenu === T.TopState.MAIN_MENU &&
            afterMenuClose === T.TopState.MAIN_MENU && closeMenu &&
            openPause && fromPause === T.TopState.PAUSED && closePause &&
            s.topState === T.TopState.PAUSED,
          detail: `menuOpen=${openMenu} from=${fromMenu} menuClose=${closeMenu} ` +
            `afterMenuClose=${afterMenuClose} pauseOpen=${openPause} from=${fromPause} ` +
            `pauseClose=${closePause} now=${s.topState}`
        };
      });

    check('⑰', '⑰-2', 'SETTINGS 非法进入被拒：RUNNING / RESULT / BOOT 不可 openSettings',
      () => {
        const s = new (mods.state.SessionState)();
        const cases = [T.TopState.RUNNING, T.TopState.RESULT, T.TopState.BOOT];
        let allRejected = true;
        const detail = [];
        for (const st of cases) {
          s.reset();
          if (st !== T.TopState.BOOT) {
            s.transition(T.TopState.MAIN_MENU);
            if (st === T.TopState.RUNNING) { s.transition(T.TopState.RUNNING); }
            else {
              s.transition(T.TopState.RUNNING);
              s.transition(T.TopState.RESULT);
            }
          }
          const before = s.topState;
          const ok = s.openSettings();
          if (ok || s.topState !== before) { allRejected = false; }
          detail.push(`${before}:${ok}`);
        }
        return {
          ok: allRejected,
          detail: `openSettings 结果 ${detail.join(' / ')}（应为全 false 且状态不变）`
        };
      });

    check('⑰', '⑰-3', '文本档循环 1.00→1.15→1.30→1.00，始终落在合法三档',
      () => {
        const s = new (mods.state.SessionState)();
        s.setTextScale(1.00);
        const seq = [s.textScale];
        for (let i = 0; i < 4; i++) { seq.push(s.cycleTextScale()); }
        const legal = seq.every((v) =>
          P.TEXT_SCALES.some((t) => Math.abs(t - v) < 1e-6));
        return {
          ok: legal && Math.abs(seq[0] - 1.00) < 1e-6 && Math.abs(seq[1] - 1.15) < 1e-6 &&
            Math.abs(seq[2] - 1.30) < 1e-6 && Math.abs(seq[3] - 1.00) < 1e-6 &&
            Math.abs(seq[4] - 1.15) < 1e-6,
          detail: `序列=${seq.map((v) => v.toFixed(2)).join('→')} 合法=${legal}`
        };
      });

    check('⑰', '⑰-4', '三开关命令经命令队列生效：动效 / 振动 / AOD 均为纯布尔翻转',
      () => {
        const rig = makeRig();
        const s = rig.state;
        s.reset();
        s.transition(T.TopState.MAIN_MENU);
        s.openSettings();
        const t0 = s.textScale;
        const r0 = s.reduceMotion;
        const h0 = s.hapticsEnabled;
        const a0 = s.aodRequested;
        pumpCmds(rig, [
          cmd(T.InputCmdKind.CYCLE_TEXT_SCALE),
          cmd(T.InputCmdKind.TOGGLE_REDUCE_MOTION),
          cmd(T.InputCmdKind.TOGGLE_HAPTICS),
          cmd(T.InputCmdKind.TOGGLE_AOD)
        ]);
        return {
          ok: Math.abs(s.textScale - t0) > 1e-6 && s.reduceMotion === !r0 &&
            s.hapticsEnabled === !h0 && s.aodRequested === !a0 &&
            s.topState === T.TopState.SETTINGS,
          detail: `字号 ${t0.toFixed(2)}→${s.textScale.toFixed(2)} 动效 ${r0}→${s.reduceMotion} ` +
            `振动 ${h0}→${s.hapticsEnabled} AOD ${a0}→${s.aodRequested}`
        };
      });

    check('⑰', '⑰-5', 'AOD 请求经既有 resolveProfile 生效，不绕过档位解析',
      () => {
        const rig = makeRig();
        const s = rig.state;
        s.reset();
        s.transition(T.TopState.MAIN_MENU);
        s.openSettings();
        const before = rig.loop.resolveProfile();
        pumpCmds(rig, [cmd(T.InputCmdKind.TOGGLE_AOD)]);
        const after = rig.loop.resolveProfile();
        const snap = s.snapshot([], []);
        return {
          ok: after === T.QualityProfile.AOD && s.aodRequested &&
            snap.aodRequested === s.aodRequested && before !== T.QualityProfile.AOD,
          detail: `profile ${before}→${after} aodRequested=${s.aodRequested} ` +
            `snapshot=${snap.aodRequested}`
        };
      });

    check('⑰', '⑰-6', '设置偏好跨 reset() / startRun() 保留（用户偏好非局内状态）',
      () => {
        const s = new (mods.state.SessionState)();
        s.setTextScale(1.30);
        s.reduceMotion = true;
        s.hapticsEnabled = false;
        s.aodRequested = true;
        s.startRun();
        return {
          ok: Math.abs(s.textScale - 1.30) < 1e-6 && s.reduceMotion &&
            !s.hapticsEnabled && s.aodRequested &&
            s.topState === T.TopState.RUNNING && s.hpCore === 5 && s.L === 75,
          detail: `字号=${s.textScale.toFixed(2)} 动效=${s.reduceMotion} ` +
            `振动=${s.hapticsEnabled} AOD=${s.aodRequested} 局内 HP=${s.hpCore} L=${s.L}`
        };
      });

    check('⑰', '⑰-7', '浮层按钮：主菜单 / 暂停含「设置」，SETTINGS 含四开关 + 返回',
      () => {
        const geom = new (mods.geometry.Geometry)();
        geom.configure(466, 466, 1.0, 0.86);
        const menu = O.overlayButtons(geom, T.TopState.MAIN_MENU, '');
        const paused = O.overlayButtons(geom, T.TopState.PAUSED, '');
        const settings = O.overlayButtons(geom, T.TopState.SETTINGS, '');
        const ids = settings.map((b) => b.id);
        const need = ['CYCLE_TEXT_SCALE', 'TOGGLE_REDUCE_MOTION', 'TOGGLE_HAPTICS',
          'TOGGLE_AOD', 'CLOSE_SETTINGS'];
        const allIn = need.every((n) => ids.indexOf(n) >= 0);
        // 所有按钮外接圆不得越 Rs（零裁切硬规则）
        const allSafe = menu.concat(paused, settings).every(
          (b) => geom.withinSafeCircle(b.cx, b.cy, b.rho));
        return {
          ok: menu.some((b) => b.id === 'OPEN_SETTINGS') &&
            paused.some((b) => b.id === 'OPEN_SETTINGS') && allIn && allSafe,
          detail: `menu=${menu.map((b) => b.id).join(',')} paused=${paused.map((b) => b.id).join(',')} ` +
            `settings=${ids.join(',')} 零裁切=${allSafe}`
        };
      });

    check('⑰', '⑰-8', '设置页读数为玩家可见的快照字段（hapticsEnabled / aodRequested）',
      () => {
        const s = new (mods.state.SessionState)();
        s.reset();
        const snap = s.snapshot([], []);
        return {
          ok: 'hapticsEnabled' in snap && 'aodRequested' in snap &&
            typeof snap.hapticsEnabled === 'boolean' && typeof snap.aodRequested === 'boolean',
          detail: `hapticsEnabled=${snap.hapticsEnabled} aodRequested=${snap.aodRequested}`
        };
      });
  });

// ---------------------------------------------------------------------------
// ⑪ 静态源码探针（信息性 · 不计入 L1 通过率 · 不代替编译/真机）
// ---------------------------------------------------------------------------

runGroup('⑪', '静态源码探针（信息性 / 文本启发式，不计入 GATE-L1 通过率）', [], () => {
  const probes = [
    ['⑪-01', 'BUG-01 触控 UP', 'pages/Index.ets', /changedTouches/, 'UP/CANCEL 使用 event.changedTouches'],
    ['⑪-02', 'BUG-02 小屏热区', 'game/geometry.ts', /hotRadius\s*:\s*hot|Math\.max\(b,\s*0\.135/, 'hotRadius 与 drawRadius 解耦'],
    ['⑪-03', 'BUG-03 部署选中态', 'game/gameLoop.ts', /s\.selectedGid = ''/, 'placeAt 成功后清 selectedGid'],
    ['⑪-04', 'BUG-04 停驻不外移', 'game/gameLoop.ts', /Math\.min\(e\.u,\s*uStop\)/, '只许向内贴 uStop'],
    ['⑪-05', 'BUG-05 同心圆连接线', 'game/render.ts', /BUG-05|四个同心圆必须各自 beginPath/, '四个同心圆各自 beginPath'],
    ['⑪-06', 'BUG-06 SPAWN 特效', 'game/gameLoop.ts', /withinSafeCircle\(p\.x,\s*p\.y,\s*0\)/, 'spawn 改用安全圆判定'],
    ['⑪-07', 'BUG-07 静止降帧', 'game/gameLoop.ts', /hasActiveThreat\(\)/, '静止降档避开活跃战斗'],
    ['⑪-08', 'BUG-08 ImageBitmap 缓存', 'game/render.ts', /staticBitmap/, '静态层位图一次性缓存复用'],
    ['⑪-09', 'BUG-09 按钮数组缓存', 'game/geometry.ts', /btnCache|btnCacheKey/, 'nurseryButtons 显式 key 缓存'],
    ['⑪-10', 'BUG-10 浮层抬手命中', 'game/input.ts', /pressed\s*!==\s*undefined|pressed\.hotRho/, '抬手只认按下锁定的按钮'],
    ['⑪-11', 'F-A 常量表', 'game/palette.ts', /DEW_INTERVAL_S[\s\S]{0,200}DEW_TTL_S/, 'DEW_* 常量已定义'],
    ['⑪-12', 'F-A 收取命令', 'game/types.ts', /COLLECT_DEW/, 'InputCmdKind.COLLECT_DEW 已定义'],
    ['⑪-13', 'F-A 绘制例程', 'game/shapes.ts', /function drawDew/, 'drawDew 菱形结晶自绘'],
    ['⑪-14', 'F-B 预告字段', 'game/state.ts', /waveIntroLeft|waveIntroLanes/, '波次预告状态已定义'],
    ['⑪-16', 'R-01 设置入口', 'game/overlay.ts', /OPEN_SETTINGS[\s\S]{0,400}TOGGLE_AOD/,
      '设置浮层四开关 + 入口 id 已定义']
  ];
  for (const [id, name, rel, re, desc] of probes) {
    const text = L.readStatic(rel);
    if (!text) { skip('⑪', id, name, `文件不存在或不可读：${rel}`); continue; }
    check('⑪', id, name, () => ({
      ok: re.test(text),
      detail: re.test(text) ? `命中「${desc}」` : `未找到「${desc}」的修复标记（仅文本启发式，需人工复核）`
    }));
  }

  // BUG-11 编译级阻断专项：块注释内不得出现会提前闭合块注释的 `D*/E*`。
  // 说明：这只是文本探针；权威判据仍是 DevEco 全量编译（见 07 §5.2 B-9）。
  const unitSrc = L.readStatic('game/units.ts');
  const shapeSrc = L.readStatic('game/shapes.ts');
  const oldPattern = /D\*\/E\*/;
  const newPattern = /D\* \/ E\*/;
  check('⑪', '⑪-15', 'BUG-11 units.ts / shapes.ts 头注释无 `D*/E*` 提前闭合', () => ({
    ok: unitSrc.length > 0 && shapeSrc.length > 0 &&
      !oldPattern.test(unitSrc) && !oldPattern.test(shapeSrc) &&
      newPattern.test(unitSrc) && newPattern.test(shapeSrc),
    detail: `units 修复=${newPattern.test(unitSrc)} shapes 修复=${newPattern.test(shapeSrc)} ` +
      `旧模式残留=${oldPattern.test(unitSrc) || oldPattern.test(shapeSrc)}（HAP 编译仍 DEFER）`
  }));
  banner('  注：⑪ 组仅做文本存在性检查，PASS 不代表编译通过 / 真机行为正确；FAIL 需 engineering-lead 复核。');
});

// ---------------------------------------------------------------------------
// 3. 汇总
// ---------------------------------------------------------------------------

const runtime = results.filter((r) => r.gid !== '⑪');
const statics = results.filter((r) => r.gid === '⑪');
const count = (arr, s) => arr.filter((r) => r.status === s).length;

banner('\n' + '='.repeat(78));
banner('汇总');
banner('='.repeat(78));
banner(`逻辑注入断言（①–⑩ / ⑫–⑰）: PASS=${count(runtime, 'PASS')}  FAIL=${count(runtime, 'FAIL')}  SKIP=${count(runtime, 'SKIP')}  合计=${runtime.length}`);
banner(`静态源码探针 ⑪             : PASS=${count(statics, 'PASS')}  FAIL=${count(statics, 'FAIL')}  SKIP=${count(statics, 'SKIP')}  合计=${statics.length}（信息性）`);
banner('  注：⑫ / ⑬ 已按 team-lead 最终裁决定稿（AOD 在线实时收益照常入账、触控诊断有效热区口径）；');
banner('      在最终源码上的首跑曾出现 2 项 FAIL，均为旧测试预言机过期，已按裁决修正，见 08 §4.2。');
banner('      ⑭ / ⑮ / ⑯ 为 PH6 收尾补丁回归（反馈事件 / 凝晶清理 / 边缘容差），按规格断言；');
banner('      ⑰ 为 R-01 设置入口回归（状态机 / 文本档 / 三开关 / 浮层按钮 / 真值源）；');
banner('      修复未落盘即如实 FAIL，不放宽阈值、不跳过、不伪造通过。');
banner(`全部            : PASS=${count(results, 'PASS')}  FAIL=${count(results, 'FAIL')}  SKIP=${count(results, 'SKIP')}  合计=${results.length}`);

const failed = results.filter((r) => r.status === 'FAIL');
if (failed.length > 0) {
  banner('\n失败项：');
  for (const f of failed) { banner(`  ${f.id} ${f.desc} — ${f.detail}`); }
}
const skipped = results.filter((r) => r.status === 'SKIP');
if (skipped.length > 0) {
  banner('\n跳过项与原因：');
  for (const s of skipped) { banner(`  ${s.id} ${s.desc} — ${s.detail}`); }
}

banner('\n未覆盖 / 限制（DEFERRED，不得冒充已验证）：');
banner('  1. 无 DevEco SDK / 无 HAP 编译 / 无 HarmonyOS 手表真机 → ArkTS 编译期类型检查、');
banner('     HAP 打包签名安装、@kit API 可用性、Canvas 平台行为全部未验证。');
banner('  2. render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets 未求值：');
banner('     含平台全局类型、ArkUI 装饰器、@kit 依赖，Node 无 SDK 无法加载；');
banner('     BUG-01/05/08/09/10 的修复仅经 ⑪ 组文本探针，不构成运行时验收。');
banner('  3. 视觉 / 像素级裁切、功耗电流、AOD、防烧屏、44vp 实测、色觉人因、');
banner('     静音通关、连续 3 局内存、Playtest 数值回填 —— 均需真机 / 人力 / 仪器。');
banner('  4. 本脚本以「虚拟 Δt」注入，替换 FrameScheduler 为 no-op；不具备真实帧率、');
banner('     setTimeout 递归链、displaySync 与后台恢复时序的验证能力。');
banner('  5. 本次结果仅对上方「源码指纹」列出的快照有效；源码并行改动后须重跑。');
banner('='.repeat(78));

process.exitCode = count(runtime, 'FAIL') > 0 ? 1 : 0;
