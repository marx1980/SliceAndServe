import { NO_TOOLS, TOOL_IDS } from '../game/model/types';
import type {
  ToolId,
  ModeId,
  PuzzleMode,
  Command,
  LevelDefinition,
  EngineResult,
  GameState,
  PlacePlateCommand,
  ToolCommand,
} from '../game/model/types';
import { masteryMet } from '../game/progression/mastery';
import { levelHash } from '../game/analysis/receipt';
import { dialogueFor, type DialogueLine } from '../content/dialogue';
import { isToolCommand, sameCommand } from '../game/rules/apply';
import { createInitialState } from '../game/generation/expand';
import { History } from '../game/history/history';
import { LEVELS } from '../content/levels';
import { LESSONS, lessonById, type Lesson } from '../content/tutorials';
import { RECIPES, type DailyRecipe } from '../content/recipes';
import { endlessLevel } from '../game/modes/generate';
import { activePuzzle } from './puzzles';
import { allHats, dailyRecipes, openPieces } from './rewards';
import {
  clearSuspended,
  loadProgress,
  loadSuspended,
  saveSuspended,
  loadSettings,
  recordWin,
  recordModeWin,
  saveProgress,
  saveSettings,
  type EndlessRun,
  type ModeProgress,
  type Progress,
  type Settings,
} from '../save/storage';

export interface SessionEvent {
  kind: 'level' | 'move' | 'undo' | 'seek' | 'restart' | 'settings';
  result?: EngineResult;
}

type Listener = (e: SessionEvent) => void;

/** What the last win earned, for the result screen. */
export interface WinReward {
  /** Results that beat an earlier win. A first win has nothing to beat. */
  better: { moves: boolean; score: boolean; streak: boolean };
  recipe: DailyRecipe | null;
  /** Ids of the bakery area and the decoration this win opened. */
  opened: string[];
  /** Hats this win added to the total. */
  hats: number;
  /** Cakes served in this game. */
  cakes: number;
  /** This Daily Bake was won for the first time and put a slice on the daily cake. */
  newSlice: boolean;
}

/** Where Continue on the home screen leads: back to the game on the board, or to a level. */
export type ContinueTarget = { kind: 'resume' } | { kind: 'level'; id: string };

/** Glue between the rules engine, history, settings and save data. No rendering here. */
export class GameSession {
  settings: Settings = loadSettings();
  progress: Progress = loadProgress();
  level: LevelDefinition = LEVELS[0] as LevelDefinition;
  history: History;
  /** Which mode the current puzzle belongs to. */
  mode: ModeId = 'campaign';
  /** Running Endless Service session: seed, stage and score banked from cleared stages. */
  endless: EndlessRun = { seed: '', stage: 0, banked: 0 };
  /** Running tutorial lesson and the index of the step the player must do next. */
  tutorial: { lesson: Lesson; step: number } | null = null;
  reward: WinReward | null = null;
  private listeners: Listener[] = [];

  constructor() {
    const last = LEVELS.find((l) => l.id === this.progress.lastLevel);
    if (last) this.level = last;
    const { active, endless } = this.progress.modes;
    const puzzle = activePuzzle(this.progress.modes);
    if (active && puzzle) {
      this.level = puzzle;
      this.mode = active.mode;
      if (active.mode === 'endless' && endless.run) this.endless = endless.run;
    }
    this.history = this.restoreOrNew(this.level);
  }

  private updateModes(patch: Partial<ModeProgress>): void {
    this.progress = { ...this.progress, modes: { ...this.progress.modes, ...patch } };
    saveProgress(this.progress);
  }

  /** The run to resume: this stage, or the next one as soon as this one is cleared. */
  private get endlessRun(): EndlessRun {
    const { seed, stage, banked } = this.endless;
    return this.state.status === 'won'
      ? { seed, stage: stage + 1, banked: banked + this.state.score }
      : this.endless;
  }

