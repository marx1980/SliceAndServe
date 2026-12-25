import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from '../../app/session';
import { dayName, nextArea, puzzleName } from '../../app/home';
import { dailyPuzzle, MODES } from '../../app/puzzles';
import {
  allHats,
  bakeryLook,
  cakeSlices,
  dailyRecipes,
  ENDLESS_HATS,
  modeHats,
  openPieces,
} from '../../app/rewards';
import { dailyShareText } from '../../app/share';
import { BAKERY_AREAS } from '../../content/bakery';
import { bakeryPiece, bakeryScene } from '../../content/bakeryArt';
import { DECORATIONS } from '../../content/decor';
import { LEVELS } from '../../content/levels';
import { levelName, numberedName } from '../../content/levels/names';
import { recipeArt } from '../../content/recipeArt';
import { DAILY_RECIPES, RECIPES } from '../../content/recipes';
import { LESSONS } from '../../content/tutorials';
import { solve } from '../../game/analysis/solver';
import { boardBeforeEvents } from '../../game/rendering/replay';
import { isToolCommand } from '../../game/rules/apply';
import { applyCommand, legalMoves } from '../../game/rules/engine';
import { createInitialState } from '../../game/generation/expand';
import { createRng } from '../../game/rules/rng';
import { defaultProgress, type Progress } from '../../save/storage';
import { plateSvg } from '../../ui/plateSvg';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
  return () => vi.unstubAllGlobals();
});

function win(session: GameSession): void {
  for (const m of solve(session.state).moves) session.place(m);
  expect(session.state.status).toBe('won');
}

describe('continue', () => {
  it('leads to the first level, then to the next one not won', () => {
    const s = new GameSession();
    expect(s.continueTarget).toEqual({ kind: 'level', id: 'L01' });
    s.startLevel('L01');
    win(s);
    expect(s.continueTarget).toEqual({ kind: 'level', id: 'L02' });
    // A level won before does not hold the way back.
    s.startLevel('L01');
    expect(s.continueTarget).toEqual({ kind: 'level', id: 'L02' });
  });

  it('leads to the game on the board while it is under way, also after a reload', () => {
    const s = new GameSession();
    s.startLevel('L03');
    s.place(legalMoves(s.state)[0]!);
    expect(s.continueTarget).toEqual({ kind: 'resume' });
    const reopened = new GameSession();
    expect(reopened.continueTarget).toEqual({ kind: 'resume' });
    expect(puzzleName(reopened)).toBe('3. Sweet Couple');
  });

  it('does not count a lesson as a game under way', () => {
    const s = new GameSession();
    s.startTutorial(LESSONS[1]!.id);
    const step = s.tutorialStep;
    if (step?.kind !== 'play' || isToolCommand(step.cmd)) throw new Error('not a placement');
    s.place(step.cmd);
    expect(s.state).toMatchObject({ status: 'playing', moveNumber: 1 });
    expect(s.inProgress).toBe(false);
  });
});

describe('what a win earns', () => {
  it('gives the recipe once, and names no best before there was one', () => {
    const s = new GameSession();
    s.startLevel('L01');
    win(s);
    expect(s.reward?.recipe).toBe(RECIPES[0]);
    expect(s.reward?.better).toEqual({ moves: false, score: false, streak: false });
    expect(nextArea(s)?.have).toBe(1);
    s.restart();
    win(s);
    expect(s.reward?.recipe).toBeNull();
    expect(s.reward?.better).toEqual({ moves: false, score: false, streak: false });
  });

  it('counts the cakes of every won puzzle, also of the daily one', () => {
    const s = new GameSession();
    s.startLevel('L01');
    win(s);
    const first = s.progress.cakesServed;
    expect(first).toBe(s.state.completedCakes.reduce((a, b) => a + b, 0));
    s.startPuzzle(dailyPuzzle('2026-11-08')!, 'daily');
    win(s);
    expect(s.progress.cakesServed).toBeGreaterThan(first);
    expect(s.reward?.recipe).toBeNull();
  });
});

