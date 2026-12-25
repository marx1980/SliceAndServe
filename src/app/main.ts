import Phaser from 'phaser';
import './style.css';
import { GameSession } from './session';
import {
  BoardScene,
  describeBoard,
  describePlate,
  type HintMarks,
} from '../game/scenes/BoardScene';
import { BAKERY_AREAS } from '../content/bakery';
import { bakeryPiece } from '../content/bakeryArt';
import { DECORATIONS } from '../content/decor';
import { FLAVORS } from '../content/flavors';
import { LEVELS } from '../content/levels';
import { levelNumber, numberedName } from '../content/levels/names';
import { recipeArt } from '../content/recipeArt';
import receiptsJson from '../content/receipts.json';
import { plateSvg } from '../ui/plateSvg';
import { setVolume } from '../ui/sound';
import { t } from '../ui/strings';
import { applyCommand } from '../game/rules/engine';
import { applyAny, isToolCommand } from '../game/rules/apply';
import { explainMove, type HintData } from '../game/analysis/hints';
import type { FailureReport } from '../game/analysis/failure';
import { receiptStatus, type Receipt } from '../game/analysis/receipt';
import { cancelAnalysis, requestAnalysis } from '../game/analysis/client';
import type { EngineResult, GameState, OrderSpec, PlacePlateCommand } from '../game/model/types';
import { hatCount, completedCount, exportSaves, importSaves } from '../save/storage';
import type { AnimationSpeed, Language, PlateTheme, TrayModeSetting } from '../save/storage';
import {
  buildBakery,
  buildRecipes,
  goalLabel,
  progressBar,
  recordRows,
  showEnding,
  showStory,
  styleChoice,
} from './panels';
import { buildHome, dayName, nextArea, puzzleName } from './home';
import { createFlights } from './flights';
import { createToolsUi } from './toolsUi';
import { addRescue, buildModes } from './modes';
import { dailyPuzzle, MODES, todayKey } from './puzzles';
import { allHats, CAKE_SLICES, cakePlaces, cakeSlices } from './rewards';
import { canShare, dailyShareText, shareText } from './share';
import { LESSONS } from '../content/tutorials';
import { rescueFromState } from '../game/modes/rescue';
import type { LevelDefinition, PuzzleMode, ToolId } from '../game/model/types';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const session = new GameSession();
setVolume(session.settings.soundVolume);
let ready = false;
let resultTimer: number | undefined;
let lastPreview: EngineResult | null = null;
let pendingEffects: EngineResult | null = null;

const lang = (): Language => session.settings.language;
const L = (key: string): string => t(lang(), key);
const flavorName = (id: string): string => {
  const f = FLAVORS[id];
  return f ? f.name[lang()] : id;
};
const flavorNames = (): string[] => session.level.flavors.map(flavorName);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const animFactor = (): number =>
  session.settings.animation === 'off' ? 0 : session.settings.animation === 'fast' ? 0.5 : 1;

// ---- scene ---------------------------------------------------------------------------------

const flights = createFlights($('orders'), () => updateHud(scene.inHand));

const scene: BoardScene = new BoardScene(session, {
  onChange: (preview, slot) => {
    lastPreview = preview;
    updateHud(slot);
  },
  onMove: (result) => {
    if (animFactor() > 0) flights.expect(result);
    announceMove(result);
    teachAfterMove(result);
  },
  onServe: (cake) => {
    const def = FLAVORS[session.level.flavors[cake.flavor] ?? ''];
    if (def) flights.launch(cake, def);
  },
  acceptsKey: boardHasKeys,
  onGameKey: () => $('stage').focus({ preventScroll: true }),
});

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'stage',
  transparent: true,
  width: 360,
  height: 520,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [scene],
  audio: { noAudio: true },
  callbacks: {
    postBoot: () => {
      ready = true;
    },
  },
});

/** Game keys belong to the board: not while a dialog is open or another control wants the key. */
function boardHasKeys(ev: KeyboardEvent): boolean {
  if (document.querySelector('.overlay[aria-modal="true"]:not([hidden])')) return false;
  const focused = document.activeElement;
  if (focused?.matches('input, textarea, select')) return false;
  // Enter and Space press the focused button.
  return !((ev.key === 'Enter' || ev.key === ' ') && focused instanceof HTMLButtonElement);
}

const tools = createToolsUi(session, scene, document.getElementById('tools') as HTMLElement);

// ---- HUD -----------------------------------------------------------------------------------

function orderLabel(spec: OrderSpec): { swatch?: number; text: string } {
  switch (spec.kind) {
    case 'complete-flavor': {
      const id = session.level.flavors[spec.flavor] ?? '';
      return { swatch: FLAVORS[id]?.color, text: flavorName(id) };
    }
    case 'complete-any':
      return { text: L('cakes') };
    case 'complete-distinct':
      return { text: L('distinct') };
    case 'chain':
      return { text: L('chain') };
  }
}

function toolLabel(tool: ToolId): string {
  return L(TOOL_KEY[tool]);
}

/** Lesson bar: step counter, one imperative label, and the ring on the scripted cell. */
function renderLesson(): void {
  const bar = $('lesson');
  const tut = session.tutorial;
  bar.hidden = !tut;
  $('btn-timeline').hidden = !!tut;
  if (!tut) return;
  const step = session.tutorialStep;
  $('lesson-step').textContent =
    `${Math.min(tut.step + 1, tut.lesson.steps.length)}/${tut.lesson.steps.length}`;
  let prompt = '';
  let marks: HintMarks | null = null;
  if (step?.kind === 'undo') prompt = L('tutUndo');
  else if (step?.kind === 'hint') prompt = L('tutHint');
  else if (step?.kind === 'play') {
    const cmd = step.cmd;
    if (!isToolCommand(cmd)) {
      const cell = cmd.row * session.state.columns + cmd.column;
      prompt = `${L('tutPlace')} ${cmd.slot + 1}`;
      marks = { cells: [cell], slot: cmd.slot, target: cell, sequence: [] };
    } else if (cmd.tool === 'grant') prompt = `${L('tutChoose')} ${toolLabel(cmd.choose)}`;
    else if (cmd.tool === 'bin') {
      prompt = `${L('tutBin')} ${cmd.slot + 1}`;
      marks = { cells: [], slot: cmd.slot, target: null, sequence: [] };
    }
  }
  $('lesson-prompt').textContent = prompt;
  if (step?.kind !== 'hint' || !hint)
    scene.setHintMarks(session.state.status === 'playing' ? marks : null);
}