  /** Resumes the saved timeline for a level when it still fits, otherwise starts fresh. */
  private restoreOrNew(level: LevelDefinition): History {
    const initial = this.newState(level);
    const saved = loadSuspended(level.id);
    if (
      saved &&
      saved.levelHash === levelHash(level) &&
      saved.trayMode === this.settings.trayMode
    ) {
      const restored = History.restore(initial, saved.history);
      if (restored && restored.current.status === 'playing') return restored;
    }
    clearSuspended(level.id);
    return new History(initial);
  }

  /** Autosave after every stable state change. A finished or untouched timeline is not stored. */
  private suspend(): void {
    if (this.mode === 'tutorial') return;
    // Going back into a cleared stage makes it the one to resume.
    const run = this.endlessRun;
    const { endless } = this.progress.modes;
    if (this.mode === 'endless' && endless.run?.stage !== run.stage)
      this.updateModes({ endless: { ...endless, run } });
    const h = this.history;
    if (h.length <= 1 && h.cursorId === 0) {
      clearSuspended(this.level.id);
      return;
    }
    saveSuspended({
      schemaVersion: 1,
      levelId: this.level.id,
      levelHash: levelHash(this.level),
      trayMode: this.settings.trayMode,
      history: h.serialize(),
      savedAt: Date.now(),
    });
  }

  /** A game that is under way: at least one move made and not over. */
  get inProgress(): boolean {
    return this.mode !== 'tutorial' && this.history.length > 1 && this.state.status === 'playing';
  }

  /** The game on the board while it is under way, else the next level not won yet. */
  get continueTarget(): ContinueTarget {
    if (this.inProgress) return { kind: 'resume' };
    const won = (id: string): boolean => this.progress.levels[id]?.completed === true;
    const last = LEVELS.findIndex((l) => l.id === this.progress.lastLevel);
    const open = [...LEVELS.slice(Math.max(0, last)), ...LEVELS].find((l) => !won(l.id));
    return { kind: 'level', id: open?.id ?? this.progress.lastLevel };
  }

  private newState(level: LevelDefinition): GameState {
    const base = createInitialState(level, { trayMode: this.settings.trayMode });
    return this.tutorial?.lesson.grants ? { ...base, grants: this.tutorial.lesson.grants } : base;
  }

  get state(): GameState {
    return this.history.current;
  }

  subscribe(fn: Listener): void {
    this.listeners.push(fn);
  }

  private emit(e: SessionEvent): void {
    for (const l of this.listeners) l(e);
  }

  startLevel(id: string): void {
    this.level = LEVELS.find((l) => l.id === id) ?? (LEVELS[0] as LevelDefinition);
    this.mode = 'campaign';
    this.tutorial = null;
    this.history = this.restoreOrNew(this.level);
    this.progress = { ...this.progress, lastLevel: this.level.id };
    this.updateModes({ active: null });
    this.emit({ kind: 'level' });
  }

  /** Starts any non-campaign puzzle. Its timeline autosaves under the puzzle id like campaign levels. */
  startPuzzle(level: LevelDefinition, mode: PuzzleMode): void {
    this.updateModes({ active: { mode, levelId: level.id } });
    this.level = level;
    this.mode = mode;
    this.tutorial = null;
    this.history = this.restoreOrNew(level);
    this.emit({ kind: 'level' });
  }

  startEndless(seed: string, stage = 1, banked = 0): void {
    this.endless = { seed, stage, banked };
    this.updateModes({
      endless: { ...this.progress.modes.endless, lastSeed: seed, run: this.endless },
    });
    this.startPuzzle(endlessLevel(seed, stage), 'endless');
  }

  /** Back to the saved run, at the stage it had reached. */
  resumeEndless(): void {
    const run = this.progress.modes.endless.run;
    if (run) this.startEndless(run.seed, run.stage, run.banked);
  }

  nextEndless(): void {
    this.startEndless(
      this.endless.seed,
      this.endless.stage + 1,
      this.endless.banked + this.state.score,
    );
  }

  startTutorial(id: string): void {
    const lesson = lessonById(id) ?? (LESSONS[0] as Lesson);
    this.level = lesson.level;
    this.mode = 'tutorial';
    this.tutorial = { lesson, step: 0 };
    this.history = new History(this.newState(lesson.level));
    this.emit({ kind: 'level' });
  }

