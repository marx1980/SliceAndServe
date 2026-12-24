import type { Command, GameState, PlacePlateCommand } from '../model/types';
import type { FailureReport } from './failure';
import type { HintData, TeachComparison } from './hints';
import { runAnalysis, type AnalysisStep } from './run';

/** What each kind of analysis needs, and what it answers with. */
export interface AnalysisJobs {
  hints: { input: { state: GameState }; result: HintData };
  teach: { input: { state: GameState; played: PlacePlateCommand }; result: TeachComparison };
  failure: { input: { states: GameState[]; moves: Command[] }; result: FailureReport };
}
export type AnalysisKind = keyof AnalysisJobs;

export type AnalysisRequest = {
  [K in AnalysisKind]: { id: number; kind: K } & AnalysisJobs[K]['input'];
}[AnalysisKind];

export type AnalysisMessage = { ready: true } | ({ id: number } & AnalysisStep);

/** A worker file that has not loaded by now is treated as missing. */
const READY_TIMEOUT_MS = 4_000;

interface ActiveJob {
  request: AnalysisRequest;
  onResult: (result: never, done: boolean) => void;
}

let worker: Worker | null = null;
let workerBroken = false;
let readyTimer: ReturnType<typeof setTimeout> | undefined;
let active: ActiveJob | null = null;
let nextId = 1;

function dropWorker(): void {
  clearTimeout(readyTimer);
  worker?.terminate();
  worker = null;
}

/** The solver file is missing or failed: answer on this thread, now and for later requests. */
function useMainThread(): void {
  dropWorker();
  workerBroken = true;
  if (active) runHere(active);
}

function deliver(id: number, result: unknown, done: boolean): void {
  const job = active;
  if (!job || job.request.id !== id) return;
  if (done) active = null;
  job.onResult(result as never, done);
}

/** Only the first answer is computed here, because the full check would freeze the game. */
function runHere(job: ActiveJob): void {
  setTimeout(() => {
    if (active !== job) return;
    const first = runAnalysis(job.request).next();
    if (!first.done) deliver(job.request.id, first.value.result, true);
  }, 0);
}

function getWorker(): Worker | null {
  if (worker || workerBroken) return worker;
  if (typeof Worker === 'undefined' || import.meta.env.VITE_NO_WORKER) return null;
  try {
    const w = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<AnalysisMessage>) => {
      if ('ready' in e.data) clearTimeout(readyTimer);
      else deliver(e.data.id, e.data.result, e.data.done);
    };
    w.onerror = useMainThread;
    readyTimer = setTimeout(useMainThread, READY_TIMEOUT_MS);
    worker = w;
  } catch {
    workerBroken = true;
  }
  return worker;
}

/** Stops the running analysis, for example because the board changed. Its answer never arrives. */
export function cancelAnalysis(): void {
  if (!active) return;
  active = null;
  // The solver does not pause for messages, so a busy worker can only be replaced.
  dropWorker();
}

/**
 * Starts an analysis and stops the one before it. `onResult` can be called more than once: hints
 * answer first with one winning line and then, with `done` true, with every move checked.
 */
export function requestAnalysis<K extends AnalysisKind>(
  kind: K,
  input: AnalysisJobs[K]['input'],
  onResult: (result: AnalysisJobs[K]['result'], done: boolean) => void,
): void {
  cancelAnalysis();
  const job: ActiveJob = {
    request: { id: nextId++, kind, ...input } as AnalysisRequest,
    onResult: onResult as ActiveJob['onResult'],
  };
  active = job;
  const w = getWorker();
  if (w) w.postMessage(job.request);
  else runHere(job);
}
