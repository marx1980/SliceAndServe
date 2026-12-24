import { expect, test, type Page } from '@playwright/test';

type Plate = { slices: number[] } | null;
type Snapshot = {
  status: string;
  moveNumber: number;
  columns: number;
  playable: boolean[];
  board: Plate[];
  tray: Plate[];
};
type Sas = {
  state(): Snapshot;
  level(): string;
  history(): { position: number; length: number; branches: number; bookmarks: number };
  play(cmd: { slot: number; row: number; column: number }): void;
  debugStart(patch: object): void;
  point(target: { cell: number } | { slot: number }): { x: number; y: number; size: number };
};

const state = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.state());

/** Page coordinates and drawn size of a board cell or tray slot. */
const point = (page: Page, target: { cell: number } | { slot: number }) =>
  page.evaluate((at) => (window as unknown as { __sas: Sas }).__sas.point(at), target);

const debugStart = (page: Page, patch: object) =>
  page.evaluate((p) => (window as unknown as { __sas: Sas }).__sas.debugStart(p), patch);

async function openLevel(page: Page, number: number) {
  await page.locator('#btn-menu').click();
  await page
    .locator('#level-grid .level-btn')
    .nth(number - 1)
    .click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // Clear saves once per test, not on reloads.
    if (!sessionStorage.getItem('e2e-init')) {
      localStorage.clear();
      sessionStorage.setItem('e2e-init', '1');
    }
  });
  await page.goto('/?e2e=1');
  await expect(page.locator('#stage canvas')).toBeVisible();
});

test('loads at any width without horizontal scroll and exposes 44px targets', async ({ page }) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  for (const id of ['btn-menu', 'btn-undo', 'btn-restart', 'btn-settings']) {
    const box = await page.locator(`#${id}`).boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
});

test('keyboard: select a plate, move cursor, preview and place', async ({ page }) => {
  await page.locator('#stage').focus();
  await page.keyboard.press('1');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#btn-place')).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).moveNumber).toBe(1);
});

test('tap placement with preview confirmation, then undo and restart', async ({ page }) => {
  const slot = await point(page, { slot: 0 });
  await page.mouse.click(slot.x, slot.y);
  await expect(page.locator('#btn-place')).toBeDisabled();
  // Tap an empty board cell twice: first previews, second confirms.
  const cell = await point(page, { cell: 6 });
  await page.mouse.click(cell.x, cell.y);
  await expect(page.locator('#btn-place')).toBeEnabled();
  await page.mouse.click(cell.x, cell.y);
  await expect.poll(async () => (await state(page)).moveNumber).toBe(1);
  await page.locator('#btn-undo').click();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(0);
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await page.locator('#btn-restart').click();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(0);
});

test('drag a tray plate onto the board', async ({ page }) => {
  const from = await point(page, { slot: 0 });
  const to = await point(page, { cell: 6 });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(1);
});

