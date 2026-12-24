import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEVELS } from '../../content/levels';
import { createInitialState } from '../../game/generation/expand';
import type { AnalysisMessage, AnalysisRequest } from '../../game/analysis/client';
import { runAnalysis } from '../../game/analysis/run';

/** Stands in for the browser's worker; each test decides when and whether it answers. */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((e: { data: AnalysisMessage }) => void) | null = null;
  onerror: (() => void) | null = null;
  requests: AnalysisRequest[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(r: AnalysisRequest): void {
    this.requests.push(r);
  }
  terminate(): void {
    this.terminated = true;
  }
  say(data: AnalysisMessage): void {
    this.onmessage?.({ data });
  }
}

const state = createInitialState(LEVELS[0]!);
const other = createInitialState(LEVELS[1]!);
let client: typeof import('../../game/analysis/client');

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  FakeWorker.made = [];
  vi.resetModules();
  client = await import('../../game/analysis/client');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('analysis client', () => {
  it('passes on the quick answer first and the complete one after it', () => {
    const answers: boolean[] = [];
    client.requestAnalysis('hints', { state }, (_, done) => answers.push(done));
    const [w] = FakeWorker.made;
    w!.say({ ready: true });
    for (const step of runAnalysis(w!.requests[0]!)) w!.say({ id: w!.requests[0]!.id, ...step });
    expect(answers).toEqual([false, true]);
  });

  it('answers on the main thread when the worker file cannot load', () => {
    const answer = vi.fn();
    client.requestAnalysis('hints', { state }, answer);
    FakeWorker.made[0]!.onerror?.();
    vi.runAllTimers();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0]![0].certainty).toBe('confirmed');
    client.requestAnalysis('hints', { state: other }, answer);
    vi.runAllTimers();
    expect(answer).toHaveBeenCalledTimes(2);
    expect(FakeWorker.made).toHaveLength(1);
  });

  it('answers on the main thread when the worker never reports ready', () => {
    const answer = vi.fn();
    client.requestAnalysis('hints', { state }, answer);
    vi.advanceTimersByTime(3_000);
    expect(answer).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(FakeWorker.made[0]!.terminated).toBe(true);
  });

  it('leaves a slow but working worker alone', () => {
    const answer = vi.fn();
    client.requestAnalysis('hints', { state }, answer);
    FakeWorker.made[0]!.say({ ready: true });
    vi.advanceTimersByTime(60_000);
    expect(answer).not.toHaveBeenCalled();
    expect(FakeWorker.made[0]!.terminated).toBe(false);
  });

  it('stops the running search when the board changes, and starts a fresh worker', () => {
    const stale = vi.fn();
    client.requestAnalysis('hints', { state }, stale);
    const [first] = FakeWorker.made;
    first!.say({ ready: true });
    client.cancelAnalysis();
    expect(first!.terminated).toBe(true);
    const fresh = vi.fn();
    client.requestAnalysis('hints', { state: other }, fresh);
    const second = FakeWorker.made[1]!;
    const { value } = runAnalysis(second.requests[0]!).next();
    second.say({ id: second.requests[0]!.id, ...value! });
    expect(fresh).toHaveBeenCalledTimes(1);
    expect(stale).not.toHaveBeenCalled();
  });

  it('keeps an idle worker for the next request', () => {
    client.requestAnalysis('teach', { state, played: { slot: 0, row: 0, column: 0 } }, vi.fn());
    const [w] = FakeWorker.made;
    for (const step of runAnalysis(w!.requests[0]!)) w!.say({ id: w!.requests[0]!.id, ...step });
    client.cancelAnalysis();
    client.requestAnalysis('hints', { state }, vi.fn());
    expect(FakeWorker.made).toHaveLength(1);
    expect(w!.requests).toHaveLength(2);
  });
});
