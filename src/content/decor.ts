import type { BakeryStyle } from '../save/storage';

/** Something to put around the bakery. It opens with enough hats and comes in two kinds. */
export interface Decoration {
  id: string;
  /** Hats needed. They are counted, never spent. */
  hats: number;
  styles: Record<BakeryStyle, { en: string; hr: string }>;
}

type Row = [id: string, hats: number, a: [string, string], b: [string, string]];

const ROWS: Row[] = [
  ['lights', 5, ['Fairy lights', 'Lampice'], ['Lanterns', 'Lampioni']],
  ['plant', 10, ['Flower pot', 'Cvijeće'], ['Small tree', 'Drvce']],
  ['sign', 16, ['Cupcake sign', 'Natpis s muffinom'], ['Pretzel sign', 'Natpis s perecom']],
  ['pet', 23, ['Cat', 'Mačka'], ['Dog', 'Pas']],
  ['boxes', 31, ['Tulips', 'Tulipani'], ['Lavender', 'Lavanda']],
  ['flags', 40, ['Flags', 'Zastavice'], ['Garland', 'Girlanda']],
  ['ride', 50, ['Bicycle', 'Bicikl'], ['Bench', 'Klupa']],
  ['street', 61, ['Street lamp', 'Ulična svjetiljka'], ['Letterbox', 'Poštanski sandučić']],
  ['sky', 73, ['Balloon', 'Balon'], ['Rainbow', 'Duga']],
  ['yard', 86, ['Fountain', 'Fontana'], ['Flower cart', 'Kolica s cvijećem']],
];

export const DECORATIONS: readonly Decoration[] = ROWS.map(([id, hats, a, b]) => ({
  id,
  hats,
  styles: { a: { en: a[0], hr: a[1] }, b: { en: b[0], hr: b[1] } },
}));