function renderQueue(): void {
  const q = $('queue');
  const state = session.state;
  const fixed = session.level.layout !== undefined;
  q.hidden = !fixed;
  q.replaceChildren();
  if (!fixed) return;
  q.setAttribute('aria-label', L('queueLeft'));
  for (const plate of state.queue.slice(state.queueIndex)) {
    const chip = document.createElement('span');
    chip.className = 'qplate';
    chip.title = describePlate(plate.slices, flavorNames());
    for (const f of plate.slices) {
      const dot = document.createElement('i');
      const id = session.level.flavors[f] ?? '';
      dot.style.background = `#${(FLAVORS[id]?.color ?? 0x888888).toString(16).padStart(6, '0')}`;
      chip.appendChild(dot);
    }
    q.appendChild(chip);
  }
}

function updateHud(selectedSlot: number | null): void {
  const state = session.state;
  const mode = session.mode;
  const title = $('level-title');
  if (mode === 'campaign') title.textContent = numberedName(session.level, lang());
  else {
    const name = document.createElement('small');
    name.textContent = L(mode === 'tutorial' ? 'tutorials' : mode);
    title.replaceChildren(
      name,
      ' ',
      mode === 'tutorial'
        ? L(session.tutorial?.lesson.titleKey ?? 'tutorials')
        : mode === 'endless'
          ? `${L('stage')} ${session.endless.stage}`
          : mode === 'daily'
            ? dayName(session.level.title, lang())
            : session.level.title,
    );
  }
  const score = mode === 'endless' ? session.endless.banked + state.score : state.score;
  const goal = mode === 'campaign' ? session.level.mastery : undefined;
  $('v-moves').textContent =
    mode === 'campaign'
      ? `${L('moves')} ${state.moveNumber}/${session.level.moveTarget}`
      : `${L('moves')} ${state.moveNumber}`;
  const platesLeft = state.tray.filter(Boolean).length + state.queue.length - state.queueIndex;
  $('v-plates').textContent = `${L('platesLeft')} ${platesLeft}`;
  // A preview shows what the move does to the streak, before it is made.
  const after = lastPreview?.nextState.streak ?? state.streak;
  const streak = after === state.streak ? `${after}` : `${state.streak} → ${after}`;
  $('v-streak').textContent =
    mode === 'zen' || goal?.kind === 'streak' ? '' : `${L('streak')} ${streak}`;
  // The campaign shows the score only as progress toward a score goal; its orders count the cakes.
  $('v-score').textContent = mode === 'zen' || mode === 'campaign' ? '' : `${L('score')} ${score}`;
  // A reached streak goal stays reached, whatever the current streak is.
  const reached = goal?.kind === 'streak' && session.bestStreak() >= goal.length;
  $('v-goal').textContent =
    mode === 'pass'
      ? `${L('player')} ${session.passPlayer() + 1}`
      : reached
        ? `★ ${L('streak')} ${streak} ✓`
        : goal
          ? `★ ${goalLabel(lang(), goal, { score: String(score), streak })}`
          : '';
  renderQueue();
  renderLesson();

  const list = $('orders');
  list.replaceChildren();
  state.orders.forEach((spec, i) => {
    const progress = state.orderProgress[i];
    if (!progress) return;
    const previewProgress = lastPreview?.nextState.orderProgress[i];
    const gain = previewProgress ? previewProgress.value - progress.value : 0;
    // Cakes in the air count when they land.
    const held = flights.held(i);
    const li = document.createElement('li');
    li.className = `order${progress.complete && held === 0 ? ' done' : ''}`;
    const label = orderLabel(spec);
    if (label.swatch !== undefined) {
      const sw = document.createElement('span');
      sw.className = 'swatch';
      sw.style.background = `#${label.swatch.toString(16).padStart(6, '0')}`;
      li.appendChild(sw);
    }
    const text = document.createElement('span');
    text.textContent = `${label.text} ${progress.value - held}/${progress.target}`;
    li.appendChild(text);
    if (gain > 0) {
      const d = document.createElement('span');
      d.className = 'delta';
      d.textContent = `+${gain}`;
      li.appendChild(d);
    }
    list.appendChild(li);
  });

  tools.render();
  const lessonStep = session.tutorial ? session.tutorialStep : null;
  $('btn-undo').toggleAttribute(
    'disabled',
    !session.history.canUndo() || (!!session.tutorial && lessonStep?.kind !== 'undo'),
  );
  $('btn-hint').toggleAttribute(
    'disabled',
    state.status !== 'playing' || (!!session.tutorial && lessonStep?.kind !== 'hint'),
  );
  $('btn-place').toggleAttribute(
    'disabled',
    !(lastPreview && selectedSlot !== null && state.status === 'playing'),
  );

  const sr = describeBoard(state, flavorNames(), lang());
  const trayText = state.tray
    .map((p, i) => (p ? `${i + 1}: ${describePlate(p.slices, flavorNames())}` : null))
    .filter(Boolean)
    .join('. ');
  $('stage').setAttribute('role', 'application');
  $('stage').setAttribute('aria-label', `${L('board')}. ${sr}. ${L('tray')}. ${trayText}`);
  if (!$('timeline').hidden) buildTimeline();
}

function announceMove(result: EngineResult): void {
  const a = result.analysis;
  const parts = [`${L('moves')} ${result.nextState.moveNumber}`];
  if (a.cakesCompleted > 0) parts.push(`${L('cakes')} ${a.cakesCompleted}`);
  const { streak } = result.nextState;
  if (streak > 1) parts.push(`${L('streak')} ${streak}`);
  if (a.chainDepth > 1) parts.push(`${L('chain')} ${a.chainDepth}`);
  $('sr-status').textContent = parts.join('. ');
  if (result.nextState.status === 'lost') explainLoss();
  scheduleResult();
}

function applyStrings(): void {
  document.documentElement.lang = lang();
  const set = (id: string, key: string): void => {
    $(id).textContent = L(key);
  };
  set('btn-menu', 'menu');
  set('btn-undo', 'undo');
  set('btn-hint', 'hint');
  set('btn-place', 'place');
  set('btn-restart', 'restart');
  set('menu-title', 'levels');
  set('records-title', 'records');
  set('records-close', 'close');
  set('tutorials-close', 'close');
  set('lesson-exit', 'exit');
  set('modes-close', 'close');
  set('recipes-close', 'close');
  set('bakery-close', 'close');
  set('menu-close', 'close');
  set('settings-title', 'settings');
  set('settings-close', 'close');
  set('timeline-title', 'timeline');
  set('timeline-close', 'close');
  set('tl-undo', 'undo');
  set('tl-redo', 'redo');
  set('tl-bookmark', 'bookmark');
  set('fair-title', 'fairBake');
  set('fair-close', 'close');
  for (const [id, key] of [
    ['btn-timeline', 'timeline'],
    ['btn-settings', 'settings'],
  ] as const) {
    $(id).setAttribute('aria-label', L(key));
    $(id).setAttribute('title', L(key));
  }
  $('timeline-range').setAttribute('aria-label', L('timeline'));
  $('timeline').setAttribute('aria-label', L('timeline'));
  if (!replaying) set('tl-replay', 'watch');
}

