import { applyCommand, legalMoves, stateKey } from '../rules/engine';
import type { EngineResult, GameState, PlacePlateCommand } from '../model/types';
import { boardMetrics } from './metrics';
import { searchScore, solve } from './solver';

export type Verdict = 'win' | 'no-win' | 'unknown';

export interface MoveEval {
  cmd: PlacePlateCommand;
  /** Slices of the plate being placed. */
  plate: readonly number[];
  /** Solver result for the position after this move. */
  verdict: Verdict;
  /** Moves to win from the solver's line, this move included; null unless verdict is win. */
  lineLength: number | null;
  cakes: number;
  chainDepth: number;
  /** Moves in a row with a cake, this one included. */
  streak: number;
  transfers: number;
  spacesFreed: number;
  emptyAfter: number;
  fragmentationAfter: number;
  orderProgressAfter: number;
}

const RANK: Record<Verdict, number> = { win: 0, unknown: 1, 'no-win': 2 };

export interface EvalOptions {
  /** Node budget for proving a candidate move dead, after the quick searches found no win. */
  childBudget?: number;
}

/** Evaluate one legal move with the real engine and the solver. */
export function evaluateMove(
  state: GameState,
  cmd: PlacePlateCommand,
  opts: EvalOptions = {},
): MoveEval {
  const r = applyCommand(state, cmd);
  let verdict: Verdict;
  let lineLength: number | null = null;
  if (r.nextState.status === 'won') {
    verdict = 'win';
    lineLength = 1;
  } else if (r.nextState.status === 'lost') {
    verdict = 'no-win';
  } else {
    const s = solve(r.nextState, opts.childBudget ?? 1_000);
    verdict = s.solved ? 'win' : s.complete ? 'no-win' : 'unknown';
    if (s.solved) lineLength = s.moves.length + 1;
  }
  return describeMove(state, cmd, r, verdict, lineLength);
}

function describeMove(
  state: GameState,
  cmd: PlacePlateCommand,
  r: EngineResult,
  verdict: Verdict,
  lineLength: number | null,
): MoveEval {
  const m = boardMetrics(r.nextState);
  return {
    cmd,
    plate: state.tray[cmd.slot]?.slices ?? [],
    verdict,
    lineLength,
    cakes: r.analysis.cakesCompleted,
    chainDepth: r.analysis.chainDepth,
    streak: r.nextState.streak,
    transfers: r.analysis.transfers,
    spacesFreed: r.analysis.spacesFreed,
    emptyAfter: r.analysis.emptyCellsAfter,
    fragmentationAfter: m.fragmentation,
    orderProgressAfter: m.orderProgress,
  };
}

/** Legal moves with distinct results, most promising first. */
function distinctMoves(state: GameState): PlacePlateCommand[] {
  const seen = new Set<string>();
  const out: Array<{ cmd: PlacePlateCommand; score: number }> = [];
  for (const cmd of legalMoves(state)) {
    const next = applyCommand(state, cmd).nextState;
    const key = stateKey(next);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ cmd, score: searchScore(next) });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.cmd);
}

/** Evaluate every distinct legal move with the real engine and solver, best first. */
export function evaluateMoves(state: GameState, opts: EvalOptions = {}): MoveEval[] {
  const out = distinctMoves(state).map((cmd) => evaluateMove(state, cmd, opts));
  return out.sort(
    (a, b) =>
      RANK[a.verdict] - RANK[b.verdict] ||
      (a.lineLength ?? 99) - (b.lineLength ?? 99) ||
      b.cakes - a.cakes ||
      b.emptyAfter - a.emptyAfter ||
      a.fragmentationAfter - b.fragmentationAfter,
  );
}

export interface HintData {
  /** 'confirmed' when the best move has a solver-confirmed winning route; 'dead' when none exists. */
  certainty: 'confirmed' | 'heuristic' | 'dead';
  /** Up to three distinct promising cells (rung 1), the recommended one first. */
  cells: number[];
  best: MoveEval | null;
  /** Best move followed by the solver's line, as commands (rung 5 and 6). */
  line: PlacePlateCommand[];
  /** Moves with a known winning route, counted by distinct results. */
  winningMoves: number;
  totalMoves: number;
  /** True when every move was checked, so `winningMoves` is exact rather than a lower bound. */
  counted: boolean;
}

/** Up to three distinct cells from a best-first move list. */
function topCells(state: GameState, cmds: readonly PlacePlateCommand[]): number[] {
  const cells: number[] = [];
  for (const cmd of cmds) {
    const cell = cmd.row * state.columns + cmd.column;
    if (!cells.includes(cell)) cells.push(cell);
    if (cells.length === 3) break;
  }
  return cells;
}

/**
 * The hint ladder's first answer: one winning line, usually within milliseconds. The number of
 * winning moves is only a lower bound until `completeHints` has run.
 */
export function quickHints(state: GameState): HintData {
  const moves = distinctMoves(state);
  const s = solve(state);
  const cmd = s.solved ? s.moves[0] : moves[0];
  if (!cmd || (!s.solved && s.complete)) {
    return {
      certainty: 'dead',
      cells: [],
      best: null,
      line: [],
      winningMoves: 0,
      totalMoves: moves.length,
      counted: true,
    };
  }
  const best = describeMove(
    state,
    cmd,
    applyCommand(state, cmd),
    s.solved ? 'win' : 'unknown',
    s.solved ? s.moves.length : null,
  );
  return {
    certainty: s.solved ? 'confirmed' : 'heuristic',
    cells: topCells(state, [cmd, ...moves]),
    best,
    line: s.solved ? s.moves : [cmd],
    winningMoves: s.solved ? 1 : 0,
    totalMoves: moves.length,
    counted: false,
  };
}