test('settings: tray mode toggle persists and applies to the next restart', async ({ page }) => {
  await page.locator('#btn-settings').click();
  const batch = page.locator('#settings-body .seg button', { hasText: 'Batch' });
  await batch.click();
  await expect(batch).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#settings-close').click();
  await page.locator('#btn-restart').click();
  const mode = await page.evaluate(
    () => JSON.parse(localStorage.getItem('sliceandserve.settings') ?? '{}').trayMode,
  );
  expect(mode).toBe('batch');
  // Reload keeps the setting (versioned save).
  await page.reload();
  await page.locator('#btn-settings').click();
  await expect(page.locator('#settings-body .seg button', { hasText: 'Batch' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('level menu lists all levels and switching works; Croatian labels', async ({ page }) => {
  await page.locator('#btn-menu').click();
  await expect(page.locator('#level-grid .level-btn')).toHaveCount(30);
  await page.locator('#level-grid .level-btn').nth(2).click();
  await expect
    .poll(async () => page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.level()))
    .toBe('L03');
  await page.locator('#btn-settings').click();
  await page.locator('#settings-body .seg button', { hasText: 'HR' }).click();
  await page.locator('#settings-close').click();
  await expect(page.locator('#btn-undo')).toHaveText('Poništi');
});

test('corrupted save data recovers to defaults', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('sliceandserve.settings', '{broken'));
  await page.reload();
  await expect(page.locator('#stage canvas')).toBeVisible();
  await page.locator('#btn-settings').click();
  await expect(page.locator('#settings-body .seg button').first()).toBeVisible();
});

test('keyboard play advances moves until the game ends or the cap is hit', async ({ page }) => {
  // The loop alone takes ~25 s on a fast machine, close to the default 30 s test timeout on a
  // busy CI runner. That near-miss was the intermittent failure, so give it room and trim the work.
  test.setTimeout(120_000);
  for (let i = 0; i < 24; i++) {
    if (i % 4 === 0 && (await state(page)).status !== 'playing') break;
    await page.keyboard.press('1');
    // Cursor starts on the first playable cell; move right then down to find an empty one.
    await page.keyboard.press(i % 2 === 0 ? 'ArrowRight' : 'ArrowDown');
    await page.keyboard.press('Enter');
  }
  const s = await state(page);
  expect(s.moveNumber).toBeGreaterThan(0);
});

/** Plays the first legal move, or a random one, through the app. */
async function playMove(page: Page, random = false): Promise<void> {
  await page.evaluate((rnd) => {
    const sas = (window as unknown as { __sas: Sas }).__sas;
    const s = sas.state();
    const slots = s.tray.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
    const cells = s.board.map((p, i) => (s.playable[i] && !p ? i : -1)).filter((i) => i >= 0);
    const pick = <T>(a: T[]): T =>
      rnd ? (a[Math.floor(Math.random() * a.length)] as T) : (a[0] as T);
    const cell = pick(cells);
    sas.play({ slot: pick(slots), row: Math.floor(cell / s.columns), column: cell % s.columns });
  }, random);
}

test('hint ladder climbs six rungs, is labelled, and demonstrates a winning solution', async ({
  page,
}) => {
  await page.locator('#btn-settings').click();
  await page.locator('#settings-body .seg button', { hasText: 'Off' }).first().click();
  await page.locator('#settings-close').click();
  await page.locator('#btn-hint').click();
  await expect(page.locator('#coach')).toContainText('Hint 1/6', { timeout: 15000 });
  await expect(page.locator('#coach .badge')).toHaveText('Solver-confirmed');
  for (let rung = 2; rung <= 6; rung++) {
    await page.locator('#coach .coach-head button', { hasText: 'More' }).click();
    await expect(page.locator('#coach')).toContainText(`Hint ${rung}/6`);
    if (rung === 4) {
      await expect(page.locator('#coach dl.rows')).toContainText('Empty cells');
      // The count is a lower bound until every move has been checked.
      await expect(page.locator('#coach dl.rows')).toContainText(/Winning moves\d+\/\d+/, {
        timeout: 20000,
      });
    }
  }
  await page.locator('#coach button', { hasText: 'Show solution' }).click();
  await expect.poll(async () => (await state(page)).status, { timeout: 30000 }).toBe('won');
});

test('timeline: scrub, branch, bookmark and return to the earlier branch', async ({ page }) => {
  for (let i = 0; i < 3; i++) await playMove(page);
  await page.locator('#btn-timeline').click();
  await expect(page.locator('#timeline-pos')).toContainText('3 / 3');
  await page.locator('#timeline-range').fill('1');
  await expect.poll(async () => (await state(page)).moveNumber).toBe(1);
  await page.locator('#tl-bookmark').click();
  await expect(page.locator('#tl-bookmarks .btn')).toHaveCount(1);
  // A different move from this earlier position starts a second branch.
  await page.evaluate(() => {
    const sas = (window as unknown as { __sas: Sas }).__sas;
    const s = sas.state();
    const empties = s.board.map((p, i) => (s.playable[i] && !p ? i : -1)).filter((i) => i >= 0);
    const cell = empties[empties.length - 1] as number;
    sas.play({ slot: 2, row: Math.floor(cell / s.columns), column: cell % s.columns });
  });
  await expect
    .poll(async () =>
      page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.history().branches),
    )
    .toBe(2);
  await expect(page.locator('#tl-branches .btn')).toHaveCount(2);
  await page.locator('#tl-branches .btn').first().click();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(3);
  await page.locator('#tl-undo').click();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(2);
  await page.locator('#tl-redo').click();
  await expect.poll(async () => (await state(page)).moveNumber).toBe(3);
});

test('failure analysis names the closing move and retry returns to the winning position', async ({
  page,
}) => {
  await page.locator('#btn-menu').click();
  await page.locator('#level-grid .level-btn').nth(3).click();
  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = 0; i < 40; i++) {
      if ((await state(page)).status !== 'playing') break;
      await playMove(page, true);
    }
    if ((await state(page)).status === 'lost') break;
    await page
      .locator('#result .btn')
      .last()
      .click()
      .catch(() => undefined);
    await page.locator('#btn-restart').click();
  }
  expect((await state(page)).status).toBe('lost');
  await expect(page.locator('#result')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#result-analysis')).toContainText('Last winning move', {
    timeout: 60000,
  });
  await expect(page.locator('#result-analysis')).toContainText('Closing move');
  const before = (await state(page)).moveNumber;
  await page.locator('#result-actions .btn', { hasText: 'Retry from move' }).click();
  await expect.poll(async () => (await state(page)).moveNumber).toBeLessThan(before);
  expect((await state(page)).status).toBe('playing');
});

