import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../content/levels';
import { createInitialState, stateFromPlates } from '../../game/generation/expand';
import { applyCommand, legalMoves } from '../../game/rules/engine';
import { createRng } from '../../game/rules/rng';
import { boardMetrics } from '../../game/analysis/metrics';
import {
  compareMoves,
  completeHints,
  evaluateMoves,
  explainMove,
  quickHints,
  teachMove,
  type HintData,
} from '../../game/analysis/hints';
import { applyAny } from '../../game/rules/apply';
import { analyzeFailure } from '../../game/analysis/failure';
import { findSolution, movesLowerBound, solve } from '../../game/analysis/solver';
import type { GameState, PlacePlateCommand } from '../../game/model/types';

/** Plays seeded random moves until the game ends; returns the line. */
function randomLine(
  state: GameState,
  seed: string,
): { states: GameState[]; moves: PlacePlateCommand[] } {
  const rng = createRng(seed);
  const states = [state];
  const moves: PlacePlateCommand[] = [];
  while (states.at(-1)!.status === 'playing') {
    const options = legalMoves(states.at(-1)!);
    const cmd = options[rng.int(0, options.length - 1)]!;
    moves.push(cmd);
    states.push(applyCommand(states.at(-1)!, cmd).nextState);
  }
  return { states, moves };
}

describe('board metrics', () => {
  it('counts fragmentation as plates beyond the minimum per flavour', () => {
    const s = stateFromPlates({
      rows: 2,
      columns: 2,
      cells: [
        { row: 0, column: 0, slices: [0, 0] },
        { row: 1, column: 1, slices: [0, 1] },
      ],
    });
    const m = boardMetrics(s);
    expect(m.emptyCells).toBe(2);
    expect(m.occupancy).toBe(0.5);
    expect(m.platesPerFlavor.slice(0, 2)).toEqual([2, 1]);
    expect(m.fragmentation).toBe(1);
    expect(m.mostFragmentedFlavor).toBe(0);
  });
});

