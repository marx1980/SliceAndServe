import Phaser from 'phaser';
import type { GameSession } from '../../app/session';
import { FLAVORS, type FlavorDef } from '../../content/flavors';
import { comboLabel } from '../../content/comboLabels';
import { t } from '../../ui/strings';
import { sfx } from '../../ui/sound';
import { drawPlate, drawWedge } from '../rendering/plateRenderer';
import { boardBeforeEvents, takeSlices } from '../rendering/replay';
import { isLegal, previewMove } from '../rules/engine';
import type { EngineResult, GameState } from '../model/types';

export const LOGICAL_WIDTH = 360;
const PAD = 12;
/** Room for the tray, from roomy to tight. The tight one keeps board cells large on short screens. */
const TRAY_SIZES = [
  { radius: 40, gap: 28, foot: 18 },
  { radius: 34, gap: 18, foot: 14 },
  { radius: 30, gap: 12, foot: 10 },
] as const;
/** How long a finished cake takes from the board to its order. */
const SERVE_MS = 460;
/** Sharper than this is not visible, and costs memory. */
const MAX_RESOLUTION = 4;

export interface HintMarks {
  /** Cells to ring. */
  cells: number[];
  /** Tray slot to ring. */
  slot: number | null;
  /** Cell to mark as the recommended placement. */
  target: number | null;
  /** Numbered turn markers. */
  sequence: Array<{ cell: number; n: number }>;
}

export interface SceneHooks {
  /** Called whenever HUD-relevant scene state changes (selection, preview, level). */
  onChange(preview: EngineResult | null, selectedSlot: number | null): void;
  /** Called after a committed move with a short accessible description. */
  onMove(result: EngineResult): void;
  /** False while a dialog, a text field or a focused button should get the key instead. */
  acceptsKey(ev: KeyboardEvent): boolean;
  /** Called when a finished cake leaves the board, with its place on the page. */
  onServe(cake: { flavor: number; x: number; y: number; size: number; ms: number }): void;
  /** Called when a game key is used, so the board takes the focus from the last clicked button. */
  onGameKey(): void;
}

interface Layout {
  cs: number;
  x0: number;
  y0: number;
  plateR: number;
  trayR: number;
  trayY: number;
  height: number;
}

export class BoardScene extends Phaser.Scene {
  private gfx!: Phaser.GameObjects.Graphics;
  private layout!: Layout;
  /** Canvas pixels per logical unit. Follows the screen so the board stays sharp. */
  private resolution = 1;
  private flavors: FlavorDef[] = [];
  private selectedSlot: number | null = null;
  private previewCell: number | null = null;
  private cursorCell = 0;
  private pending: { slot: number; x: number; y: number; wasSelected: boolean } | null = null;
  private drag: { slot: number; x: number; y: number } | null = null;
  private fx: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  /** What the board shows while a move plays out: the slices per cell. The state is already final. */
  private view: (number[] | null)[] | null = null;
  /** Size of the plate in a cell while it pops, 1 at rest. */
  private readonly pops = new Map<number, number>();
  /** The cursor ring helps keyboard play only, so it shows after a game key and goes with a tap. */
  private keyboard = false;
  /** How long the running effects take, in milliseconds. */
  effectsMs = 0;
  private hint: HintMarks | null = null;
  private hintTexts: Phaser.GameObjects.Text[] = [];
  private picker: ((hit: { cell: number; slot: number }) => void) | null = null;
  private pickFrom: number | null = null;

  constructor(
    private readonly session: GameSession,
    private readonly hooks: SceneHooks,
  ) {
    super('board');
  }

  create(): void {
    this.gfx = this.add.graphics();
    this.input.on('pointerdown', this.onDown, this);
    this.input.on('pointermove', this.onMove, this);
    this.input.on('pointerup', this.onUp, this);
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.cameras.main.setOrigin(0, 0);
    this.loadLevel();
    // Phaser only polls its parent twice a second, which left the old board size over the controls.
    const stage = this.stage();
    if (stage && typeof ResizeObserver !== 'undefined')
      new ResizeObserver(() => this.fit()).observe(stage);
  }

  private stage(): HTMLElement | null {
    return this.game.canvas.parentElement;
  }

