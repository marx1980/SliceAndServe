import { dayName } from './home';
import type { GameSession } from './session';
import { t } from '../ui/strings';

/** A won Daily Bake as text: the date, the result and one mark per move, without the moves. */
export function dailyShareText(session: GameSession, link: string): string {
  const lang = session.settings.language;
  const { moves, streak } = session.winStats();
  const marks = session.moveMarks().map((cake) => (cake ? '🍰' : '⚪'));
  const lines: string[] = [];
  for (let i = 0; i < marks.length; i += 10) lines.push(marks.slice(i, i + 10).join(''));
  return [
    `Slice & Serve · ${dayName(session.level.title, lang)}`,
    `${t(lang, 'moves')} ${moves} · ${t(lang, 'streak')} ${streak}`,
    ...lines,
    link,
  ].join('\n');
}

// Both are missing where the page is not served over https, whatever the types say.
const device = navigator as Partial<Pick<Navigator, 'share' | 'clipboard'>>;
export const canShare = (): boolean => !!device.share || !!device.clipboard;

/** Opens the share sheet of the device, or copies the text where there is none. */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'none'> {
  if (device.share) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'none';
    }
  }
  try {
    if (!device.clipboard) return 'none';
    await device.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'none';
  }
}
