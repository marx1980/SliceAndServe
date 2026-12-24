import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SPECS, type LevelSpec } from './level-specs';
import { FLAVORS } from '../src/content/flavors';
import { createInitialState } from '../src/game/generation/expand';
import { solve } from '../src/game/analysis/solver';
import { AGENTS } from '../src/game/simulation/agents/agents';
import { runBatch } from '../src/game/simulation/play';
import type { LevelDefinition, OrderDefinition, TrayMode } from '../src/game/model/types';

// Usage: tsx scripts/tune-levels.ts [--only L07,L08] [--force]
// Picks seeds and small knob changes so that each level lands on its target win rate, and writes
// src/content/levels/campaign.json. Levels already present are kept unless --force or --only.
const OUT = 'src/content/levels/campaign.json';
const SEEDS = Array.from({ length: 240 }, (_, i) => String(i + 1));
const TRAY_MODES: readonly TrayMode[] = ['slot', 'batch'];
const STARTING_PLATES = 4;
/** How far the mean win rate of both tray models may be from the target, and each one alone. */
const MEAN_TOLERANCE = 0.02;
const EACH_TOLERANCE = 0.055;
/** From here down a level must also punish a player who only looks for the best single move. */
const PLANNING_TARGET = 0.86;
/** How much more often that player may win than the target. */
const ONE_MOVE_MARGIN = 0.045;
const RUNS = 400;
const CHUNK = 50;
/** Most steps from the authored order size (or starting plates) in either direction. */
const MAX_STEPS = 3;

/**
 * Cakes the supply makes per flavour: at least twice the order, in total and for every flavour the
 * order names, so space runs out before plates.
 */
function supply(orders: readonly OrderDefinition[], flavors: number): number[] {
  let named = 0;
  let most = 0;
  let total = 0;
  for (const o of orders) {
    if (o.kind === 'chain') continue;
    if (o.kind === 'complete-flavor') {
      named += o.count;
      most = Math.max(most, o.count);
    } else total = Math.max(total, o.count);
  }
  const perFlavor = Math.ceil((2 * Math.max(total, named)) / flavors);
  return Array.from({ length: flavors }, () => Math.max(3, 2 * most, perFlavor));
}

/** Builds a level. `step` makes it harder: longer last order, or more starting plates. */
function build(spec: LevelSpec, seed: string, step: number): LevelDefinition | null {
  const last = spec.orders.length - 1;
  const sized = spec.orders[last]?.kind === 'complete-any';
  const orders = spec.orders.map((o, i) =>
    sized && i === last && 'count' in o ? { ...o, count: o.count + step } : o,
  );
  const { mask } = spec;
  const level: LevelDefinition = {
    schemaVersion: 1,
    id: spec.id,
    title: spec.title,
    rows: mask.length,
    columns: mask[0]!.length,
    ...(mask.some((row) => row.includes('.')) ? { mask } : {}),
    cakeSize: 6,
    flavors: Object.keys(FLAVORS).slice(0, spec.flavors),
    generation: {
      seed: `${spec.id}-${seed}`,
      cakesPerFlavor: supply(orders, spec.flavors),
      startingPlates: STARTING_PLATES + (sized ? 0 : step),
      minSlices: 2,
      maxSlices: 4,
      maxFlavorsPerPlate: 3,
    },
    orders,
    moveTarget: 99,
    allowedTools: spec.tools,
  };
  try {
    createInitialState(level);
    return level;
  } catch {
    // No stable starting board for this seed.
    return null;
  }
}

interface Fit {
  /** 1 when the level is too easy, -1 when too hard, 0 when it fits. */
  off: number;
  rates: number[];
}