  /** Lays the board out again when the space for it changed. */
  private fit(): void {
    const before = `${this.layout.height}/${this.resolution}`;
    this.computeLayout();
    if (before === `${this.layout.height}/${this.resolution}`) {
      this.scale.refresh();
      return;
    }
    this.stopEffects();
    this.setHintMarks(this.hint);
  }

  /** Called by the app whenever a level starts or restarts. */
  loadLevel(): void {
    this.flavors = this.session.level.flavors.map(
      (id) => FLAVORS[id] ?? (FLAVORS['strawberry'] as FlavorDef),
    );
    this.selectedSlot = null;
    this.previewCell = null;
    this.drag = null;
    this.pending = null;
    this.cursorCell = this.firstPlayable();
    this.computeLayout();
    this.stopEffects();
    this.setHintMarks(null);
    this.render();
    this.notify();
  }

  private firstPlayable(): number {
    const s = this.session.state;
    const i = s.playable.findIndex((p, idx) => p && s.board[idx] === null);
    return i < 0 ? 0 : i;
  }

  private computeLayout(): void {
    const s = this.session.state;
    const cs = Math.min(76, Math.floor((LOGICAL_WIDTH - 2 * PAD) / s.columns));
    const x0 = (LOGICAL_WIDTH - cs * s.columns) / 2;
    const y0 = PAD;
    const boardH = cs * s.rows;
    const box = this.stage()?.getBoundingClientRect();
    const room = box && box.width > 0 ? (box.height / box.width) * LOGICAL_WIDTH : Infinity;
    const sizes = TRAY_SIZES.map((t) => ({
      ...t,
      height: y0 + boardH + t.gap + 2 * t.radius + t.foot,
    }));
    const tray =
      sizes.find((t) => t.height <= room) ?? (sizes[sizes.length - 1] as (typeof sizes)[0]);
    const { height } = tray;
    const trayY = y0 + boardH + tray.gap + tray.radius;
    this.layout = { cs, x0, y0, plateR: cs * 0.44, trayR: tray.radius, trayY, height };

    const width = box ? Math.min(box.width, (box.height * LOGICAL_WIDTH) / height) : 0;
    const pixels = (width * (window.devicePixelRatio || 1)) / LOGICAL_WIDTH;
    this.resolution = Math.min(MAX_RESOLUTION, Math.max(1, pixels));
    this.scale.setGameSize(
      Math.round(LOGICAL_WIDTH * this.resolution),
      Math.round(height * this.resolution),
    );
    this.scale.refresh();
    this.cameras.main.setZoom(this.resolution);
  }

  /** Pointer position in logical units. */
  private at(p: Phaser.Input.Pointer): { x: number; y: number } {
    return { x: p.x / this.resolution, y: p.y / this.resolution };
  }

  /** Page coordinates of a board cell or tray slot, for end-to-end tests. */
  pagePoint(target: { cell: number } | { slot: number }): { x: number; y: number; size: number } {
    const box = this.game.canvas.getBoundingClientRect();
    const k = box.width / LOGICAL_WIDTH;
    const p = 'cell' in target ? this.cellCenter(target.cell) : this.slotCenter(target.slot);
    const size = ('cell' in target ? this.layout.cs : 2 * this.layout.trayR) * k;
    return { x: box.x + p.x * k, y: box.y + p.y * k, size };
  }

  private cellCenter(cell: number): { x: number; y: number } {
    const s = this.session.state;
    const { cs, x0, y0 } = this.layout;
    return {
      x: x0 + (cell % s.columns) * cs + cs / 2,
      y: y0 + Math.floor(cell / s.columns) * cs + cs / 2,
    };
  }

  private slotCenter(slot: number): { x: number; y: number } {
    return {
      x: (LOGICAL_WIDTH * (slot + 0.5)) / this.session.state.ruleset.traySize,
      y: this.layout.trayY,
    };
  }

  private cellAt(x: number, y: number): number {
    const s = this.session.state;
    const { cs, x0, y0 } = this.layout;
    const c = Math.floor((x - x0) / cs);
    const r = Math.floor((y - y0) / cs);
    if (c < 0 || r < 0 || c >= s.columns || r >= s.rows) return -1;
    const idx = r * s.columns + c;
    return s.playable[idx] ? idx : -1;
  }

  private slotAt(x: number, y: number): number {
    const s = this.session.state;
    for (let i = 0; i < s.tray.length; i++) {
      const c = this.slotCenter(i);
      if (s.tray[i] && Math.hypot(x - c.x, y - c.y) <= this.layout.trayR + 10) return i;
    }
    return -1;
  }

