import type { LevelDefinition, MasteryGoal } from '../../game/model/types';
import campaign from './campaign.json';
import masteryData from '../mastery.json';
import targetData from '../targets.json';

/** The first three levels. Every level is verified solvable in both tray modes (see verify-levels). */
const BASE: readonly LevelDefinition[] = [
  {
    schemaVersion: 1,
    id: 'L01',
    title: 'First Slice',
    rows: 4,
    columns: 4,
    cakeSize: 6,
    flavors: ['strawberry', 'chocolate', 'lemon'],
    generation: {
      seed: 'L01-e1',
      cakesPerFlavor: [3, 3, 3],
      startingPlates: 2,
      minSlices: 2,
      maxSlices: 3,
      maxFlavorsPerPlate: 2,
    },
    orders: [{ kind: 'complete-any', count: 2 }],
    moveTarget: 7,
  },
  {
    schemaVersion: 1,
    id: 'L02',
    title: 'Pair Up',
    rows: 4,
    columns: 5,
    cakeSize: 6,
    flavors: ['strawberry', 'chocolate', 'lemon'],
    generation: {
      seed: 'L02-s',
      cakesPerFlavor: [4, 3, 3],
      startingPlates: 2,
      minSlices: 2,
      maxSlices: 3,
      maxFlavorsPerPlate: 2,
    },
    orders: [{ kind: 'complete-flavor', flavor: 'strawberry', count: 1 }],
    moveTarget: 18,
  },
  {
    schemaVersion: 1,
    id: 'L03',
    title: 'Sweet Couple',
    rows: 4,
    columns: 5,
    cakeSize: 6,
    flavors: ['strawberry', 'chocolate', 'lemon', 'pistachio'],
    generation: {
      seed: 'L03-l2',
      cakesPerFlavor: [4, 4, 4, 4],
      startingPlates: 2,
      minSlices: 2,
      maxSlices: 4,
      maxFlavorsPerPlate: 3,
    },
    orders: [{ kind: 'complete-distinct', count: 2 }],
    moveTarget: 15,
  },
];

const mastery = masteryData as unknown as Record<string, { goal: MasteryGoal }>;

/** L01 to L03 are hand authored; L04 to L30 come from the tuned campaign data. */
export const LEVELS: readonly LevelDefinition[] = [...BASE, ...(campaign as LevelDefinition[])].map(
  (l) => ({
    ...l,
    moveTarget: (targetData as Record<string, number>)[l.id] ?? l.moveTarget,
    ...(mastery[l.id] ? { mastery: mastery[l.id]?.goal } : {}),
  }),
);

export function levelById(id: string): LevelDefinition | undefined {
  return LEVELS.find((l) => l.id === id);
}