/** Win rates of the ordinary agent. Stops as soon as the mean is clearly off the target. */
function measure(level: LevelDefinition, target: number): Fit {
  const wins = TRAY_MODES.map(() => 0);
  for (let n = CHUNK; ; n += CHUNK) {
    TRAY_MODES.forEach((mode, i) => {
      const games = runBatch(level, AGENTS['human-error']!, mode, n - CHUNK, CHUNK);
      wins[i] = wins[i]! + games.filter((r) => r.won).length;
    });
    const rates = wins.map((w) => w / n);
    const gap = rates.reduce((a, b) => a + b, 0) / rates.length - target;
    const done = n >= RUNS;
    const noise = done ? 0 : 1.5 * Math.sqrt((target * (1 - target)) / (2 * n));
    if (Math.abs(gap) > MEAN_TOLERANCE + noise) return { off: Math.sign(gap), rates };
    if (done) {
      const each = rates.every((r) => Math.abs(r - target) <= EACH_TOLERANCE);
      return { off: each ? 0 : Math.sign(gap) || 1, rates };
    }
  }
}

function winRate(level: LevelDefinition, agent: string, runs: number): number {
  const wins = TRAY_MODES.map(
    (mode) => runBatch(level, AGENTS[agent]!, mode, 0, runs).filter((r) => r.won).length,
  );
  return wins.reduce((a, b) => a + b, 0) / (runs * TRAY_MODES.length);
}

interface Result {
  level: LevelDefinition | null;
  note: string;
}

function tune(spec: LevelSpec): Result {
  const seen: string[] = [];
  for (const seed of SEEDS) {
    let step = 0;
    let direction = 0;
    while (Math.abs(step) <= MAX_STEPS) {
      const level = build(spec, seed, step);
      if (!level) break;
      const { off, rates } = measure(level, spec.target);
      const text = `${seed}${step >= 0 ? '+' : ''}${step} ${rates.map((r) => r.toFixed(2)).join('/')}`;
      if (off === 0) {
        const oneMove = winRate(level, 'one-move', 200);
        seen.push(`${text} one-move ${oneMove.toFixed(2)}`);
        const planning = spec.target > PLANNING_TARGET || oneMove <= spec.target + ONE_MOVE_MARGIN;
        const solved = (): boolean =>
          TRAY_MODES.every((m) => solve(createInitialState(level, { trayMode: m })).solved);
        if (planning && solved()) return { level, note: seen.at(-1)! };
      }
      // Walk toward the target and stop once it lies between two steps.
      if (off === 0 || (direction !== 0 && off !== direction)) break;
      direction = off;
      step += off;
    }
  }
  return { level: null, note: `no fit for ${spec.target}; near: ${seen.join(', ')}` };
}

if (!isMainThread) {
  const { id } = workerData as { id: string };
  parentPort!.postMessage({ id, ...tune(SPECS.find((s) => s.id === id)!) });
} else {
  void main();
}

async function main(): Promise<void> {
  const argv = process.argv;
  const only = argv.includes('--only') ? (argv[argv.indexOf('--only') + 1] ?? '').split(',') : [];
  const force = argv.includes('--force');
  const have: LevelDefinition[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
  const todo = SPECS.filter((s) =>
    only.length ? only.includes(s.id) : force || !have.some((h) => h.id === s.id),
  );
  const queue = todo.map((s) => s.id);
  const levels = new Map(have.map((l) => [l.id, l]));
  await Promise.all(
    Array.from({ length: Math.min(cpus().length, queue.length || 1) }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        const r = await new Promise<{ id: string } & Result>((resolve, reject) => {
          const w = new Worker(fileURLToPath(import.meta.url), {
            workerData: { id },
            execArgv: process.execArgv,
          });
          w.once('message', resolve);
          w.once('error', reject);
        });
        console.log(`${r.level ? 'OK  ' : 'FAIL'} ${id}: ${r.note}`);
        if (!r.level) continue;
        levels.set(id, r.level);
        const ordered = SPECS.flatMap((s) => levels.get(s.id) ?? []);
        writeFileSync(OUT, JSON.stringify(ordered, null, 1) + '\n');
      }
    }),
  );
  console.log(`${OUT} holds ${levels.size} of ${SPECS.length} levels`);
}
