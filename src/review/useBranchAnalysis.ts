import { useEffect, useRef, useState } from 'react';
import type { EngineMove } from '../ai';
import type { HistoryEntry } from '../store/gameStore';
import { analyzeReviewBranch } from './analyzer';
import type { MoveReviewItem } from './types';

interface BranchEvaluation {
  redCp: number;
  bestMove?: EngineMove;
  onlyMove?: MoveReviewItem['onlyMove'];
}

export function useBranchAnalysis(
  history: HistoryEntry[],
  currentIndex: number,
  origin: number | null,
  engineId: string,
) {
  const results = useRef(new WeakMap<HistoryEntry, BranchEvaluation>());
  const pending = useRef<Promise<void>>(Promise.resolve());
  const [, refresh] = useState(0);
  const [failure, setFailure] = useState<{ entry: HistoryEntry; message: string }>();
  const current = history[currentIndex];

  useEffect(() => {
    results.current = new WeakMap();
    setFailure(undefined);
  }, [origin, engineId]);

  useEffect(() => {
    if (origin === null) return;
    const cache = results.current;
    const entries = history.slice(origin);
    const ordered = [current, ...entries.filter(entry => entry !== current)]
      .filter(entry => entry && !cache.has(entry));
    if (ordered.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = pending.current.then(async () => {
      if (signal.aborted) return;
      try {
        await analyzeReviewBranch(engineId, ordered, signal, (entry, result) => {
          cache.set(entry, result);
          refresh(version => version + 1);
        });
      } catch (error) {
        if (!signal.aborted) {
          setFailure({ entry: current, message: error instanceof Error ? error.message : '变招分析失败' });
        }
      }
    });
    return () => controller.abort();
  }, [history, current, origin, engineId]);

  return {
    current: origin === null ? undefined : results.current.get(current),
    error: origin !== null && failure?.entry === current ? failure?.message : undefined,
    results: results.current,
  };
}
