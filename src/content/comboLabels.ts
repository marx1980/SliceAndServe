/** Data-driven combo labels; the highest threshold not above the combo applies. */
export interface ComboLabel {
  combo: number;
  label: { en: string; hr: string };
}

export const COMBO_LABELS: readonly ComboLabel[] = [
  { combo: 2, label: { en: 'Sweet Combo', hr: 'Slatki kombo' } },
  { combo: 3, label: { en: 'Delicious', hr: 'Fantastično' } },
  { combo: 4, label: { en: 'Master Baker', hr: 'Majstor slastičar' } },
  { combo: 5, label: { en: 'Bakery Rush', hr: 'Pekarska gužva' } },
];

export function comboLabel(combo: number, lang: 'en' | 'hr'): string | null {
  let found: ComboLabel | null = null;
  for (const c of COMBO_LABELS) if (combo >= c.combo) found = c;
  return found ? `${found.label[lang]} ×${combo}` : null;
}