describe('hints', () => {
  const state = createInitialState(LEVELS[0]!);
  const quick = quickHints(state);
  const hints = completeHints(state, quick);
  const evals = evaluateMoves(state);

  it('ranks solver-confirmed winning moves first', () => {
    const rank = { win: 0, unknown: 1, 'no-win': 2 } as const;
    const ranks = evals.map((e) => rank[e.verdict]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(hints.certainty).toBe('confirmed');
    expect(hints.best?.verdict).toBe('win');
  });

  it('offers at most three distinct cells and a line that really wins', () => {
    expect(hints.cells.length).toBeGreaterThan(0);
    expect(hints.cells.length).toBeLessThanOrEqual(3);
    expect(new Set(hints.cells).size).toBe(hints.cells.length);
    expect(hints.line[0]).toEqual(hints.best?.cmd);
    let s = state;
    for (const m of hints.line) s = applyCommand(s, m).nextState;
    expect(s.status).toBe('won');
  });

  it('keeps the first recommendation when every move has been checked', () => {
    expect(quick.counted).toBe(false);
    expect(quick.winningMoves).toBe(1);
    expect(hints.counted).toBe(true);
    expect(hints.best).toEqual(quick.best);
    expect(hints.line).toEqual(quick.line);
    expect(hints.cells).toEqual(quick.cells);
    expect(hints.winningMoves).toBe(evals.filter((e) => e.verdict === 'win').length);
    const count = (h: HintData) =>
      explainMove(state, h.best!, h).find((r) => r.key === 'winningMoves')?.value;
    expect(count(quick)).toBe(`≥ 1/${evals.length}`);
    expect(count(hints)).toBe(`${hints.winningMoves}/${evals.length}`);
  });

  it('explains a move with rows built from real engine numbers', () => {
    const best = hints.best!;
    const rows = explainMove(state, best, hints);
    const real = applyCommand(state, best.cmd);
    expect(rows.find((r) => r.key === 'cakes')?.value).toBe(String(real.analysis.cakesCompleted));
    expect(rows.find((r) => r.key === 'emptyCells')?.value).toContain(
      `→ ${real.analysis.emptyCellsAfter}`,
    );
  });

  it('every evaluated verdict agrees with an independent solver run', () => {
    for (const e of evals.slice(0, 6)) {
      const next = applyCommand(state, e.cmd).nextState;
      const s = next.status === 'won' ? { solved: true } : findSolution(next, 200_000);
      if (e.verdict === 'win') expect(s.solved).toBe(true);
    }
  });
});

describe('quick solver', () => {
  it('finds a winning line for every level start within a small search', () => {
    for (const level of LEVELS) {
      for (const trayMode of ['slot', 'batch'] as const) {
        const start = createInitialState(level, { trayMode });
        const r = solve(start, 0);
        expect(r.solved, `${level.id} ${trayMode}`).toBe(true);
        // The first hint waits for this search. A node takes well under a millisecond.
        expect(r.nodes, `${level.id} ${trayMode}`).toBeLessThan(600);
        let s = start;
        for (const m of r.moves) s = applyCommand(s, m).nextState;
        expect(s.status, `${level.id} ${trayMode}`).toBe('won');
      }
    }
  }, 60_000);

  it('agrees with the exhaustive search wherever both reach a verdict', () => {
    let dead = 0;
    for (let i = 0; i < 12; i++) {
      const { states } = randomLine(createInitialState(LEVELS[3]!), `quick-${i}`);
      for (const s of states.slice(-6, -1)) {
        const quick = solve(s);
        const full = findSolution(s, 20_000);
        if (!full.complete || !quick.complete) continue;
        expect(quick.solved).toBe(full.solved);
        if (!full.solved) dead++;
      }
    }
    expect(dead).toBeGreaterThan(0);
  }, 60_000);

  it('labels a position without a route as dead', () => {
    const s = stateFromPlates({
      rows: 1,
      columns: 2,
      cells: [{ row: 0, column: 0, slices: [0, 0] }],
      tray: [[1, 1]],
      orders: [{ kind: 'complete-any', count: 1 }],
    });
    expect(quickHints(s).certainty).toBe('dead');
  });
});

describe('teach me comparison', () => {
  const state = createInitialState(LEVELS[3]!);
  const evals = evaluateMoves(state);
  it('matches when the recommendation is played and differs for a losing move', () => {
    const best = compareMoves(state, evals[0]!.cmd, evals);
    expect(best.matchesBest).toBe(true);
    const bad = evals.find((e) => e.verdict === 'no-win');
    if (bad) {
      const c = compareMoves(state, bad.cmd, evals);
      expect(c.matchesBest).toBe(false);
      expect(c.chosen?.verdict).toBe('no-win');
    }
    expect(best.rows.find((r) => r.key === 'route')?.best).toBe(String(evals[0]!.lineLength));
  });
});

describe('teach me for a played move', () => {
  const state = createInitialState(LEVELS[3]!);
  it('matches the recommended move and never calls a shorter win worse', () => {
    const { best } = quickHints(state);
    expect(teachMove(state, best!.cmd).matchesBest).toBe(true);
    for (const cmd of legalMoves(state).slice(0, 12)) {
      const c = teachMove(state, cmd);
      if (c.chosen?.verdict === 'win' && c.best?.verdict === 'win')
        expect(c.best.lineLength!).toBeLessThanOrEqual(c.chosen.lineLength!);
    }
  });
});

describe('failure analysis with tools in the line', () => {
  it('accepts tool commands and reports a boundary that holds on both sides', () => {
    const level = LEVELS[3]!;
    const initial: GameState = { ...createInitialState(level), allowedTools: ['bin'], grants: 1 };
    const grant = { tool: 'grant', choose: 'bin' } as const;
    const afterGrant = applyAny(initial, grant).nextState;
    let checked = false;
    for (let i = 0; i < 40 && !checked; i++) {
      const l = randomLine(afterGrant, `tool-fail-${i}`);
      if (l.states.at(-1)!.status !== 'lost') continue;
      const states = [initial, ...l.states];
      const moves = [grant, ...l.moves];
      const r = analyzeFailure(states, moves);
      if (r.lastWinningIndex === null) continue;
      checked = true;
      expect(r.criticalMove).toEqual(moves[r.lastWinningIndex]);
      expect(findSolution(states[r.lastWinningIndex]!, 400_000).solved).toBe(true);
      if (r.lastWinningIndex === 0) expect(r.criticalPlate).toBeNull();
    }
    expect(checked).toBe(true);
  }, 120_000);
});

describe('failure analysis', () => {
  it('finds the critical move, and the position before it still has a winning route', () => {
    const level = LEVELS[3]!; // random play loses often here
    let report;
    let line;
    for (let i = 0; i < 40 && !report; i++) {
      const l = randomLine(createInitialState(level), `fail-${i}`);
      if (l.states.at(-1)!.status !== 'lost') continue;
      const r = analyzeFailure(l.states, l.moves);
      if (r.lastWinningIndex !== null) {
        report = r;
        line = l;
      }
    }
    expect(report).toBeDefined();
    expect(line).toBeDefined();
    const { states, moves } = line!;
    const r = report!;
    const idx = r.lastWinningIndex!;
    expect(findSolution(states[idx]!, 400_000).solved).toBe(true);
    expect(r.criticalMove).toEqual(moves[idx]);
    expect(r.movesAfterCritical).toBe(moves.length - (idx + 1));
    if (r.conclusive) {
      const after = findSolution(states[idx + 1]!, 400_000);
      expect(after.solved).toBe(false);
    }
    if (r.alternative) {
      expect(r.alternative.verdict).toBe('win');
      const next = applyCommand(states[idx]!, r.alternative.cmd).nextState;
      expect(next.status === 'won' || findSolution(next, 400_000).solved).toBe(true);
    }
  }, 120_000);

  it('returns an empty report for an empty line', () => {
    const s = createInitialState(LEVELS[0]!);
    expect(analyzeFailure([s], []).lastWinningIndex).toBeNull();
  });
});

describe('movesLowerBound', () => {
  it('never exceeds the length of a real winning line', () => {
    for (const level of LEVELS.slice(0, 6)) {
      const state = createInitialState(level);
      const sol = findSolution(state, 100_000);
      if (!sol.solved) continue;
      let s = state;
      for (const [i, cmd] of sol.moves.entries()) {
        expect(movesLowerBound(s), `${level.id} step ${i}`).toBeLessThanOrEqual(
          sol.moves.length - i,
        );
        s = applyCommand(s, cmd).nextState;
      }
      expect(s.status).toBe('won');
    }
  }, 120_000);
});
