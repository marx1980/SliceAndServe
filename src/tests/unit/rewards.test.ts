import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSession } from '../../app/session';
import { dayName, nextArea, puzzleName } from '../../app/home';
import { MODES } from '../../app/puzzles';
import { LEVELS } from '../../content/levels';
import { levelName, numberedName } from '../../content/levels/names';
import { recipeArt } from '../../content/recipeArt';
import { RECIPES } from '../../content/recipes';
import { LESSONS } from '../../content/tutorials';
import { solve } from '../../game/analysis/solver';
import { boardBeforeEvents } from '../../game/rendering/replay';
import { isToolCommand } from '../../game/rules/apply';
import { applyCommand, legalMoves } from '../../game/rules/engine';
import { createInitialState } from '../../game/generation/expand';
import { dailyLevel } from '../../game/modes/daily';
import { createRng } from '../../game/rules/rng';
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
    expect(s.reward?.recipe?.levelId).toBe('L01');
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
    s.startPuzzle(dailyLevel(MODES.daily, '2026-11-08')!, 'daily');
    win(s);
    expect(s.progress.cakesServed).toBeGreaterThan(first);
    expect(s.reward?.recipe).toBeNull();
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
    const art = RECIPES.map((r) => recipeArt(r.id));
    expect(new Set(art).size).toBe(RECIPES.length);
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