  private get lang() {
    return this.session.settings.language;
  }

  private speed(): number {
    const a = this.session.settings.animation;
    return a === 'off' ? 0 : a === 'fast' ? 0.5 : 1;
  }

  /** The tray slot of the plate in hand. */
  get inHand(): number | null {
    return this.selectedSlot;
  }

  // ---- input -------------------------------------------------------------------------------

  /** Routes the next taps to `fn` (for earned tools) instead of placing plates. */
  beginPick(fn: (hit: { cell: number; slot: number }) => void): void {
    this.cancelSelection();
    this.picker = fn;
  }

  endPick(): void {
    this.picker = null;
    this.pickFrom = null;
    this.render();
  }

  /** Highlights the plate a tool will act on. */
  markPicked(cell: number | null): void {
    this.pickFrom = cell;
    this.render();
  }

  private onDown(p: Phaser.Input.Pointer): void {
    sfx.unlock();
    this.keyboard = false;
    if (this.session.state.status !== 'playing') return;
    const { x, y } = this.at(p);
    if (this.picker) {
      this.picker({ cell: this.cellAt(x, y), slot: this.slotAt(x, y) });
      return;
    }
    const slot = this.slotAt(x, y);
    if (slot >= 0) {
      this.pending = { slot, x, y, wasSelected: this.selectedSlot === slot };
      this.selectedSlot = slot;
      this.previewCell = null;
      this.render();
      this.notify();
      return;
    }
    const cell = this.cellAt(x, y);
    if (cell < 0 || this.selectedSlot === null) {
      if (cell >= 0) this.cursorCell = cell;
      this.previewCell = null;
      this.render();
      this.notify();
      return;
    }
    this.cursorCell = cell;
    if (!this.isEmptyLegal(this.selectedSlot, cell)) {
      this.previewCell = null;
    } else if (!this.session.settings.confirmPlacement || this.previewCell === cell) {
      this.commit(this.selectedSlot, cell, true);
      return;
    } else {
      this.previewCell = cell;
    }
    this.render();
    this.notify();
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (this.pending && p.isDown) {
      const { x, y } = this.at(p);
      if (!this.drag && Math.hypot(x - this.pending.x, y - this.pending.y) > 10) {
        this.drag = { slot: this.pending.slot, x, y };
      }
      if (this.drag) {
        this.drag.x = x;
        this.drag.y = y;
        const cell = this.cellAt(x, y);
        this.previewCell = cell >= 0 && this.isEmptyLegal(this.drag.slot, cell) ? cell : null;
        this.render();
        this.notify();
      }
    }
  }

  private onUp(): void {
    const pending = this.pending;
    const drag = this.drag;
    this.pending = null;
    this.drag = null;
    if (!pending) return;
    if (drag) {
      if (this.previewCell !== null) {
        this.commit(drag.slot, this.previewCell);
        return;
      }
      this.previewCell = null;
    } else if (pending.wasSelected) {
      // Tapping the selected plate again cancels the selection.
      this.selectedSlot = null;
      this.previewCell = null;
    }
    this.render();
    this.notify();
  }

  private onKey(ev: KeyboardEvent): void {
    if (!this.hooks.acceptsKey(ev)) return;
    const s = this.session.state;
    const key = ev.key;
    if (key === 'z' || key === 'Z' || key === 'Backspace') {
      this.session.undo();
      return;
    }
    if (s.status !== 'playing') return;
    const num = Number(key);
    if (num >= 1 && num <= s.tray.length && s.tray[num - 1]) {
      this.selectedSlot = num - 1;
      this.previewCell = this.isEmptyLegal(num - 1, this.cursorCell) ? this.cursorCell : null;
    } else if (key === 'Escape') {
      this.selectedSlot = null;
      this.previewCell = null;
    } else if (key.startsWith('Arrow')) {
      ev.preventDefault();
      this.moveCursor(key);
      if (this.selectedSlot !== null && this.isEmptyLegal(this.selectedSlot, this.cursorCell)) {
        this.previewCell = this.cursorCell;
      } else this.previewCell = null;
    } else if (key === 'Enter' || key === ' ') {
      ev.preventDefault();
      this.confirmPreview();
      return;
    } else return;
    this.keyboard = true;
    this.hooks.onGameKey();
    this.render();
    this.notify();
  }

