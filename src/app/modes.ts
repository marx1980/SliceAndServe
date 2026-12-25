import { dayName } from './home';
import type { GameSession } from './session';
import { allRescues, dailyPuzzle, MODES, todayKey } from './puzzles';
import { cakePlaces, cakeSlices, CAKE_SLICES, ENDLESS_HATS, hatsFrom } from './rewards';
import { bakeryPiece } from '../content/bakeryArt';
import { recipeArt } from '../content/recipeArt';
import { playableDays } from '../game/modes/daily';
import {
  endlessRules,
  passLevel,
  zenLevel,
  type PassTools,
  type ZenConfig,
} from '../game/modes/generate';
import { checkRescue, decodeRescue, encodeRescue, type RescueCheck } from '../game/modes/rescue';
import type { LevelDefinition, PuzzleMode } from '../game/model/types';
import { hashSeed } from '../game/rules/rng';
import { saveProgress } from '../save/storage';
import { plateSvg } from '../ui/plateSvg';
import { t } from '../ui/strings';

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

export function addRescue(session: GameSession, level: LevelDefinition): string {
  const code = encodeRescue(level);
  const rescues = session.progress.modes.rescues.filter((r) => r.id !== level.id);
  rescues.push({ id: level.id, code });
  session.progress = {
    ...session.progress,
    modes: { ...session.progress.modes, rescues: rescues.slice(-20) },
  };
  saveProgress(session.progress);
  return code;
}

export interface ModeHandlers {
  start(level: LevelDefinition, mode: PuzzleMode): void;
  startEndless(seed: string): void;
  resumeEndless(): void;
  close(): void;
}

let zen: ZenConfig = { goal: 'any', amount: 4, flavors: 3, seed: 'zen' };
let passTools: PassTools = 'off';
let importText = '';
let importNote = '';

/** Most hats a mode can give; 0 for no limit. Zen Kitchen and Pass-the-Cake give none. */
const MODE_HATS: Partial<Record<PuzzleMode, number>> = {
  daily: 0,
  endless: ENDLESS_HATS,
  recipe: MODES.recipes.length,
  rescue: MODES.rescue.length,
};

function modeArt(mode: PuzzleMode, session: GameSession): string {
  switch (mode) {
    case 'daily':
      return plateSvg(cakePlaces(cakeSlices(session.progress)));
    case 'endless':
      return bakeryPiece('kitchen', 'a');
    case 'zen':
      return bakeryPiece('garden', 'a');
    case 'recipe':
      return recipeArt('r17');
    case 'rescue':
      return bakeryPiece('street', 'b');
    case 'pass':
      return recipeArt('d05');
  }
}

const MODE_ORDER: readonly PuzzleMode[] = ['daily', 'endless', 'zen', 'recipe', 'rescue', 'pass'];

