import data from './daily.json';
import { SHAPES } from './shapes';
import { supply } from '../game/generation/supply';
import { FLAVOR_ORDER } from '../game/modes/generate';
import type { DailyEntry } from '../game/modes/daily';
import type { OrderDefinition } from '../game/model/types';

/**
 * A daily puzzle in the shipped pool: difficulty tier, board shape, kind of orders, cakes in the
 * last order, seed, and the lengths of a known winning line with new plates one by one and three
 * at once. Everything else follows from these, so changing the rules below changes every puzzle.
 */
export type DailyCode = [
  tier: 1 | 2 | 3,
  shape: number,
  kind: DailyKind,
  count: number,
  seed: number,
  slotLine: number,
  batchLine: number,
];

/** 0: any cakes. 1: four different flavours, then any. 2: two named flavours, then any. */
export type DailyKind = 0 | 1 | 2;

const FLAVORS_PER_TIER = { 1: 4, 2: 5, 3: 5 } as const;
export const DAILY_SHAPES: ReadonlyArray<readonly string[]> = Object.values(SHAPES);

function ordersOf(kind: DailyKind, count: number, flavors: readonly string[]): OrderDefinition[] {
  const last: OrderDefinition = { kind: 'complete-any', count };
  if (kind === 1) return [{ kind: 'complete-distinct', count: 4 }, last];
  if (kind === 2)
    return [
      { kind: 'complete-flavor', flavor: flavors[0]!, count: 2 },
      { kind: 'complete-flavor', flavor: flavors[1]!, count: 1 },
      last,
    ];
  return [last];
}

export function dailyFromCode(code: DailyCode): DailyEntry {
  const [tier, shape, kind, count, seed, slotLine, batchLine] = code;
  const mask = DAILY_SHAPES[shape]!;
  // The seed also turns the flavour list, so days differ in colour and in the flavours asked for.
  const flavors = FLAVOR_ORDER.map((_, i) => FLAVOR_ORDER[(i + seed) % FLAVOR_ORDER.length]!).slice(
    0,
    FLAVORS_PER_TIER[tier],
  );
  const orders = ordersOf(kind, count, flavors);
  return {
    tier,
    slotLine,
    batchLine,
    level: {
      schemaVersion: 1,
      id: `daily-${seed}`,
      title: 'Daily',
      rows: mask.length,
      columns: mask[0]!.length,
      ...(mask.some((row) => row.includes('.')) ? { mask: [...mask] } : {}),
      cakeSize: 6,
      flavors,
      generation: {
        seed: `daily:${seed}`,
        cakesPerFlavor: supply(orders, flavors.length),
        startingPlates: 4,
        minSlices: 2,
        maxSlices: 4,
        maxFlavorsPerPlate: 3,
      },
      orders,
      moveTarget: 999,
    },
  };
}

/** The shipped pool: enough for a year without a repeat. */
export const DAILY: readonly DailyEntry[] = (data as unknown as DailyCode[]).map(dailyFromCode);