  private moveCursor(key: string): void {
    const s = this.session.state;
    let r = Math.floor(this.cursorCell / s.columns);
    let c = this.cursorCell % s.columns;
    const dr = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
    const dc = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
    for (let step = 0; step < s.rows + s.columns; step++) {
      r = Math.max(0, Math.min(s.rows - 1, r + dr));
      c = Math.max(0, Math.min(s.columns - 1, c + dc));
      if (s.playable[r * s.columns + c]) break;
    }
    this.cursorCell = r * s.columns + c;
  }

  private isEmptyLegal(slot: number, cell: number): boolean {
    const s = this.session.state;
    const cmd = { slot, row: Math.floor(cell / s.columns), column: cell % s.columns };
    return isLegal(s, cmd) && this.session.permits(cmd);
  }

  /** Place the selected plate at the previewed cell. */
  confirmPreview(): void {
    if (this.selectedSlot === null || this.previewCell === null) return;
    this.commit(this.selectedSlot, this.previewCell, true);
  }

  cancelSelection(): void {
    this.selectedSlot = null;
    this.previewCell = null;
    this.render();
    this.notify();
  }

  /** Called after undo, scrubbing or restart so the scene drops stale selection. */
  refresh(result?: EngineResult): void {
    this.selectedSlot = null;
    this.previewCell = null;
    this.stopEffects();
    if (result) this.playEffects(result);
    this.render();
    this.notify();
  }

  /** Play a command as if the player made it (demonstrations and alternatives). */
  playCommand(cmd: { slot: number; row: number; column: number }): void {
    const s = this.session.state;
    this.commit(cmd.slot, cmd.row * s.columns + cmd.column);
  }

  setHintMarks(marks: HintMarks | null): void {
    for (const t of this.hintTexts) t.destroy();
    this.hintTexts = [];
    this.hint = marks;
    if (marks) {
      for (const m of marks.sequence) {
        const c = this.cellCenter(m.cell);
        const text = this.add
          .text(c.x, c.y, String(m.n), {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#ffffff',
          })
          .setResolution(this.resolution)
          .setOrigin(0.5)
          .setDepth(5);
        this.hintTexts.push(text);
      }
    }
    this.render();
  }

  /** Plays a move. With `keep` the next plate is in hand at once, so a move takes two taps. */
  private commit(slot: number, cell: number, keep = false): void {
    const s = this.session.state;
    const result = this.session.place({
      slot,
      row: Math.floor(cell / s.columns),
      column: cell % s.columns,
    });
    const { tray, status } = result.nextState;
    const next = tray[slot] ? slot : tray.findIndex((p) => p !== null);
    const goOn = keep && status === 'playing' && !this.session.tutorial;
    this.selectedSlot = goOn && next >= 0 ? next : null;
    this.previewCell = null;
    this.cursorCell = cell;
    this.stopEffects();
    this.playEffects(result);
    this.render();
    this.hooks.onMove(result);
    this.notify();
  }

  private notify(): void {
    let preview: EngineResult | null = null;
    const s = this.session.state;
    if (this.selectedSlot !== null && this.previewCell !== null) {
      preview = previewMove(s, {
        slot: this.selectedSlot,
        row: Math.floor(this.previewCell / s.columns),
        column: this.previewCell % s.columns,
      });
    }
    this.hooks.onChange(preview, this.selectedSlot);
  }

  // ---- drawing -----------------------------------------------------------------------------

