import type { EngineMove, EngineScore } from '../ai';
import type { HistoryEntry } from '../store/gameStore';
import type { Side } from '../engine/xiangqi';
import type { MoveClassification, MoveReviewItem, ReviewReport } from './types';

export const MATE_CP_VALUE = 10000;

export interface RunGameReviewOptions {
  history: unknown[];
  engineId?: string;
  depth?: number;
  movetimeMs?: number;
  detectOnlyMoves?: boolean;
  signal?: AbortSignal;
  onProgress?: (report: ReviewReport) => void;
}

export function scoreToRedPerspective(score: EngineScore, _sideToMove: Side): EngineScore {
  return score;
}

export function scoreToRedCp(score: EngineScore, _sideToMove: Side): number {
  return score.kind === 'mate' ? (score.plies >= 0 ? MATE_CP_VALUE : -MATE_CP_VALUE) : score.value;
}

export function scoreToWinRatePct(redCp: number): number {
  return Math.max(3, Math.min(97, 50 + redCp / 20));
}

export function classifyMove(_cpLoss: number): MoveClassification {
  return 'good';
}

export function formatPvNotations(): string[] {
  return [];
}

export async function analyzeReviewBranch(_engineId: string, _entries: readonly HistoryEntry[], _signal: AbortSignal, _onResult: (entry: HistoryEntry, result: { redCp: number; bestMove?: EngineMove; onlyMove?: MoveReviewItem['onlyMove'] }) => void): Promise<void> {}

export async function runGameReviewAnalysis(_options: RunGameReviewOptions): Promise<ReviewReport | null> {
  return null;
}
