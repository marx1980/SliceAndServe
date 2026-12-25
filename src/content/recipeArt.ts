/** Small drawings of the recipes, 64 x 56 units each, drawn from a few shared shapes. */
import { box, dot, line, oval, path } from '../ui/svg';

const INK = '#5a3a1e';
const CREAM = '#fff3d6';
const CHOC = '#6b3f22';
const PASTRY = '#e3ad5f';
const BERRY = '#d8404a';
const LEAF = '#5da35f';

const PLATE = `<ellipse cx="32" cy="48" rx="29" ry="6.5" fill="#fff" stroke="#d2c1a0" stroke-width="1.5"/>`;

/** A cut piece seen from the front: layers from top to bottom as [colour, height], under a top face. */
function slab(top: string, layers: Array<[string, number]>, x = 13, w = 38, depth = 7): string {
  const height = layers.reduce((n, l) => n + l[1], 0);
  let y = 49 - height;
  let out = path(`M${x} ${y}l${depth} -${depth}h${w - depth * 2}l${depth} ${depth}z`, top);
  for (const [color, h] of layers) {
    out += box(x, y, w, h + 0.3, color);
    y += h;
  }
  return out;
}

/** A wedge of a round cake: layers from top to bottom under a top face that ends in a point. */
function wedge(top: string, layers: Array<[string, number]>): string {
  const height = layers.reduce((n, l) => n + l[1], 0);
  let y = 45 - height;
  let out = path(`M7 ${y}L46 ${y - 11}L57 ${y}z`, top);
  for (const [color, h] of layers) {
    out += path(`M7 ${y}H57V${y + h + 0.3}H7z`, color);
    y += h;
  }
  return out;
}

/** A slice of a rolled cake with its filling as a spiral. */
function roll(crust: string, dough: string, filling: string): string {
  return (
    oval(38, 32, 19, 16, crust) +
    oval(27, 32, 19, 16, crust) +
    oval(27, 32, 16.5, 13.5, dough) +
    line(
      'M27 32c2 -3 7 -1 6 3c-1 5 -10 5 -12 0c-2 -7 6 -11 12 -8c8 4 6 14 -3 16c-10 1 -15 -6 -13 -13',
      filling,
      3.2,
    )
  );
}

const cherry = (x: number, y: number): string =>
  line(`M${x} ${y - 3}q2 -5 6 -6`, LEAF, 1.6) +
  dot(x, y, 4, BERRY) +
  dot(x - 1.4, y - 1.4, 1, '#ffb3b8');

const ball = (x: number, y: number, r: number, color: string, light: string): string =>
  dot(x, y, r, color) + oval(x - r * 0.3, y - r * 0.4, r * 0.4, r * 0.25, light);

const sugar = (points: Array<[number, number]>): string =>
  points.map(([x, y]) => dot(x, y, 0.9, '#fff')).join('');

const macaron = (x: number, y: number, shell: string, light: string, cream: string): string =>
  path(`M${x - 12} ${y}q0 -10 12 -10t12 10z`, shell) +
  oval(x - 4, y - 6, 4, 1.6, light) +
  box(x - 12.5, y - 1, 25, 3, light, 1.5) +
  box(x - 11, y + 2, 22, 3.5, cream, 1) +
  box(x - 12.5, y + 5.5, 25, 3, light, 1.5) +
  path(`M${x - 12} ${y + 8}q1 6 12 6t12 -6z`, shell);

const BEAN = '#7b2f35';
/** White icing seen from above. Darker than the panel behind it, so its edge shows. */
const ICING = '#f1e0c0';