test('Fair Bake receipt shows a verified level', async ({ page }) => {
  await page.locator('#btn-menu').click();
  await page.locator('#menu-fair').click();
  await expect(page.locator('#fair-rows')).toContainText('Verified');
  await expect(page.locator('#fair-rows')).toContainText('Viable first moves');
  await expect(page.locator('#fair-rows')).toContainText('Fixed');
});

test('Teach Me compares a played move with the recommendation', async ({ page }) => {
  await page.locator('#btn-settings').click();
  const row = page.locator('#settings-body .row', { hasText: 'Teach Me' });
  await row.locator('button', { hasText: 'On' }).click();
  await page.locator('#settings-close').click();
  await playMove(page, true);
  await expect(page.locator('#coach')).toContainText('Teach Me', { timeout: 20000 });
  await expect(page.locator('#coach .badge')).toHaveText(/Matches|Differs/);
  await expect(page.locator('#coach dl.rows')).toContainText('Route');
});

test('suspend and resume: the timeline survives a reload', async ({ page }) => {
  await playMove(page, true);
  const before = await page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.history());
  expect(before.length).toBeGreaterThan(1);
  await page.reload();
  await expect(page.locator('#stage canvas')).toBeVisible();
  const after = await page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.history());
  expect(after.length).toBe(before.length);
  expect((await state(page)).moveNumber).toBeGreaterThan(0);
});

test('recipe book and bakery list their collections', async ({ page }) => {
  await page.locator('#btn-menu').click();
  await page.locator('#menu-recipes').click();
  await expect(page.locator('#recipes-body .stamp')).toHaveCount(30);
  await expect(page.locator('#recipes-title')).toContainText('0/30');
  await page.locator('#recipes-close').click();
  await page.locator('#btn-menu').click();
  await page.locator('#menu-bakery').click();
  await expect(page.locator('#bakery-body .area')).toHaveCount(7);
  await page.locator('#bakery-close').click();
});