  nextLessonId(): string | null {
    if (!this.tutorial) return null;
    const i = LESSONS.findIndex((l) => l.id === this.tutorial?.lesson.id);
    return LESSONS[i + 1]?.id ?? null;
  }

  /** The step the player must do next, or null outside a lesson or after the last step. */
  get tutorialStep(): Lesson['steps'][number] | null {
    return this.tutorial ? (this.tutorial.lesson.steps[this.tutorial.step] ?? null) : null;
  }

  /** During a lesson only the scripted command is allowed. */
  permits(cmd: Command): boolean {
    if (!this.tutorial) return true;
    const step = this.tutorialStep;
    return step?.kind === 'play' && sameCommand(step.cmd, cmd);
  }

  /** Advance past a non-command step (Hint button). */
  tutorialAction(kind: 'hint' | 'undo'): boolean {
    if (this.tutorialStep?.kind !== kind || !this.tutorial) return false;
    this.tutorial = { ...this.tutorial, step: this.tutorial.step + 1 };
    return true;
  }

  nextLevelId(): string | null {
    if (this.mode !== 'campaign') return null;
    const i = LEVELS.findIndex((l) => l.id === this.level.id);
    return LEVELS[i + 1]?.id ?? null;
  }

  place(cmd: PlacePlateCommand): EngineResult {
    return this.act(cmd);
  }

  useTool(cmd: ToolCommand): EngineResult {
    return this.act(cmd);
  }

  private act(cmd: Command): EngineResult {
    if (!this.permits(cmd)) throw new Error('Not part of this lesson');
    const result = this.history.play(cmd);
    if (this.tutorial) this.tutorial = { ...this.tutorial, step: this.tutorial.step + 1 };
    if (result.nextState.status === 'won') {
      this.recordWinFor(result.nextState);
      clearSuspended(this.level.id);
    } else {
      this.suspend();
    }
    this.emit({ kind: 'move', result });
    return result;
  }

  /** Whose turn it is in Pass-the-Cake (0 or 1). Derived from the active timeline, so undo hands the turn back. */
  passPlayer(): number {
    return this.history.moves.filter((m) => !isToolCommand(m)).length % 2;
  }

  /** True for Pass-the-Cake puzzles where each earned tool belongs to the player who earned it. */
  get separateTools(): boolean {
    return this.mode === 'pass' && this.level.id.endsWith('-s');
  }

  /**
   * Grants and tools per player, derived from the timeline: a grant belongs to the player whose move
   * earned it, and the tool they choose or use comes out of their own pool. The sums always equal
   * the shared inventory the rules engine keeps.
   */
  toolPools(): Array<{ grants: number; tools: Record<ToolId, number> }> {
    const pools = [0, 1].map(() => ({
      grants: 0,
      tools: { ...NO_TOOLS } as Record<ToolId, number>,
    }));
    const states = this.history.statesToCursor();
    const first = states[0] as GameState;
    (pools[0] as (typeof pools)[number]).grants += first.grants; // only non-zero in test setups
    for (const tool of TOOL_IDS)
      (pools[0] as (typeof pools)[number]).tools[tool] += first.tools[tool];
    let placements = 0;
    this.history.moves.forEach((m, i) => {
      const a = states[i] as GameState;
      const b = states[i + 1] as GameState;
      const mine = pools[placements % 2] as (typeof pools)[number];
      if (isToolCommand(m)) {
        if (m.tool === 'grant') {
          mine.grants -= 1;
          mine.tools[m.choose] += 1;
        } else mine.tools[m.tool] -= 1;
        mine.grants += Math.max(0, b.grants - a.grants + (m.tool === 'grant' ? 1 : 0));
      } else {
        mine.grants += Math.max(0, b.grants - a.grants);
        placements++;
      }
    });
    return pools;
  }

  /** What the player to move may spend. With shared tools that is the whole inventory. */
  availableTools(): { grants: number; tools: Record<ToolId, number> } {
    if (!this.separateTools) return { grants: this.state.grants, tools: { ...this.state.tools } };
    return this.toolPools()[this.passPlayer()] as { grants: number; tools: Record<ToolId, number> };
  }

