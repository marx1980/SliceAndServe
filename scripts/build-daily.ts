import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DAILY_SHAPES, dailyFromCode, type DailyCode, type DailyKind } from '../src/content/daily';
import { solve } from '../src/game/analysis/solver';
import { createInitialState } from '../src/game/generation/expand';
import type { LevelDefinition, TrayMode } from '../src/game/model/types';
import { AGENTS } from '../src/game/simulation/agents/agents';
import { runBatch } from '../src/game/simulation/play';

// Usage: npm run build-daily [-- --force]
// Fills src/content/daily.json until every tier has a year of puzzles. Each one is tuned to the win
// rate of its tier and solved with both tray models. Existing puzzles are kept unless --force.
const OUT = 'src/content/daily.json';
const TRAY_MODES: readonly TrayMode[] = ['slot', 'batch'];
type Tier = 1 | 2 | 3;

interface TierRules {
  /** Puzzles for 52 weeks. */
  want: number;
  /** Win rate of the ordinary agent, the mean of both tray models. */
  target: number;
  /** Cakes in the last order to start from. */
  count: number;
  /** Most that the best-single-move agent may win above the target. */
  oneMove: number;
}
const TIERS: Record<Tier, TierRules> = {
  1: { want: 104, target: 0.92, count: 6, oneMove: 1 },
  2: { want: 156, target: 0.84, count: 7, oneMove: 0.12 },
  3: { want: 104, target: 0.75, count: 8, oneMove: 0.14 },
};
const COUNTS = { min: 5, max: 12 };
const MEAN_TOLERANCE = 0.035;
const EACH_TOLERANCE = 0.1;
const RUNS = 200;
const CHUNK = 25;
/** Share of losses that must come from a full board. */
const FULL_BOARD = 0.8;

function starts(level: LevelDefinition): boolean {
  try {
    createInitialState(level);
    return true;
  } catch {
    return false;
  }
}

/** 0 when the puzzle fits its tier, 1 when it is too easy, -1 when it is too hard. */
function fit(level: LevelDefinition, target: number): number {
  const wins = [0, 0];
  let losses = 0;
  let full = 0;
  for (let n = CHUNK; ; n += CHUNK) {
    TRAY_MODES.forEach((mode, i) => {
      for (const r of runBatch(level, AGENTS['human-error']!, mode, n - CHUNK, CHUNK)) {
        if (r.won) wins[i] = wins[i]! + 1;
        else {
          losses++;
          if (r.boardFull) full++;
        }
      }
    });
    const gap = (wins[0]! + wins[1]!) / (2 * n) - target;
    const noise = n >= RUNS ? 0 : 1.5 * Math.sqrt((target * (1 - target)) / (2 * n));
    if (Math.abs(gap) > MEAN_TOLERANCE + noise) return Math.sign(gap);
    if (n < RUNS) continue;
    const each = wins.every((w) => Math.abs(w / n - target) <= EACH_TOLERANCE);
    return each && full >= FULL_BOARD * losses ? 0 : Math.sign(gap) || 1;
  }
}

function tune(tier: Tier, k: number): DailyCode | null {
  const rules = TIERS[tier];
  const seed = k * 10 + tier;
  const shape = k % DAILY_SHAPES.length;
  const kind = (Math.floor(k / DAILY_SHAPES.length) % 3) as DailyKind;
  let count = rules.count;
  let direction = 0;
  while (count >= COUNTS.min && count <= COUNTS.max) {
    const { level } = dailyFromCode([tier, shape, kind, count, seed, 0, 0]);
    if (!starts(level)) return null;
    const off = fit(level, rules.target);
    if (off === 0) {
      const oneMove =
        TRAY_MODES.reduce(
          (sum, m) =>
            sum + runBatch(level, AGENTS['one-move']!, m, 0, 100).filter((r) => r.won).length,
          0,
        ) / 200;
      if (oneMove > rules.target + rules.oneMove) return null;
      const lines = TRAY_MODES.map((trayMode) => solve(createInitialState(level, { trayMode })));
      if (!lines.every((l) => l.solved)) return null;
      return [tier, shape, kind, count, seed, lines[0]!.moves.length, lines[1]!.moves.length];
    }
    // Walk toward the target and stop once it lies between two order sizes.
    if (direction !== 0 && off !== direction) return null;
    direction = off;
    count += off;
  }
  return null;
}

interface Job {
  tier: Tier;
  k: number;
}

if (!isMainThread) {
  parentPort!.on('message', (job: Job) => parentPort!.postMessage(tune(job.tier, job.k)));
} else {
  void main();
}

async function main(): Promise<void> {
  const force = process.argv.includes('--force');
  const pool: DailyCode[] = force ? [] : (JSON.parse(readFileSync(OUT, 'utf8')) as DailyCode[]);
  const of = (tier: Tier): DailyCode[] => pool.filter((c) => c[0] === tier);
  const tiers: Tier[] = [1, 2, 3];
  const next = new Map(
    tiers.map((t) => [t, Math.max(-1, ...of(t).map((c) => Math.floor(c[4] / 10))) + 1]),
  );
  const take = (): Job | null => {
    const open = tiers
      .filter((t) => of(t).length < TIERS[t].want)
      .sort((a, b) => of(a).length / TIERS[a].want - of(b).length / TIERS[b].want);
    const tier = open[0];
    if (!tier) return null;
    const k = next.get(tier)!;
    next.set(tier, k + 1);
    return { tier, k };
  };
  const save = (): void => {
    pool.sort((a, b) => a[0] - b[0] || a[4] - b[4]);
    writeFileSync(OUT, `[\n${pool.map((c) => `  [${c.join(', ')}]`).join(',\n')}\n]\n`);
  };
  await Promise.all(
    Array.from({ length: cpus().length }, async () => {
      const worker = new Worker(fileURLToPath(import.meta.url), { execArgv: process.execArgv });
      for (let job = take(); job; job = take()) {
        const code = await new Promise<DailyCode | null>((resolve, reject) => {
          worker.removeAllListeners();
          worker.once('message', resolve);
          worker.once('error', reject);
          worker.postMessage(job);
        });
        // Another worker may have filled the tier in the meantime.
        if (!code || of(job.tier).length >= TIERS[job.tier].want) continue;
        pool.push(code);
        save();
        console.log(tiers.map((t) => `${of(t).length}/${TIERS[t].want}`).join('  '));
      }
      await worker.terminate();
    }),
  );
  for (const t of tiers) console.log(`tier ${t}: tried ${next.get(t)}, kept ${of(t).length}`);
}
