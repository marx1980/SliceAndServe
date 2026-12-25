import { box, dot, line, oval, path } from '../ui/svg';
import type { BakeryStyle } from '../save/storage';

/**
 * The bakery as one drawing of 357 x 246 units. Every area and every decoration is a piece of it, so
 * the same piece also makes the small picture on a button. The sky is the background of the element
 * that holds the drawing, and the ground and the clouds run on past its edges.
 */
type Crop = [x: number, y: number, width: number, height: number];
interface Piece {
  /** What to show of the drawing in a small picture. */
  crop: Crop | Record<BakeryStyle, Crop>;
  draw(style: BakeryStyle): string;
  /** Areas stand there in grey until they open. */
  closed?: string;
}

const INK = '#6b4a2a';
const GREY = '#b7a88f';
const SHADE = '#998a72';
const RED = '#e5484d';
const YELLOW = '#f2c94c';
const GREEN = '#6fbf73';
const LEAF = '#4f9a57';
const BLUE = '#4a6fe3';
const PURPLE = '#9b59b6';
const ORANGE = '#e08a2e';
const PINK = '#ffc2c4';

const outline = (d: string, fill: string, color: string, width: number): string =>
  path(d, fill, { stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round' });

/** Cosy is warm walls and wood, Modern is cool walls, white and slate. */
const LOOK = {
  a: { wood: '#a86a3d', dark: '#8d5530', top: '#f6ead2', metal: '#8d99a6', lamp: RED },
  b: { wood: '#f4f7f8', dark: '#cfd9de', top: '#4c5d69', metal: '#4c5d69', lamp: '#2a9d8f' },
} as const;

/** A room with a hanging lamp and its light. */
function room(x: number, y: number, w: number, h: number, wall: string, lamp: string): string {
  const m = x + w / 2;
  return (
    box(x, y, w, h, wall, 3) +
    path(`M${m - 8} ${y + 13}L${m - 22} ${y + h - 14}h44L${m + 8} ${y + 13}z`, '#fffbe6', {
      opacity: 0.55,
    }) +
    line(`M${m} ${y}v6`, INK, 2) +
    path(`M${m - 8} ${y + 13}q8 -12 16 0z`, lamp)
  );
}

const jars = (x: number, y: number, colors: readonly string[]): string =>
  line(`M${x - 2} ${y}h${colors.length * 8 + 1}`, INK, 2) +
  colors.map((c, i) => box(x + i * 8, y - 9 + (i % 2) * 2, 5, 8 - (i % 2) * 2, c)).join('');

/** Folds of an awning in two colours. */
function awning(x: number, y: number, w: number, folds: number, color: string): string {
  const step = w / folds;
  let out = '';
  for (let i = 0; i < folds; i++) {
    const fill = i % 2 ? '#fff' : color;
    const l = x + i * step;
    out += path(`M${l} ${y}h${step}v13a${step / 2} 4 0 0 1 -${step} 0z`, fill);
  }
  return out + line(`M${x} ${y}h${w}`, INK, 1.4);
}

const cupcake = (x: number, y: number, cream: string): string =>
  path(`M${x - 5} ${y}l1.5 7h7l1.5 -7z`, '#b5793f') +
  path(`M${x - 6} ${y}q0 -4 3 -5q1 -4 6 -2q4 2 3 7z`, cream) +
  dot(x + 0.5, y - 7, 1.6, RED);

const AREAS: Record<string, Piece> = {
  counter: {
    crop: [98, 138, 70, 74],
    draw(style) {
      const c = LOOK[style];
      const doors = [108, 126, 144].map((x) => box(x, 194, 14, 13, c.dark)).join('');
      return (
        room(
          100,
          140,
          66,
          70,
          style === 'a' ? '#ffd9c2' : '#dcebf0',
          style === 'a' ? BLUE : c.lamp,
        ) +
        jars(106, 161, [RED, YELLOW]) +
        jars(145, 161, [PURPLE, GREEN]) +
        // The baker
        path('M122 190q0 -15 11 -15t11 15z', '#fff') +
        dot(133, 169, 6.5, '#f0c39a') +
        path('M126 166v-4q-3 -6 3 -6q4 -4 8 0q6 0 3 6v4z', '#fff') +
        line('M126.5 165.500h13', '#d9cbb0', 1) +
        dot(130.8, 169.5, 0.9, INK) +
        dot(135.2, 169.5, 0.9, INK) +
        line('M130.8 172q2.2 1.8 4.4 0', INK, 0.9) +
        box(104, 190, 58, 20, c.wood) +
        doors +
        box(102, 186, 62, 5, c.top, 1) +
        cupcake(112, 179, PINK) +
        cupcake(124, 179, '#fff2b0') +
        box(147, 177, 12, 9, c.metal, 1.5) +
        box(149, 174, 8, 5, '#cfe6d2', 1)
      );
    },
    closed:
      box(100, 140, 66, 70, GREY, 3) + box(104, 186, 58, 24, SHADE) + box(147, 177, 12, 9, SHADE),
  },
  kitchen: {
    crop: [26, 138, 70, 74],
    draw(style) {
      const c = LOOK[style];
      return (
        room(28, 140, 66, 70, style === 'a' ? '#ffe3ae' : '#e3eedd', style === 'a' ? RED : c.lamp) +
        box(33, 176, 30, 34, c.metal, 2) +
        box(37, 186, 22, 16, '#3f3227', 2) +
        path('M40 201q8 -14 16 0z', '#f2a33c') +
        dot(39, 181, 1.8, '#fff') +
        dot(46, 181, 1.8, '#fff') +
        box(38, 168, 18, 8, '#5b6a78', 2) +
        line('M56 171h7', '#5b6a78', 2.4) +
        box(66, 183, 26, 27, c.wood) +
        box(64, 179, 30, 5, c.top, 1) +
        outline('M70 179q0 -10 9 -10t9 10z', '#f3e5c4', '#d2b98a', 1) +
        jars(71, 160, [GREEN, ORANGE])
      );
    },
    closed:
      box(28, 140, 66, 70, GREY, 3) + box(33, 176, 30, 34, SHADE, 2) + box(64, 181, 30, 29, SHADE),
  },
  window: {
    crop: [164, 136, 82, 78],
    draw(style) {
      const c = LOOK[style];
      const shelf = style === 'a' ? '#c9a676' : c.metal;
      return (
        box(172, 140, 66, 70, style === 'a' ? '#d9ecf5' : '#eef4e6', 3) +
        line('M177 184h56M177 205h56', shelf, 3) +
        box(181, 173, 14, 9, '#f3e5c4') +
        box(180, 170, 16, 4, RED, 1) +
        box(200, 175, 13, 7, '#7a4a2b') +
        path('M199 175q7.5 -8 15 0z', '#c9966b') +
        box(218, 173, 13, 9, GREEN) +
        box(217, 170, 15, 4, '#cdeccf', 1) +
        cupcake(187, 196, '#fad3a1') +
        path('M199 203h16v-10z', YELLOW) +
        path('M199 203l16 -10l-3 -2l-13 10z', '#fff2b0') +
        dot(225, 197, 5.5, PURPLE) +
        dot(225, 197, 2, '#eef4e6') +
        awning(167, 140, 77, 7, style === 'a' ? RED : c.lamp)
      );
    },
    closed:
      box(172, 140, 66, 70, GREY, 3) +
      line('M177 184h56M177 205h56', SHADE, 3) +
      box(167, 140, 77, 14, SHADE, 2),
  },
  garden: {
    crop: [249, 121, 108, 98],
    draw(style) {
      const cosy = style === 'a';
      const crown = cosy ? '#7cc07f' : '#f3a9bd';
      const light = cosy ? '#a5d8a4' : '#fbd3dd';
      const wood = cosy ? '#a86a3d' : '#ffffff';
      return (
        line('M320 216v-46M320 182l-9 -9', '#8d5530', 6) +
        dot(302, 162, 15, crown) +
        dot(338, 162, 15, crown) +
        dot(320, 150, 25, crown) +
        oval(312, 141, 9, 6, light) +
        oval(334, 157, 6, 4, light) +
        [
          [305, 160],
          [326, 140],
          [331, 168],
          [316, 160],
        ]
          .map(([x, y]) => dot(x!, y!, 2.4, cosy ? RED : '#fff'))
          .join('') +
        line('M262 216v-19M300 216v-19', cosy ? '#8d5530' : SHADE, 3.5) +
        box(253, 193, 56, 5, wood, 2) +
        path('M271 193q-3 -11 8 -11t8 11z', cosy ? BLUE : '#2a9d8f') +
        line('M287 187q5 -1 6 -5M271 187q-5 -4 -5 2', cosy ? BLUE : '#2a9d8f', 2) +
        dot(279, 181, 1.6, YELLOW) +
        box(296, 187, 7, 6, '#fff', 1.5) +
        line('M279 177q3 -4 0 -7', '#fff', 1.4)
      );
    },
    closed:
      line('M320 216v-46', SHADE, 6) +
      dot(302, 162, 15, GREY) +
      dot(338, 162, 15, GREY) +
      dot(320, 150, 25, GREY) +
      line('M262 216v-19M300 216v-19M256 195h50', SHADE, 4),
  },
  chocolate: {
    crop: [26, 64, 105, 68],
    draw(style) {
      const c = LOOK[style];
      const cosy = style === 'a';
      return (
        room(28, 68, 101, 60, cosy ? '#f0d2b0' : '#e6dff0', cosy ? ORANGE : c.lamp) +
        // Chocolate fountain
        box(68, 108, 21, 4, '#5a3320', 2) +
        path('M72 108q0 -7 6.5 -7t6.5 7z', '#7a4a2b') +
        path('M74.5 101q0 -6 4 -6t4 6z', '#7a4a2b') +
        box(77.5, 91, 2, 5, '#7a4a2b') +
        box(60, 112, 37, 4, c.top, 1) +
        box(63, 116, 31, 12, c.wood) +
        // Shelves of chocolates
        line('M33 90h22M33 106h22', INK, 2) +
        [34, 41, 48]
          .map((x, i) => box(x, 82, 5, 7, ['#5a3320', '#c9966b', '#7a4a2b'][i]!, 1))
          .join('') +
        [35, 43, 50]
          .map((x, i) => dot(x + 1, 102, 3, ['#7a4a2b', '#f6ead2', '#5a3320'][i]!))
          .join('') +
        box(34, 116, 20, 12, c.dark, 1) +
        // Gift boxes
        box(102, 114, 20, 14, '#5a3320', 1) +
        line('M112 114v14M102 119h20', YELLOW, 2) +
        box(105, 104, 14, 10, RED, 1) +
        line('M112 104v10', '#fff', 1.8) +
        path('M112 104q-6 -6 -5 0zM112 104q6 -6 5 0z', '#fff')
      );
    },
    closed:
      box(28, 68, 101, 60, GREY, 3) +
      box(34, 82, 21, 46, SHADE, 1) +
      box(63, 112, 31, 16, SHADE) +
      path('M70 112q0 -16 8.5 -18q8.5 2 8.5 18z', SHADE) +
      box(102, 108, 20, 20, SHADE, 1),
  },
  wedding: {
    crop: [135, 64, 105, 68],
    draw(style) {
      const c = LOOK[style];
      const cosy = style === 'a';
      const ice = cosy ? '#fff' : '#fbe9ee';
      const trim = cosy ? '#f3a9bd' : '#2a9d8f';
      const tier = (x: number, y: number, w: number, h: number): string =>
        box(x, y, w, h, ice, 1.5) + line(`M${x + 1} ${y + h - 1.5}h${w - 2}`, trim, 1.6);
      return (
        room(137, 68, 101, 60, cosy ? '#fbdfe4' : '#dcebf0', cosy ? PURPLE : c.lamp) +
        tier(171, 103, 34, 10) +
        tier(176, 94, 24, 9) +
        tier(181, 86, 14, 8) +
        path('M188 85q-5 -5 -2.5 -6.500q2 -1 2.5 1q.500 -2 2.5 -1q2.5 1.5 -2.5 6.500z', RED) +
        box(164, 113, 48, 4, c.top, 1) +
        line('M169 117v11M207 117v11', c.metal, 3) +
        // Flowers and a picture
        box(146, 113, 10, 15, c.dark, 1) +
        line('M151 113v-9M151 113l-5 -8M151 113l5 -8', LEAF, 1.4) +
        dot(151, 102, 3, RED) +
        dot(145, 104, 2.6, YELLOW) +
        dot(157, 104, 2.6, PINK) +
        box(217, 80, 15, 18, '#fff', 1) +
        box(219, 82, 11, 14, cosy ? '#ffd9c2' : '#cfe0e6') +
        dot(224.5, 89, 3, trim) +
        box(217, 112, 14, 16, c.wood, 1)
      );
    },
    closed:
      box(137, 68, 101, 60, GREY, 3) +
      box(171, 103, 34, 10, SHADE) +
      box(176, 94, 24, 9, SHADE) +
      box(181, 86, 14, 8, SHADE) +
      box(164, 113, 48, 15, SHADE, 1) +
      box(217, 80, 15, 18, SHADE, 1),
  },
  rooftop: {
    crop: [103, 0, 60, 52],
    draw(style) {
      const cosy = style === 'a';
      const rail = cosy ? '#8d5530' : '#ffffff';
      const cloth = cosy ? RED : '#2a9d8f';
      const chair = (x: number, flip: number): string =>
        line(`M${x} 50v-9h${7 * flip}v9M${x} 41v-9`, cosy ? '#a86a3d' : '#4c5d69', 2);
      return (
        line(
          'M26 50v-14M58 50v-14M90 50v-14M176 50v-14M208 50v-14M240 50v-14M26 37h64M176 37h64',
          rail,
          3,
        ) +
        [34, 48, 66, 80, 184, 198, 216, 230]
          .map((x, i) => box(x - 4, 44, 8, 6, '#b3603b', 1) + dot(x, 41, 4.5, i % 2 ? LEAF : GREEN))
          .join('') +
        line('M133 50V18', INK, 2.6) +
        path('M104 24q4 -20 29 -20t29 20z', cloth) +
        path('M123 24q2 -18 10 -20q8 2 10 20z', '#fff') +
        line('M121 40h24', cosy ? '#a86a3d' : '#4c5d69', 3.6) +
        box(126, 34, 5, 5, '#fff', 1) +
        cupcake(140, 33, PINK) +
        chair(112, 1) +
        chair(154, -1)
      );
    },
    closed:
      line(
        'M26 50v-14M58 50v-14M90 50v-14M176 50v-14M208 50v-14M240 50v-14M26 37h64M176 37h64M133 50V18',
        SHADE,
        3,
      ) +
      path('M104 24q4 -20 29 -20t29 20z', GREY) +
      line('M121 40h24', SHADE, 4),
  },
};

const LIGHTS = [36, 52, 68, 88, 104, 120, 140, 156, 172, 194, 210, 226];

const DECOR: Record<string, Piece> = {
  lights: {
    crop: [26, 126, 68, 30],
    draw(style) {
      const cord = line(`M26 133${'q27 9 54 0'.repeat(4)}`, INK, 1.2);
      const colors = [YELLOW, RED, GREEN, BLUE];
      return (
        cord +
        LIGHTS.map((x, i) => {
          const y = [136, 137.5, 136][i % 3]!;
          const color = colors[i % 4]!;
          if (style === 'a') return dot(x, y + 1.5, 2.8, '#fff') + dot(x, y + 1.5, 2.2, color);
          return i % 2
            ? ''
            : box(x - 1.5, y - 0.5, 3, 1.5, INK) +
                oval(x, y + 5.5, 4.6, 5, color) +
                oval(x, y + 5.5, 2, 5, '#fff6') +
                box(x - 1.5, y + 10, 3, 1.5, INK);
        }).join('')
      );
    },
  },
  plant: {
    crop: [-6, 182, 32, 40],
    draw: (style) =>
      style === 'a'
        ? path('M3 207h15l-2 13h-11z', '#b3603b') +
          dot(10.5, 199, 9, LEAF) +
          dot(6, 196, 2.4, RED) +
          dot(13, 193, 2.4, YELLOW) +
          dot(15, 200, 2.4, '#fff') +
          dot(8, 203, 2.4, PINK)
        : box(4, 208, 13, 12, '#4c5d69', 1.5) +
          line('M10.5 208v-10', '#8d5530', 2.4) +
          dot(10.5, 199, 6.5, LEAF) +
          dot(10.5, 189, 4.6, GREEN),
  },
  sign: {
    crop: [244, 140, 32, 38],
    draw: (style) =>
      line('M246 146h20M250 146v6M264 146v6', '#4b3a2a', 2) +
      dot(257, 162, 11, '#4b3a2a') +
      dot(257, 162, 9.5, '#fffaf0') +
      (style === 'a'
        ? cupcake(256.5, 162, PINK)
        : line(
            'M252 166q-3 -9 3 -8q3 1 2 4t-1 5M262 166q3 -9 -3 -8q-3 1 -2 4t1 5',
            '#b5793f',
            2.4,
          )),
  },
  pet: {
    crop: [52, 210, 40, 32],
    draw: (style) =>
      style === 'a'
        ? path('M66 238q-3 -14 6 -15q9 1 7 15z', ORANGE) +
          line('M79 236q8 0 6 -9', ORANGE, 3) +
          path('M65 222v-7l4 3h5l4 -3v7q-2 5 -6.5 5t-6.5 -5z', ORANGE) +
          dot(69.5, 221, 1, INK) +
          dot(74, 221, 1, INK) +
          path('M70.8 223h2l-1 1.300z', '#fff') +
          path('M69 238q0 -7 3 -7t3 7z', '#fff')
        : path('M64 238q-2 -12 7 -13q9 1 9 13z', '#c9966b') +
          line('M80 235q6 -2 5 -7', '#c9966b', 3) +
          box(64, 215, 14, 12, '#c9966b', 5) +
          path('M64 216q-5 2 -3 9q3 1 4 -5zM78 216q5 2 3 9q-3 1 -4 -5z', '#7a4a2b') +
          oval(71, 224, 4, 3, '#fff2dc') +
          dot(68, 219.5, 1, INK) +
          dot(74, 219.5, 1, INK) +
          oval(71, 222.5, 1.6, 1.1, INK) +
          line('M65 228h12', RED, 2),
  },
  boxes: {
    crop: [30, 110, 44, 26],
    draw: (style) =>
      [34, 86, 143, 195]
        .map((x) => {
          const stems = [4, 11, 18, 25, 32];
          return (
            stems
              .map((dx, i) =>
                style === 'a'
                  ? line(`M${x + dx} 127v-5`, LEAF, 1.4) +
                    path(
                      `M${x + dx - 2.5} 117l1.2 1.800l1.3 -2l1.3 2l1.2 -1.800v4q-2.5 3 -5 0z`,
                      [RED, YELLOW, PINK][i % 3]!,
                    )
                  : line(`M${x + dx} 127v-3`, LEAF, 1.4) +
                    line(`M${x + dx} 123v-6`, i % 2 ? PURPLE : '#b48ad0', 3),
              )
              .join('') + box(x, 126, 36, 6, style === 'a' ? '#8d5530' : '#fff', 1)
          );
        })
        .join(''),
  },
  flags: {
    crop: [18, 52, 76, 22],
    draw: (style) => {
      const cord = `M18 58${'q19 8 38 0'.repeat(6)}`;
      const spots = Array.from({ length: 24 }, (_, i) => 23 + i * 9.5);
      const sag = (x: number): number => 58 + 4 * Math.sin((((x - 18) % 38) / 38) * Math.PI);
      return (
        line(cord, style === 'a' ? INK : LEAF, style === 'a' ? 1.2 : 4) +
        spots
          .map((x, i) =>
            style === 'a'
              ? path(
                  `M${x - 3.5} ${sag(x).toFixed(1)}h7l-3.5 8z`,
                  [RED, YELLOW, BLUE, GREEN][i % 4]!,
                )
              : dot(x, Number(sag(x).toFixed(1)), 1.8, i % 2 ? RED : YELLOW),
          )
          .join('')
      );
    },
  },
  ride: {
    crop: [262, 199, 58, 45],
    draw: (style) =>
      style === 'a'
        ? [274, 304]
            .map((x) => outline(`M${x - 8} 234a8 8 0 1 0 16 0a8 8 0 1 0 -16 0z`, 'none', INK, 2))
            .join('') +
          line(
            'M274 234l8 -12h17l5 12M282 222l7 12l10 -12M289 234h-15M299 222l-2 -5h5M279 220h6',
            RED,
            2.2,
          ) +
          box(301, 212, 13, 8, '#c9966b', 1) +
          cupcake(307.5, 210, PINK)
        : line('M264 224h46M264 230h46', '#a86a3d', 4) +
          line('M268 230v11M306 230v11M268 218v12M306 218v12', '#4b3a2a', 2.6),
  },
  street: {
    crop: { a: [326, 162, 36, 82], b: [326, 196, 36, 48] },
    draw: (style) =>
      style === 'a'
        ? line('M344 240v-58', '#4b3a2a', 3) +
          box(338, 236, 12, 5, '#4b3a2a', 1.5) +
          path('M337 172h14l-3 12h-8z', '#fff2b0') +
          path('M335 172q9 -8 18 0z', '#4b3a2a') +
          box(339, 183, 10, 2.5, '#4b3a2a')
        : box(334, 206, 20, 34, RED, 2) +
          path('M334 208q0 -9 10 -9t10 9z', '#c9343a') +
          box(338, 212, 12, 2.6, '#4b3a2a', 1) +
          box(338, 219, 12, 9, '#fff', 1) +
          line('M338 219l6 5l6 -5', SHADE, 1) +
          box(332, 238, 24, 4, '#c9343a', 1),
  },
  sky: {
    crop: { a: [280, 9, 54, 68], b: [242, 56, 132, 72] },
    draw: (style) =>
      style === 'a'
        ? path('M288 32a19 19 0 1 1 38 0q0 13 -13 24h-12q-13 -11 -13 -24z', RED) +
          path('M298 32q0 -19 9 -19t9 19q0 13 -5 24h-8q-5 -11 -5 -24z', YELLOW) +
          line('M302 56l1 9M312 56l-1 9', INK, 1.2) +
          box(301, 65, 12, 8, '#a86a3d', 2)
        : [RED, ORANGE, YELLOW, GREEN, BLUE, PURPLE]
            .map((c, i) =>
              path(
                `M${252 + i * 5} 122a${56 - i * 5} ${56 - i * 5} 0 0 1 ${112 - i * 10} 0`,
                'none',
                {
                  stroke: c,
                  'stroke-width': 5,
                  opacity: 0.75,
                },
              ),
            )
            .join(''),
  },
  yard: {
    crop: [166, 200, 74, 46],
    draw: (style) =>
      style === 'a'
        ? line('M203 212q-10 -9 -13 6M203 212q10 -9 13 6M203 214v-7', '#7fc3e8', 2.2) +
          box(200.5, 212, 5, 14, '#cfc6b4') +
          path('M190 217h26l-4 5h-18z', '#e3dbca') +
          path('M178 229h50l-5 13h-40z', '#cfc6b4') +
          oval(203, 229, 25, 4.5, '#e3dbca') +
          oval(203, 229, 21, 3, '#9fd3ee')
        : box(182, 224, 42, 11, '#2a9d8f', 1.5) +
          line('M224 226l10 -6', '#8d5530', 2.6) +
          [191, 215]
            .map((x) =>
              outline(`M${x - 5} 238a5 5 0 1 0 10 0a5 5 0 1 0 -10 0z`, '#fffaf0', INK, 1.8),
            )
            .join('') +
          [186, 194, 202, 210, 219]
            .map(
              (x, i) =>
                dot(x, 221, 4.6, LEAF) +
                dot(x - 1, 216 + (i % 2) * 2, 3, [RED, YELLOW, PINK, PURPLE, '#fff'][i]!),
            )
            .join(''),
  },
};

/** What stands in front of what, from back to front. */
const BEHIND = ['sky', 'rooftop'];
const HOUSE = ['chocolate', 'wedding', 'kitchen', 'counter', 'window'];
const FRONT = [
  'garden',
  'flags',
  'boxes',
  'lights',
  'plant',
  'sign',
  'street',
  'yard',
  'ride',
  'pet',
];

const PIECES: Record<string, Piece> = { ...AREAS, ...DECOR };

/** Draws the bakery. `look` gives the style of a piece, or null while it is not open yet. */
export function bakeryScene(look: (id: string) => BakeryStyle | null): string {
  const part = (id: string): string => {
    const style = look(id);
    const piece = PIECES[id]!;
    return style ? piece.draw(style) : (piece.closed ?? '');
  };
  const cloud = (x: number, y: number): string =>
    `<g opacity=".85">${oval(x, y, 24, 8, '#fff')}${oval(x + 14, y - 6, 14, 8, '#fff')}${oval(x - 12, y - 5, 10, 6, '#fff')}</g>`;
  return (
    `<svg viewBox="0 0 357 246" preserveAspectRatio="xMidYMax" aria-hidden="true">` +
    cloud(70, -48) +
    cloud(290, -112) +
    cloud(110, -190) +
    cloud(-60, 60) +
    cloud(300, 108) +
    cloud(420, 40) +
    BEHIND.map(part).join('') +
    box(-600, 212, 1560, 40, '#cfe0ae') +
    box(-600, 226, 1560, 400, '#e9d9b6') +
    box(20, 50, 226, 9, '#a4552f', 2) +
    box(20, 58, 226, 160, '#c9724a') +
    `<g opacity=".5">${line('M22 64h222M22 136h222', '#b3603b', 1)}</g>` +
    HOUSE.map(part).join('') +
    box(14, 210, 238, 8, '#a4552f') +
    FRONT.map(part).join('') +
    `</svg>`
  );
}

/** One area or decoration as a small picture. The inner drawing cuts off everything around it. */
export function bakeryPiece(id: string, style: BakeryStyle): string {
  const piece = PIECES[id];
  if (!piece) return '';
  const [x, y, width, height] = Array.isArray(piece.crop) ? piece.crop : piece.crop[style];
  return (
    `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">` +
    `<svg width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">` +
    `${piece.draw(style)}</svg></svg>`
  );
}
