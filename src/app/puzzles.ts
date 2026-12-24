import modesData from '../content/modes.json';
import type { LevelDefinition } from '../game/model/types';
import { dailyLevel, parseDateKey, type DailyEntry } from '../game/modes/daily';
import { endlessLevel, passFromId, zenFromId } from '../game/modes/generate';
import { decodeRescue } from '../game/modes/rescue';
import type { ModeProgress } from '../save/storage';

interface ModesContent {
  daily: DailyEntry[];
  recipes: LevelDefinition[];
  rescue: LevelDefinition[];
}
export const MODES = modesData as unknown as ModesContent;

/** Rescue boards shipped with the game plus the ones this player imported or converted. */
export function allRescues(modes: ModeProgress): LevelDefinition[] {
  const own = modes.rescues.flatMap((r) => {
    const level = decodeRescue(r.code, r.id);
    return level ? [level] : [];
  });
  return [...MODES.rescue, ...own];
}

/** Rebuilds the mode puzzle that was on the board, or null when it no longer exists. */
export function activePuzzle(modes: ModeProgress): LevelDefinition | null {
  if (!modes.active) return null;
  const { mode, levelId } = modes.active;
  try {
    switch (mode) {
      case 'daily': {
        const key = levelId.replace(/^D-/, '');
        return parseDateKey(key) ? dailyLevel(MODES.daily, key) : null;
      }
      case 'endless':
        return modes.endless.run
          ? endlessLevel(modes.endless.run.seed, modes.endless.run.stage)
          : null;
      case 'zen':
        return zenFromId(levelId);
      case 'pass':
        return passFromId(levelId);
      case 'recipe':
        return MODES.recipes.find((l) => l.id === levelId) ?? null;
      case 'rescue':
        return allRescues(modes).find((l) => l.id === levelId) ?? null;
    }
  } catch {
    // A generator can refuse old settings; the campaign opens instead.
    return null;
  }
}