test('story lines appear once and can be dismissed', async ({ page }) => {
  await page.goto('/?e2e=1&story=1');
  await expect(page.locator('#story')).toBeVisible();
  await expect(page.locator('#story-speaker')).toHaveText('Mira');
  await page.locator('#story-next').click();
  await expect(page.locator('#story')).toBeHidden();
  await page.reload();
  await expect(page.locator('#stage canvas')).toBeVisible();
  await expect(page.locator('#story')).toBeHidden();
});

test('earned tools: choose a tool, reveal upcoming plates with the spoon', async ({ page }) => {
  await page.locator('#btn-menu').click();
  await page.locator('#level-grid .level-btn').nth(11).click();
  await expect(page.locator('#tools')).toBeVisible();
  await debugStart(page, { grants: 1 });
  await expect(page.locator('#tools')).toContainText('Choose');
  await page.locator('#tools button', { hasText: 'Tasting spoon' }).click();
  await expect(page.locator('#tools button', { hasText: 'Tasting spoon ×1' })).toBeVisible();
  await page.locator('#tools button', { hasText: 'Tasting spoon ×1' }).click();
  await expect(page.locator('#tools')).toContainText('Next');
});

test('a hat is shown for the mastery goal', async ({ page }) => {
  await page.locator('#btn-menu').click();
  await page.locator('#level-grid .level-btn').nth(5).click();
  await expect(page.locator('#v-goal')).toContainText('★');
});

async function openModes(page: Page) {
  await page.locator('#btn-menu').click();
  await page.locator('#menu-modes').click();
  await expect(page.locator('#modes')).toBeVisible();
}

test('modes: Zen Kitchen shows no score', async ({ page }) => {
  await openModes(page);
  await page.locator('#start-zen').click();
  await expect(page.locator('#modes')).toBeHidden();
  await expect(page.locator('#level-title')).toContainText('Zen Kitchen');
  await expect(page.locator('#v-score')).toBeEmpty();
});

test('modes: Endless Service starts at stage 1 and is solver-checked', async ({ page }) => {
  await openModes(page);
  await page.locator('#mode-seed').fill('pie');
  await page.locator('#start-endless').click();
  await expect(page.locator('#level-title')).toContainText('Stage 1');
  await page.locator('#btn-menu').click();
  await page.locator('#menu-fair').click();
  await expect(page.locator('#fair-rows')).toContainText('Verified');
  await expect(page.locator('#fair-rows')).toContainText('pie');
});

test('modes: the daily puzzle for a date is fixed and listed for a week', async ({ page }) => {
  await page.goto('/?e2e=1&today=2026-11-08');
  await expect(page.locator('#stage canvas')).toBeVisible();
  await openModes(page);
  await expect(page.locator('[data-day]')).toHaveCount(7);
  await page.locator('[data-day="2026-11-08"]').click();
  await expect(page.locator('#level-title')).toContainText('Daily Bake');
  const id = await page.evaluate(() => (window as unknown as { __sas: Sas }).__sas.level());
  expect(id).toBe('D-2026-11-08');
});

test('modes: recipe challenge shows the whole queue', async ({ page }) => {
  await openModes(page);
  await page.locator('[data-puzzle="C01"]').click();
  await expect(page.locator('#queue')).toBeVisible();
  expect(await page.locator('#queue .qplate').count()).toBeGreaterThan(3);
});

test('modes: Pass-the-Cake alternates players and undo hands the turn back', async ({ page }) => {
  await openModes(page);
  await page.locator('#start-pass').click();
  await expect(page.locator('#v-goal')).toContainText('Player 1');
  const s = await state(page);
  const cell = s.board.findIndex((p, i) => p === null && s.playable[i]);
  await page.evaluate(
    ([row, column]) =>
      (window as unknown as { __sas: Sas }).__sas.play({ slot: 0, row: row!, column: column! }),
    [Math.floor(cell / s.columns), cell % s.columns],
  );
  await expect(page.locator('#v-goal')).toContainText('Player 2');
  await page.locator('#btn-undo').click();
  await expect(page.locator('#v-goal')).toContainText('Player 1');
});

