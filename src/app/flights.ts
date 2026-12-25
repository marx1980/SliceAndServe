import type { FlavorDef } from '../content/flavors';
import type { EngineResult, OrderSpec } from '../game/model/types';
import { sfx } from '../ui/sound';
import { plateSvg } from '../ui/plateSvg';

interface Cake {
  flavor: number;
  x: number;
  y: number;
  size: number;
  ms: number;
}

const counts = (spec: OrderSpec, flavor: number): boolean =>
  spec.kind === 'complete-flavor' ? spec.flavor === flavor : spec.kind !== 'chain';

/**
 * Finished cakes on their way from the board to their order. Until one lands, the order still shows
 * its old count, so the number changes when the cake arrives.
 */
export function createFlights(orders: HTMLElement, onLand: () => void) {
  /** Cakes each order still waits for. */
  let held: number[] = [];
  /** For every cake in the air or still on the board, the orders it counts toward. */
  let waiting: number[][] = [];
  let flying: HTMLElement[] = [];

  function clear(): void {
    held = [];
    waiting = [];
    for (const e of flying) e.remove();
    flying = [];
  }

  /** Holds back the counts a move changed until its cakes land. */
  function expect(result: EngineResult): void {
    clear();
    const { orders: specs, orderProgress } = result.nextState;
    const gains = orderProgress.map(
      (p, i) => p.value - (result.previousState.orderProgress[i]?.value ?? 0),
    );
    held = specs.map(() => 0);
    for (const e of result.events) {
      if (e.type !== 'cake-complete') continue;
      const mine: number[] = [];
      specs.forEach((spec, i) => {
        if ((gains[i] ?? 0) <= 0 || !counts(spec, e.flavor)) return;
        gains[i] = (gains[i] ?? 0) - 1;
        held[i] = (held[i] ?? 0) + 1;
        mine.push(i);
      });
      // A named flavour is the clearest place to land.
      mine.sort(
        (a, b) =>
          Number(specs[b]?.kind === 'complete-flavor') -
          Number(specs[a]?.kind === 'complete-flavor'),
      );
      waiting.push(mine);
    }
  }

  function launch(cake: Cake, def: FlavorDef): void {
    const mine = waiting.shift() ?? [];
    const target = orders.children[mine[0] ?? -1]?.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'flying';
    el.innerHTML = plateSvg(Array<FlavorDef>(6).fill(def));
    el.style.width = `${cake.size}px`;
    el.style.left = `${cake.x - cake.size / 2}px`;
    el.style.top = `${cake.y - cake.size / 2}px`;
    document.body.appendChild(el);
    flying.push(el);
    const dx = target ? target.x + target.width / 2 - cake.x : 0;
    const dy = target ? target.y + target.height / 2 - cake.y : -cake.size;
    const flight = el.animate(
      [
        { transform: 'none', easing: 'ease-out' },
        {
          transform: `translateY(${-cake.size * 0.18}px) scale(1.12)`,
          offset: 0.25,
          easing: 'ease-in',
        },
        {
          transform: `translate(${dx}px, ${dy}px) scale(${target ? 0.35 : 0.7})`,
          opacity: target ? 1 : 0,
        },
      ],
      { duration: cake.ms },
    );
    flight.onfinish = () => {
      el.remove();
      flying = flying.filter((f) => f !== el);
      for (const i of mine) held[i] = Math.max(0, (held[i] ?? 0) - 1);
      if (!target) return;
      sfx.serve();
      onLand();
      for (const i of mine) orders.children[i]?.classList.add('bump');
    };
  }

  return { clear, expect, launch, held: (i: number): number => held[i] ?? 0 };
}
