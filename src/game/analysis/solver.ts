import { applyCommand, legalMoves, stateKey } from '../rules/engine';
import type { GameState, PlacePlateCommand } from '../model/types';
import { boardMetrics } from './metrics';

export interface SolveResult {
  solved: boolean;
  /** True when the whole space was searched (so `solved: false` means proven unsolvable). */
  complete: boolean;
  moves: PlacePlateCommand[];
  nodes: number;
}

interface Child {
  cmd: PlacePlateCommand;
  state: GameState;
  score: number;
  key: string;
}

/** Distinct children (by canonical state) ordered best-first by a simple heuristic. */
function children(state: GameState): Child[] {
  const seen = new Set<string>();
  const out: Child[] = [];
  for (const cmd of legalMoves(state)) {
    const r = applyCommand(state, cmd);
    const key = stateKey(r.nextState);
    if (seen.has(key)) continue;
    seen.add(key);
    const progress = r.nextState.orderProgress.reduce(
      (s, o) => s + (o.complete ? 2 : o.value / o.target),
      0,
    );
    const score =
      (r.nextState.status === 'won' ? 1000 : 0) +
      r.analysis.cakesCompleted * 10 +
      r.analysis.emptyCellsAfter * 2 +
      progress * 5;
    out.push({ cmd, state: r.nextState, score, key });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

/** Depth-first search with a failed-state set. Finds a winning line or proves none exists. */
export function findSolution(state: GameState, nodeBudget = 200_000): SolveResult {
  const failed = new Set<string>();
  let nodes = 0;
  let budgetHit = false;
  const path: PlacePlateCommand[] = [];

  const dfs = (s: GameState): boolean => {
    if (s.status === 'won') return true;
    if (s.status === 'lost') return false;
    if (nodes++ >= nodeBudget) {
      budgetHit = true;
      return false;
    }
    for (const c of children(s)) {
      if (failed.has(c.key)) continue;
      path.push(c.cmd);
      if (dfs(c.state)) return true;
      path.pop();
      if (budgetHit) return false;
      failed.add(c.key);
    }
    return false;
  };

  const solved = dfs(state);
  return { solved, complete: !budgetHit, moves: solved ? path.slice() : [], nodes };
}

/** Same-flavour groups squared: a plate of five scores far more than five plates of one. */
function concentration(state: GameState): number {
  let total = 0;
  for (const p of state.board) {
    if (!p) continue;
    // Slices are sorted, so equal flavours are neighbours.
    let run = 0;
    for (let i = 0; i < p.slices.length; i++) {
      run++;
      if (p.slices[i] !== p.slices[i + 1]) {
        total += run * run;
        run = 0;
      }
    }
  }
  return total;
}

/** How promising a position looks. Only used to order and prune the search. */
export function searchScore(state: GameState): number {
  const m = boardMetrics(state);
  const served = state.orderProgress.reduce((n, o) => n + o.value, 0);
  return served * 60 + m.emptyCells * 6 - m.fragmentation * 8 + concentration(state) * 0.6;
}

interface BeamNode {
  state: GameState;
  score: number;
  parent: BeamNode | null;
  cmd: PlacePlateCommand | null;
}

/**
 * Turn-by-turn search that keeps only the `width` most promising positions after each turn. It finds
 * short winning lines quickly. `complete` is true when nothing was dropped, so an unsolved result is
 * then a proof. `nodes` counts expanded positions.
 */
export function beamSearch(state: GameState, width: number): SolveResult {
  if (state.status !== 'playing')
    return { solved: state.status === 'won', complete: true, moves: [], nodes: 0 };
  let layer: BeamNode[] = [{ state, score: 0, parent: null, cmd: null }];
  let nodes = 0;
  let complete = true;
  // Every placement uses up a plate, so a position can only repeat within the same turn.
  while (layer.length > 0) {
    const next: BeamNode[] = [];
    const seen = new Set<string>();
    for (const node of layer) {
      nodes++;
      for (const cmd of legalMoves(node.state)) {
        const child = applyCommand(node.state, cmd).nextState;
        if (child.status === 'won') {
          const moves = [cmd];
          for (let n: BeamNode | null = node; n?.cmd; n = n.parent) moves.unshift(n.cmd);
          return { solved: true, complete: true, moves, nodes };
        }
        if (child.status === 'lost') continue;
        const key = stateKey(child);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ state: child, score: searchScore(child), parent: node, cmd });
      }
    }
    next.sort((a, b) => b.score - a.score);
    if (next.length > width) complete = false;
    layer = next.slice(0, width);
  }
  return { solved: false, complete, moves: [], nodes };
}