test('modes: a bad Rescue code is rejected', async ({ page }) => {
  await openModes(page);
  await page.locator('#rescue-code').fill('not a code');
  await page.locator('#rescue-import').click();
  await expect(page.locator('#rescue-note')).toContainText('Invalid code');
});

test('modes screen fits the width with no horizontal scroll', async ({ page }) => {
  await openModes(page);
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('#modes .panel') as HTMLElement;
    return panel.scrollWidth - panel.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test('a lost board converts into a Rescue puzzle that can be played', async ({ page }) => {
  test.setTimeout(120_000);
  await page.locator('#btn-menu').click();
  await page.locator('#level-grid .level-btn').nth(3).click();
  let lost = false;
  for (let attempt = 0; attempt < 8 && !lost; attempt++) {
    for (let i = 0; i < 60; i++) {
      if ((await state(page)).status !== 'playing') break;
      await playMove(page, true);
    }
    lost = (await state(page)).status === 'lost';
    if (!lost) await page.locator('#btn-restart').click({ force: true });
  }
  test.skip(!lost, 'random play kept winning; nothing to convert');
  await expect(page.locator('#result')).toBeVisible();
  await page.locator('#result-actions button', { hasText: 'To Rescue' }).click();
  await expect(page.locator('#modes')).toBeVisible();
  await expect(page.locator('#rescue-code')).toHaveValue(/^SSR1:/);
  await page.locator('#modes-body [data-puzzle^="X"]').first().click();
  await expect(page.locator('#level-title')).toContainText('Rescue Kitchen');
  await expect(page.locator('#queue')).toBeVisible();
  expect((await state(page)).status).toBe('playing');
});

async function openLesson(page: Page, id: string) {
  await page.locator('#btn-menu').click();
  await page.locator('#menu-tutorial').click();
  await expect(page.locator('#tutorials')).toBeVisible();
  await page.locator(`[data-lesson="${id}"]`).click();
  await expect(page.locator('#lesson')).toBeVisible();
}

const playCmd = (page: Page, slot: number, row: number, column: number) =>
  page.evaluate(
    ([s, r, c]) =>
      (window as unknown as { __sas: Sas }).__sas.play({ slot: s!, row: r!, column: c! }),
    [slot, row, column],
  );

test('tutorial: only the scripted move is accepted, then the lesson completes', async ({
  page,
}) => {
  await openLesson(page, 'serve');
  await expect(page.locator('#lesson-prompt')).toHaveText('Place plate 1');
  await expect(page.locator('#btn-undo')).toBeDisabled();
  await expect(page.locator('#btn-hint')).toBeDisabled();
  // A different cell is not part of the lesson and is refused by the gate.
  await expect(playCmd(page, 0, 2, 2)).rejects.toThrow();
  expect((await state(page)).moveNumber).toBe(0);
  await playCmd(page, 0, 1, 2);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-actions')).toContainText('Next');
});

test('tutorial: the streak lesson raises the streak and the score with every cake', async ({
  page,
}) => {
  await openLesson(page, 'streak');
  await expect(page.locator('#v-streak')).toHaveText('Streak 0');
  await playCmd(page, 0, 1, 0);
  await expect(page.locator('#v-streak')).toHaveText('Streak 1');
  await expect(page.locator('#v-score')).toHaveText('Score 100');
  await playCmd(page, 1, 1, 2);
  await expect(page.locator('#v-streak')).toHaveText('Streak 2');
  await expect(page.locator('#v-score')).toHaveText('Score 300');
  await playCmd(page, 2, 2, 0);
  await expect(page.locator('#v-score')).toHaveText('Score 600');
  await expect(page.locator('#result')).toBeVisible();
});

test('tutorial: undo lesson needs the undo before the last move', async ({ page }) => {
  await openLesson(page, 'undo');
  await playCmd(page, 0, 0, 0);
  await expect(page.locator('#lesson-prompt')).toHaveText('Press Undo');
  await expect(page.locator('#btn-undo')).toBeEnabled();
  await page.locator('#btn-undo').click();
  await expect(page.locator('#lesson-prompt')).toHaveText('Place plate 1');
  await playCmd(page, 0, 1, 2);
  await expect(page.locator('#result')).toBeVisible();
});

test('tutorial: hint lesson unlocks the hint button for its step', async ({ page }) => {
  await openLesson(page, 'hint');
  await expect(page.locator('#lesson-prompt')).toHaveText('Press Hint');
  await expect(page.locator('#btn-hint')).toBeEnabled();
  await page.locator('#btn-hint').click();
  await expect(page.locator('#lesson-prompt')).toHaveText('Place plate 1');
});

test('tutorial: tools lesson walks through choosing the bin', async ({ page }) => {
  await openLesson(page, 'tools');
  await expect(page.locator('#lesson-prompt')).toContainText('Choose');
  await page.locator('#tools button', { hasText: 'Bin' }).click();
  await expect(page.locator('#lesson-prompt')).toHaveText('Bin plate 3');
});

test('tutorial: the lesson list marks finished lessons and stays within the width', async ({
  page,
}) => {
  await openLesson(page, 'serve');
  await playCmd(page, 0, 1, 2);
  await page.locator('#result-actions button', { hasText: 'Tutorials' }).click();
  await expect(page.locator('[data-lesson="serve"]')).toContainText('✓');
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('#tutorials .panel') as HTMLElement;
    return panel.scrollWidth - panel.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the header values keep their lines while the streak and the score grow', async ({ page }) => {
  // Level 1 has a streak goal, so the streak shows once, inside the goal.
  await expect(page.locator('#v-goal')).toHaveText('★ Streak 0/2');
  await expect(page.locator('#v-streak')).toBeEmpty();
  await openLevel(page, 2);
  await expect(page.locator('#v-streak')).toHaveText('Streak 0');
  const box = () =>
    page.locator('#hud-values').evaluate((e) => ({
      height: e.getBoundingClientRect().height,
      overflow: e.scrollWidth - e.clientWidth,
    }));
  const before = await box();
  expect(before.overflow).toBeLessThanOrEqual(0);
  await debugStart(page, { streak: 12, score: 12300, moveNumber: 45 });
  await expect(page.locator('#v-streak')).toHaveText('Streak 12');
  expect(await box()).toEqual(before);
});

test('header counts the plates left, down to a loss without plates', async ({ page }) => {
  const left = async () =>
    Number((await page.locator('#v-plates').textContent())?.match(/^Plates left (\d+)$/)?.[1]);
  const start = await left();
  expect(start).toBeGreaterThan(3);
  await playMove(page);
  expect(await left()).toBe(start - 1);
  await debugStart(page, { queue: [], queueIndex: 0 });
  expect(await left()).toBe(3);
  for (let i = 0; i < 3; i++) await playMove(page);
  expect(await left()).toBe(0);
  await expect(page.locator('#result-title')).toHaveText('No plates left');
});

test('game keys stay out of dialogs and text fields', async ({ page }) => {
  await page.locator('#btn-settings').click();
  await page.keyboard.press('1');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).moveNumber).toBe(0);
  await page.locator('#settings-close').click();
  await expect(page.locator('#btn-place')).toBeDisabled();

  await playMove(page);
  await openModes(page);
  await page.locator('#mode-seed').fill('pie');
  await page.locator('#mode-seed').press('Backspace');
  await page.locator('#mode-seed').press('z');
  await expect(page.locator('#mode-seed')).toHaveValue('piz');
  await page.locator('#rescue-code').press('h');
  await expect(page.locator('#coach')).toBeHidden();
  expect((await state(page)).moveNumber).toBe(1);
});