// ---- helpers for text ----------------------------------------------------------------------

function moveText(plate: readonly number[] | null, cmd: PlacePlateCommand): string {
  const where = `${cmd.row + 1},${cmd.column + 1}`;
  if (!plate) return where;
  // Lines break between flavours, never before a count or the cell.
  return `${describePlate(plate, flavorNames()).replace(/ (?=\d)/g, '\u00a0')} →\u00a0${where}`;
}

function rowsList(
  into: HTMLElement,
  rows: Array<{ label: string; values: string[]; note?: string }>,
  header?: string[],
): void {
  into.replaceChildren();
  const columns = rows[0]?.values.length ?? 1;
  into.classList.toggle('three', columns > 1);
  const add = (label: string, values: string[], note?: string): void => {
    const cells = [
      Object.assign(document.createElement('dt'), { textContent: label }),
      ...values.map((v) => Object.assign(document.createElement('dd'), { textContent: v })),
    ];
    if (columns > 1) into.append(...cells);
    else {
      // Every row shares its width by itself, so one long value does not squeeze all labels.
      const row = document.createElement('div');
      row.append(...cells);
      if (note) {
        const mark = Object.assign(document.createElement('dd'), { textContent: note });
        mark.className = 'note';
        cells[0]?.after(mark);
      }
      into.appendChild(row);
    }
  };
  if (header) add('', header);
  for (const r of rows) add(r.label, r.values, r.note);
}

function button(text: string, onClick: () => void, cls = 'btn'): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

const verdictLabel = (v: string): string =>
  v === 'win' ? L('win') : v === 'no-win' ? L('noWin') : v === 'unknown' ? L('unknown') : v;

// ---- coach bar: hints, demonstration and Teach Me ------------------------------------------

interface HintSession {
  state: GameState;
  data: HintData;
  rung: number;
}
let hint: HintSession | null = null;
/** Position a hint is being computed for. */
let hintFor: GameState | null = null;
let demoRunning = false;
let demoCancel = false;

function coach(): HTMLElement {
  return $('coach');
}

function closeCoach(): void {
  if (demoRunning) return;
  cancelAnalysis();
  hint = null;
  hintFor = null;
  coach().hidden = true;
  coach().replaceChildren();
  scene.setHintMarks(null);
}

function coachHead(title: string, badge?: { text: string; dead?: boolean }): HTMLElement {
  const head = document.createElement('div');
  head.className = 'coach-head';
  const strong = document.createElement('strong');
  strong.textContent = title;
  head.appendChild(strong);
  if (badge) {
    const b = document.createElement('span');
    b.className = `badge${badge.dead ? ' dead' : ''}`;
    b.textContent = badge.text;
    head.appendChild(b);
  }
  return head;
}

function startHint(): void {
  if (session.state.status !== 'playing') return;
  if (session.tutorial) {
    if (!session.tutorialAction('hint')) return;
    updateHud(null);
  }
  if (hint && hint.state === session.state) {
    moreHint();
    return;
  }
  const state = session.state;
  if (hintFor === state) return;
  hintFor = state;
  coach().hidden = false;
  coach().replaceChildren(coachHead(`${L('hint')} ${L('analyzing')}`));
  requestAnalysis('hints', { state }, (data) => {
    if (session.state !== state || demoRunning) return;
    const shown = hint;
    hint = { state, data, rung: shown?.rung ?? 1 };
    // The second answer usually adds only the count of winning moves, which rung 4 shows.
    if (!shown || shown.rung === 4 || shown.data.certainty !== data.certainty) renderHint();
  });
}

function moreHint(): void {
  if (!hint || hint.data.certainty === 'dead' || hint.rung >= 6) return;
  hint.rung++;
  renderHint();
}

function renderHint(): void {
  if (!hint) return;
  const { state, data, rung } = hint;
  const el = coach();
  el.hidden = false;
  el.replaceChildren();

  if (data.certainty === 'dead' || !data.best) {
    const head = coachHead(L('hint'), { text: L('dead'), dead: true });
    head.appendChild(button(L('close'), closeCoach));
    el.appendChild(head);
    scene.setHintMarks(null);
    return;
  }

  const badge = data.certainty === 'confirmed' ? L('confirmed') : L('heuristic');
  const head = coachHead(`${L('hint')} ${rung}/6`, { text: badge });
  if (rung < 6) head.appendChild(button(L('more'), moreHint));
  head.appendChild(button(L('close'), closeCoach));
  el.appendChild(head);

  const best = data.best;
  const cellOf = (c: PlacePlateCommand): number => c.row * state.columns + c.column;
  const marks: HintMarks = { cells: [], slot: null, target: null, sequence: [] };
  if (rung === 1) marks.cells = data.cells.slice(0, 3);
  else if (rung === 2) marks.cells = data.cells.slice(0, 2);
  else if (rung <= 4) {
    marks.slot = best.cmd.slot;
    marks.target = cellOf(best.cmd);
  } else {
    marks.slot = best.cmd.slot;
    data.line.slice(0, 2).forEach((c, i) => marks.sequence.push({ cell: cellOf(c), n: i + 1 }));
  }
  scene.setHintMarks(marks);

  if (rung === 4) {
    const rows = explainMove(state, best, data).map((r) => ({
      label: L(r.key),
      values: [r.value],
    }));
    const dl = document.createElement('dl');
    dl.className = 'rows';
    rowsList(dl, rows);
    el.appendChild(dl);
  }
  if (rung >= 5) {
    const dl = document.createElement('dl');
    dl.className = 'rows';
    let s = state;
    const seq: Array<{ label: string; values: string[] }> = [];
    for (const [i, c] of data.line.slice(0, 2).entries()) {
      seq.push({ label: String(i + 1), values: [moveText(s.tray[c.slot]?.slices ?? null, c)] });
      s = applyCommand(s, c).nextState;
      if (s.status !== 'playing') break;
    }
    rowsList(dl, seq);
    el.appendChild(dl);
  }
  if (rung === 6) {
    el.appendChild(button(L('showSolution'), () => void demonstrate(data.line), 'btn primary'));
  }
}

/** Plays a line on the board as a new branch; the player can stop or rewind at any time. */
async function demonstrate(line: PlacePlateCommand[]): Promise<void> {
  if (demoRunning) return;
  demoRunning = true;
  demoCancel = false;
  cancelAnalysis();
  const el = coach();
  el.replaceChildren();
  const head = coachHead(L('showSolution'));
  head.appendChild(
    button(L('stop'), () => {
      demoCancel = true;
    }),
  );
  el.appendChild(head);
  scene.setHintMarks(null);
  for (const cmd of line) {
    if (demoCancel || session.state.status !== 'playing') break;
    scene.playCommand(cmd);
    await sleep(Math.max(250, 800 * animFactor()));
  }
  demoRunning = false;
  closeCoach();
}

