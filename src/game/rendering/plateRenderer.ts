import type Phaser from 'phaser';
import type { FlavorDef, Glyph } from '../../content/flavors';

const PLATE_FILL = 0xfffaf0;
const PLATE_EDGE = 0xcdbfa6;
const WEDGE_COUNT = 6;
/** Reach of the slices as a share of the plate. */
const INNER = 0.86;

function polygon(g: Phaser.GameObjects.Graphics, pts: Array<[number, number]>): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
  g.closePath();
  g.fillPath();
}

/** Small mark drawn on every wedge so flavours never rely on colour alone. */
export function drawGlyph(
  g: Phaser.GameObjects.Graphics,
  glyph: Glyph,
  x: number,
  y: number,
  s: number,
  color: number,
): void {
  g.fillStyle(color, 1);
  g.lineStyle(Math.max(1.5, s * 0.28), color, 1);
  switch (glyph) {
    case 'circle':
      g.fillCircle(x, y, s * 0.8);
      break;
    case 'square':
      g.fillRect(x - s * 0.7, y - s * 0.7, s * 1.4, s * 1.4);
      break;
    case 'triangle':
      polygon(g, [
        [x, y - s],
        [x + s * 0.95, y + s * 0.75],
        [x - s * 0.95, y + s * 0.75],
      ]);
      break;
    case 'diamond':
      polygon(g, [
        [x, y - s],
        [x + s, y],
        [x, y + s],
        [x - s, y],
      ]);
      break;
    case 'star': {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s : s * 0.45;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
      }
      polygon(g, pts);
      break;
    }
    case 'cross':
      g.lineBetween(x - s * 0.8, y - s * 0.8, x + s * 0.8, y + s * 0.8);
      g.lineBetween(x - s * 0.8, y + s * 0.8, x + s * 0.8, y - s * 0.8);
      break;
    case 'ring':
      g.strokeCircle(x, y, s * 0.7);
      break;
    case 'bar':
      g.fillRect(x - s * 0.95, y - s * 0.28, s * 1.9, s * 0.56);
      break;
  }
}

export interface PlateStyle {
  alpha?: number;
  outline?: number;
}

/** Draws a plate of up to six radial slices. `slices` hold flavour indices, sorted ascending. */
export function drawPlate(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  slices: readonly number[],
  flavors: readonly FlavorDef[],
  style: PlateStyle = {},
): void {
  const alpha = style.alpha ?? 1;
  g.fillStyle(PLATE_FILL, alpha);
  g.fillCircle(cx, cy, radius);
  g.lineStyle(2, style.outline ?? PLATE_EDGE, alpha);
  g.strokeCircle(cx, cy, radius);
  for (let k = 0; k < WEDGE_COUNT; k++) {
    const flavorIdx = slices[k];
    const def = flavorIdx === undefined ? undefined : flavors[flavorIdx];
    if (def) drawWedge(g, cx, cy, radius, k, def, alpha);
    else {
      g.lineStyle(1, PLATE_EDGE, 0.5 * alpha);
      wedgePath(g, cx, cy, radius, k);
      g.strokePath();
    }
  }
}

const wedgeStart = (k: number): number => -Math.PI / 2 + (k * 2 * Math.PI) / WEDGE_COUNT;

function wedgePath(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  k: number,
): void {
  g.beginPath();
  g.moveTo(cx, cy);
  g.arc(cx, cy, radius * INNER, wedgeStart(k), wedgeStart(k + 1), false);
  g.closePath();
}

/** Draws one slice at place `k` of a plate with this centre and radius. */
export function drawWedge(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  radius: number,
  k: number,
  def: FlavorDef,
  alpha = 1,
): void {
  g.fillStyle(def.color, alpha);
  wedgePath(g, cx, cy, radius, k);
  g.fillPath();
  g.lineStyle(1.5, 0xffffff, alpha);
  g.strokePath();
  const mid = wedgeStart(k + 0.5);
  const reach = radius * INNER * 0.62;
  drawGlyph(
    g,
    def.glyph,
    cx + Math.cos(mid) * reach,
    cy + Math.sin(mid) * reach,
    Math.max(3, radius * 0.13),
    def.accent,
  );
}