  /** Cakes and score credited to each player by the placements they made. */
  passStats(): Array<{ cakes: number; score: number }> {
    const out = [
      { cakes: 0, score: 0 },
      { cakes: 0, score: 0 },
    ];
    const states = this.history.statesToCursor();
    const moves = this.history.moves;
    let placements = 0;
    moves.forEach((m, i) => {
      const a = states[i] as GameState;
      const b = states[i + 1] as GameState;
      const who = placements % 2;
      if (!isToolCommand(m)) placements++;
      const mine = out[who] as { cakes: number; score: number };
      mine.cakes +=
        b.completedCakes.reduce((x, y) => x + y, 0) - a.completedCakes.reduce((x, y) => x + y, 0);
      mine.score += b.score - a.score;
    });
    return out;
  }

  /** Longest serving streak on the way to the cursor. */
  bestStreak(): number {
    return Math.max(...this.history.statesToCursor().map((s) => s.streak));
  }

  /** What a winning timeline looked like, for mode scoring: moves, score, best streak, peak occupancy. */
  winStats(): { moves: number; score: number; streak: number; peak: number } {
    const plates = this.history
      .statesToCursor()
      .slice(1)
      .map((s) => s.board.filter(Boolean).length);
    return {
      moves: this.state.moveNumber,
      score: this.state.score,
      streak: this.bestStreak(),
      peak: Math.max(0, ...plates),
    };
  }

  private recordWinFor(state: GameState): void {
    const before = this.progress;
    const stats = this.winStats();
    if (this.mode === 'campaign') {
      const hats = this.hatsFor(state);
      this.progress = recordWin(before, this.level.id, stats, hats);
    } else if (this.mode === 'endless') {
      const total = this.endless.banked + state.score;
      const e = this.progress.modes.endless;
      this.progress = {
        ...this.progress,
        modes: {
          ...this.progress.modes,
          endless: {
            ...e,
            bestStage: Math.max(e.bestStage, this.endless.stage),
            bestScore: Math.max(e.bestScore, total),
            run: this.endlessRun,
          },
        },
      };
    } else if (this.mode === 'tutorial') {
      const id = this.tutorial?.lesson.id;
      const done = this.progress.modes.tutorials;
      if (id && !done.includes(id)) {
        this.progress = {
          ...this.progress,
          modes: { ...this.progress.modes, tutorials: [...done, id] },
        };
      }
    } else if (this.mode !== 'zen' && this.mode !== 'pass') {
      this.progress = recordModeWin(this.progress, this.level.id, stats);
    }
    if (this.mode !== 'tutorial') {
      const cakes = state.completedCakes.reduce((a, b) => a + b, 0);
      this.progress = { ...this.progress, cakesServed: this.progress.cakesServed + cakes };
    }
    this.reward = this.rewardFor(before, stats);
    saveProgress(this.progress);
  }

  private rewardFor(before: Progress, win: ReturnType<GameSession['winStats']>): WinReward {
    const now = this.progress;
    const { id } = this.level;
    const old = this.mode === 'campaign' ? before.levels[id] : before.modes.results[id];
    const beats = (value: number, best: number | undefined): boolean => !!best && value > best;
    const firstWin = this.mode === 'campaign' && !before.levels[id]?.completed;
    const wereOpen = openPieces(before);
    const recipes = dailyRecipes(now);
    return {
      better: {
        moves: !!old && old.bestMoves > 0 && win.moves < old.bestMoves,
        score: beats(win.score, old?.bestScore),
        streak: beats(win.streak, old?.bestStreak),
      },
      recipe:
        (firstWin && RECIPES.find((r) => r.levelId === id)) ||
        (recipes.length > dailyRecipes(before).length && recipes.at(-1)) ||
        null,
      opened: openPieces(now).filter((piece) => !wereOpen.includes(piece)),
      hats: allHats(now) - allHats(before),
      cakes: now.cakesServed - before.cakesServed,
      newSlice: this.mode === 'daily' && !old?.completed,
    };
  }