/** The list of modes, or the options of one mode. */
export function buildModes(
  session: GameSession,
  h: ModeHandlers,
  opts: { view?: PuzzleMode; code?: string } = {},
): void {
  const lang = session.settings.language;
  const L = (k: string): string => t(lang, k);
  const { view } = opts;
  if (opts.code) importText = opts.code;
  const body = $('modes-body');
  body.replaceChildren();
  body.className = `scroll ${view ? 'mode-options' : 'mode-cards'}`;
  body.scrollTop = 0;
  $('modes-title').textContent = L(view ?? 'modes');
  const back = $('modes-back');
  back.hidden = !view;
  back.textContent = L('back');
  back.onclick = () => buildModes(session, h);

  const { modes } = session.progress;
  const done = (id: string): boolean => modes.results[id]?.completed === true;
  const button = (text: string, onClick: () => void, id = '', cls = 'btn'): HTMLButtonElement => {
    const b = el('button', { type: 'button', className: cls, ...(id && { id }) }, text);
    b.addEventListener('click', onClick);
    return b;
  };
  const again = (): void => buildModes(session, h, { view });
  const seedInput = el('input', {
    type: 'text',
    id: 'mode-seed',
    value: modes.endless.lastSeed,
    maxLength: 20,
  });
  const seed = (): string => seedInput.value.trim() || 'sunny';
  const seedRow = (): HTMLElement => el('label', { className: 'seed' }, L('seed'), seedInput);
  const choice = <T extends string | number>(
    label: string,
    options: Array<[T, string]>,
    now: T,
    set: (v: T) => void,
  ): HTMLElement => {
    const seg = el('div', { className: 'seg' });
    for (const [value, text] of options) {
      const b = button(
        text,
        () => {
          set(value);
          again();
        },
        '',
        '',
      );
      b.setAttribute('aria-pressed', String(value === now));
      seg.appendChild(b);
    }
    return el('div', { className: 'row' }, el('label', {}, label), seg);
  };
  const puzzles = (levels: readonly LevelDefinition[], mode: PuzzleMode): HTMLElement => {
    const grid = el('div', { className: 'mode-grid' });
    for (const level of levels) {
      const b = button(`${level.title}${done(level.id) ? ' ✓' : ''}`, () => h.start(level, mode));
      b.dataset.puzzle = level.id;
      grid.appendChild(b);
    }
    return grid;
  };

  switch (view) {
    case undefined:
      for (const mode of MODE_ORDER) {
        const hats = hatsFrom(mode, session.progress);
        const card = button('', () => buildModes(session, h, { view: mode }), '', 'btn mode-card');
        card.dataset.mode = mode;
        const art = el('span', { className: 'art' });
        art.innerHTML = modeArt(mode, session);
        const most = MODE_HATS[mode];
        card.append(
          art,
          el('span', { className: 'name' }, L(mode)),
          el('span', {}, most === undefined ? '' : `★ ${hats}${most ? `/${most}` : ''}`),
        );
        body.appendChild(card);
      }
      return;

    case 'daily': {
      const slices = cakeSlices(session.progress);
      const cake = el('div', { className: 'daily-cake' });
      cake.innerHTML = plateSvg(cakePlaces(slices));
      cake.append(`${L('dailyCake')} ${slices}/${CAKE_SLICES}`);
      const days = el('div', { className: 'mode-days' });
      const today = todayKey();
      for (const key of playableDays(today)) {
        const level = dailyPuzzle(key);
        if (!level) continue;
        const name = key === today ? L('today') : dayName(key, lang);
        const b = button(`${name}${done(level.id) ? ' ✓' : ''}`, () => h.start(level, 'daily'));
        b.dataset.day = key;
        days.appendChild(b);
      }
      body.append(cake, days);
      return;
    }

    case 'endless': {
      const e = modes.endless;
      const rules = endlessRules(1);
      const rows = el('dl', { className: 'rows' });
      for (const [label, value] of [
        [L('topStage'), e.bestStage],
        [L('bestScore'), e.bestScore],
        [L('flavourCount'), `${rules.flavors}+`],
        [L('cakes'), `${rules.order}+`],
      ])
        rows.appendChild(el('div', {}, el('dt', {}, String(label)), el('dd', {}, String(value))));
      const buttons = el('div', { className: 'button-row' });
      if (e.run)
        buttons.appendChild(
          button(
            `${L('resume')}: ${L('stage')} ${e.run.stage}`,
            () => h.resumeEndless(),
            'resume-endless',
            'btn primary',
          ),
        );
      buttons.appendChild(
        button(
          L('start'),
          () => h.startEndless(seed()),
          'start-endless',
          `btn${e.run ? '' : ' primary'}`,
        ),
      );
      body.append(rows, seedRow(), buttons);
      return;
    }

    case 'zen':
      body.append(
        choice<ZenConfig['goal']>(
          L('goal'),
          [
            ['any', L('cakes')],
            ['distinct', L('distinct')],
            ['flavor', L('flavourGoal')],
          ],
          zen.goal,
          (goal) => (zen = { ...zen, goal }),
        ),
        choice<ZenConfig['amount']>(
          L('amount'),
          [
            [2, '2'],
            [4, '4'],
            [6, '6'],
          ],
          zen.amount,
          (amount) => (zen = { ...zen, amount }),
        ),
        choice<ZenConfig['flavors']>(
          L('flavourCount'),
          [
            [3, '3'],
            [4, '4'],
            [5, '5'],
          ],
          zen.flavors,
          (flavors) => (zen = { ...zen, flavors }),
        ),
        seedRow(),
        button(
          L('start'),
          () => h.start(zenLevel({ ...zen, seed: seed() }), 'zen'),
          'start-zen',
          'btn primary',
        ),
      );
      return;

    case 'recipe':
      body.appendChild(puzzles(MODES.recipes, 'recipe'));
      return;

    case 'rescue': {
      const codeBox = el('textarea', { id: 'rescue-code', rows: 3, value: importText });
      codeBox.addEventListener('input', () => (importText = codeBox.value));
      const note = el('div', { id: 'rescue-note' }, importNote);
      const load = (): void => {
        const level = decodeRescue(
          codeBox.value,
          `X${hashSeed(codeBox.value.trim()).toString(36)}`,
        );
        if (!level) {
          importNote = L('invalid');
          note.textContent = importNote;
          return;
        }
        const check: RescueCheck = checkRescue(level, session.settings.trayMode);
        importNote = L(check === 'unknown' ? 'unknownRoute' : check);
        addRescue(session, level);
        importText = '';
        again();
      };
      body.append(
        puzzles(allRescues(modes), 'rescue'),
        el('label', { className: 'seed' }, L('code'), codeBox),
        note,
        el(
          'div',
          { className: 'button-row' },
          button(L('import'), load, 'rescue-import'),
          button(L('copy'), () => void navigator.clipboard?.writeText(codeBox.value)),
        ),
      );
      return;
    }

    case 'pass':
      body.append(
        choice<PassTools>(
          L('tools'),
          [
            ['off', L('off')],
            ['shared', L('toolsShared')],
            ['separate', L('toolsSeparate')],
          ],
          passTools,
          (v) => (passTools = v),
        ),
        seedRow(),
        button(
          L('start'),
          () => h.start(passLevel(seed(), passTools), 'pass'),
          'start-pass',
          'btn primary',
        ),
      );
  }
}