/** Beam widths tried in turn: the narrow ones answer most positions in a few milliseconds. */
const BEAM_WIDTHS = [4, 12, 40] as const;

/**
 * Fast answer for the interface: widening beam searches, then a bounded depth-first search that can
 * still prove a dead position. All limits are node counts, so a position gives the same answer on
 * every device.
 */
export function solve(state: GameState, proofBudget = 4_000): SolveResult {
  let nodes = 0;
  for (const width of BEAM_WIDTHS) {
    const r = beamSearch(state, width);
    nodes += r.nodes;
    if (r.solved || r.complete) return { ...r, nodes };
  }
  if (proofBudget <= 0) return { solved: false, complete: false, moves: [], nodes };
  const r = findSolution(state, proofBudget);
  return { ...r, nodes: nodes + r.nodes };
}

export interface Analysis {
  complete: boolean;
  solvable: boolean;
  /** Shortest winning line length in moves, or null if none found. */
  shortest: number | null;
  /** Number of distinct winning move sequences (exact when complete). */
  routes: number;
  nodes: number;
}

interface Info {
  win: boolean;
  min: number;
  routes: number;
}

class BudgetExceeded extends Error {}

/** Exhaustive memoised analysis from a state: solvability, shortest line, route count. */
export function analyze(state: GameState, nodeBudget = 300_000): Analysis {
  const memo = new Map<string, Info>();
  let nodes = 0;
  const visit = (s: GameState, key: string): Info => {
    const hit = memo.get(key);
    if (hit) return hit;
    if (s.status === 'won') {
      const info = { win: true, min: 0, routes: 1 };
      memo.set(key, info);
      return info;
    }
    if (s.status === 'lost') {
      const info = { win: false, min: Infinity, routes: 0 };
      memo.set(key, info);
      return info;
    }
    if (nodes++ >= nodeBudget) throw new BudgetExceeded();
    let min = Infinity;
    let routes = 0;
    // Routes count distinct commands, so identical-result moves each count.
    for (const cmd of legalMoves(s)) {
      const next = applyCommand(s, cmd).nextState;
      const child = visit(next, stateKey(next));
      if (child.win) {
        min = Math.min(min, child.min + 1);
        routes += child.routes;
      }
    }
    const info = { win: routes > 0, min, routes };
    memo.set(key, info);
    return info;
  };
  try {
    const root = visit(state, stateKey(state));
    return {
      complete: true,
      solvable: root.win,
      shortest: root.win ? root.min : null,
      routes: root.routes,
      nodes,
    };
  } catch (e) {
    if (!(e instanceof BudgetExceeded)) throw e;
    return { complete: false, solvable: false, shortest: null, routes: 0, nodes };
  }
}

export interface VerificationReceipt {
  levelId: string;
  trayMode: string;
  solvable: boolean;
  solution: PlacePlateCommand[];
  firstMoves: number;
  viableFirstMoves: number;
  /** True when the exhaustive analysis finished, so route counts and shortest line are exact. */
  exact: boolean;
  routes: number | null;
  shortest: number | null;
  nodes: number;
}