function teachAfterMove(result: EngineResult): void {
  if (!session.settings.teachMe || demoRunning) return;
  // The result screen explains a lost game.
  if (result.nextState.status === 'lost') return;
  const before = result.previousState;
  const played = session.history.moves.at(-1);
  if (!played) return;
  if (isToolCommand(played)) {
    // Tools are not placements, so there is no move to compare; report what the position now offers.
    requestAnalysis('hints', { state: result.nextState }, (data) => {
      if (session.state !== result.nextState) return;
      const el = coach();
      el.hidden = false;
      el.replaceChildren();
      const head = coachHead(L('teachMe'), {
        text:
          data.certainty === 'confirmed'
            ? L('confirmed')
            : data.certainty === 'dead'
              ? L('dead')
              : L('heuristic'),
        dead: data.certainty === 'dead',
      });
      head.appendChild(button(L('close'), closeCoach));
      el.appendChild(head);
    });
    return;
  }
  requestAnalysis('teach', { state: before, played }, (cmp) => {
    if (session.state !== result.nextState) return;
    const el = coach();
    el.hidden = false;
    el.replaceChildren();
    const head = coachHead(L('teachMe'), {
      text: cmp.matchesBest ? L('matches') : L('differs'),
      dead: !cmp.matchesBest,
    });
    head.appendChild(button(L('close'), closeCoach));
    el.appendChild(head);
    const dl = document.createElement('dl');
    dl.className = 'rows';
    rowsList(
      dl,
      cmp.rows.map((r) => ({
        label: L(r.key),
        values: [
          r.key === 'verdict' ? verdictLabel(r.chosen) : r.chosen,
          r.key === 'verdict' ? verdictLabel(r.best) : r.best,
        ],
      })),
      [L('you'), L('best')],
    );
    el.appendChild(dl);
  });
}

// ---- overlays ------------------------------------------------------------------------------

function show(id: string, on: boolean): void {
  $(id).hidden = !on;
}

