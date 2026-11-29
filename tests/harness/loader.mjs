/**
 * 《夜圃》QA · Headless 逻辑回归 · 源码加载器（零 npm 依赖 / 零 SDK）
 *
 * 职责：把 app/entry/src/main/ets/game/*.ts 的「纯逻辑模块」复制成一份可被
 *  Node 22 `--experimental-transform-types` 直接 import 的临时工作副本。
 *
 * 三个必须处理的 ArkTS→Node ESM 差异（均已在本机 Node v22.22.2 验证）：
 *   ① 相对导入补 .ts 扩展名：from './types' → from './types.ts'
 *   ② type-only 具名导入拆分：interface/type 名在运行时不存在，必须改成
 *      `import type { ... }`，否则报 "does not provide an export named 'X'"。
 *      名字表从源码的 `export interface|export type` 声明自动提取，不硬编码，
 *      因此对 engineering-lead 并行新增的类型（如 DewInstance）自动适配。
 *   ③ haptics.ts 的 `import { vibrator } from '@kit.SensorServiceKit'` 无 SDK
 *      不可用 → 用等价的 no-op Haptics/SfxEvent stub 整体替换。
 *      PH6 起 stub 额外暴露 `Haptics.emitted: string[]`（按调用顺序记录 emit() 的
 *      SfxEvent 值），供 run-logic-tests.mjs 第 ⑭ 组核对「哪些反馈事件真正发出」；
 *      真实 app/haptics.ts 不受影响，也不因本日志改变任何玩法状态。
 *
 * 本加载器不修改任何源文件；所有产物写入 tests/harness/work/（每次运行重建）。
 * 不加载 render.ts / shapes.ts / game.ts / Index.ets / EntryAbility.ets：
 *   它们含平台全局类型（CanvasRenderingContext2D / OffscreenCanvas / ImageBitmap）、
 *   ArkUI 装饰器与 @kit 依赖，无法在无 SDK 的 Node 中求值（在报告中如实标 SKIP）。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, '..', '..');
export const GAME_DIR = path.join(PROJECT_ROOT, 'app', 'entry', 'src', 'main', 'ets', 'game');
export const ETS_DIR = path.join(PROJECT_ROOT, 'app', 'entry', 'src', 'main', 'ets');
export const WORK_DIR = path.join(HERE, 'work');

/** 只复制纯逻辑模块；haptics.ts 由 stub 取代，不在此列表。 */
export const LOGIC_MODULES = [
  'types', 'palette', 'units', 'waves', 'state', 'geometry', 'overlay', 'input', 'gameLoop'
];

/** 静态源码探针会额外读取（不做 import）的文件。 */
export const STATIC_PROBE_FILES = [
  'game/render.ts', 'game/shapes.ts', 'game/game.ts',
  'game/haptics.ts', 'pages/Index.ets'
];

export function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

/** 从源码声明中自动提取「运行时不存在」的类型名（interface / type alias）。 */
function collectTypeNames(sources) {
  const names = new Set();
  for (const src of Object.values(sources)) {
    for (const m of src.matchAll(/export\s+interface\s+([A-Za-z_$][\w$]*)/g)) { names.add(m[1]); }
    for (const m of src.matchAll(/export\s+type\s+([A-Za-z_$][\w$]*)/g)) { names.add(m[1]); }
  }
  return names;
}