const RESULT = { completed: true, bestMoves: 9, bestScore: 100, bestStreak: 1, lowPeak: 5 };

/** Progress with some mode puzzles won. */
function withResults(ids: string[], bestStage = 0): Progress {
  const p = defaultProgress();
  const results = Object.fromEntries(ids.map((id) => [id, RESULT]));
  return { ...p, modes: { ...p.modes, results, endless: { ...p.modes.endless, bestStage } } };
}

describe('hats and the bakery', () => {
  it('counts a hat for each daily, challenge, rescue board and early Endless stage', () => {
    const own = 'X123';
    const p = withResults(['D-2026-12-24', 'D-2026-12-25', 'C01', 'R01', own], 3);
    expect(modeHats(p)).toBe(2 + 1 + 1 + 3);
    expect(allHats(p)).toBe(7);
    expect(modeHats(withResults([], 99))).toBe(ENDLESS_HATS);
  });

  it('opens decorations with hats from the modes alone, and keeps the chosen style', () => {
    const closed = bakeryLook(defaultProgress());
    for (const { id } of [...BAKERY_AREAS, ...DECORATIONS]) expect(closed(id)).toBeNull();
    const [first] = DECORATIONS;
    const p = withResults([], first!.hats);
    expect(openPieces(p)).toEqual([first!.id]);
    expect(bakeryLook(p)(first!.id)).toBe('a');
    expect(bakeryLook({ ...p, bakeryStyles: { [first!.id]: 'b' } })(first!.id)).toBe('b');
  });

  it('can open every decoration without the unlimited daily hats', () => {
    const most = LEVELS.length * 3 + MODES.recipes.length + MODES.rescue.length + ENDLESS_HATS;
    const steps = DECORATIONS.map((d) => d.hats);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    // One win gives at most three hats, so it never opens two at once.
    steps.slice(1).forEach((hats, i) => expect(hats - steps[i]!).toBeGreaterThan(3));
    expect(most).toBeGreaterThan(steps.at(-1)!);
  });

  it('reports what a win opened, once', () => {
    const s = new GameSession();
    s.startLevel('L01');
    win(s);
    expect(s.reward?.opened).toEqual([]);
    s.startLevel('L02');
    win(s);
    expect(s.reward?.opened).toContain('counter');
    s.restart();
    win(s);
    expect(s.reward?.opened).toEqual([]);
    expect(s.reward?.hats).toBe(0);
  });

  it('draws each piece in two styles, and shows it in the scene', () => {
    const empty = bakeryScene(() => null);
    for (const { id } of [...BAKERY_AREAS, ...DECORATIONS]) {
      expect(bakeryPiece(id, 'a'), id).toMatch(/^<svg/);
      expect(bakeryPiece(id, 'a'), id).not.toBe(bakeryPiece(id, 'b'));
      expect(
        bakeryScene((other) => (other === id ? 'a' : null)),
        id,
      ).not.toBe(empty);
    }
  });
});

