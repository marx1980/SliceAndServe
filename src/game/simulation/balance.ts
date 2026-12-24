import { wilson, type Summary } from './play';

/** Balancing targets from 05_TESTING_SIMULATION_AND_ACCEPTANCE.md. Targets, not hard rules. */
export interface Band {
  agent: string;
  min: number;
  max: number;
  label: string;
}

/** Bands for the level at 0-based `index` in the campaign order. */
export function bandsFor(index: number, relief = false): Band[] {
  const bands: Band[] = [];
  if (index < 3) {
    bands.push({ agent: 'random', min: 0.8, max: 1, label: 'levels 1-3: random above 80%' });
    // Random above 80% already implies a strong agent wins nearly always, so only a floor applies.
    bands.push({
      agent: 'human-error',
      min: 0.85,
      max: 1,
      label: 'levels 1-3: ordinary agent at least 85%',
    });
  } else if (index < 10) {
    bands.push({
      agent: 'human-error',
      min: 0.85,
      max: 0.95,
      label: 'levels 4-10: ordinary agent 85-95%',
    });
  } else if (relief) {
    bands.push({ agent: 'human-error', min: 0.85, max: 0.95, label: 'relief levels: 85-95%' });
  } else if (index < 20) {
    bands.push({ agent: 'human-error', min: 0.75, max: 0.87, label: 'levels 11-20: 75-87%' });
  } else if (index < 30) {
    bands.push({ agent: 'human-error', min: 0.68, max: 0.8, label: 'levels 21-30: 68-80%' });
  }
  bands.push({ agent: 'solver', min: 1, max: 1, label: 'solver wins every campaign level' });
  return bands;
}

/** Below this share of lost games on a full board, the plate supply decides more games than space. */
export const MIN_FULL_BOARD_LOSSES = 0.5;
/** How much more often a player who looks two moves ahead must win on levels 11 to 30. */
export const MIN_LOOKAHEAD_GAIN = 0.15;
/** A third-hat goal must be missable: at most this share of ordinary wins may earn it. */
export const MAX_GOAL_RATE = 0.6;
/** And it must be within reach of ordinary play. */
export const MIN_GOAL_RATE = 0.1;

export interface BalanceFailure {
  level: string;
  trayMode: string;
  agent: string;
  metric: string;
  expected: string;
  actual: number | null;
  label: string;
}

/** Relief levels sit in an easier band than their neighbours. */
export const RELIEF_LEVELS: ReadonlySet<string> = new Set(['L12', 'L27']);

/**
 * Compares summaries with the targets; returns machine-readable failures. Checks across levels only
 * run when the summaries hold the levels and agents they need.
 */
export function checkBalance(summaries: Summary[], levelIds: string[]): BalanceFailure[] {
  const failures: BalanceFailure[] = [];
  const add = (
    s: { level: string; trayMode: string; agent: string },
    metric: string,
    expected: string,
    actual: number | null,
    label: string,
  ): void => {
    const { level, trayMode, agent } = s;
    failures.push({ level, trayMode, agent, metric, expected, actual, label });
  };

  levelIds.forEach((id, index) => {
    const here = summaries.filter((x) => x.level === id);
    for (const band of bandsFor(index, RELIEF_LEVELS.has(id))) {
      for (const s of here.filter((x) => x.agent === band.agent)) {
        // Bands are targets: fail only when the 95% interval misses the band entirely.
        // The deterministic solver must hit its band exactly.
        const exact = band.agent === 'solver';
        const lo = exact ? s.winRate : s.winRateLow;
        const hi = exact ? s.winRate : s.winRateHigh;
        if (hi < band.min || lo > band.max)
          add(s, 'winRate', `${band.min}-${band.max}`, s.winRate, band.label);
      }
    }
    for (const s of here.filter((x) => x.agent === 'human-error')) {
      if (index >= 3 && s.fullBoardLossRate !== null && s.fullBoardLossRate < MIN_FULL_BOARD_LOSSES)
        add(
          s,
          'fullBoardLossRate',
          `>=${MIN_FULL_BOARD_LOSSES}`,
          s.fullBoardLossRate,
          'levels 4-30: most losses come from a full board',
        );
      if (s.goalRate > MAX_GOAL_RATE)
        add(
          s,
          'goalRate',
          `<=${MAX_GOAL_RATE}`,
          s.goalRate,
          'the third hat is missed by at least 40% of ordinary wins',
        );
    }
  });

  const late = levelIds.slice(10);
  const meanWinRate = (agent: string): number | null => {
    const s = summaries.filter((x) => x.agent === agent && late.includes(x.level));
    return s.length ? s.reduce((n, x) => n + x.winRate, 0) / s.length : null;
  };
  const one = meanWinRate('one-move');
  const two = meanWinRate('two-move');
  if (one !== null && two !== null && two - one < MIN_LOOKAHEAD_GAIN)
    add(
      { level: `${late[0]}-${late.at(-1)}`, trayMode: 'all', agent: 'two-move' },
      'winRateGain',
      `>=${MIN_LOOKAHEAD_GAIN}`,
      Number((two - one).toFixed(4)),
      'looking two moves ahead beats taking the best single move',
    );

  const interval = (level: string | undefined): [number, number] | null => {
    const s = summaries.filter((x) => x.level === level && x.agent === 'human-error');
    const runs = s.reduce((n, x) => n + x.runs, 0);
    return runs ? wilson(Math.round(s.reduce((n, x) => n + x.winRate * x.runs, 0)), runs) : null;
  };
  const first = interval(late[0]);
  const last = interval(late.at(-1));
  if (first && last && late.length > 1 && last[1] >= first[0])
    add(
      { level: late.at(-1) as string, trayMode: 'all', agent: 'human-error' },
      'winRateHigh',
      `<${first[0].toFixed(3)}`,
      Number(last[1].toFixed(4)),
      `the last level is harder than ${late[0]}`,
    );
  return failures;
}
