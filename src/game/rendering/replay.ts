import type { EngineResult } from '../model/types';

/** A plate's slices without `count` of one flavour, or null once it is empty. */
export function takeSlices(
  slices: readonly number[] | null | undefined,
  flavor: number,
  count: number,
): number[] | null {
  let left = count;
  const rest = (slices ?? []).filter((f) => f !== flavor || left-- <= 0);
  return rest.length > 0 ? rest : null;
}

/**
 * The slices on every cell right after a move and before anything resolved, worked out by running
 * the events backwards from the final board. It holds for placements and tools alike.
 */
export function boardBeforeEvents(result: EngineResult): (number[] | null)[] {
  const board = result.nextState.board.map((p) => (p ? [...p.slices] : null));
  const size = result.nextState.ruleset.cakeSize;
  for (const e of [...result.events].reverse()) {
    if (e.type === 'cake-complete') board[e.cell] = Array<number>(size).fill(e.flavor);
    else if (e.type === 'transfer') {
      board[e.toCell] = takeSlices(board[e.toCell], e.flavor, e.count);
      board[e.fromCell] = [
        ...(board[e.fromCell] ?? []),
        ...Array<number>(e.count).fill(e.flavor),
      ].sort((a, b) => a - b);
    }
  }
  return board;
}
