import type { AnalysisJobs, AnalysisKind, AnalysisRequest } from './client';
import { analyzeFailure } from './failure';
import { completeHints, quickHints, teachMove } from './hints';

export interface AnalysisStep {
  result: AnalysisJobs[AnalysisKind]['result'];
  /** True for the last answer to a request. */
  done: boolean;
}

/** Runs one request step by step. Each answer replaces the one before it; the first comes quickly. */
export function* runAnalysis(req: AnalysisRequest): Generator<AnalysisStep, void> {
  switch (req.kind) {
    case 'hints': {
      const first = quickHints(req.state);
      yield { result: first, done: first.counted };
      if (!first.counted) yield { result: completeHints(req.state, first), done: true };
      break;
    }
    case 'teach':
      yield { result: teachMove(req.state, req.played), done: true };
      break;
    case 'failure':
      yield { result: analyzeFailure(req.states, req.moves), done: true };
      break;
  }
}