  private render(): void {
    const g = this.gfx;
    g.clear();
    const s = this.session.state;
    const { cs, x0, y0, plateR, trayR } = this.layout;

    for (let i = 0; i < s.board.length; i++) {
      if (!s.playable[i]) continue;
      const x = x0 + (i % s.columns) * cs;
      const y = y0 + Math.floor(i / s.columns) * cs;
      const empty = s.board[i] === null;
      const highlight = this.selectedSlot !== null && empty;
      const pastel = this.session.settings.plateTheme === 'pastel';
      g.fillStyle(highlight ? 0xfff0c2 : pastel ? 0xf6e3ec : 0xefe3cc, 1);
      g.fillRoundedRect(x + 3, y + 3, cs - 6, cs - 6, 10);
      g.lineStyle(highlight ? 3 : 1.5, highlight ? 0xe0a030 : pastel ? 0xe2b9cc : 0xd2c1a0, 1);
      g.strokeRoundedRect(x + 3, y + 3, cs - 6, cs - 6, 10);
    }

    if (this.pickFrom !== null && s.playable[this.pickFrom]) {
      const x = x0 + (this.pickFrom % s.columns) * cs;
      const y = y0 + Math.floor(this.pickFrom / s.columns) * cs;
      g.lineStyle(4, 0xc2410c, 1);
      g.strokeRoundedRect(x + 1, y + 1, cs - 2, cs - 2, 12);
    }

    // Keyboard cursor (visible focus).
    if (this.keyboard && s.playable[this.cursorCell]) {
      const x = x0 + (this.cursorCell % s.columns) * cs;
      const y = y0 + Math.floor(this.cursorCell / s.columns) * cs;
      g.lineStyle(3, 0x2d6cdf, 1);
      g.strokeRoundedRect(x + 1, y + 1, cs - 2, cs - 2, 12);
    }

    for (let i = 0; i < s.board.length; i++) {
      const slices = this.view ? this.view[i] : s.board[i]?.slices;
      if (!slices) continue;
      const c = this.cellCenter(i);
      drawPlate(g, c.x, c.y, plateR * (this.pops.get(i) ?? 1), slices, this.flavors);
    }

    // Tray.
    for (let i = 0; i < s.tray.length; i++) {
      const c = this.slotCenter(i);
      const p = s.tray[i];
      g.fillStyle(0x000000, 0.06);
      g.fillCircle(c.x, c.y + 3, trayR + 8);
      if (!p) continue;
      const selected = this.selectedSlot === i;
      const dragging = this.drag?.slot === i;
      if (dragging) {
        g.lineStyle(2, 0xcdbfa6, 0.4);
        g.strokeCircle(c.x, c.y, trayR);
        continue;
      }
      if (selected) {
        g.lineStyle(4, 0x2d6cdf, 1);
        g.strokeCircle(c.x, c.y, trayR + 6);
      }
      drawPlate(g, c.x, c.y, trayR, p.slices, this.flavors);
    }

    this.drawHint(g);
    this.drawPreview(g);

    if (this.drag) {
      const p = s.tray[this.drag.slot];
      if (p) drawPlate(g, this.drag.x, this.drag.y - 18, plateR + 6, p.slices, this.flavors);
    }
  }

  private drawHint(g: Phaser.GameObjects.Graphics): void {
    const h = this.hint;
    if (!h) return;
    const { plateR, trayR } = this.layout;
    for (const cell of h.cells) {
      const c = this.cellCenter(cell);
      g.lineStyle(4, 0x8e44ad, 1);
      g.strokeCircle(c.x, c.y, plateR + 7);
    }
    if (h.target !== null) {
      const c = this.cellCenter(h.target);
      g.fillStyle(0x8e44ad, 0.18);
      g.fillCircle(c.x, c.y, plateR + 7);
      g.lineStyle(4, 0x8e44ad, 1);
      g.strokeCircle(c.x, c.y, plateR + 7);
    }
    if (h.slot !== null) {
      const c = this.slotCenter(h.slot);
      g.lineStyle(4, 0x8e44ad, 1);
      g.strokeCircle(c.x, c.y, trayR + 10);
    }
    for (const m of h.sequence) {
      const c = this.cellCenter(m.cell);
      g.fillStyle(0x8e44ad, 0.9);
      g.fillCircle(c.x, c.y, 15);
    }
  }

  private drawPreview(g: Phaser.GameObjects.Graphics): void {
    const s = this.session.state;
    if (this.selectedSlot === null || this.previewCell === null) return;
    const result = previewMove(s, {
      slot: this.selectedSlot,
      row: Math.floor(this.previewCell / s.columns),
      column: this.previewCell % s.columns,
    });
    if (!result) return;
    const { plateR } = this.layout;
    const plate = s.tray[this.selectedSlot];
    const pc = this.cellCenter(this.previewCell);
    if (plate) drawPlate(g, pc.x, pc.y, plateR, plate.slices, this.flavors, { alpha: 0.6 });
    for (const cell of result.analysis.interactingCells) {
      const c = this.cellCenter(cell);
      g.lineStyle(3, 0x2d9d5a, 0.9);
      g.strokeCircle(c.x, c.y, plateR + 4);
    }
    for (const e of result.events) {
      if (e.type === 'transfer') {
        const a = this.cellCenter(e.fromCell);
        const b = this.cellCenter(e.toCell);
        this.arrow(g, a.x, a.y, b.x, b.y);
      }
      if (e.type === 'cake-complete') {
        const c = this.cellCenter(e.cell);
        g.lineStyle(4, 0xe0a030, 1);
        g.strokeCircle(c.x, c.y, plateR + 8);
      }
    }
  }

