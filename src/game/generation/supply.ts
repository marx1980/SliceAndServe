import type { OrderDefinition } from '../model/types';

/**
 * Cakes the supply makes per flavour: at least twice the order, in total and for every flavour the
 * order names, so space runs out before plates.
 */
export function supply(orders: readonly OrderDefinition[], flavors: number): number[] {
  let named = 0;
  let most = 0;
  let total = 0;
  for (const o of orders) {
    if (o.kind === 'chain') continue;
    if (o.kind === 'complete-flavor') {
      named += o.count;
      most = Math.max(most, o.count);
    } else total = Math.max(total, o.count);
  }
  const perFlavor = Math.ceil((2 * Math.max(total, named)) / flavors);
  return Array.from({ length: flavors }, () => Math.max(3, 2 * most, perFlavor));
}
