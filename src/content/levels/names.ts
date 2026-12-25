import type { Language } from '../../save/storage';
import type { LevelDefinition } from '../../game/model/types';

/** Croatian names of the campaign levels. The English ones are the level titles. */
const HR: Readonly<Record<string, string>> = {
  L01: 'Prva kriška',
  L02: 'U paru',
  L03: 'Slatki par',
  L04: 'Rođendan',
  L05: 'Festival',
  L06: 'Dvostruka tura',
  L07: 'Špica',
  L08: 'Tanjur plus',
  L09: 'Šareni pladanj',
  L10: 'Nedjeljna ponuda',
  L11: 'Gužva za ručak',
  L12: 'Mirno popodne',
  L13: 'Kritika stiže',
  L14: 'Sofia kuša',
  L15: 'Veliko otvorenje',
  L16: 'Novi početak',
  L17: 'Izlog',
  L18: 'Čajni vrt',
  L19: 'Čokoladna soba',
  L20: 'U nizu',
  L21: 'Dostava',
  L22: 'Svadbeni plan',
  L23: 'Tijesno',
  L24: 'Parada kolača',
  L25: 'Suparnička pekara',
  L26: 'Krovni kafić',
  L27: 'Lijena nedjelja',
  L28: 'Žiri kritičara',
  L29: 'Zadnja narudžba',
  L30: 'Gradska fešta',
};

export const levelName = (level: LevelDefinition, lang: Language): string =>
  (lang === 'hr' ? HR[level.id] : undefined) ?? level.title;

/** The level's number and name, such as "7. Rush Hour". */
export const numberedName = (level: LevelDefinition, lang: Language): string =>
  `${levelNumber(level.id)}. ${levelName(level, lang)}`;

/** The level's number as the player sees it, such as 7 for L07. */
export const levelNumber = (id: string): number => Number(id.replace('L', ''));