function hats(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

function buildMenu(): void {
  const grid = $('level-grid');
  const target = session.continueTarget;
  grid.replaceChildren();
  for (const level of LEVELS) {
    const p = session.progress.levels[level.id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn level-btn${target.kind === 'level' && target.id === level.id ? ' next' : ''}`;
    b.dataset.level = level.id;
    const title = document.createElement('span');
    title.textContent = numberedName(level, lang());
    const foot = document.createElement('span');
    foot.className = 'level-foot';
    const h = document.createElement('span');
    h.className = 'hats';
    h.textContent = hats(hatCount(p));
    foot.appendChild(h);
    if (p?.completed) foot.append(`${L('moves')} ${p.bestMoves}`);
    b.append(title, foot);
    b.addEventListener('click', () => {
      show('menu', false);
      startLevel(level.id);
    });
    grid.appendChild(b);
  }
}

function segmented<T extends string>(
  parent: HTMLElement,
  labelKey: string,
  options: Array<[T, string]>,
  current: T,
  onPick: (v: T) => void,
): void {
  const row = document.createElement('div');
  row.className = 'row';
  const label = document.createElement('label');
  label.textContent = L(labelKey);
  const seg = document.createElement('div');
  seg.className = 'seg';
  for (const [value, key] of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = L(key);
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => onPick(value));
    seg.appendChild(b);
  }
  row.append(label, seg);
  parent.appendChild(row);
}

function buildSettings(): void {
  const body = $('settings-body');
  body.replaceChildren();
  const s = session.settings;
  segmented<TrayModeSetting>(
    body,
    'newPlates',
    [
      ['slot', 'slot'],
      ['batch', 'batch'],
    ],
    s.trayMode,
    (v) => {
      session.updateSettings({ trayMode: v });
      buildSettings();
    },
  );
  segmented<AnimationSpeed>(
    body,
    'animation',
    [
      ['normal', 'normal'],
      ['fast', 'fast'],
      ['off', 'off'],
    ],
    s.animation,
    (v) => {
      session.updateSettings({ animation: v });
      buildSettings();
    },
  );
  segmented<'on' | 'off'>(
    body,
    'confirm',
    [
      ['on', 'on'],
      ['off', 'off'],
    ],
    s.confirmPlacement ? 'on' : 'off',
    (v) => {
      session.updateSettings({ confirmPlacement: v === 'on' });
      buildSettings();
    },
  );
  segmented<'on' | 'off'>(
    body,
    'teachMe',
    [
      ['on', 'on'],
      ['off', 'off'],
    ],
    s.teachMe ? 'on' : 'off',
    (v) => {
      session.updateSettings({ teachMe: v === 'on' });
      buildSettings();
    },
  );
  segmented<'on' | 'off'>(
    body,
    'skipDialogue',
    [
      ['on', 'on'],
      ['off', 'off'],
    ],
    s.skipDialogue ? 'on' : 'off',
    (v) => {
      session.updateSettings({ skipDialogue: v === 'on' });
      buildSettings();
    },
  );
  segmented<PlateTheme>(
    body,
    'plateTheme',
    [
      ['classic', 'classic'],
      ['pastel', 'pastel'],
    ],
    s.plateTheme,
    (v) => {
      session.updateSettings({ plateTheme: v });
      scene.refresh();
      buildSettings();
    },
  );
  segmented<Language>(
    body,
    'language',
    [
      ['en', 'EN'],
      ['hr', 'HR'],
    ],
    s.language,
    (v) => {
      session.updateSettings({ language: v });
      refreshAll();
    },
  );
  const row = document.createElement('div');
  row.className = 'row';
  const label = document.createElement('label');
  label.textContent = L('sound');
  const range = document.createElement('input');
  range.type = 'range';
  range.min = '0';
  range.max = '100';
  range.value = String(Math.round(s.soundVolume * 100));
  range.setAttribute('aria-label', L('sound'));
  range.addEventListener('input', () => {
    const v = Number(range.value) / 100;
    setVolume(v);
    session.updateSettings({ soundVolume: v });
  });
  row.append(label, range);
  body.appendChild(row);

  if ('vibrate' in navigator) {
    segmented<'on' | 'off'>(
      body,
      'vibration',
      [
        ['on', 'on'],
        ['off', 'off'],
      ],
      s.vibration ? 'on' : 'off',
      (v) => {
        session.updateSettings({ vibration: v === 'on' });
        buildSettings();
      },
    );
  }

  const saves = document.createElement('div');
  saves.className = 'row';
  const savesLabel = document.createElement('label');
  savesLabel.textContent = L('saves');
  const box = document.createElement('div');
  box.className = 'seg';
  box.appendChild(
    button(L('exportSaves'), () => {
      const url = URL.createObjectURL(new Blob([exportSaves()], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), {
        href: url,
        download: 'sliceandserve-saves.json',
      });
      a.click();
      URL.revokeObjectURL(url);
    }),
  );
  const file = Object.assign(document.createElement('input'), {
    type: 'file',
    accept: 'application/json',
    hidden: true,
  });
  file.addEventListener('change', () => {
    void file.files?.[0]?.text().then((text) => {
      if (importSaves(text)) location.reload();
    });
  });
  box.append(
    button(L('importSaves'), () => file.click()),
    file,
  );
  saves.append(savesLabel, box);
  body.appendChild(saves);

  const fair = button(L('fairBake'), () => {
    buildFair();
    show('fairbake', true);
  });
  fair.id = 'settings-fair';
  body.appendChild(fair);
}

// ---- timeline ------------------------------------------------------------------------------

let storyShown = false;
let replaying = false;
let replayCancel = false;

function buildTimeline(): void {
  const h = session.history;
  const max = h.length - 1;
  const range = $<HTMLInputElement>('timeline-range');
  range.max = String(max);
  range.value = String(h.position);
  $('timeline-pos').textContent = `${L('move')} ${h.position} / ${max}`;
  $('tl-undo').toggleAttribute('disabled', !h.canUndo());
  $('tl-redo').toggleAttribute('disabled', !h.canRedo());
  const marked = h.pathTo(h.cursorId).at(-1)?.bookmark ?? false;
  $('tl-bookmark').setAttribute('aria-pressed', String(marked));

  const marks = $('tl-bookmarks');
  marks.replaceChildren();
  for (const n of h.bookmarks()) {
    marks.appendChild(button(`★ ${n.depth}`, () => session.goToNode(n.id)));
  }
  const branches = $('tl-branches');
  branches.replaceChildren();
  h.branches().forEach((b, i) => {
    const mark = b.status === 'won' ? ' ✓' : b.status === 'lost' ? ' ✗' : '';
    const btn = button(`${i + 1}: ${b.moves}${mark}`, () => session.switchBranch(b.id));
    btn.setAttribute('aria-pressed', String(b.active));
    btn.setAttribute('aria-label', `${L('branches')} ${i + 1}`);
    branches.appendChild(btn);
  });
  $('tl-replay').textContent = replaying ? L('stop') : L('watch');
}

/** Steps through the active branch from the start; the timeline is untouched. */
async function replayActive(): Promise<void> {
  if (replaying) {
    replayCancel = true;
    return;
  }
  replaying = true;
  replayCancel = false;
  closeCoach();
  const path = session.history.activePath();
  session.seek(0);
  for (let i = 1; i < path.length && !replayCancel; i++) {
    await sleep(Math.max(250, 800 * animFactor()));
    if (replayCancel) break;
    const prev = path[i - 1];
    const next = path[i];
    if (!prev || !next || !next.command) break;
    pendingEffects = applyAny(prev.state, next.command);
    session.seek(i);
  }
  replaying = false;
  if (!$('timeline').hidden) buildTimeline();
}

// ---- result and failure analysis -----------------------------------------------------------

function scheduleResult(): void {
  window.clearTimeout(resultTimer);
  if (session.state.status === 'playing') return;
  resultTimer = window.setTimeout(showResult, Math.max(500, scene.effectsMs + 500));
}

/** The lost game being explained. The report is worked out while the last move still animates. */
let loss: {
  state: GameState;
  report: FailureReport | null;
  onReport: ((r: FailureReport) => void) | null;
} | null = null;

function explainLoss(): void {
  if (session.mode === 'zen' || session.mode === 'tutorial') return;
  const current: NonNullable<typeof loss> = {
    state: session.state,
    report: null,
    onReport: null,
  };
  loss = current;
  requestAnalysis(
    'failure',
    { states: session.history.statesToCursor(), moves: [...session.history.moves] },
    (report) => {
      current.report = report;
      current.onReport?.(report);
    },
  );
}

const TOOL_KEY: Record<ToolId, string> = {
  server: 'cakeServer',
  mitt: 'ovenMitt',
  spoon: 'tastingSpoon',
  bin: 'binTool',
};

function failureRows(
  report: FailureReport,
  state: GameState,
): Array<{ label: string; values: string[] }> {
  const rows: Array<{ label: string; values: string[] }> = [];
  if (report.lastWinningIndex === null) return rows;
  const states = session.history.statesToCursor();
  const at = states[report.lastWinningIndex] ?? state;
  rows.push({ label: L('lastWinning'), values: [`${L('move')} ${report.lastWinningIndex}`] });
  if (!report.conclusive) rows.push({ label: L('bestKnown'), values: ['~'] });
  const closing = report.criticalMove;
  if (closing) {
    rows.push({
      label: L('closingMove'),
      values: [
        isToolCommand(closing)
          ? closing.tool === 'grant'
            ? L(TOOL_KEY[closing.choose])
            : L(TOOL_KEY[closing.tool])
          : moveText(at.tray[closing.slot]?.slices ?? report.criticalPlate, closing),
      ],
    });
  }
  rows.push({ label: L('afterClosing'), values: [String(report.movesAfterCritical)] });
  if (report.fragmented) {
    const id = session.level.flavors[report.fragmented.flavor] ?? '';
    rows.push({
      label: L('spread'),
      values: [`${flavorName(id)} × ${report.fragmented.plates}`],
    });
  }
  if (report.missedCompletion) {
    rows.push({
      label: L('missed'),
      values: [moveText(report.missedCompletion.plate, report.missedCompletion.cmd)],
    });
  }
  if (report.alternative) {
    rows.push({
      label: L('alternative'),
      values: [moveText(report.alternative.plate, report.alternative.cmd)],
    });
  }
  return rows;
}

/** The next fixed puzzle after the current recipe challenge or rescue board, if any. */
function nextSibling(): LevelDefinition | null {
  const list =
    session.mode === 'recipe' ? MODES.recipes : session.mode === 'rescue' ? MODES.rescue : [];
  const i = list.findIndex((l) => l.id === session.level.id);
  return i >= 0 ? (list[i + 1] ?? null) : null;
}

/** Saves a position from the lost game as a Rescue puzzle and opens its code. */
function convertToRescue(from: GameState): void {
  const level = rescueFromState(
    from,
    session.level,
    `X${Date.now().toString(36)}`,
    `${session.progress.modes.rescues.length + 1}`,
  );
  openModes({ view: 'rescue', code: addRescue(session, level) });
}

/** Label and value rows for a finished game. */
function resultRows(state: GameState): Array<{ label: string; values: string[]; note?: string }> {
  const rows: Array<{ label: string; values: string[]; note?: string }> = [];
  const add = (key: string, value: string | number, better = false): void => {
    const row = { label: L(key), values: [String(value)] };
    rows.push(better ? { ...row, note: L('newBest') } : row);
  };
  const better =
    state.status === 'won' && session.reward
      ? session.reward.better
      : { moves: false, score: false, streak: false };
  const mark = (ok: boolean): string => (ok ? '✓' : '✗');
  const { mode } = session;
  const won = state.status === 'won';
  if (won && mode === 'campaign') {
    const earned = session.hatsFor(state);
    add(
      'hatMoves',
      `${state.moveNumber}/${session.level.moveTarget} ${mark(earned.moves)}`,
      better.moves,
    );
    if (session.level.mastery)
      add('hatMastery', `${goalLabel(lang(), session.level.mastery)} ${mark(earned.mastery)}`);
    add('score', state.score, better.score);
    return rows;
  }
  if (mode === 'endless') add('stage', session.endless.stage);
  add('moves', state.moveNumber, better.moves);
  const served = (): void => {
    rows.push({
      label: L('cakesServed'),
      values: [String(session.progress.cakesServed)],
      note: `+${session.reward?.cakes ?? 0}`,
    });
  };
  if (won && mode === 'pass') {
    session.passStats().forEach((p, i) => {
      rows.push({
        label: `${L('player')} ${i + 1}`,
        values: [`${L('cakes')} ${p.cakes} · ${L('score')} ${p.score}`],
      });
    });
    served();
    return rows;
  }
  if (won && mode === 'zen') served();
  if (mode === 'zen' || (won && mode === 'tutorial')) return rows;
  add(
    'score',
    mode === 'endless' ? session.endless.banked + state.score : state.score,
    better.score,
  );
  if (won && mode !== 'endless') {
    const w = session.winStats();
    add('streak', w.streak, better.streak);
    add('peak', w.peak);
  }
  const gained = won ? (session.reward?.hats ?? 0) : 0;
  if (gained > 0)
    rows.push({
      label: L('hats'),
      values: [`★ ${allHats(session.progress)}`],
      note: `+${gained}`,
    });
  return rows;
}

/** What this win earned: a slice of the daily cake, a recipe, an area, or a decoration to choose. */
function renderReward(): void {
  const reward = session.state.status === 'won' ? session.reward : null;
  const root = $('result-reward');
  root.replaceChildren();
  const tile = (picture: string, label: string, name: string): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'reward';
    const art = document.createElement('span');
    art.className = 'art';
    // Only the game's own drawings come here.
    art.innerHTML = picture;
    const small = Object.assign(document.createElement('small'), { textContent: label });
    const strong = Object.assign(document.createElement('strong'), { textContent: name });
    box.append(art, small, strong);
    root.appendChild(box);
    return box;
  };
  if (reward && session.mode === 'daily') {
    const slices = cakeSlices(session.progress, reward.newSlice);
    const cake = tile(plateSvg(cakePlaces(slices)), L('dailyCake'), `${slices}/${CAKE_SLICES}`);
    if (reward.newSlice && animFactor() > 0)
      cake.querySelectorAll('svg > g')[slices - 1]?.classList.add('new');
  }
  if (reward?.recipe) tile(recipeArt(reward.recipe.id), L('newRecipe'), reward.recipe.name[lang()]);
  const area = BAKERY_AREAS.find((a) => reward?.opened.includes(a.id));
  if (area) tile(bakeryPiece(area.id, 'a'), L('openNow'), area.name[lang()]);
  root.hidden = !root.firstChild;

  const choice = $('result-choice');
  const decoration = DECORATIONS.find((d) => reward?.opened.includes(d.id));
  choice.hidden = !decoration;
  choice.replaceChildren();
  if (decoration) {
    const names = { a: decoration.styles.a[lang()], b: decoration.styles.b[lang()] };
    const small = Object.assign(document.createElement('small'), { textContent: L('decoration') });
    const picks = styleChoice(session, decoration.id, names, () => undefined);
    picks.forEach((b, i) => {
      const name = document.createElement('strong');
      name.textContent = i === 0 ? names.a : names.b;
      b.appendChild(name);
    });
    choice.append(small, ...picks);
  }

  const next =
    reward?.recipe && !decoration && session.mode === 'campaign' ? nextArea(session) : null;
  const bar = $('result-area');
  bar.hidden = !next;
  if (next) progressBar(bar, next.name, next.have, next.need);
}

function showResult(): void {
  const state = session.state;
  if (state.status === 'playing') return;
  if (state.status === 'won' && !storyShown) {
    storyShown = true;
    showStory(session, session.pendingDialogue('after'), showResult);
    return;
  }
  storyShown = false;
  const won = state.status === 'won';
  const daily = won && session.mode === 'daily';
  $('result-title').textContent = daily
    ? puzzleName(session)
    : won
      ? L(session.mode === 'tutorial' ? 'lessonDone' : 'complete')
      : session.mode === 'tutorial'
        ? L('stuck')
        : session.mode === 'zen'
          ? L('stuck')
          : state.tray.every((p) => p === null) && state.board.some((p) => p === null)
            ? L('noPlates')
            : L('noSpace');
  const hatsLine = $('result-hats');
  hatsLine.hidden = state.status !== 'won' || session.mode !== 'campaign';
  if (!hatsLine.hidden) {
    const earned = session.hatsFor(state);
    hatsLine.textContent = hats(1 + (earned.moves ? 1 : 0) + (earned.mastery ? 1 : 0));
  }
  const marks = $('result-marks');
  marks.hidden = !daily;
  marks.replaceChildren();
  if (daily) {
    const made = session.moveMarks();
    for (const cake of made) {
      const dot = document.createElement('i');
      dot.className = cake ? 'cake' : '';
      marks.appendChild(dot);
    }
    marks.setAttribute('aria-label', `${L('cakes')} ${made.filter(Boolean).length}/${made.length}`);
  }
  rowsList($('result-values'), resultRows(state));
  renderReward();

  const analysis = $('result-analysis');
  analysis.replaceChildren();
  const actions = $('result-actions');
  actions.replaceChildren();
  const act = (key: string, fn: () => void, primary = false): HTMLButtonElement => {
    const b = button(
      L(key),
      () => {
        show('result', false);
        fn();
      },
      `btn${primary ? ' primary' : ''}`,
    );
    actions.appendChild(b);
    return b;
  };
  if (session.mode === 'tutorial') {
    const nextLesson = session.nextLessonId();
    if (state.status === 'won' && nextLesson) act('next', () => startTutorial(nextLesson), true);
    act('tutorials', () => openTutorials(), state.status === 'won' && !nextLesson);
    act('replay', () => session.restart());
    const target = session.continueTarget;
    if (target.kind === 'level')
      act('level', () => startLevel(target.id)).textContent =
        `${L('level')} ${levelNumber(target.id)}`;
  } else if (won) {
    if (daily && canShare()) {
      const text = dailyShareText(session, `${location.origin}${location.pathname}`);
      const share = button(
        L('share'),
        () =>
          void shareText(text).then((how) => {
            if (how === 'copied') share.textContent = L('copied');
          }),
        'btn primary',
      );
      share.id = 'result-share';
      actions.appendChild(share);
    }
    const next = session.nextLevelId();
    if (next) act('next', () => startLevel(next), true);
    if (session.mode === 'endless') act('next', () => session.nextEndless(), true);
    const sibling = nextSibling();
    if (sibling) act('next', () => startMode(sibling, session.mode as PuzzleMode), true);
    act('watch', () => void replayActive());
    act('replay', () => session.restart());
  } else {
    const explained = loss?.state === state ? loss : null;
    // These wait for the report. They hold their places, so no button moves under a finger.
    const target: { index: number; cmd: PlacePlateCommand | null } = { index: 0, cmd: null };
    const retry = explained ? act('retry', () => session.seek(target.index), true) : null;
    const watchAlt = explained
      ? act('watchAlt', () => {
          session.seek(target.index);
          const { cmd } = target;
          if (cmd) window.setTimeout(() => scene.playCommand(cmd), 300);
        })
      : null;
    act('explore', () => undefined, !explained);
    act('restart', () => session.restart());
    const rescue = explained
      ? act('toRescue', () => {
          const from = session.history.statesToCursor()[target.index];
          if (from) convertToRescue(from);
        })
      : null;
    if (explained && retry && watchAlt && rescue) {
      retry.disabled = watchAlt.disabled = rescue.disabled = true;
      const fill = (report: FailureReport): void => {
        rowsList(analysis, failureRows(report, state));
        if (report.lastWinningIndex === null) return;
        target.index = report.lastWinningIndex;
        target.cmd = report.alternative?.cmd ?? null;
        retry.textContent = `${L('retry')} ${target.index}`;
        retry.disabled = rescue.disabled = false;
        watchAlt.disabled = !target.cmd;
        if (document.activeElement === document.body) retry.focus();
      };
      if (explained.report) fill(explained.report);
      else {
        rowsList(analysis, [{ label: L('analyzing'), values: [''] }]);
        explained.onReport = fill;
      }
    }
  }
  act('menu', () => openHome());
  if (session.mode !== 'campaign' && session.mode !== 'tutorial' && !daily)
    act('modes', () => openModes({ view: session.mode as PuzzleMode }));
  if (
    session.mode === 'campaign' &&
    state.status === 'won' &&
    session.level.id === LEVELS[LEVELS.length - 1]?.id &&
    !session.progress.endingSeen
  ) {
    session.markEndingSeen();
    show('result', false);
    showEnding(session);
    return;
  }
  // Three smaller actions fit one row under the main one.
  actions.classList.toggle('three', actions.querySelectorAll('.btn:not(.primary)').length === 3);
  show('result', true);
  actions.querySelector<HTMLElement>('.btn:not(:disabled)')?.focus();
}

// ---- Fair Bake -----------------------------------------------------------------------------

function buildFair(): void {
  const level = session.level;
  const mode = session.state.ruleset.trayMode;
  const receipt = (receiptsJson as Receipt[]).find(
    (r) => r.levelId === level.id && r.trayMode === mode,
  );
  const status = receiptStatus(level, receipt);
  if (session.mode !== 'campaign') {
    const checked =
      session.mode === 'daily' ||
      session.mode === 'endless' ||
      session.mode === 'recipe' ||
      (session.mode === 'rescue' && MODES.rescue.some((r) => r.id === level.id));
    rowsList($('fair-rows'), [
      { label: L('mode'), values: [L(session.mode === 'recipe' ? 'recipe' : session.mode)] },
      { label: L('levelId'), values: [level.id] },
      { label: L('seed'), values: [level.generation.seed] },
      { label: L('trayModel'), values: [L(mode)] },
      { label: L('status'), values: [L(checked ? 'verified' : 'unverified')] },
      { label: L('flavourCount'), values: [String(level.flavors.length)] },
      { label: L('plates'), values: [String(session.state.board.filter(Boolean).length)] },
      { label: L('sequence'), values: [L('fixed')] },
      { label: L('randomness'), values: [L('none')] },
    ]);
    return;
  }
  const rows: Array<{ label: string; values: string[] }> = [
    { label: L('levelId'), values: [level.id] },
    { label: L('seed'), values: [level.generation.seed] },
    { label: L('trayModel'), values: [L(mode)] },
    { label: L('status'), values: [L(status)] },
  ];
  if (receipt) {
    rows.push({
      label: L('knownRoutes'),
      values: [`${receipt.exact ? '' : '≥ '}${receipt.routes}`],
    });
    rows.push({
      label: L('viableFirst'),
      values: [`${receipt.viableFirstMoves}/${receipt.firstMoves}`],
    });
    rows.push({
      label: receipt.exact ? L('shortestMoves') : L('solutionMoves'),
      values: [String(receipt.shortest ?? receipt.solution.length)],
    });
  }
  rows.push({ label: L('sequence'), values: [L('fixed')] });
  rows.push({ label: L('randomness'), values: [L('none')] });
  rowsList($('fair-rows'), rows);
}

function startTutorial(id: string): void {
  show('tutorials', false);
  show('result', false);
  closeCoach();
  tools.cancel();
  hint = null;
  session.startTutorial(id);
}

function openTutorials(): void {
  const body = $('tutorials-body');
  body.replaceChildren();
  $('tutorials-title').textContent = L('tutorials');
  const done = session.progress.modes.tutorials;
  for (const lesson of LESSONS) {
    const b = button(`${L(lesson.titleKey)}${done.includes(lesson.id) ? ' ✓' : ''}`, () =>
      startTutorial(lesson.id),
    );
    b.dataset.lesson = lesson.id;
    body.appendChild(b);
  }
  show('tutorials', true);
  (body.firstElementChild as HTMLElement | null)?.focus();
}

/** The home screen lies over the board. Screens opened from it lie on top and close back to it. */
function openHome(): void {
  buildHome(session);
  show('home', true);
  $('home').focus();
}

function openLevels(): void {
  buildMenu();
  show('menu', true);
  const target = session.continueTarget;
  const id = target.kind === 'level' ? target.id : session.progress.lastLevel;
  document.querySelector<HTMLElement>(`#level-grid [data-level="${id}"]`)?.focus();
}

function startLevel(id: string): void {
  show('result', false);
  closeCoach();
  tools.cancel();
  session.startLevel(id);
  showStory(session, session.pendingDialogue('before'), () => undefined);
}

function leaveForMode(): void {
  show('modes', false);
  show('result', false);
  closeCoach();
  tools.cancel();
}

function startMode(level: LevelDefinition, mode: PuzzleMode): void {
  leaveForMode();
  session.startPuzzle(level, mode);
}

function refreshAll(): void {
  applyStrings();
  buildMenu();
  buildHome(session);
  buildSettings();
  updateHud(null);
}

// ---- wiring --------------------------------------------------------------------------------

session.subscribe((e) => {
  if (!ready) return;
  if (e.kind === 'settings') {
    updateHud(null);
    return;
  }
  show('result', false);
  if (e.kind === 'level') for (const id of ['home', 'menu', 'modes', 'tutorials']) show(id, false);
  if (e.kind !== 'move') flights.clear();
  window.clearTimeout(resultTimer);
  if (!demoRunning) closeCoach();
  if (e.kind !== 'move') tools.cancel();
  const toolMove = e.kind === 'move' && e.result?.events[0]?.type === 'tool' ? e.result : null;
  if (toolMove && animFactor() > 0) flights.expect(toolMove);
  if (e.kind === 'level' || e.kind === 'restart') scene.loadLevel();
  else {
    const effects = pendingEffects ?? toolMove ?? undefined;
    pendingEffects = null;
    scene.refresh(effects);
  }
  // The result waits for the effects, so they start first.
  if (toolMove) announceMove(toolMove);
});

$('btn-menu').addEventListener('click', openHome);
$('home-continue').addEventListener('click', () => {
  const target = session.continueTarget;
  show('home', false);
  if (target.kind === 'level') startLevel(target.id);
});
$('home-daily').addEventListener('click', () => {
  const daily = dailyPuzzle(todayKey());
  if (daily) startMode(daily, 'daily');
});
$('home-levels').addEventListener('click', openLevels);
$('home-settings').addEventListener('click', () => $('btn-settings').click());
$('menu-close').addEventListener('click', () => show('menu', false));
$('fair-close').addEventListener('click', () => show('fairbake', false));
$('menu-recipes').addEventListener('click', () => {
  buildRecipes(session);
  show('recipes', true);
});
/** The home screen behind shows the same picture, so a new style shows there too. */
function closeBakery(): void {
  show('bakery', false);
  if (!$('home').hidden) buildHome(session);
}
const openBakery = (): void => {
  buildBakery(session);
  show('bakery', true);
};
$('menu-bakery').addEventListener('click', openBakery);
$('home-bakery').addEventListener('click', openBakery);
$('menu-records').addEventListener('click', () => {
  rowsList($('records-rows'), recordRows(session));
  show('records', true);
});
$('records-close').addEventListener('click', () => show('records', false));
const modeHandlers = {
  start: startMode,
  startEndless: (seed: string) => {
    leaveForMode();
    session.startEndless(seed);
  },
  resumeEndless: () => {
    leaveForMode();
    session.resumeEndless();
  },
  close: () => show('modes', false),
};
function openModes(opts: { view?: PuzzleMode; code?: string } = {}): void {
  buildModes(session, modeHandlers, opts);
  show('modes', true);
}
$('menu-modes').addEventListener('click', () => openModes());
$('menu-tutorial').addEventListener('click', () => openTutorials());
$('tutorials-close').addEventListener('click', () => show('tutorials', false));
$('lesson-exit').addEventListener('click', () => {
  hint = null;
  closeCoach();
  scene.setHintMarks(null);
  const target = session.continueTarget;
  startLevel(target.kind === 'level' ? target.id : session.progress.lastLevel);
});
$('modes-close').addEventListener('click', () => show('modes', false));
$('recipes-close').addEventListener('click', () => show('recipes', false));
$('bakery-close').addEventListener('click', closeBakery);
$('btn-settings').addEventListener('click', () => {
  buildSettings();
  show('settings', true);
});
$('settings-close').addEventListener('click', () => show('settings', false));
$('btn-timeline').addEventListener('click', () => {
  buildTimeline();
  show('timeline', true);
});
$('timeline-close').addEventListener('click', () => {
  replayCancel = true;
  show('timeline', false);
});
$<HTMLInputElement>('timeline-range').addEventListener('input', (ev) => {
  replayCancel = true;
  session.seek(Number((ev.target as HTMLInputElement).value));
});
$('tl-undo').addEventListener('click', () => session.undo());
$('tl-redo').addEventListener('click', () => session.redo());
$('tl-bookmark').addEventListener('click', () => session.toggleBookmark());
$('tl-replay').addEventListener('click', () => void replayActive());
$('btn-undo').addEventListener('click', () => session.undo());
$('btn-hint').addEventListener('click', startHint);
$('btn-restart').addEventListener('click', () => session.restart());
$('btn-place').addEventListener('click', () => scene.confirmPreview());
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    // The topmost first: a screen opened from another one lies above it.
    for (const id of [
      'fairbake',
      'settings',
      'timeline',
      'menu',
      'records',
      'recipes',
      'bakery',
      'modes',
      'tutorials',
      'home',
    ]) {
      if (!$(id).hidden) {
        if (id === 'bakery') closeBakery();
        else show(id, false);
        return;
      }
    }
    if (!coach().hidden) closeCoach();
  }
  const plain = !ev.ctrlKey && !ev.metaKey && !ev.altKey;
  if ((ev.key === 'h' || ev.key === 'H') && plain && boardHasKeys(ev)) startHint();
});