const ART: Readonly<Record<string, string>> = {
  // Madarica
  r01: slab(CHOC, [
    [CHOC, 4],
    [PASTRY, 3],
    [CHOC, 2.5],
    [PASTRY, 3],
    [CHOC, 2.5],
    [PASTRY, 3],
    [CHOC, 2.5],
    [PASTRY, 3],
    [CHOC, 2.5],
    [PASTRY, 3],
  ]),
  // Éclair
  r02:
    box(7, 29, 50, 17, PASTRY, 8.5) +
    box(9, 36, 46, 3.5, CREAM, 1.7) +
    path('M9 34q0 -9 9 -9h28q9 0 9 9q-5 4 -9 1q-5 4 -10 0q-5 4 -10 0q-5 4 -9 0q-4 3 -8 -1z', CHOC) +
    line('M18 28.500h16', '#a87048', 2),
  // Tiramisù
  r03:
    slab('#8a5a36', [
      ['#8a5a36', 2.5],
      [CREAM, 7],
      ['#c98f55', 6],
      [CREAM, 7],
      ['#c98f55', 6],
    ]) +
    dot(27, 17.5, 1, CREAM) +
    dot(35, 18.5, 1, CREAM) +
    dot(41, 16.5, 1, CREAM),
  // Kremšnita
  r04:
    slab(PASTRY, [
      ['#c98a3c', 3],
      ['#fffaf0', 7],
      ['#ffdc78', 16],
      ['#c98a3c', 3],
    ]) +
    sugar([
      [24, 16],
      [31, 14.5],
      [38, 16.5],
      [29, 18],
      [43, 18],
    ]),
  // Brownie
  r05:
    slab('#7c4a2a', [['#5a3018', 11]], 9, 34) +
    path('M20 38l7 -7h23l7 7z', '#8a5533', { transform: 'translate(0 -16)' }) +
    box(20, 22, 37, 11, '#64371c') +
    path('M31 18.500q3 -3 6 0q-3 3 -6 0zM42 19.500q3 -3 6 0q-3 3 -6 0z', PASTRY),
  // Dorayaki
  r06:
    path('M8 39q0 7 24 7t24 -7z', '#c07a35') +
    box(9, 33, 46, 7, BEAN, 3.5) +
    path('M8 34q0 -14 24 -14t24 14q-24 5 -48 0z', '#c97f38') +
    path('M14 29q4 -6 18 -6t18 6q-18 3 -36 0z', '#e2a155'),
  // Macaron
  r07:
    macaron(22, 33, '#e77c93', '#f5a9b8', '#fff3d6') +
    macaron(43, 32, '#8fc08a', '#b9dcb4', '#fff3d6'),
  // Makovnjača
  r08: roll('#b8742f', '#f0cf94', '#33313d'),
  // Panna cotta
  r09:
    path('M15 45q-1 -4 3 -5l3 -19q11 -4 22 0l3 19q4 1 3 5q-17 5 -34 0z', BERRY) +
    path('M18 41l3 -20q11 -4 22 0l3 20q-14 4 -28 0z', '#fff8ea') +
    path('M21 21q11 -4 22 0l1 7q-3 5 -5 0q-3 -3 -5 2q-2 8 -4 0q-2 -6 -5 -1q-3 4 -5 -1z', BERRY) +
    cherry(32, 17),
  // Cheesecake
  r10:
    wedge(BERRY, [
      ['#f9e9b9', 17],
      ['#b5793f', 6],
    ]) +
    path('M7 22H57V26q-5 6 -9 0q-5 8 -11 0q-6 7 -11 0q-7 6 -10 0q-6 4 -9 -1z', BERRY) +
    cherry(40, 15),
  // Mochi
  r11:
    path('M27 45q-19 1 -19 -10t15 -12q14 0 14 12q0 9 -10 10z', '#f3a9ba') +
    path('M43 46q-15 0 -15 -9t13 -11q15 0 16 11q0 9 -14 9z', '#a9d3a0') +
    path('M33 29q-10 0 -10 -7t10 -8q10 0 11 8q0 7 -11 7z', '#efe0d2') +
    oval(18, 28, 4, 2, '#fbd0da') +
    oval(38, 31, 4, 2, '#cde8c6'),
  // Orehnjača
  r12: roll('#b8742f', '#f0cf94', '#9a5b2c'),
  // Mille-feuille
  r13:
    slab(ICING, [
      ['#fff3d6', 3],
      [PASTRY, 4],
      ['#fff0c4', 6],
      [PASTRY, 4],
      ['#fff0c4', 6],
      [PASTRY, 4],
    ]) + line('M21 20q4 -3 8 -5M29 20q4 -3 7 -5M37 20q3 -3 6 -5', CHOC, 1.4),
  // Fritule
  r14:
    ball(17, 39, 8, '#d9923d', '#f3c37b') +
    ball(47, 39, 8, '#d9923d', '#f3c37b') +
    ball(32, 40, 8.5, '#cf8432', '#eeb869') +
    ball(24, 28, 8, '#dc9742', '#f5c983') +
    ball(40, 28, 8, '#d58d39', '#f3c37b') +
    ball(32, 17, 8, '#dc9742', '#f5c983') +
    sugar([
      [31, 14],
      [35, 18],
      [22, 26],
      [28, 29],
      [41, 25],
      [38, 30],
      [15, 37],
      [49, 38],
      [32, 38],
      [45, 42],
    ]),
  // Cannolo
  r15:
    `<g transform="rotate(-14 32 34)">` +
    oval(9, 34, 5, 8.5, CREAM) +
    oval(55, 34, 5, 8.5, CREAM) +
    box(11, 25, 42, 18, '#cf8a3e', 5) +
    path('M22 25h10l10 18h-10z', '#e6ab63') +
    sugar([
      [17, 30],
      [20, 36],
      [45, 30],
      [47, 37],
      [31, 33],
    ]) +
    dot(7.5, 31, 1.6, LEAF) +
    dot(9, 37, 1.6, BERRY) +
    dot(56, 31, 1.6, BERRY) +
    dot(55.5, 37, 1.6, LEAF) +
    `</g>`,
  // Rožata
  r16:
    oval(32, 45, 22, 4.5, '#b5651d') +
    path('M12 44l5 -20q15 -5 30 0l5 20q-20 5 -40 0z', '#ffd873') +
    path(
      'M17 24q15 -5 30 0l1.5 6q-3 6 -6 1q-3 -4 -6 1q-3 7 -6 0q-3 -5 -6 0q-3 5 -6 0q-2 -3 -3 -1z',
      '#b5651d',
    ) +
    oval(32, 24, 13, 2.5, '#d9862f'),
  // Apple pie
  r17:
    path('M9 32h46l-5 14h-36z', '#cf8a3e') +
    oval(32, 32, 25, 9, '#b86f28') +
    oval(32, 31, 21.5, 7, '#f2c25c') +
    line('M14 28l28 9M22 25l28 9M42 25l-28 9M50 28l-28 9', PASTRY, 3.2),
  // Taiyaki
  r18:
    path('M45 33l13 -11q2 11 0 23z', '#c87f36') +
    path('M6 34q6 -15 24 -15t22 15q-6 13 -22 13t-24 -13z', '#d99344') +
    line('M22 25q6 8 0 17', '#a9642a', 1.8) +
    line('M29 27q4 3 0 6M29 34q4 3 0 6M36 27q4 3 0 6M36 34q4 3 0 6M43 30q4 3 0 6', '#a9642a', 1.5) +
    line('M51 30l5 -3M51 34h6M51 38l5 3', '#a9642a', 1.3) +
    dot(15, 31, 2, INK),
  // Paris-Brest
  r19:
    oval(32, 38, 26, 10, '#c98a3c') +
    oval(32, 34, 25, 9.5, CREAM) +
    oval(32, 30, 26, 10, PASTRY) +
    oval(32, 29, 9, 3.5, '#a9682c') +
    sugar([
      [14, 28],
      [19, 34],
      [27, 37],
      [38, 37],
      [46, 33],
      [50, 28],
      [42, 23],
      [32, 22],
      [22, 24],
    ]) +
    line('M16 31l3 1M24 35l3 0M41 35l3 -1M47 26l2 1M27 23l3 0', '#fbe3b4', 1.8),
  // Sfogliatella
  r20:
    path('M6 41q6 -26 32 -27q16 3 20 25q-12 9 -28 8t-24 -6z', '#d28f41') +
    line(
      'M12 40q8 -18 26 -23M19 43q6 -16 21 -24M27 45q5 -15 15 -24M35 46q3 -13 10 -21M43 45q2 -10 6 -15M50 43q0 -5 1 -7',
      '#f2c786',
      2,
    ) +
    sugar([
      [22, 32],
      [30, 28],
      [36, 35],
      [44, 31],
      [40, 23],
      [27, 38],
      [48, 38],
    ]),
  // Rapska torta
  r21:
    line(
      'M32 33c3 -4 9 -1 8 4c-2 6 -14 6 -17 -1c-2 -9 10 -14 19 -10c10 5 8 17 -4 19c-14 3 -26 -4 -24 -14c2 -10 15 -15 28 -13',
      '#d59a4c',
      7,
    ) +
    line(
      'M32 33c3 -4 9 -1 8 4c-2 6 -14 6 -17 -1c-2 -9 10 -14 19 -10c10 5 8 17 -4 19c-14 3 -26 -4 -24 -14c2 -10 15 -15 28 -13',
      '#fff3d6',
      3,
    ) +
    dot(15, 30, 1.4, BERRY) +
    dot(20, 41, 1.4, BERRY) +
    dot(33, 45, 1.4, BERRY) +
    dot(45, 38, 1.4, BERRY) +
    dot(26, 21, 1.4, BERRY),
  // Red velvet
  r22:
    wedge(ICING, [
      [CREAM, 3],
      ['#b3202e', 7],
      [CREAM, 3],
      ['#b3202e', 7],
      [CREAM, 2],
      ['#b3202e', 4],
    ]) +
    dot(38, 15, 2, '#b3202e') +
    dot(43, 13, 1.5, '#b3202e') +
    dot(46, 16, 1.7, '#b3202e'),
  // Castella
  r23:
    slab('#a5622a', [
      ['#a5622a', 3.5],
      ['#ffd667', 21],
      ['#c9822f', 3],
    ]) + line('M26 24v20M38 24v20', '#efc04c', 1.4),
  // Bûche de Noël
  r24:
    box(18, 22, 39, 24, CHOC, 10) +
    line('M27 27h20M34 33h18M30 40h20', '#8d5a36', 1.8) +
    oval(19, 34, 11, 12, '#8d5a36') +
    oval(19, 34, 9, 10, '#f0cf94') +
    line('M19 34c1 -2 4 -1 4 2c-1 4 -7 3 -8 -1c0 -5 6 -8 9 -5', CHOC, 2) +
    path('M38 21q-2 -7 -9 -6q2 6 9 6zM40 21q1 -7 8 -7q-1 7 -8 7z', LEAF) +
    dot(38, 20, 2, BERRY) +
    dot(42, 21, 2, BERRY),
  // Tarte Tatin
  r25:
    path('M7 35q0 11 25 11t25 -11z', '#c98a3c') +
    oval(32, 34, 26, 11, '#a85a1c') +
    path(
      'M32 34q-3 -10 -14 -7q-1 6 14 7zM32 34q8 -9 17 -5q-1 6 -17 5zM32 34q-12 -1 -18 4q7 5 18 -4zM32 34q10 0 18 4q-8 5 -18 -4zM32 34q-6 7 -1 9q6 -1 1 -9zM32 34q-4 -8 1 -9q5 2 -1 9z',
      '#eda63c',
    ),
  // Cassata
  r26:
    path('M9 28v14q0 6 23 6t23 -6v-14z', '#8cc47f') +
    path('M9 28v5q3 4 6 0q3 6 7 1q4 6 9 0q5 6 9 0q4 5 8 0q4 4 7 -1v-5z', ICING) +
    oval(32, 27, 23, 8.5, ICING) +
    oval(20, 26, 4, 2, '#f08a2e') +
    oval(44, 26, 4, 2, '#f08a2e') +
    oval(26, 31, 4, 1.8, LEAF) +
    oval(39, 31, 4, 1.8, LEAF) +
    oval(26, 22, 4, 1.8, LEAF) +
    oval(39, 22, 4, 1.8, LEAF) +
    cherry(32, 24),
  // Carrot cake
  r27:
    wedge(ICING, [
      [CREAM, 3],
      ['#c77a35', 8],
      [CREAM, 3],
      ['#c77a35', 9],
    ]) +
    dot(15, 30, 1, '#f2a04d') +
    dot(24, 28, 1, '#f2a04d') +
    dot(34, 31, 1, '#f2a04d') +
    dot(45, 28, 1, '#f2a04d') +
    dot(20, 40, 1, '#f2a04d') +
    dot(31, 41, 1, '#f2a04d') +
    dot(48, 40, 1, '#f2a04d') +
    path('M34 18l12 -5q3 3 0 5z', '#f08a2e') +
    line('M47 14l4 -3M47 15l5 0', LEAF, 1.8),
  // Daifuku
  r28:
    path('M20 45q-14 0 -14 -10t14 -12q13 0 13 12q0 10 -13 10z', '#f3d9d4') +
    oval(15, 29, 4, 2, '#fdf0ee') +
    path('M44 46q-16 0 -16 -13t16 -14q15 0 15 14q0 13 -15 13z', '#f6cfca') +
    dot(44, 33, 11, BEAN) +
    path('M44 25q8 3 6 10q-2 6 -6 7q-4 -1 -6 -7q-2 -7 6 -10z', BERRY) +
    path('M44 29q4 3 3 7q-1 3 -3 4q-2 -1 -3 -4q-1 -4 3 -7z', '#ffc2c4'),
  // Pinca
  r29:
    path('M7 38q0 -21 25 -21t25 21q-1 9 -25 9t-25 -9z', '#c57a2e') +
    path('M11 33q3 -13 21 -13t21 13q-20 6 -42 0z', '#dd9a45') +
    line('M32 33v-13M32 33l-14 7M32 33l14 7', '#ffe2a6', 4) +
    sugar([
      [22, 26],
      [27, 23],
      [41, 25],
      [45, 30],
      [19, 31],
      [37, 40],
      [27, 41],
    ]),
  // Festival cake
  r30:
    box(8, 35, 48, 13, '#e77c93', 3) +
    box(16, 23, 32, 13, '#fff3d6', 3) +
    box(23, 13, 18, 11, '#7fb7e6', 3) +
    path('M8 38q4 5 8 0q4 5 8 0q4 5 8 0q4 5 8 0q4 5 8 0q4 5 8 0v-3h-48z', '#fffaf0') +
    path('M16 26q4 5 8 0q4 5 8 0q4 5 8 0q4 5 8 0v-3h-32z', '#f2c94c') +
    line('M27 13v-5M32 13v-6M37 13v-5', INK, 1.6) +
    dot(27, 6, 1.7, '#f08a2e') +
    dot(32, 5, 1.7, '#f08a2e') +
    dot(37, 6, 1.7, '#f08a2e') +
    dot(14, 44, 1.5, '#f2c94c') +
    dot(24, 45, 1.5, '#fff') +
    dot(40, 45, 1.5, '#f2c94c') +
    dot(50, 44, 1.5, '#fff'),
  // Kings' cake
  d01:
    oval(32, 39, 24, 9, '#c98a3c') +
    oval(32, 35, 24, 10, PASTRY) +
    line('M32 26q8 4 6 18M32 26q-8 4 -6 18M32 26q17 2 19 11M32 26q-17 2 -19 11', '#b5793f', 1.5) +
    path('M22 24l-2 -14l6 5l6 -8l6 8l6 -5l-2 14z', '#f2c94c') +
    dot(32, 19, 2, BERRY),
  // Krafna
  d02:
    oval(32, 35, 21, 13, '#d9923f') +
    oval(32, 37, 21, 4, CREAM) +
    oval(32, 29, 19, 9, '#e8a854') +
    dot(32, 24, 4, BERRY) +
    sugar([
      [20, 27],
      [25, 24],
      [39, 25],
      [44, 28],
      [27, 30],
      [37, 31],
      [32, 33],
    ]),
  // Lemon tart
  d03:
    wedge('#ffe27a', [
      ['#f7d14e', 9],
      [PASTRY, 6],
    ]) +
    oval(41, 23, 8, 4.5, '#fff7cf') +
    oval(41, 22.5, 6, 3.2, '#f2c94c') +
    line('M41 20v5M36.5 21.500l9 2M36.5 23.500l9 -2', '#fff7cf', 1),
  // Rhubarb pie
  d04:
    path('M9 34h46l-5 12h-36z', '#c98a3c') +
    oval(32, 34, 24, 8, PASTRY) +
    oval(32, 33.5, 20, 6, '#e77c93') +
    line('M18 31l24 7M24 28.500l24 7M46 31l-24 7M40 28.500l-24 7', PASTRY, 2.6),
  // Strawberry cake
  d05:
    wedge('#f9c6cb', [
      ['#f3a9b0', 5],
      ['#f4d69a', 6],
      ['#ef8b92', 3],
      ['#f4d69a', 6],
    ]) +
    path('M38 13q7 -4 9 2q1 7 -6 10q-6 -4 -3 -12z', BERRY) +
    path('M38 13q3 -5 8 -1q-4 3 -8 1z', LEAF) +
    dot(41, 17, 0.8, '#ffe9a8') +
    dot(44, 19, 0.8, '#ffe9a8'),
  // Cherry pie
  d06:
    path('M9 34h46l-5 12h-36z', '#c98a3c') +
    oval(32, 34, 24, 8, PASTRY) +
    oval(32, 33.5, 20, 6, '#a3222e') +
    line('M20 30v7M28 28v11M36 28v11M44 30v7M13 33.500h38', PASTRY, 2.4) +
    cherry(32, 25),
  // Ice-cream cake
  d07:
    slab('#f6d9a0', [
      ['#f1c987', 4],
      ['#f3a9bd', 7],
      ['#cdeccf', 7],
      [CHOC, 5],
    ]) +
    path('M15 26q3 6 5 0q2 8 5 0q3 5 5 0q2 7 5 0q3 5 5 0q2 6 5 0q2 5 4 0v-1h-34z', '#fff3d6') +
    ball(32, 14, 7, '#f3a9bd', '#fbd3dd') +
    path('M39 8l6 -7l3 5l-6 7z', PASTRY),
  // Blueberry muffin
  d08:
    path('M17 30h30l-4 18h-22z', '#7fb7e6') +
    line('M24 31l2 16M32 31v16M40 31l-2 16', '#5f97c9', 1.4) +
    path('M13 31q-2 -8 7 -9q3 -10 13 -9q9 0 12 9q9 2 6 9z', PASTRY) +
    dot(24, 24, 2.6, '#3f5fb5') +
    dot(33, 19, 2.6, '#3f5fb5') +
    dot(41, 25, 2.6, '#3f5fb5') +
    dot(31, 27, 2.2, '#3f5fb5'),
  // Plum dumplings
  d09:
    ball(20, 37, 10, '#ecd3a2', '#fbeecb') +
    ball(44, 37, 10, '#ecd3a2', '#fbeecb') +
    ball(32, 27, 11, '#ecd3a2', '#fbeecb') +
    path('M32 29m-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0z', '#6d3f8f') +
    dot(32, 29, 2, '#c98a3c') +
    sugar([
      [17, 33],
      [22, 32],
      [42, 33],
      [47, 34],
      [27, 20],
      [36, 20],
    ]),
  // Pumpkin pie
  d10:
    wedge('#e8862e', [
      ['#d9741f', 10],
      ['#c98a3c', 6],
    ]) +
    ball(39, 22, 6, '#fffaf0', '#fff') +
    path('M36 18q3 -6 6 0z', '#fffaf0'),
  // Chestnut cake
  d11:
    slab('#a8794f', [
      ['#a8794f', 5],
      [CREAM, 4],
      ['#8a5a36', 6],
      [CREAM, 4],
      ['#8a5a36', 6],
    ]) +
    line('M24 18q3 -4 7 -1t7 -1t4 1', '#d9b083', 3) +
    path('M29 14q0 -7 5 -8q5 1 5 8q-5 3 -10 0z', '#6b3f22') +
    path('M29 14q5 3 10 0q-1 2 -5 2t-5 -2z', '#e6cfa4'),
  // Gingerbread
  d12:
    dot(32, 15, 8, '#b5713a') +
    path(
      'M14 24q0 -4 4 -4h28q4 0 4 4t-4 4h-6l5 15q1 4 -3 5t-5 -3l-5 -9l-5 9q-1 4 -5 3t-3 -5l5 -15h-6q-4 0 -4 -4z',
      '#b5713a',
    ) +
    dot(29, 14, 1.2, '#fff') +
    dot(35, 14, 1.2, '#fff') +
    line('M28.5 18q3.5 3 7 0M17 22v4M47 22v4M24 42l5 2M40 42l-5 2', '#fff', 1.4) +
    dot(32, 25, 1.6, BERRY) +
    dot(32, 31, 1.6, LEAF),
};

/** The drawing as SVG markup. It is decoration: the recipe's name always stands next to it. */
export const recipeArt = (id: string): string =>
  `<svg viewBox="0 0 64 56" aria-hidden="true">${PLATE}${ART[id] ?? ''}</svg>`;