describe('the daily cake', () => {
  const days = (count: number, month = '03'): string[] =>
    Array.from({ length: count }, (_, i) => `D-2026-${month}-${String(i + 1).padStart(2, '0')}`);

  it('grows with any six days and starts again after the day it is finished', () => {
    vi.stubGlobal('location', { search: '?today=2026-03-06' });
    expect([0, 1, 5].map((n) => cakeSlices(withResults(days(n))))).toEqual([0, 1, 5]);
    expect(cakeSlices(withResults(days(6)))).toBe(6);
    vi.stubGlobal('location', { search: '?today=2026-03-20' });
    expect(cakeSlices(withResults(days(6)))).toBe(0);
    expect(cakeSlices(withResults(days(6)), true)).toBe(6);
    expect(cakeSlices(withResults(days(8)))).toBe(2);
  });

  it('gives the recipe of the month it began in, then the next months', () => {
    const names = (p: Progress): string[] => dailyRecipes(p).map((r) => r.name.en);
    expect(names(withResults(days(5, '12')))).toEqual([]);
    expect(names(withResults(days(12, '12')))).toEqual(['Gingerbread', 'Kings’ cake']);
    const all = dailyRecipes(withResults([...days(28, '01'), ...days(28, '02'), ...days(28)]));
    expect(new Set(all).size).toBe(DAILY_RECIPES.length);
    expect(all).toHaveLength(DAILY_RECIPES.length);
  });

  it('gets a slice from the first win of a day only, and the result says so', () => {
    const s = new GameSession();
    s.startPuzzle(dailyPuzzle('2026-11-08')!, 'daily');
    win(s);
    expect(s.reward).toMatchObject({ newSlice: true, hats: 1 });
    s.restart();
    win(s);
    expect(s.reward).toMatchObject({ newSlice: false, hats: 0 });
  });

  it('is shared as one mark per move, without the moves themselves', () => {
    const s = new GameSession();
    s.startPuzzle(dailyPuzzle('2026-11-08')!, 'daily');
    win(s);
    const cakes = s.state.completedCakes.reduce((a, b) => a + b, 0);
    const marks = s.moveMarks();
    expect(marks).toHaveLength(s.state.moveNumber);
    expect(marks.filter(Boolean).length).toBeGreaterThan(0);
    expect(marks.filter(Boolean).length).toBeLessThanOrEqual(cakes);
    expect(marks.at(-1)).toBe(true);
    const lines = dailyShareText(s, 'https://example.com/').split('\n');
    expect(lines[0]).toBe('Slice & Serve · 8 November');
    expect(lines[1]).toBe(`Moves ${s.state.moveNumber} · Streak ${s.bestStreak()}`);
    expect([...lines.slice(2, -1).join('')]).toHaveLength(marks.length);
    expect(lines.at(-1)).toBe('https://example.com/');
  });
});

describe('names and pictures', () => {
  it('has a Croatian name for every level and a picture for every recipe', () => {
    for (const level of LEVELS) {
      const hr = levelName(level, 'hr');
      if (level.title !== 'Festival') expect(hr, level.id).not.toBe(level.title);
      expect(numberedName(level, 'hr')).toMatch(/^\d+\. \S/);
    }
    expect(new Set(LEVELS.map((l) => levelName(l, 'hr'))).size).toBe(LEVELS.length);
    const recipes = [...RECIPES, ...DAILY_RECIPES];
    const art = recipes.map((r) => recipeArt(r.id));
    expect(new Set(art).size).toBe(recipes.length);
    for (const lang of ['en', 'hr'] as const)
      expect(new Set(recipes.map((r) => r.name[lang])).size).toBe(recipes.length);
    for (const svg of art) expect(svg).toMatch(/^<svg/);
  });

  it('writes a date in both languages, and leaves other text alone', () => {
    expect(dayName('2026-12-25', 'en')).toBe('25 December');
    expect(dayName('2026-12-25', 'hr')).toBe('25. prosinca');
    expect(dayName('pie', 'en')).toBe('pie');
  });

  it('draws six places on a plate', () => {
    expect(plateSvg([null, null, null, null, null, null]).match(/<path/g)).toHaveLength(6);
  });
});

describe('the board right after a move', () => {
  it('is the old board with the placed plate, whatever resolved afterwards', () => {
    const rng = createRng('replay');
    let resolved = 0;
    for (const level of LEVELS) {
      let state = createInitialState(level, { trayMode: 'slot' });
      while (state.status === 'playing') {
        const moves = legalMoves(state);
        const move = moves[rng.int(0, moves.length - 1)]!;
        const result = applyCommand(state, move);
        const expected = state.board.map((p) => (p ? [...p.slices].sort((a, b) => a - b) : null));
        const placed = state.tray[move.slot]!.slices;
        expected[move.row * state.columns + move.column] = [...placed].sort((a, b) => a - b);
        const before = boardBeforeEvents(result).map((p) => p && [...p].sort((a, b) => a - b));
        expect(before).toEqual(expected);
        if (result.events.some((e) => e.type === 'transfer')) resolved++;
        state = result.nextState;
      }
    }
    expect(resolved).toBeGreaterThan(50);
  });
});