test('Enter presses a focused button, and goes back to the board after a game key', async ({
  page,
}) => {
  await playMove(page);
  await page.locator('#btn-undo').focus();
  await page.keyboard.press('Enter');
  expect((await state(page)).moveNumber).toBe(0);
  await page.keyboard.press('1');
  await expect(page.locator('#stage')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect((await state(page)).moveNumber).toBe(1);
});

test('hints still work when the solver file cannot load', async ({ page }) => {
  await page.route(/analysis\.worker/, (route) => route.abort());
  await page.locator('#btn-hint').click();
  await expect(page.locator('#coach')).toContainText('Hint 1/6');
  await expect(page.locator('#coach .badge')).toHaveText('Solver-confirmed');
});

test('modes: a reload reopens the Endless stage with its score', async ({ page }) => {
  await openModes(page);
  await expect(page.locator('#resume-endless')).toHaveCount(0);
  await page.locator('#mode-seed').fill('pie');
  await page.locator('#start-endless').click();
  // One cake short of the order, with that cake one placement away.
  const s = await state(page);
  const slices = [0, 0, 0];
  const board = s.board.map((_, i) => (i === 0 ? { id: 'a', slices } : null));
  await debugStart(page, {
    board,
    tray: [{ id: 'b', slices }, null, null],
    score: 300,
    completedCakes: [3, 0, 0],
    orderProgress: [{ value: 3, target: 4, complete: false }],
  });
  await playCmd(page, 0, 0, 1);
  await expect(page.locator('#result')).toBeVisible();
  await page.locator('#result-actions button', { hasText: 'Next' }).click();
  await expect(page.locator('#level-title')).toContainText('Stage 2');
  await expect(page.locator('#v-score')).toHaveText('Score 400');
  await playMove(page);
  await page.reload();
  await expect(page.locator('#level-title')).toContainText('Stage 2');
  await expect(page.locator('#v-score')).toHaveText(/Score [4-9]\d\d/);
  expect((await state(page)).moveNumber).toBe(1);
  await openLevel(page, 1);
  await openModes(page);
  await page.locator('#resume-endless').click();
  await expect(page.locator('#level-title')).toContainText('Stage 2');
  expect((await state(page)).moveNumber).toBe(1);
});

test('the board is drawn at the density of the screen', async ({ browser, viewport }) => {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 3 });
  const page = await context.newPage();
  await page.goto('/?e2e=1');
  const canvas = page.locator('#stage canvas');
  await expect(canvas).toBeVisible();
  const { drawn, shown } = await canvas.evaluate((c: HTMLCanvasElement) => ({
    drawn: c.width,
    shown: c.getBoundingClientRect().width,
  }));
  expect(drawn / shown).toBeGreaterThan(2.5);
  // Taps land on the right cell at this density too.
  const slot = await point(page, { slot: 1 });
  await page.mouse.click(slot.x, slot.y);
  const cell = await point(page, { cell: 6 });
  await page.mouse.click(cell.x, cell.y);
  await page.mouse.click(cell.x, cell.y);
  expect((await state(page)).moveNumber).toBe(1);
  expect((await state(page)).board[6]).not.toBeNull();
  await context.close();
});

