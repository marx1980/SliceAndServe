import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from '../../app/session';
import { solve } from '../../game/analysis/solver';
import { legalMoves } from '../../game/rules/engine';
import { MODES } from '../../app/puzzles';
import { dailyLevel } from '../../game/modes/daily';
import { passLevel, zenLevel } from '../../game/modes/generate';
import { loadProgress, migrateProgress } from '../../save/storage';

/** Closing and reopening the game is a new session over the same storage. */
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  return () => vi.unstubAllGlobals();
});

function playOne(session: GameSession): void {
  session.place(legalMoves(session.state)[0]!);
}

function win(session: GameSession): void {
  for (const m of solve(session.state).moves) session.place(m);
  expect(session.state.status).toBe('won');
}

describe('reopening an Endless run', () => {
  it('keeps the stage, the banked score and the moves on the board', () => {
    const a = new GameSession();
    a.startEndless('pie');
    win(a);
    const banked = a.state.score;
    a.nextEndless();
    playOne(a);
    const b = new GameSession();
    expect(b.mode).toBe('endless');
    expect(b.endless).toEqual({ seed: 'pie', stage: 2, banked });
    expect(b.level.id).toBe('E-pie-2');
    expect(b.state.moveNumber).toBe(1);
  });

  it('opens the next stage when the game closed on a cleared one', () => {
    const a = new GameSession();
    a.startEndless('pie');
    win(a);
    const b = new GameSession();
    expect(b.endless).toEqual({ seed: 'pie', stage: 2, banked: a.state.score });
    expect(b.state.moveNumber).toBe(0);
  });

  it('returns to the cleared stage after an undo, without counting its score', () => {
    const a = new GameSession();
    a.startEndless('pie');
    win(a);
    a.undo();
    expect(new GameSession().endless).toEqual({ seed: 'pie', stage: 1, banked: 0 });
  });

  it('can be resumed after playing something else, until a new run starts', () => {
    const a = new GameSession();
    a.startEndless('pie');
    win(a);
    const { score } = a.state;
    a.startLevel('L02');
    expect(new GameSession().level.id).toBe('L02');
    a.resumeEndless();
    expect(a.endless).toEqual({ seed: 'pie', stage: 2, banked: score });
    a.startEndless('new');
    expect(loadProgress().modes.endless.run).toEqual({ seed: 'new', stage: 1, banked: 0 });
  });
});

describe('reopening other mode puzzles', () => {
  const zen = zenLevel({ goal: 'distinct', amount: 4, flavors: 4, seed: 'a-b' });
  const puzzles = [
    ['daily', dailyLevel(MODES.daily, '2026-12-24')!],
    ['recipe', MODES.recipes[2]!],
    ['rescue', MODES.rescue[1]!],
    ['zen', zen],
    ['pass', passLevel('x-t', 'separate')],
  ] as const;
  it.each(puzzles)('%s comes back with its moves', (mode, level) => {
    const a = new GameSession();
    a.startPuzzle(level, mode);
    playOne(a);
    const b = new GameSession();
    expect(b.mode).toBe(mode);
    expect(b.level).toEqual(level);
    expect(b.state.moveNumber).toBe(1);
  });

  it('falls back to the campaign when the puzzle no longer exists', () => {
    const a = new GameSession();
    a.startLevel('L03');
    a.startPuzzle({ ...MODES.recipes[0]!, id: 'gone' }, 'recipe');
    const b = new GameSession();
    expect(b.mode).toBe('campaign');
    expect(b.level.id).toBe('L03');
  });
});

describe('saved run and active puzzle', () => {
  const load = (modes: object) => migrateProgress({ schemaVersion: 3, levels: {}, modes })!.modes;

  it('are empty in saves made before they existed', () => {
    const m = load({ endless: { bestStage: 3, bestScore: 900, lastSeed: 'pie' } });
    expect(m.endless).toEqual({ bestStage: 3, bestScore: 900, lastSeed: 'pie', run: null });
    expect(m.active).toBeNull();
  });

  it('are dropped when damaged', () => {
    for (const run of [
      1,
      {},
      { seed: '', stage: 1, banked: 0 },
      { seed: 'a', stage: 0, banked: 0 },
    ])
      expect(load({ endless: { run } }).endless.run).toBeNull();
    expect(load({ endless: { run: { seed: 'a', stage: 1.5, banked: 0 } } }).endless.run).toBeNull();
    expect(load({ active: { mode: 'campaign', levelId: 'L01' } }).active).toBeNull();
    expect(load({ active: { mode: 'daily' } }).active).toBeNull();
  });
});