applyStrings();
buildMenu();
buildSettings();
// Read-only hook for end-to-end tests; the e2e query flag also allows playing commands.
const sas: Record<string, unknown> = {
  state: () => session.state,
  level: () => session.level.id,
  history: () => ({
    position: session.history.position,
    length: session.history.length,
    branches: session.history.branches().length,
    bookmarks: session.history.bookmarks().length,
  }),
};
const params = new URLSearchParams(location.search);
if (params.has('e2e')) {
  sas.play = (cmd: PlacePlateCommand) => scene.playCommand(cmd);
  sas.debugStart = (patch: Partial<GameState>) => session.debugStart(patch);
  sas.point = (target: { cell: number } | { slot: number }) => scene.pagePoint(target);
}
(window as unknown as { __sas: unknown }).__sas = sas;
updateHud(null);
// A new player starts on the first lesson board, so the first tap is a move. A game under way opens
// on its board; everyone else gets the home screen. Tests start with ?e2e=1, on the board,
// unless they add &home=1.
const story = (): void => showStory(session, session.pendingDialogue('before'), () => undefined);
if (params.has('e2e') && !params.has('home')) {
  if (session.state.moveNumber === 0) story();
} else if (
  !session.inProgress &&
  completedCount(session.progress) === 0 &&
  !session.progress.seenDialogue.includes('tut-offer')
) {
  session.markTutorialOffered();
  session.startTutorial(LESSONS[0]?.id ?? '');
} else if (!session.inProgress) openHome();

// Stores the game for offline play. The development server has no service worker.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => undefined);
  });
}