/** Fair Bake receipt for one state. */
export function verify(
  state: GameState,
  budgets = { find: 300_000, analyze: 60_000, perFirst: 30_000 },
): VerificationReceipt {
  const found = findSolution(state, budgets.find);
  const full = analyze(state, budgets.analyze);
  const firsts = children(state);
  let viable = 0;
  for (const c of firsts) {
    if (c.state.status === 'won') {
      viable++;
      continue;
    }
    if (findSolution(c.state, budgets.perFirst).solved) viable++;
  }
  return {
    levelId: state.levelId,
    trayMode: state.ruleset.trayMode,
    solvable: found.solved,
    solution: found.moves,
    firstMoves: firsts.length,
    viableFirstMoves: viable,
    exact: full.complete,
    routes: full.complete ? full.routes : null,
    shortest: full.complete ? full.shortest : found.solved ? found.moves.length : null,
    nodes: found.nodes + full.nodes,
  };
}

/**
 * Admissible lower bound on the placements still needed: the orders ask for some number of cakes,
 * every cake needs `cakeSize` slices, the board already holds some slices and each placement adds one
 * plate. It ignores flavours and chains, so it never overestimates. Tools are not considered.
 */
export function movesLowerBound(state: GameState): number {
  let cakesNeeded = 0;
  let flavorSum = 0;
  state.orders.forEach((spec, i) => {
    const prog = state.orderProgress[i];
    if (!prog || prog.complete || spec.kind === 'chain') return;
    const left = prog.target - prog.value;
    if (spec.kind === 'complete-flavor') flavorSum += left;
    else cakesNeeded = Math.max(cakesNeeded, left);
  });
  cakesNeeded = Math.max(cakesNeeded, flavorSum);
  if (cakesNeeded === 0) return 0;
  let onBoard = 0;
  for (const p of state.board) if (p) onBoard += p.slices.length;
  const need = cakesNeeded * state.ruleset.cakeSize - onBoard;
  if (need <= 0) return 0;
  const sizes = [
    ...state.tray.flatMap((p) => (p ? [p.slices.length] : [])),
    ...state.queue.slice(state.queueIndex).map((p) => p.slices.length),
  ].sort((a, b) => b - a);
  let got = 0;
  for (let k = 0; k < sizes.length; k++) {
    got += sizes[k] as number;
    if (got >= need) return k + 1;
  }
  return sizes.length + 1; // cannot be met at all
}

export interface ShortestResult {
  /** Length of the shortest winning line found, or null. */
  length: number | null;
  moves: PlacePlateCommand[];
  /** True when every shorter depth was exhausted, so `length` is the true minimum. */
  proven: boolean;
  nodes: number;
}

/**
 * Iterative-deepening search for the shortest winning line. A transposition table
 * remembers the largest remaining depth already proven insufficient for a state,
 * so each deepening pass reuses earlier work.
 */
export function shortestLine(state: GameState, maxDepth = 24, nodeBudget = 60_000): ShortestResult {
  let nodes = 0;
  const failedAt = new Map<string, number>();
  let budgetHit = false;
  const path: PlacePlateCommand[] = [];

  const dfs = (s: GameState, key: string, left: number): boolean => {
    if (s.status === 'won') return true;
    if (s.status === 'lost' || left === 0) return false;
    if ((failedAt.get(key) ?? -1) >= left) return false;
    if (movesLowerBound(s) > left) {
      failedAt.set(key, left);
      return false;
    }
    if (nodes++ >= nodeBudget) {
      budgetHit = true;
      return false;
    }
    for (const c of children(s)) {
      path.push(c.cmd);
      if (dfs(c.state, c.key, left - 1)) return true;
      path.pop();
      if (budgetHit) return false;
    }
    failedAt.set(key, left);
    return false;
  };

  const rootKey = stateKey(state);
  for (let depth = 0; depth <= maxDepth; depth++) {
    path.length = 0;
    if (dfs(state, rootKey, depth))
      return { length: path.length, moves: path.slice(), proven: true, nodes };
    if (budgetHit) return { length: null, moves: [], proven: false, nodes };
  }
  return { length: null, moves: [], proven: false, nodes };
}