  /** One entry for each plate placed on the way to the cursor: whether it finished a cake. */
  moveMarks(): boolean[] {
    const marks: boolean[] = [];
    const cakes = (s: GameState): number => s.completedCakes.reduce((a, b) => a + b, 0);
    this.history.statesToCursor().forEach((state, i, all) => {
      const last = all[i - 1];
      if (!last) return;
      const made = cakes(state) > cakes(last);
      // A cake finished with a tool counts for the plate placed before it.
      if (state.moveNumber > last.moveNumber || marks.length === 0) marks.push(made);
      else if (made) marks[marks.length - 1] = true;
    });
    return marks;
  }

  /** Hats earned by the winning timeline at the cursor. The first hat is the win itself. */
  hatsFor(state: GameState): { moves: boolean; mastery: boolean } {
    return {
      moves: state.moveNumber <= this.level.moveTarget,
      mastery: masteryMet(this.level, state.ruleset.trayMode, this.history.moves),
    };
  }

  /** Story lines not yet seen for this level, honouring the skip setting. */
  pendingDialogue(when: 'before' | 'after'): DialogueLine[] {
    if (this.settings.skipDialogue) return [];
    // End-to-end runs start without story unless the test asks for it.
    const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
    if (q?.has('e2e') && !q.has('story')) return [];
    return dialogueFor(this.level.id, when).filter(
      (d) => !this.progress.seenDialogue.includes(d.id),
    );
  }

  markDialogueSeen(lines: readonly DialogueLine[]): void {
    this.progress = {
      ...this.progress,
      seenDialogue: [...this.progress.seenDialogue, ...lines.map((l) => l.id)],
    };
    saveProgress(this.progress);
  }

  /** Test hook: restart the current level with a patched initial state (end-to-end runs only). */
  debugStart(patch: Partial<GameState>): void {
    this.history = new History({ ...this.newState(this.level), ...patch });
    this.emit({ kind: 'restart' });
  }

  setBakeryStyle(areaId: string, style: 'a' | 'b'): void {
    this.progress = {
      ...this.progress,
      bakeryStyles: { ...this.progress.bakeryStyles, [areaId]: style },
    };
    saveProgress(this.progress);
  }

  markTutorialOffered(): void {
    if (this.progress.seenDialogue.includes('tut-offer')) return;
    this.progress = {
      ...this.progress,
      seenDialogue: [...this.progress.seenDialogue, 'tut-offer'],
    };
    saveProgress(this.progress);
  }

  markEndingSeen(): void {
    this.progress = { ...this.progress, endingSeen: true };
    saveProgress(this.progress);
  }

  undo(): void {
    if (!this.history.canUndo()) return;
    if (this.tutorial && !this.tutorialAction('undo')) return;
    this.history.undo();
    this.suspend();
    this.emit({ kind: 'undo' });
  }

  redo(): void {
    if (this.tutorial) return;
    if (!this.history.canRedo()) return;
    this.history.redo();
    this.suspend();
    this.emit({ kind: 'seek' });
  }

  /** Scrub to the state after `index` moves on the active branch. */
  seek(index: number): void {
    if (this.tutorial) return;
    this.history.rewindTo(index);
    this.suspend();
    this.emit({ kind: 'seek' });
  }

  goToNode(id: number): void {
    if (this.tutorial) return;
    this.history.goToNode(id);
    this.suspend();
    this.emit({ kind: 'seek' });
  }

  switchBranch(leafId: number): void {
    if (this.tutorial) return;
    this.history.switchBranch(leafId);
    this.suspend();
    this.emit({ kind: 'seek' });
  }

  toggleBookmark(): void {
    if (this.tutorial) return;
    this.history.toggleBookmark();
    this.suspend();
    this.emit({ kind: 'seek' });
  }

  /** Back to the start. The timeline is kept unless the tray model setting changed. */
  restart(): void {
    if (this.tutorial) {
      this.tutorial = { ...this.tutorial, step: 0 };
      this.history = new History(this.newState(this.level));
      this.emit({ kind: 'restart' });
      return;
    }
    if (this.state.ruleset.trayMode === this.settings.trayMode) {
      this.history.restart();
    } else {
      this.history = new History(this.newState(this.level));
    }
    this.suspend();
    this.emit({ kind: 'restart' });
  }

  updateSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.emit({ kind: 'settings' });
  }
}