/** Text or controls of the visible screen that are cut off, overlap or leave the screen. */
const layoutFaults = (page: Page) =>
  page.evaluate(() => {
    const faults: string[] = [];
    const root = document.querySelector('.overlay:not([hidden]) .panel') ?? document.body;
    const shown = (sel: string) =>
      [...root.querySelectorAll<HTMLElement>(sel)].filter(
        (e) => e.getClientRects().length > 0 && !e.closest('.sr-only'),
      );
    if (root.scrollWidth > root.clientWidth) faults.push('sideways scroll');
    for (const e of shown('button, dt, dd, h2, #level-title, #hud-values span, #tools span')) {
      const r = e.getBoundingClientRect();
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
        faults.push(`cut off: ${e.textContent}`);
      if (r.right > innerWidth + 1 || r.left < -1) faults.push(`off screen: ${e.textContent}`);
    }
    const buttons = shown('button').map((e) => [e.textContent, e.getBoundingClientRect()] as const);
    buttons.forEach(([a, p], i) => {
      for (const [b, q] of buttons.slice(i + 1))
        if (
          p.left < q.right - 1 &&
          q.left < p.right - 1 &&
          p.top < q.bottom - 1 &&
          q.top < p.bottom - 1
        )
          faults.push(`overlap: ${a} / ${b}`);
    });
    return faults;
  });

