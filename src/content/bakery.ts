import type { BakeryStyle } from '../save/storage';

export interface BakeryArea {
  id: string;
  name: { en: string; hr: string };
  /** Completed levels needed to restore the area. */
  restoredAt: number;
  styles: Record<BakeryStyle, { en: string; hr: string }>;
}

const STYLES = {
  a: { en: 'Cosy', hr: 'Ugodno' },
  b: { en: 'Modern', hr: 'Moderno' },
};

/** Seven persistent areas. Restoration is cosmetic: nothing gates play. */
export const BAKERY_AREAS: readonly BakeryArea[] = [
  {
    id: 'counter',
    name: { en: 'Front counter', hr: 'Pult' },
    restoredAt: 2,
    styles: STYLES,
  },
  {
    id: 'kitchen',
    name: { en: 'Kitchen', hr: 'Kuhinja' },
    restoredAt: 6,
    styles: STYLES,
  },
  {
    id: 'window',
    name: { en: 'Display window', hr: 'Izlog' },
    restoredAt: 10,
    styles: STYLES,
  },
  {
    id: 'garden',
    name: { en: 'Tea garden', hr: 'Čajni vrt' },
    restoredAt: 15,
    styles: STYLES,
  },
  {
    id: 'chocolate',
    name: { en: 'Chocolate room', hr: 'Čokoladna soba' },
    restoredAt: 20,
    styles: STYLES,
  },
  {
    id: 'wedding',
    name: { en: 'Wedding-cake studio', hr: 'Atelijer svadbenih torti' },
    restoredAt: 25,
    styles: STYLES,
  },
  {
    id: 'rooftop',
    name: { en: 'Rooftop cafe', hr: 'Krovni kafić' },
    restoredAt: 30,
    styles: STYLES,
  },
];

export const isRestored = (area: BakeryArea, completed: number): boolean =>
  completed >= area.restoredAt;
