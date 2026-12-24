import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../content/levels';
import { AGENTS } from '../../game/simulation/agents/agents';
import { playGame, runBatch, summarize, type Summary } from '../../game/simulation/play';
import { checkBalance } from '../../game/simulation/balance';
import { createInitialState } from '../../game/generation/expand';
import { shortestLine } from '../../game/analysis/solver';
import { applyCommand } from '../../game/rules/engine';

describe('simulation', () => {
  const level = LEVELS[0]!;

  it('is deterministic for a given agent and seed', () => {
    for (const id of Object.keys(AGENTS)) {
      const a = playGame(level, AGENTS[id]!, 7, 'slot');
      const b = playGame(level, AGENTS[id]!, 7, 'slot');
      expect(b).toEqual({ ...a, resolveMs: b.resolveMs });
    }
  });

  it('every agent finishes a game and reports sane metrics', () => {
    for (const id of Object.keys(AGENTS)) {
      const rec = playGame(level, AGENTS[id]!, 1, 'batch');
      expect(rec.moves).toBeGreaterThan(0);
      expect(rec.peakOccupancy).toBeLessThanOrEqual(1);
      expect(rec.won || rec.failureTurn !== null).toBe(true);
    }
  });

  it('summaries include the win-rate interval and balance check reports machine-readable failures', () => {
    const recs = runBatch(level, AGENTS['random']!, 'slot', 0, 20);
    const s = summarize(level.id, 'random', 'slot', recs, 0);
    expect(s.winRateLow).toBeLessThanOrEqual(s.winRate);
    expect(s.winRateHigh).toBeGreaterThanOrEqual(s.winRate);
    const failures = checkBalance(
      [{ ...s, winRate: 0.1, winRateLow: 0.05, winRateHigh: 0.15 }],
      [level.id],
    );
    expect(failures[0]).toMatchObject({ level: 'L01', agent: 'random', metric: 'winRate' });
  });

  it('reports losses by plate supply, free hats, shallow play and a flat campaign', () => {
    const ids = LEVELS.map((l) => l.id);
    const base = summarize('L11', 'human-error', 'slot', [], 0);
    const row = (over: Partial<Summary>): Summary => ({
      ...base,
      runs: 300,
      winRate: 0.8,
      winRateLow: 0.75,
      winRateHigh: 0.84,
      fullBoardLossRate: 1,
      goalRate: 0.3,
      ...over,
    });
    const last = { level: 'L30', winRate: 0.7, winRateLow: 0.65, winRateHigh: 0.75 };
    const good = [
      row({}),
      row(last),
      row({ agent: 'one-move', winRate: 0.8 }),
      row({ agent: 'two-move', winRate: 1 }),
    ];
    const metrics = (s: Summary[]): string[] => checkBalance(s, ids).map((f) => f.metric);
    expect(metrics(good)).toEqual([]);
    expect(metrics([row({ fullBoardLossRate: 0.1 })])).toEqual(['fullBoardLossRate']);
    expect(metrics([row({ goalRate: 1 })])).toEqual(['goalRate']);
    expect(metrics([good[2]!, row({ agent: 'two-move', winRate: 0.85 })])).toEqual(['winRateGain']);
    expect(metrics([row({}), row({ ...last, winRate: 0.8 })])).toEqual(['winRateHigh']);
  });

  it('the solver agent wins every level in both tray modes', { timeout: 180_000 }, () => {
    for (const l of LEVELS)
      for (const mode of ['slot', 'batch'] as const)
        expect(playGame(l, AGENTS['solver']!, 0, mode).won).toBe(true);
  });

  it('shortestLine returns a replayable winning line', () => {
    // A fixed board that the search proves quickly, so a retuned level 1 cannot slow the test.
    const board = { ...level, generation: { ...level.generation, seed: 'L01-a' } };
    const s = createInitialState(board, { trayMode: 'slot' });
    const r = shortestLine(s);
    expect(r.proven).toBe(true);
    let t = s;
    for (const m of r.moves) t = applyCommand(t, m).nextState;
    expect(t.status).toBe('won');
  });
});
