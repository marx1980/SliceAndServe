import { dailyPuzzle, MODES, todayKey } from './puzzles';
import { BAKERY_AREAS, isRestored } from '../content/bakery';
import { DECORATIONS } from '../content/decor';
import { FLAVORS, type FlavorDef } from '../content/flavors';
import { DAILY_RECIPES, type DailyRecipe } from '../content/recipes';
import { FLAVOR_ORDER } from '../game/modes/generate';
import type { PuzzleMode } from '../game/model/types';
import { completedCount, totalHats, type BakeryStyle, type Progress } from '../save/storage';

/** Daily Bakes in one daily cake. Any six days will do, and a missed day costs nothing. */
export const CAKE_SLICES = 6;
/** The first stages of Endless Service give a hat each. */
export const ENDLESS_HATS = 10;

const won = (p: Progress, id: string): boolean => p.modes.results[id]?.completed === true;

/** Dates such as 2026-12-25 whose Daily Bake is won, earliest first. */
const bakedDays = (p: Progress): string[] =>
  Object.keys(p.modes.results)
    .filter((id) => id.startsWith('D-') && won(p, id))
    .map((id) => id.slice(2))
    .sort();
export const dailyBakes = (p: Progress): number => bakedDays(p).length;

/** Hats from one mode: a hat for each daily puzzle, challenge, rescue board and early stage. */
export function hatsFrom(mode: PuzzleMode, p: Progress): number {
  switch (mode) {
    case 'daily':
      return dailyBakes(p);
    case 'recipe':
      return MODES.recipes.filter((l) => won(p, l.id)).length;
    case 'rescue':
      return MODES.rescue.filter((l) => won(p, l.id)).length;
    case 'endless':
      return Math.min(ENDLESS_HATS, p.modes.endless.bestStage);
    default:
      return 0;
  }
}

export const modeHats = (p: Progress): number =>
  hatsFrom('daily', p) + hatsFrom('recipe', p) + hatsFrom('rescue', p) + hatsFrom('endless', p);

/** Hats from the levels and the modes together. They open decorations and are never spent. */
export const allHats = (p: Progress): number => totalHats(p) + modeHats(p);

const areasOpen = (p: Progress): string[] =>
  BAKERY_AREAS.filter((a) => isRestored(a, completedCount(p))).map((a) => a.id);
const decorOpen = (p: Progress): string[] =>
  DECORATIONS.filter((d) => allHats(p) >= d.hats).map((d) => d.id);

/** Areas and decorations that can be seen in the bakery. */
export const openPieces = (p: Progress): string[] => [...areasOpen(p), ...decorOpen(p)];

/** The style of each piece of the bakery, or null while it is not open. */
export function bakeryLook(p: Progress): (id: string) => BakeryStyle | null {
  const open = new Set(openPieces(p));
  return (id) => (open.has(id) ? (p.bakeryStyles[id] ?? 'a') : null);
}

/** Recipes of the daily cakes finished so far: the month of the first bake, then month by month. */
export function dailyRecipes(p: Progress): DailyRecipe[] {
  const days = bakedDays(p);
  const start = Number(days[0]?.slice(5, 7) ?? 1) - 1;
  const cakes = Math.min(DAILY_RECIPES.length, Math.floor(days.length / CAKE_SLICES));
  return Array.from(
    { length: cakes },
    (_, i) => DAILY_RECIPES[(start + i) % DAILY_RECIPES.length] as DailyRecipe,
  );
}

/**
 * Slices on the daily cake. A finished cake stays on the plate right after the bake that finished
 * it, which can be one from a missed day, and for the rest of a day that is baked.
 */
export function cakeSlices(p: Progress, justBaked = false): number {
  const bakes = dailyBakes(p);
  const today = dailyPuzzle(todayKey());
  const full = bakes > 0 && (justBaked || (!!today && won(p, today.id)));
  return bakes % CAKE_SLICES || (full ? CAKE_SLICES : 0);
}

/** The six places of the daily cake, for `plateSvg`. */
export const cakePlaces = (slices: number): Array<FlavorDef | null> =>
  Array.from({ length: CAKE_SLICES }, (_, i) =>
    i < slices ? (FLAVORS[FLAVOR_ORDER[i % FLAVOR_ORDER.length]!] ?? null) : null,
  );
