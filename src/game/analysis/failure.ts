import { applyCommand, legalMoves, stateKey } from '../rules/engine';
import { applyAny, isToolCommand } from '../rules/apply';
import type { Command, GameState, PlacePlateCommand } from '../model/types';
import { boardMetrics } from './metrics';
import { evaluateMove, type MoveEval } from './hints';
import { solve } from './solver';

export interface FailureReport {
  /** False when solver budget prevented proving where the route closed; values are then best-known. */
  conclusive: boolean;
  /** Index (moves played) of the last position with a solver-confirmed winning route; null if none. */
  lastWinningIndex: number | null;
  /** The move played from that position, the first after which no confirmed route remained. */
  criticalMove: Command | null;
  criticalPlate: readonly number[] | null;
  /** Moves played after the critical move before the deadlock. */
  movesAfterCritical: number;
  /** Most fragmented flavour at the last winning position, with the plates it was spread over. */
  fragmented: { flavor: number; plates: number } | null;
  /** A move at that position that completes a cake where the played move did not, and still wins. */
  missedCompletion: MoveEval | null;
  /** The best verified winning alternative to the critical move. */
  alternative: MoveEval | null;
}

const EMPTY: FailureReport = {
  conclusive: false,
  lastWinningIndex: null,
  criticalMove: null,
  criticalPlate: null,
  movesAfterCritical: 0,
  fragmented: null,
  missedCompletion: null,
  alternative: null,
};

export interface WinBoundary {
  /** Index of the last position with a solver-confirmed route; null when none has one. */
  index: number | null;
  /** False when a position after it could not be proven dead within the budget. */
  conclusive: boolean;
  /** The solver's winning line from that position. */
  line: PlacePlateCommand[];
}

/**
 * Finds the last position of a lost line that can still be won. Once a route is gone it never
 * returns, so a binary search needs few solver runs. A position the solver cannot decide counts as
 * having no confirmed route, and marks the result as best known.
 */
export function lastWinnable(states: readonly GameState[], proofBudget = 4_000): WinBoundary {
  const first = states[0];
  if (!first) return { index: null, conclusive: false, line: [] };
  const start = solve(first, proofBudget);
  if (!start.solved) return { index: null, conclusive: start.complete, line: [] };
  let lo = 0; // known winnable
  let hi = states.length; // no confirmed route
  let line = start.moves;
  let conclusive = true;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const s = states[mid] as GameState;
    const r = s.status === 'lost' ? null : solve(s, proofBudget);
    if (r?.solved) {
      lo = mid;
      line = r.moves;
    } else {
      hi = mid;
      if (r && !r.complete) conclusive = false;
    }
  }
  return { index: lo, conclusive, line };
}

/**
 * Explains a lost line: where the winning route closed, and what would have kept it open.
 *
 * Tools are never required, so "winning route" means a route that uses no tools. A tool move can
 * restore such a route, so with tools in the line the boundary found is a boundary, not the only one.
 *
 * `states[i]` is the position after i moves and `moves[i]` the move played from it.
 */
export function analyzeFailure(
  states: readonly GameState[],
  moves: readonly Command[],
  proofBudget = 4_000,
): FailureReport {
  const n = moves.length;
  if (n === 0 || states.length !== n + 1) return EMPTY;
  const found = lastWinnable(states, proofBudget);
  if (found.index === null) return { ...EMPTY, conclusive: found.conclusive };
  let index = found.index;
  let line = found.line;
  const keyAfter = (s: GameState, cmd: Command): string => stateKey(applyAny(s, cmd).nextState);
  // If the solver's line starts with the move that was played, the route was still open after it.
  while (
    index + 1 < n &&
    line[0] &&
    keyAfter(states[index] as GameState, line[0]) === stateKey(states[index + 1] as GameState)
  ) {
    index++;
    line = line.slice(1);
  }
  const at = states[index] as GameState;
  const played = moves[index] as Command;
  const playedKey = keyAfter(at, played);
  const playedCakes = isToolCommand(played) ? 0 : applyCommand(at, played).analysis.cakesCompleted;
  const winning = line[0];
  const alternative: MoveEval | null = winning
    ? { ...evaluateMove(at, winning), verdict: 'win', lineLength: line.length }
    : null;
  let missedCompletion: MoveEval | null = null;
  if (playedCakes === 0) {
    if (alternative && alternative.cakes > 0) missedCompletion = alternative;
    else {
      for (const cmd of legalMoves(at)) {
        const r = applyCommand(at, cmd);
        if (r.analysis.cakesCompleted === 0 || stateKey(r.nextState) === playedKey) continue;
        const e = evaluateMove(at, cmd);
        if (e.verdict !== 'win') continue;
        missedCompletion = e;
        break;
      }
    }
  }
  const m = boardMetrics(at);
  const fragmented =
    m.mostFragmentedFlavor === null
      ? null
      : {
          flavor: m.mostFragmentedFlavor,
          plates: m.platesPerFlavor[m.mostFragmentedFlavor] ?? 0,
        };
  return {
    conclusive: found.conclusive,
    lastWinningIndex: index,
    criticalMove: played,
    criticalPlate: isToolCommand(played) ? null : (at.tray[played.slot]?.slices ?? null),
    movesAfterCritical: n - (index + 1),
    fragmented,
    missedCompletion,
    alternative,
  };
}