  private arrow(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ): void {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const r = this.layout.plateR * 0.55;
    const sx = x1 + Math.cos(ang) * r;
    const sy = y1 + Math.sin(ang) * r;
    const ex = x2 - Math.cos(ang) * r;
    const ey = y2 - Math.sin(ang) * r;
    g.lineStyle(3, 0x1f6f43, 0.95);
    g.lineBetween(sx, sy, ex, ey);
    g.fillStyle(0x1f6f43, 0.95);
    g.fillTriangle(
      ex,
      ey,
      ex - Math.cos(ang - 0.45) * 9,
      ey - Math.sin(ang - 0.45) * 9,
      ex - Math.cos(ang + 0.45) * 9,
      ey - Math.sin(ang + 0.45) * 9,
    );
  }

  // ---- effects (cosmetic only; state is already final) ------------------------------------

  /** Drops all running effects, so the board shows the state as it is. */
  private stopEffects(): void {
    for (const timer of this.timers) timer.remove();
    this.timers = [];
    this.tweens.killAll();
    for (const o of this.fx) o.destroy();
    this.fx = [];
    this.view = null;
    this.pops.clear();
    this.effectsMs = 0;
  }

  private after(ms: number, fn: () => void): void {
    if (ms <= 0) fn();
    else this.timers.push(this.time.delayedCall(ms, fn));
  }

  /**
   * Plays a move back on a copy of the board: slices travel one group after another, a full cake
   * pops and holds, then leaves for its order.
   */
  private playEffects(result: EngineResult): void {
    const k = this.speed();
    const { combo } = result.analysis;
    sfx.place();
    if (k === 0) {
      if (result.analysis.cakesCompleted > 0) this.celebrate(combo);
      this.playEnding(result, 0);
      return;
    }
    const view = boardBeforeEvents(result);
    this.view = view;
    const placed = result.events.find((e) => e.type === 'placed');
    if (placed?.type === 'placed') this.pop(placed.cell, 1.14, 1, 160 * k);

    const travel = 210 * k;
    /** When the slices that head for a cell have all arrived. */
    const settled = new Map<number, number>();
    let t = 60 * k;
    let end = t;
    let lastCake = 0;
    let wave = 1;
    for (const e of result.events) {
      if (e.type !== 'transfer' && e.type !== 'cake-complete') continue;
      if (e.wave !== wave) {
        wave = e.wave;
        t = end;
      }
      if (e.type === 'transfer') {
        const start = Math.max(t, settled.get(e.fromCell) ?? 0);
        const arrive = start + travel;
        this.after(start, () => {
          view[e.fromCell] = takeSlices(view[e.fromCell], e.flavor, e.count);
          this.render();
          this.flySlices(e.fromCell, e.toCell, e.flavor, e.count, travel);
        });
        this.after(arrive, () => {
          view[e.toCell] = [
            ...(view[e.toCell] ?? []),
            ...Array<number>(e.count).fill(e.flavor),
          ].sort((a, b) => a - b);
          sfx.transfer();
          this.render();
        });
        settled.set(e.toCell, Math.max(settled.get(e.toCell) ?? 0, arrive));
        t = start + 90 * k;
        end = Math.max(end, arrive);
      } else {
        const start = Math.max(t, settled.get(e.cell) ?? 0);
        const leave = start + 380 * k;
        this.after(start, () => {
          this.celebrate(e.combo);
          this.burst(e.cell, e.flavor);
          this.pop(e.cell, 1.18, 1.06, 260 * k);
        });
        this.after(leave, () => {
          view[e.cell] = null;
          this.pops.delete(e.cell);
          this.render();
          this.hooks.onServe({
            ...this.pagePoint({ cell: e.cell }),
            flavor: e.flavor,
            ms: SERVE_MS * k,
          });
        });
        lastCake = start;
        t = start + 120 * k;
        end = Math.max(end, leave);
      }
    }
    const label = comboLabel(combo, this.lang);
    if (label) this.after(lastCake + 100 * k, () => this.popText(label));
    this.after(end, () => {
      this.view = null;
      this.render();
    });
    this.effectsMs = end + (result.analysis.cakesCompleted > 0 ? SERVE_MS * k : 0);
    this.playEnding(result, this.effectsMs);
  }

