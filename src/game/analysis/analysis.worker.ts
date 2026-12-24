import type { AnalysisMessage, AnalysisRequest } from './client';
import { runAnalysis } from './run';

// Heavy solver work runs here so the UI thread never blocks.
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage(message: AnalysisMessage): void;
};

ctx.onmessage = (e) => {
  for (const step of runAnalysis(e.data)) ctx.postMessage({ id: e.data.id, ...step });
};

ctx.postMessage({ ready: true });
