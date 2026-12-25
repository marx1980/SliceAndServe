/** Small builders for SVG markup, for the drawings of recipes and the bakery. */
const attrs = (a: Record<string, string | number>): string =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join('');
export const path = (d: string, fill: string, more: Record<string, string | number> = {}): string =>
  `<path d="${d}" fill="${fill}"${attrs(more)}/>`;
export const line = (d: string, color: string, width: number): string =>
  path(d, 'none', { stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' });
export const oval = (x: number, y: number, rx: number, ry: number, fill: string): string =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
export const dot = (x: number, y: number, r: number, fill: string): string =>
  oval(x, y, r, r, fill);
export const box = (x: number, y: number, w: number, h: number, fill: string, r = 0): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
