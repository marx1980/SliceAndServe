import type { GameSession } from './session';
import { progressBar } from './panels';
import { MODES } from './puzzles';
import { todayKey } from './modes';
import { BAKERY_AREAS, isRestored } from '../content/bakery';
import { LEVELS } from '../content/levels';
import { numberedName } from '../content/levels/names';
import { RECIPES } from '../content/recipes';
import { dailyLevel, parseDateKey } from '../game/modes/daily';
import type { LevelDefinition } from '../game/model/types';
import { completedCount, totalHats, type Language } from '../save/storage';
import { t } from '../ui/strings';

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

/** A date key such as 2026-12-25 as "25 December". */
export function dayName(key: string, lang: Language): string {
  const p = parseDateKey(key);
  if (!p) return key;
  return new Intl.DateTimeFormat(lang === 'hr' ? 'hr' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(p.y, p.m - 1, p.d));
}

/** The name of the puzzle on the board, such as "10. Sunday Special" or "Daily Bake · 25 December". */
export function puzzleName(session: GameSession): string {
  const lang = session.settings.language;
  const { mode, level } = session;
  if (mode === 'campaign') return numberedName(level, lang);
  const name = t(lang, mode);
  if (mode === 'endless') return `${name} · ${t(lang, 'stage')} ${session.endless.stage}`;
  if (mode === 'daily') return `${name} · ${dayName(level.title, lang)}`;
  return mode === 'recipe' || mode === 'rescue' ? `${name} · ${level.title}` : name;
}

/** The first area not open yet, with the levels won so far. */
export function nextArea(
  session: GameSession,
): { name: string; have: number; need: number } | null {
  const have = completedCount(session.progress);
  const area = BAKERY_AREAS.find((a) => !isRestored(a, have));
  return area
    ? {
        name: area.name[session.settings.language],
        have,
        need: area.restoredAt,
      }
    : null;
}

export const todaysPuzzle = (): LevelDefinition | null => dailyLevel(MODES.daily, todayKey());

/** Fills the home screen from the saved progress. The buttons are wired once, in main.ts. */
export function buildHome(session: GameSession): void {
  const lang = session.settings.language;
  const L = (key: string): string => t(lang, key);
  const { progress } = session;
  const wins = completedCount(progress);
  const text = (id: string, value: string): void => {
    $(id).textContent = value;
  };

  text('home-hats', `★ ${totalHats(progress)}/${LEVELS.length * 3}`);
  $('home-hats').setAttribute(
    'aria-label',
    `${L('hats')} ${totalHats(progress)}/${LEVELS.length * 3}`,
  );
  $('home-settings').setAttribute('aria-label', L('settings'));

  const target = session.continueTarget;
  const level = target.kind === 'level' ? LEVELS.find((l) => l.id === target.id) : undefined;
  text('home-continue-label', L(target.kind === 'resume' || wins > 0 ? 'continue' : 'play'));
  text('home-continue-name', level ? numberedName(level, lang) : puzzleName(session));

  const area = nextArea(session);
  $('home-area').hidden = !area;
  if (area) progressBar($('home-area'), area.name, area.have, area.need);

  const daily = todaysPuzzle();
  $('home-daily').hidden = !daily;
  if (daily) {
    const best = progress.modes.results[daily.id];
    text('home-daily-title', L('daily'));
    text('home-daily-date', dayName(daily.title, lang));
    text('home-daily-state', best?.completed ? `${L('moves')} ${best.bestMoves} ✓` : L('play'));
  }

  const open = BAKERY_AREAS.filter((a) => isRestored(a, wins)).length;
  const recipes = RECIPES.filter((r) => progress.levels[r.levelId]?.completed).length;
  text('home-levels', `${L('levels')} ${wins}/${LEVELS.length}`);
  text('menu-modes', L('modes'));
  text('menu-recipes', `${L('recipes')} ${recipes}/${RECIPES.length}`);
  text('menu-bakery', `${L('bakery')} ${open}/${BAKERY_AREAS.length}`);
  text('menu-records', L('records'));
  text('menu-tutorial', L('tutorials'));
}
