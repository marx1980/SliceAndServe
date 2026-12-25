import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../src/content/levels';
import { AGENTS } from '../src/game/simulation/agents/agents';
import { runBatch, type GameRecord } from '../src/game/simulation/play';
import { MAX_GOAL_RATE, MIN_GOAL_RATE } from '../src/game/simulation/balance';
import { goalMet } from '../src/game/progression/mastery';
import { levelHash } from '../src/game/analysis/receipt';
import type { Command, LevelDefinition, MasteryGoal, TrayMode } from '../src/game/model/types';

// Usage: tsx scripts/mastery.ts
// Picks a third-hat goal per level (rotating streak / score / tidy) that some but not most ordinary
// wins reach in both tray models, and stores a replayable witness line for each.
const OUT = 'src/content/mastery.json';
const WITNESS_AGENTS = ['human-error', 'combo', 'order'];
const RUNS = 400;
/** Share of ordinary wins that should reach the goal. Goals outside the limits are rejected. */
const AIM = 0.3;
const HIGHEST = MAX_GOAL_RATE - 0.05;
const LOWEST = MIN_GOAL_RATE + 0.02;
const MODES: readonly TrayMode[] = ['slot', 'batch'];
/** Levels whose name promises a streak. */
const STREAK_LEVELS: ReadonlySet<string> = new Set(['L20']);
const KINDS = ['streak', 'score', 'tidy'] as const;

interface Pool {
  /** Wins of the ordinary agent, which decide how hard a goal is. */
  ordinary: GameRecord[];
  /** Wins of all witness agents, shortest first. */
  all: GameRecord[];
}

function pool(level: LevelDefinition, mode: TrayMode): Pool {
  const wins = WITNESS_AGENTS.map((a) =>
    runBatch(level, AGENTS[a]!, mode, 0, RUNS).filter((r) => r.won),
  );
  return {
    ordinary: wins[0]!,
    all: wins.flat().sort((a, b) => a.commands.length - b.commands.length),
  };
}

const reaches = (goal: MasteryGoal, r: GameRecord): boolean =>
  goalMet(goal, { ...r, score: r.finalScore });

function options(kind: MasteryGoal['kind']): MasteryGoal[] {
  switch (kind) {
    case 'streak':
      return [2, 3, 4, 5, 6].map((length) => ({ kind, length }));
    case 'score':
      return Array.from({ length: 60 }, (_, i) => ({ kind, points: (i + 1) * 100 }));
    case 'tidy':
      return [2, 3, 4, 5, 6, 7, 8, 9, 10].map((minEmpty) => ({ kind, minEmpty }));
  }
}

/** The goal of this kind whose reach is closest to the aim, or null when all are out of limits. */
function bestOf(kind: MasteryGoal['kind'], pools: Pool[]): MasteryGoal | null {
  let best: MasteryGoal | null = null;
  let bestOff = Infinity;
  for (const goal of options(kind)) {
    const rates = pools.map(
      (p) => p.ordinary.filter((r) => reaches(goal, r)).length / Math.max(1, p.ordinary.length),
    );
    if (rates.some((r) => r > HIGHEST || r < LOWEST)) continue;
    const off = Math.max(...rates.map((r) => Math.abs(r - AIM)));
    if (off < bestOff) {
      best = goal;
      bestOff = off;
    }
  }
  return best;
}

function pickGoal(level: LevelDefinition, index: number, pools: Pool[]): MasteryGoal | null {
  const turn = STREAK_LEVELS.has(level.id) ? 'streak' : KINDS[index % KINDS.length]!;
  for (const kind of [turn, ...KINDS]) {
    const goal = bestOf(kind, pools);
    if (goal) return goal;
  }
  return null;
}

if (!isMainThread) {
  const { id, index } = workerData as { id: string; index: number };
  const level = LEVELS.find((l) => l.id === id)!;
  const pools = MODES.map((mode) => pool(level, mode));
  const goal = pickGoal(level, index, pools);
  const witness: Record<string, Command[]> = {};
  const best: Record<string, Command[]> = {};
  MODES.forEach((mode, i) => {
    const wins = pools[i]!.all;
    const w = goal && wins.find((r) => reaches(goal, r));
    if (w) witness[mode] = w.commands;
    if (wins[0]) best[mode] = wins[0].commands;
  });
  parentPort!.postMessage({ id, goal, witness, best, hash: levelHash(level) });
} else {
  void main();
}

async function main(): Promise<void> {
  const queue = LEVELS.map((l, index) => ({ id: l.id, index }));
  const out: Record<string, unknown> = {};
  await Promise.all(
    Array.from({ length: cpus().length }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const r = await new Promise<{
          id: string;
          goal: MasteryGoal | null;
          witness: Record<string, Command[]>;
          best: Record<string, Command[]>;
          hash: number;
        }>((resolve, reject) => {
          const w = new Worker(fileURLToPath(import.meta.url), {
            workerData: job,
            execArgv: process.execArgv,
          });
          w.once('message', resolve);
          w.once('error', reject);
        });
        const ok = r.goal && r.witness['slot'] && r.witness['batch'];
        console.log(`${ok ? 'OK  ' : 'FAIL'} ${r.id} ${JSON.stringify(r.goal)}`);
        if (ok) out[r.id] = { goal: r.goal, levelHash: r.hash, witness: r.witness, best: r.best };
      }
    }),
  );
  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(OUT, JSON.stringify(sorted) + '\n');
  console.log(`Wrote ${Object.keys(sorted).length} goals to ${OUT}`);
}
