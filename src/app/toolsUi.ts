import type { GameSession } from './session';
import type { ToolId } from '../game/model/types';
import { ENERGY_PER_TOOL } from '../game/rules/engine';
import { isToolLegal } from '../game/rules/tools';
import { t } from '../ui/strings';
import { FLAVORS, GLYPH_TEXT } from '../content/flavors';

interface SceneApi {
  beginPick(fn: (hit: { cell: number; slot: number }) => void): void;
  endPick(): void;
  markPicked(cell: number | null): void;
}

const NAME_KEY: Record<ToolId, string> = {
  server: 'cakeServer',
  mitt: 'ovenMitt',
  spoon: 'tastingSpoon',
  bin: 'binTool',
};

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** Earned-tool bar: energy, choice of a newly earned tool, and the guided tool actions. */
export function createToolsUi(session: GameSession, scene: SceneApi, root: HTMLElement) {
  let active: ToolId | null = null;
  let step = 0;
  let from = -1;
  let flavor = -1;
  /** The player put off choosing an earned tool to use another one first. */
  let keepForLater = false;

  const L = (k: string): string => t(session.settings.language, k);
  const flavorLabel = (index: number): string => {
    const id = session.level.flavors[index] ?? '';
    return FLAVORS[id]?.name[session.settings.language] ?? id;
  };

  const btn = (
    label: string,
    fn: () => void,
    cls = 'btn',
    pressed?: boolean,
  ): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', fn);
    return b;
  };

  const reset = (): void => {
    active = null;
    step = 0;
    from = -1;
    flavor = -1;
    scene.endPick();
  };

  const finish = (): void => {
    reset();
    render();
  };

  function begin(tool: ToolId): void {
    const state = session.state;
    if (state.status !== 'playing' || session.availableTools().tools[tool] <= 0) return;
    reset();
    if (tool === 'spoon') {
      if (isToolLegal(state, { tool: 'spoon' }) && session.permits({ tool: 'spoon' }))
        session.useTool({ tool: 'spoon' });
      return;
    }
    active = tool;
    step = 1;
    scene.beginPick(onPick);
    render();
  }

  function onPick(hit: { cell: number; slot: number }): void {
    const state = session.state;
    if (active === 'bin') {
      if (
        hit.slot >= 0 &&
        isToolLegal(state, { tool: 'bin', slot: hit.slot }) &&
        session.permits({ tool: 'bin', slot: hit.slot })
      ) {
        session.useTool({ tool: 'bin', slot: hit.slot });
        finish();
      }
      return;
    }
    if (hit.cell < 0) return;
    if (active === 'mitt') {
      if (step === 1 && state.board[hit.cell]) {
        from = hit.cell;
        step = 2;
        scene.markPicked(from);
        render();
      } else if (step === 2 && isToolLegal(state, { tool: 'mitt', from, to: hit.cell })) {
        session.useTool({ tool: 'mitt', from, to: hit.cell });
        finish();
      }
      return;
    }
    if (active === 'server') {
      if (step === 1 && state.board[hit.cell]) {
        from = hit.cell;
        step = 2;
        scene.markPicked(from);
        render();
      } else if (step === 3 && isToolLegal(state, { tool: 'server', from, to: hit.cell, flavor })) {
        session.useTool({ tool: 'server', from, to: hit.cell, flavor });
        finish();
      }
    }
  }

  /** Two short lines at the start of the bar, such as a label and its value. */
  const lead = (label: string, value = ''): HTMLElement => {
    const e = document.createElement('span');
    e.className = 'tools-lead';
    e.textContent = value ? `${label} ${value}` : label;
    return e;
  };

  /** What the player does next with the tool in hand. */
  function guide(tool: ToolId): HTMLElement[] {
    const pickingFlavor = tool === 'server' && step === 2;
    const label =
      tool === 'bin'
        ? 'pickSlot'
        : step === 1
          ? 'pickFrom'
          : pickingFlavor
            ? 'pickFlavor'
            : 'pickTo';
    const kinds = pickingFlavor ? [...new Set(session.state.board[from]?.slices ?? [])] : [];
    return [
      lead(L(label)),
      ...(pickingFlavor ? [] : [btn(L(NAME_KEY[tool]), finish, 'btn', true)]),
      ...kinds.map((f) =>
        btn(flavorLabel(f), () => {
          flavor = f;
          step = 3;
          render();
        }),
      ),
      btn(L('cancel'), finish),
    ];
  }

  /** Plates the tasting spoon revealed, as flavour marks with counts. */
  function peek(): HTMLElement | null {
    const { state } = session;
    if (state.revealed <= state.queueIndex) return null;
    const list = document.createElement('div');
    list.className = 'peek-list';
    list.append(L('nextPlates'));
    for (const plate of state.queue.slice(state.queueIndex, state.revealed)) {
      const chip = document.createElement('span');
      chip.className = 'peek';
      const counts = new Map<number, number>();
      for (const s of plate.slices) counts.set(s, (counts.get(s) ?? 0) + 1);
      chip.setAttribute('role', 'img');
      chip.setAttribute(
        'aria-label',
        [...counts].map(([f, n]) => `${flavorLabel(f)} ${n}`).join(', '),
      );
      for (const [f, n] of counts) {
        const def = FLAVORS[session.level.flavors[f] ?? ''];
        const mark = document.createElement('i');
        mark.style.background = css(def?.color ?? 0x888888);
        mark.style.color = css(def?.accent ?? 0xffffff);
        mark.textContent = def ? GLYPH_TEXT[def.glyph] : '';
        chip.append(mark, String(n));
      }
      list.appendChild(chip);
    }
    return list;
  }

  /** One row of fixed height, so earning or using a tool never resizes the board. */
  function render(): void {
    const { state } = session;
    const allowed = state.allowedTools;
    root.hidden = allowed.length === 0;
    root.replaceChildren();
    if (allowed.length === 0) return;
    if (active) {
      root.append(...guide(active));
      return;
    }

    const pool = session.availableTools();
    const owned = allowed.filter((tool) => pool.tools[tool] > 0);
    const canChoose = pool.grants > 0 && state.status === 'playing';
    if (!canChoose) keepForLater = false;
    const choosing = canChoose && !keepForLater;
    const chooseLabel = `${L('choose')} ${pool.grants}`;
    if (canChoose && owned.length > 0) {
      // Both a choice and usable tools: this button switches between them.
      root.appendChild(
        btn(
          chooseLabel,
          () => {
            keepForLater = !keepForLater;
            render();
          },
          'btn tools-lead',
          choosing,
        ),
      );
    } else if (canChoose) root.appendChild(lead(chooseLabel));
    else root.appendChild(lead(L('energy'), `${state.energy}/${ENERGY_PER_TOOL}`));

    if (choosing) {
      for (const tool of allowed) {
        root.appendChild(
          btn(L(NAME_KEY[tool]), () => {
            if (session.permits({ tool: 'grant', choose: tool }))
              session.useTool({ tool: 'grant', choose: tool });
          }),
        );
      }
      return;
    }
    for (const tool of owned) {
      // The count stays with the last word of a longer name, so a label never needs three lines.
      const name = L(NAME_KEY[tool]);
      const space = name.includes(' ') ? '\u00a0' : ' ';
      root.appendChild(btn(`${name}${space}×${pool.tools[tool]}`, () => begin(tool)));
    }
    const next = peek();
    if (next) root.appendChild(next);
  }

  return { render, cancel: finish };
}
