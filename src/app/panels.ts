import type { GameSession } from './session';
import { allHats, bakeryLook, CAKE_SLICES, dailyBakes, dailyRecipes, openPieces } from './rewards';
import { BAKERY_AREAS } from '../content/bakery';
import { bakeryPiece, bakeryScene } from '../content/bakeryArt';
import { DECORATIONS } from '../content/decor';
import {
  DAILY_RECIPES,
  FAMILY_NAMES,
  RECIPES,
  type DailyRecipe,
  type RecipeFamily,
} from '../content/recipes';
import { SPEAKER_NAMES, type DialogueLine } from '../content/dialogue';
import { LEVELS } from '../content/levels';
import { levelNumber } from '../content/levels/names';
import { recipeArt } from '../content/recipeArt';
import { completedCount, totalHats, type BakeryStyle, type Progress } from '../save/storage';
import { t } from '../ui/strings';
import type { MasteryGoal } from '../game/model/types';

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...kids: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

/** `now` adds the running value to the goals that have one. */
export function goalLabel(
  lang: 'en' | 'hr',
  goal: MasteryGoal,
  now?: { score: string; streak: string },
): string {
  const L = (k: string): string => t(lang, k);
  switch (goal.kind) {
    case 'streak':
      return `${L('streak')} ${now ? `${now.streak}/` : ''}${goal.length}`;
    case 'score':
      return `${L('score')} ${now ? `${now.score}/` : ''}${goal.points}`;
    case 'tidy':
      return `${L('goalTidy')} ${goal.minEmpty}`;
  }
}

const levelDone = (p: Progress, levelId: string): boolean => p.levels[levelId]?.completed === true;

/** Recipes from levels and daily cakes as "4/42". */
export const recipeCount = (p: Progress): string =>
  `${RECIPES.filter((r) => levelDone(p, r.levelId)).length + dailyRecipes(p).length}/${RECIPES.length + DAILY_RECIPES.length}`;

/** Open areas and decorations of the bakery as "3/17". */
export const pieceCount = (p: Progress): string =>
  `${openPieces(p).length}/${BAKERY_AREAS.length + DECORATIONS.length}`;

/** Recipe book: one stamp per level and daily cake. Locked stamps show only where they come from. */
export function buildRecipes(session: GameSession): void {
  const lang = session.settings.language;
  const { progress } = session;
  const body = $('recipes-body');
  body.replaceChildren();
  $('recipes-title').textContent = `${t(lang, 'recipes')} ${recipeCount(progress)}`;
  const group = (
    name: string,
    stamps: Array<{ recipe: DailyRecipe | null; from: string }>,
  ): void => {
    const have = stamps.filter((s) => s.recipe).length;
    const chips = el('div', { className: 'stamps' });
    for (const { recipe, from } of stamps) {
      const stamp = el('div', { className: `stamp${recipe ? ' got' : ''}` });
      if (recipe) stamp.innerHTML = recipeArt(recipe.id);
      stamp.append(recipe ? recipe.name[lang] : from);
      chips.appendChild(stamp);
    }
    body.appendChild(
      el(
        'section',
        { className: 'recipe-group' },
        el('h3', {}, `${name} ${have}/${stamps.length}`),
        chips,
      ),
    );
  };
  for (const family of Object.keys(FAMILY_NAMES) as RecipeFamily[])
    group(
      FAMILY_NAMES[family][lang],
      RECIPES.filter((r) => r.family === family).map((r) => ({
        recipe: levelDone(progress, r.levelId) ? r : null,
        from: `${t(lang, 'level')} ${levelNumber(r.levelId)}`,
      })),
    );
  const cakes = dailyRecipes(progress);
  group(
    t(lang, 'dailyCakes'),
    DAILY_RECIPES.map((_, i) => ({
      recipe: cakes[i] ?? null,
      from: `${t(lang, 'dailyCake')} ${i + 1}`,
    })),
  );
}

/** Two pictures to choose from, for an area or a decoration. */
export function styleChoice(
  session: GameSession,
  id: string,
  names: Record<BakeryStyle, string>,
  onPick: (style: BakeryStyle) => void,
): HTMLButtonElement[] {
  const now = session.progress.bakeryStyles[id] ?? 'a';
  const buttons = (['a', 'b'] as const).map((style) => {
    const b = el('button', { type: 'button', className: 'pick' });
    b.innerHTML = bakeryPiece(id, style);
    b.setAttribute('aria-label', names[style]);
    b.setAttribute('aria-pressed', String(style === now));
    b.addEventListener('click', () => {
      session.setBakeryStyle(id, style);
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
      onPick(style);
    });
    return b;
  });
  return buttons;
}