for (const language of ['EN', 'HR']) {
  test(`${language}: result screens and tools fit, and tools never resize the board`, async ({
    page,
  }) => {
    await page.locator('#btn-settings').click();
    await page.locator('#settings-body .seg button', { hasText: language }).click();
    await page.locator('#settings-close').click();
    await openLevel(page, 30);
    expect(await layoutFaults(page)).toEqual([]);
    const { size } = await point(page, { cell: 0 });
    expect(size).toBeGreaterThanOrEqual(44);
    const owned = { server: 1, mitt: 1, spoon: 1, bin: 1 };
    const tools = {
      choosing: { grants: 1 },
      'choosing with tools in hand': { grants: 1, tools: owned },
      'tools in hand': { tools: owned },
      'plates revealed': { tools: { ...owned, server: 0, mitt: 0 }, revealed: 6 },
    };
    for (const [name, patch] of Object.entries(tools)) {
      await debugStart(page, { allowedTools: ['server', 'mitt', 'spoon', 'bin'], ...patch });
      expect(await layoutFaults(page), name).toEqual([]);
      expect((await point(page, { cell: 0 })).size, name).toBe(size);
    }

    // A loss with every button, once its report is in.
    await openLevel(page, 4);
    await debugStart(page, { queue: [], queueIndex: 0 });
    for (let i = 0; i < 3; i++) await playMove(page);
    await expect(page.locator('#result')).toBeVisible();
    await expect(page.locator('#result-actions button')).toHaveCount(6);
    expect(await layoutFaults(page)).toEqual([]);

    // A win with all three hats.
    await page.locator('#result-actions button').last().click();
    await page.locator('#level-grid .level-btn').nth(5).click();
    const { board, playable, columns } = await state(page);
    // The hats are counted by replaying the move on the level itself, so it needs a free cell there.
    const free = playable.map((p, i) => p && !board[i]);
    const cell = free.findIndex((f, i) => f && free[i - 1] && i % columns > 0);
    await debugStart(page, {
      board: board.map((_, i) => (i === cell - 1 ? { id: 'a', slices: [0, 0, 0] } : null)),
      tray: [{ id: 'b', slices: [0, 0, 0] }, null, null],
      orders: [{ kind: 'complete-any', count: 1 }],
      orderProgress: [{ value: 0, target: 1, complete: false }],
      score: 9900,
    });
    await playCmd(page, 0, Math.floor(cell / columns), cell % columns);
    await expect(page.locator('#result-hats')).toBeVisible();
    await expect(page.locator('#result-values')).toContainText('10000');
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test('level cells stay at least 44 px on a short phone screen', async ({ page, viewport }) => {
  await page.setViewportSize({ width: viewport!.width, height: 560 });
  // The tallest boards and the levels with the most orders.
  for (const number of [1, 6, 7, 16, 21, 25, 28, 30]) {
    await openLevel(page, number);
    const { size } = await point(page, { cell: 0 });
    expect(size, `level ${number}`).toBeGreaterThanOrEqual(44);
  }
});

test.describe('without a network', () => {
  test.use({ serviceWorkers: 'allow' });
  test('the stored game opens, plays and gives hints', async ({ page, context }) => {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 50));
    });
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#stage canvas')).toBeVisible();
    await playMove(page);
    expect((await state(page)).moveNumber).toBe(1);
    await page.locator('#btn-hint').click();
    await expect(page.locator('#coach')).toContainText('Hint 1/6');
  });
});