/** from './xxx' → from './xxx.ts'（含单/双引号；注释内命中无副作用）。 */
function fixRelativeSpecifiers(src) {
  return src.replace(/from\s+(['"])\.\/([A-Za-z0-9_]+)\1/g,
    (_m, q, name) => `from './${name}.ts'`);
}

/**
 * 把 `import { A, B } from './m.ts';`（可跨多行）按名字表拆成
 *   `import { <值> } from './m.ts';` + `import type { <类型> } from './m.ts';`
 * 已经是 `import type` 的整行原样保留（仅规范空白）。
 */
function splitTypeOnlyImports(src, typeNames) {
  return src.replace(
    /import\s+(type\s+)?\{([\s\S]*?)\}\s+from\s+(['"])([^'"]+)\3\s*;?/g,
    (_whole, typeKw, rawNames, _q, spec) => {
      const names = rawNames.split(',').map((s) => s.trim()).filter(Boolean);
      const values = [];
      const types = [];
      for (const raw of names) {
        const clean = raw.replace(/^type\s+/, '');
        if (typeKw || /^type\s+/.test(raw) || typeNames.has(clean)) { types.push(clean); }
        else { values.push(clean); }
      }
      const out = [];
      if (values.length > 0) { out.push(`import { ${values.join(', ')} } from '${spec}';`); }
      if (types.length > 0) { out.push(`import type { ${types.join(', ')} } from '${spec}';`); }
      return out.join('\n');
    }
  );
}

/** 从真实 haptics.ts 里抽出 SfxEvent 枚举原文，保证 stub 的事件名与产品代码一致。 */
function extractSfxEnum(hapticsSrc) {
  const m = hapticsSrc.match(/export enum SfxEvent \{[\s\S]*?\n\}/);
  if (m) { return m[0]; }
  // 兜底：即便源码改名/重排，也保证 gameLoop 的 SfxEvent.X 访问不抛。
  return `export enum SfxEvent {\n` +
    `  PLACE = 'SFX_PLACE', DENY = 'SFX_DENY', PRODUCE = 'SFX_PRODUCE',\n` +
    `  COLLECT = 'SFX_COLLECT', FIRE_SINGLE = 'SFX_FIRE_SINGLE', FIRE_AREA = 'SFX_FIRE_AREA',\n` +
    `  SLOW = 'SFX_SLOW', HIT_GUARD = 'SFX_HIT_GUARD', HIT_ENEMY = 'SFX_HIT_ENEMY',\n` +
    `  DISSOLVE = 'SFX_DISSOLVE', SPAWN = 'SFX_SPAWN', WAVE_CLEAR = 'SFX_WAVE_CLEAR',\n` +
    `  CORE_DAMAGE = 'SFX_CORE_DAMAGE', CORE_LOW = 'SFX_CORE_LOW', CD_READY = 'SFX_CD_READY',\n` +
    `  UI_FOCUS = 'SFX_UI_FOCUS', UI_CONFIRM = 'SFX_UI_CONFIRM', GAME_OVER = 'SFX_GAME_OVER',\n` +
    `  VICTORY = 'SFX_VICTORY'\n}`;
}

function buildHapticsStub(hapticsSrc) {
  return `/**
 * QA HEADLESS STUB · 由 tests/harness/loader.mjs 生成，请勿手工编辑。
 * 取代 haptics.ts：不引入 @kit.SensorServiceKit，不触碰任何平台 API。
 * 触觉在本环境中恒为 no-op；被测纯逻辑只依赖 emit()/stopAll() 不抛异常。
 * 视觉反馈由 gameLoop 独立触发，本 stub 不影响任何玩法状态。
 * PH6 起新增 QA 专用事件日志 Haptics.emitted（SfxEvent 值数组，按 emit 顺序），
 * 仅供 headless 断言读取；断言前可把 emitted.length 置 0 清空。
 */
import type { QualityProfile } from './types.ts';

${extractSfxEnum(hapticsSrc)}

export interface IAudioSynth {
  play(event: SfxEvent): void;
  setEnabled(on: boolean): void;
}

export class NullAudioSynth implements IAudioSynth {
  private enabled: boolean = false;
  play(event: SfxEvent): void { /* no-op: 视觉冗余已完整，静音可完整游玩 */ }
  setEnabled(on: boolean): void { this.enabled = on; }
  isEnabled(): boolean { return this.enabled; }
}

export class Haptics {
  private enabled: boolean = true;
  lastError: string = '';
  /** QA 事件日志：按 emit() 调用顺序记录 SfxEvent 字符串值（如 'SFX_CORE_LOW'）。
   *  真实 haptics.ts 无此字段；这是 loader 生成的测试替身专用可观测点。 */
  emitted: string[] = [];
  setEnabled(on: boolean): void { this.enabled = on; }
  isEnabled(): boolean { return this.enabled; }
  emit(ev: SfxEvent, profile: QualityProfile): void {
    this.emitted.push(String(ev));
  }
  stopAll(): void { /* no-op: 无 SDK */ }
}
`;
}

/**
 * 生成工作副本。返回 { sources, meta, typeNames, loadErrors }
 *  sources: { 模块名: 变换后源码 }（供报告/诊断）
 *  meta:    { 文件相对路径: { bytes, sha256, mtime } }
 */
export function prepare() {
  const rawSources = {};
  const meta = {};

  for (const name of LOGIC_MODULES) {
    const file = path.join(GAME_DIR, name + '.ts');
    const text = fs.readFileSync(file, 'utf8');
    rawSources[name] = text;
    const st = fs.statSync(file);
    meta[`game/${name}.ts`] = {
      bytes: st.size,
      sha256: sha256(text),
      mtime: st.mtime.toISOString()
    };
  }
  // haptics.ts 只读（用于抽枚举 + 记录指纹），不 import。
  const hapticsSrc = fs.readFileSync(path.join(GAME_DIR, 'haptics.ts'), 'utf8');
  rawSources['haptics'] = hapticsSrc;
  const hs = fs.statSync(path.join(GAME_DIR, 'haptics.ts'));
  meta['game/haptics.ts'] = { bytes: hs.size, sha256: sha256(hapticsSrc), mtime: hs.mtime.toISOString() };

  for (const rel of STATIC_PROBE_FILES) {
    const f = path.join(ETS_DIR, rel);
    if (!fs.existsSync(f)) { continue; }
    const t = fs.readFileSync(f, 'utf8');
    const st = fs.statSync(f);
    meta[rel] = { bytes: st.size, sha256: sha256(t), mtime: st.mtime.toISOString() };
  }

  const typeNames = collectTypeNames(rawSources);

  // 清空并重建 work/
  fs.rmSync(WORK_DIR, { recursive: true, force: true });
  fs.mkdirSync(WORK_DIR, { recursive: true });

  const sources = {};
  for (const name of LOGIC_MODULES) {
    let text = fixRelativeSpecifiers(rawSources[name]);
    text = splitTypeOnlyImports(text, typeNames);
    sources[name] = text;
    fs.writeFileSync(path.join(WORK_DIR, name + '.ts'), text, 'utf8');
  }
  fs.writeFileSync(path.join(WORK_DIR, 'haptics.ts'), buildHapticsStub(hapticsSrc), 'utf8');
  fs.writeFileSync(path.join(WORK_DIR, 'README.txt'),
    '由 tests/harness/loader.mjs 自动生成的临时工作副本；每次运行重建，勿手工编辑。\n' +
    '源目录：app/entry/src/main/ets/game/*.ts（只读）。\n', 'utf8');

  return { sources, rawSources, meta, typeNames: [...typeNames].sort(), hapticsSrc };
}

/** 读取静态源码探针用的原文（不存在返回 ''）。 */
export function readStatic(rel) {
  const f = path.join(ETS_DIR, rel);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}