/**
 * Checks every move of the position. A confirmed recommendation stays as it was, so what the player
 * already sees never changes; a heuristic one is replaced when a winning move turns up.
 */
export function completeHints(state: GameState, first: HintData, opts: EvalOptions = {}): HintData {
  if (first.counted) return first;
  const evals = evaluateMoves(state, opts);
  const winningMoves = evals.filter((e) => e.verdict === 'win').length;
  const counts = {
    winningMoves: Math.max(winningMoves, first.winningMoves),
    totalMoves: evals.length,
    counted: evals.every((e) => e.verdict !== 'unknown'),
  };
  if (first.certainty === 'confirmed') return { ...first, ...counts };
  const best = evals[0];
  if (!best || evals.every((e) => e.verdict === 'no-win'))
    return { ...counts, certainty: 'dead', cells: [], best: null, line: [] };
  let line = [best.cmd];
  if (best.verdict === 'win') {
    const next = applyCommand(state, best.cmd).nextState;
    if (next.status === 'playing') line = line.concat(solve(next).moves);
  }
  return {
    ...counts,
    certainty: best.verdict === 'win' ? 'confirmed' : 'heuristic',
    cells: topCells(
      state,
      evals.map((e) => e.cmd),
    ),
    best,
    line,
  };
}

export interface ExplainRow {
  /** String-table key for the label. */
  key: string;
  value: string;
}

/** Label/value rows generated from real simulation data about a move. */
export function explainMove(state: GameState, move: MoveEval, hints: HintData): ExplainRow[] {
  const before = boardMetrics(state);
  const rows: ExplainRow[] = [];
  rows.push({ key: 'cakes', value: String(move.cakes) });
  if (move.streak > 1) rows.push({ key: 'streak', value: String(move.streak) });
  if (move.chainDepth > 1) rows.push({ key: 'chain', value: String(move.chainDepth) });
  rows.push({ key: 'emptyCells', value: `${before.emptyCells} → ${move.emptyAfter}` });
  rows.push({
    key: 'fragmentation',
    value: `${before.fragmentation} → ${move.fragmentationAfter}`,
  });
  const gain = move.orderProgressAfter - before.orderProgress;
  rows.push({ key: 'orderProgress', value: `+${gain.toFixed(2)}` });
  if (move.lineLength !== null) rows.push({ key: 'route', value: String(move.lineLength) });
  rows.push({
    key: 'winningMoves',
    value: `${hints.counted ? '' : '≥ '}${hints.winningMoves}/${hints.totalMoves}`,
  });
  return rows;
}

export interface TeachComparison {
  /** Same distinct result as the recommendation. */
  matchesBest: boolean;
  chosen: MoveEval | null;
  best: MoveEval | null;
  /** Label/value rows: key, chosen value, recommended value. */
  rows: Array<{ key: string; chosen: string; best: string }>;
}

/** Compare a played move against the recommendation using the same evaluations. */
export function compareMoves(
  state: GameState,
  played: PlacePlateCommand,
  evals: MoveEval[],
): TeachComparison {
  const playedKey = stateKey(applyCommand(state, played).nextState);
  const chosen =
    evals.find((e) => stateKey(applyCommand(state, e.cmd).nextState) === playedKey) ?? null;
  const best = evals[0] ?? null;
  const matchesBest =
    !!chosen &&
    !!best &&
    (chosen === best ||
      (chosen.verdict === 'win' &&
        best.verdict === 'win' &&
        chosen.lineLength === best.lineLength));
  const f = (n: number | null | undefined): string =>
    n === null || n === undefined ? '—' : String(n);
  const verdict = (e: MoveEval | null): string => (e ? e.verdict : '—');
  const rows = [
    { key: 'route', chosen: f(chosen?.lineLength), best: f(best?.lineLength) },
    { key: 'verdict', chosen: verdict(chosen), best: verdict(best) },
    { key: 'cakes', chosen: f(chosen?.cakes), best: f(best?.cakes) },
    { key: 'streak', chosen: f(chosen?.streak), best: f(best?.streak) },
    { key: 'emptyCells', chosen: f(chosen?.emptyAfter), best: f(best?.emptyAfter) },
    {
      key: 'fragmentation',
      chosen: f(chosen?.fragmentationAfter),
      best: f(best?.fragmentationAfter),
    },
    {
      key: 'orderProgress',
      chosen: chosen ? chosen.orderProgressAfter.toFixed(2) : '—',
      best: best ? best.orderProgressAfter.toFixed(2) : '—',
    },
  ];
  return { matchesBest, chosen, best, rows };
}

/** Teach Me: the played move against the solver's recommendation for the same position. */
export function teachMove(state: GameState, played: PlacePlateCommand): TeachComparison {
  const chosen = evaluateMove(state, played);
  const { best } = quickHints(state);
  if (!best) return compareMoves(state, played, [chosen]);
  // The recommended line is not proven to be the shortest, so a played move can beat it.
  const playedIsBest =
    chosen.verdict === 'win' && (chosen.lineLength ?? 99) <= (best.lineLength ?? 99);
  return compareMoves(state, played, playedIsBest ? [chosen] : [best, chosen]);
}