  private playEnding(result: EngineResult, ms: number): void {
    if (result.nextState.status === 'won') this.after(ms, () => sfx.win());
    else if (result.nextState.status === 'lost') this.after(ms, () => sfx.lose());
  }

  /** Sound and a short buzz for a finished cake. */
  private celebrate(combo: number): void {
    sfx.cake(combo);
    if (this.session.settings.vibration) navigator.vibrate?.(20);
  }

  /** Lets the plate in a cell jump to `peak` times its size and settle at `rest`. */
  private pop(cell: number, peak: number, rest: number, ms: number): void {
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: ms,
      onUpdate: (tween) => {
        const x = tween.getValue() ?? 1;
        const size =
          x < 0.4 ? 1 + (peak - 1) * (x / 0.4) : peak + (rest - peak) * ((x - 0.4) / 0.6);
        this.pops.set(cell, size);
        this.render();
      },
    });
  }

  /** The slices keep the places on the way that they get on the plate where they land. */
  private flySlices(from: number, to: number, flavor: number, count: number, ms: number): void {
    const a = this.cellCenter(from);
    const b = this.cellCenter(to);
    const def = this.flavors[flavor];
    if (!def) return;
    const there = this.view?.[to] ?? [];
    const first = there.filter((f) => f <= flavor).length;
    const g = this.add.graphics({ x: a.x, y: a.y }).setDepth(3);
    for (let i = 0; i < count; i++) drawWedge(g, 0, 0, this.layout.plateR, first + i, def);
    this.fx.push(g);
    this.tweens.add({
      targets: g,
      x: b.x,
      y: b.y,
      duration: ms,
      ease: 'Sine.easeInOut',
      onComplete: () => g.destroy(),
    });
  }

  private burst(cell: number, flavor: number): void {
    const c = this.cellCenter(cell);
    const color = this.flavors[flavor]?.color ?? 0xffffff;
    const ring = this.add
      .circle(c.x, c.y, this.layout.plateR * 0.6, color, 0.5)
      .setStrokeStyle(3, 0xffffff);
    this.fx.push(ring);
    this.tweens.add({
      targets: ring,
      scale: 1.9,
      alpha: { from: 0.9, to: 0 },
      duration: 380,
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const crumb = this.add.circle(c.x, c.y, 3, i % 2 ? 0xffd166 : color);
      this.fx.push(crumb);
      this.tweens.add({
        targets: crumb,
        x: c.x + Math.cos(ang) * this.layout.cs * 0.7,
        y: c.y + Math.sin(ang) * this.layout.cs * 0.7,
        duration: 420,
        alpha: 0,
        onComplete: () => crumb.destroy(),
      });
    }
  }

  private popText(text: string): void {
    const { height } = this.layout;
    const label = this.add
      .text(LOGICAL_WIDTH / 2, height * 0.4, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#a85a00',
        strokeThickness: 6,
      })
      .setResolution(this.resolution)
      .setOrigin(0.5)
      .setDepth(4);
    this.fx.push(label);
    this.tweens.add({
      targets: label,
      alpha: { from: 1, to: 0 },
      y: label.y - 30,
      duration: 900,
      onComplete: () => label.destroy(),
    });
  }
}

/** Plain-text board description for screen readers. */
export function describeBoard(state: GameState, flavorNames: string[], lang: 'en' | 'hr'): string {
  const rows: string[] = [];
  for (let r = 0; r < state.rows; r++) {
    const cells: string[] = [];
    for (let c = 0; c < state.columns; c++) {
      const idx = r * state.columns + c;
      if (!state.playable[idx]) continue;
      const p = state.board[idx];
      cells.push(p ? describePlate(p.slices, flavorNames) : t(lang, 'empty'));
    }
    rows.push(`${r + 1}: ${cells.join(', ')}`);
  }
  return rows.join('. ');
}

export function describePlate(slices: readonly number[], flavorNames: string[]): string {
  const counts = new Map<number, number>();
  for (const f of slices) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts.entries()].map(([f, n]) => `${flavorNames[f] ?? f} ${n}`).join(' ');
}
