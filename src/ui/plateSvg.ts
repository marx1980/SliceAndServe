import type { FlavorDef } from '../content/flavors';

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
const at = (angle: number, r: number): string =>
  `${(50 + r * Math.sin(angle)).toFixed(1)} ${(50 - r * Math.cos(angle)).toFixed(1)}`;

/** A plate of six places as SVG markup, in the look of the board. Empty places show an outline. */
export function plateSvg(places: ReadonlyArray<FlavorDef | null>): string {
  let out = '<circle cx="50" cy="50" r="47" fill="#fffaf0" stroke="#cdbfa6" stroke-width="3"/>';
  places.forEach((def, i) => {
    const a = (i * Math.PI) / 3;
    const wedge = `M50 50L${at(a, 41)}A41 41 0 0 1 ${at(a + Math.PI / 3, 41)}z`;
    if (!def) {
      out += `<path d="${wedge}" fill="none" stroke="#cdbfa6" stroke-opacity=".6"/>`;
      return;
    }
    const [x, y] = at(a + Math.PI / 6, 26)
      .split(' ')
      .map(Number) as [number, number];
    out += `<g><path d="${wedge}" fill="${css(def.color)}" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>`;
    out += `<g transform="translate(${x} ${y})" fill="${css(def.accent)}" stroke="${css(def.accent)}">${MARKS[def.glyph]}</g></g>`;
  });
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${out}</svg>`;
}

const MARKS: Record<FlavorDef['glyph'], string> = {
  circle: '<circle r="4.5" stroke="none"/>',
  square: '<path d="M-4-4h8v8h-8z" stroke="none"/>',
  triangle: '<path d="M0-6L5.5 4h-11z" stroke="none"/>',
  diamond: '<path d="M0-6L6 0 0 6-6 0z" stroke="none"/>',
  star: '<path d="M0-6.500l1.7 4.2 4.5.3-3.5 2.9 1.1 4.4-3.8-2.4-3.8 2.4 1.1-4.4-3.5-2.9 4.5-.300z" stroke="none"/>',
  cross: '<path d="M-4-4L4 4M-4 4L4-4" stroke-width="3" stroke-linecap="round"/>',
  ring: '<circle r="4" fill="none" stroke-width="2.5"/>',
  bar: '<path d="M-6-1.800h12v3.600h-12z" stroke="none"/>',
};