/** Bakery: the picture, and every area and decoration with its two styles. */
export function buildBakery(session: GameSession): void {
  const lang = session.settings.language;
  const { progress } = session;
  const wins = completedCount(progress);
  const hats = allHats(progress);
  const look = bakeryLook(progress);
  $('bakery-title').textContent = `${t(lang, 'bakery')} ${pieceCount(progress)}`;
  const paint = (): void => {
    $('bakery-scene').innerHTML = bakeryScene(bakeryLook(session.progress));
  };
  paint();
  const row = (
    id: string,
    need: string,
    names: Record<BakeryStyle, string>,
    title: (style: BakeryStyle) => [string, string],
  ): HTMLElement => {
    const style = look(id);
    const name = el('strong');
    const small = el('small');
    const label = (s: BakeryStyle): void => {
      [name.textContent, small.textContent] = title(s);
    };
    label(style ?? 'a');
    if (!style) small.textContent = need;
    const buttons = styleChoice(session, id, names, (s) => {
      label(s);
      paint();
    });
    for (const b of buttons) b.disabled = !style;
    return el(
      'div',
      { className: `area${style ? ' restored' : ''}` },
      el('span', { className: 'name' }, name, small),
      ...buttons,
    );
  };
  const areas = BAKERY_AREAS.map((a) => {
    const names = { a: a.styles.a[lang], b: a.styles.b[lang] };
    const need = `${t(lang, 'levels')} ${wins}/${a.restoredAt}`;
    return row(a.id, need, names, (s) => [a.name[lang], names[s]]);
  });
  const decorations = DECORATIONS.map((d) => {
    const names = { a: d.styles.a[lang], b: d.styles.b[lang] };
    return row(d.id, `★ ${hats}/${d.hats}`, names, (s) => [names[s], '']);
  });
  $('bakery-body').replaceChildren(...areas, ...decorations);
}

/** Fills a `.progress` element: a name, its count and a bar. */
export function progressBar(root: HTMLElement, name: string, have: number, need: number): void {
  const fill = el('i');
  fill.style.width = `${Math.min(100, (100 * have) / need)}%`;
  root.replaceChildren(
    el('div', {}, el('strong', {}, name), el('span', {}, `${have}/${need}`)),
    el('div', { className: 'bar' }, fill),
  );
}

/** Totals and best results over all modes. */
export function recordRows(session: GameSession): Array<{ label: string; values: string[] }> {
  const lang = session.settings.language;
  const { levels, modes, cakesServed } = session.progress;
  const all = [...Object.values(levels), ...Object.values(modes.results)];
  const top = (pick: (r: { bestScore: number; bestStreak: number }) => number): number =>
    Math.max(0, ...all.map(pick));
  const bakes = dailyBakes(session.progress);
  const rows: Array<[string, string | number]> = [
    ['levels', `${completedCount(session.progress)}/${LEVELS.length}`],
    ['hats', allHats(session.progress)],
    ['cakesServed', cakesServed],
    ['longestStreak', top((r) => r.bestStreak)],
    [
      'bestScore',
      Math.max(
        top((r) => r.bestScore),
        modes.endless.bestScore,
      ),
    ],
    ['dailyBakes', bakes],
    ['dailyCakes', Math.floor(bakes / CAKE_SLICES)],
    ['bestStage', modes.endless.bestStage],
  ];
  return rows.map(([key, value]) => ({ label: t(lang, key), values: [String(value)] }));
}

/** Shows story lines one at a time. Skip dismisses the rest of this set. */
export function showStory(
  session: GameSession,
  lines: readonly DialogueLine[],
  done: () => void,
): void {
  if (lines.length === 0) {
    done();
    return;
  }
  const lang = session.settings.language;
  let i = 0;
  const overlay = $('story');
  const finish = (): void => {
    overlay.hidden = true;
    session.markDialogueSeen(lines);
    done();
  };
  const render = (): void => {
    const line = lines[i] as DialogueLine;
    $('story-speaker').textContent = SPEAKER_NAMES[line.speaker];
    $('story-text').textContent = line.text[lang];
    $('story-next').textContent = i === lines.length - 1 ? t(lang, 'close') : t(lang, 'continue');
    $('story-skip').textContent = t(lang, 'skip');
    $('story-skip').hidden = lines.length === 1;
  };
  $('story-next').onclick = () => {
    i++;
    if (i >= lines.length) finish();
    else render();
  };
  $('story-skip').onclick = finish;
  render();
  overlay.hidden = false;
  $('story-next').focus();
}

export function showEnding(session: GameSession): void {
  const lang = session.settings.language;
  $('ending-title').textContent = t(lang, 'townFestival');
  const rows = $('ending-rows');
  rows.replaceChildren();
  const add = (k: string, v: string): void => {
    rows.append(el('dt', {}, t(lang, k)), el('dd', {}, v));
  };
  const done = completedCount(session.progress);
  add('completed', `${done}/${LEVELS.length}`);
  add(
    'recipes',
    `${RECIPES.filter((r) => session.progress.levels[r.levelId]?.completed).length}/${RECIPES.length}`,
  );
  add('hats', `${totalHats(session.progress)}/${LEVELS.length * 3}`);
  $('ending-credits').textContent =
    `${t(lang, 'credits')}: ${Object.values(SPEAKER_NAMES).join(', ')}`;
  $('ending-close').textContent = t(lang, 'close');
  $('ending-close').onclick = () => {
    $('ending').hidden = true;
  };
  $('ending').hidden = false;
  $('ending-close').focus();
}
