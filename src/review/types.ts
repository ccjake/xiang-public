import type { EngineMove, EngineScore } from '../ai';
import type { Move, Position, Side } from '../engine/xiangqi';

export type MoveClassification =
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

/**
 * L3 扩展钩子：「人话棋理诊断」与「本局错题重练」种子数据。
 * L2 阶段保留为可选字段，便于后续无破坏接入战术归因引擎。
 */
export interface ReviewDiagnosis {
  summary: string;
  reasons: string[];
  highlightedPositions: Position[];
  puzzleSeed?: {
    fen: string;
    expectedFrom: Position;
    expectedTo: Position;
    expectedNotation: string;
  };
}

export interface MoveReviewItem {
  /** 对应 history 中的索引（1..N） */
  ply: number;
  side: Side;
  notation: string;
  playedMove: Move;
  /** 本着落子前（以红方为正）局面分，单位 centipawn，将杀映射为 ±10000 */
  scoreBeforeRedCp: number;
  /** 本着落子后（以红方为正）局面分，单位 centipawn */
  scoreAfterRedCp: number;
  /** 红方视角的原始 EngineScore（含具体几步绝杀信息） */
  scoreAfterRedRaw: EngineScore;
  /** 行棋方本着损失分数（>= 0，越大代表失误越重） */
  cpLoss: number;
  classification: MoveClassification;
  /** 引擎针对落子前局面的首选正着 */
  bestMove: EngineMove;
  bestMoveNotation: string;
  onlyMove?: { reason: 'forced' | 'mate' | 'gap'; gapCp?: number };
  /** 引擎推荐变化线（从落子前局面起算） */
  pv: EngineMove[];
  pvNotations: string[];
  depth?: number;
  /** L3 预留：人话棋理诊断 */
  diagnosis?: ReviewDiagnosis;
}

export interface ReviewPuzzleItem {
  ply: number;
  side: Side;
  playedNotation: string;
  classification: MoveClassification;
  cpLoss: number;
  diagnosis: ReviewDiagnosis;
  fen: string;
  expectedFrom: Position;
  expectedTo: Position;
  expectedNotation: string;
}

export type ReviewAnalysisStatus =
  | 'idle'
  | 'running'
  | 'completed'
  | 'aborted'
  | 'error';

export interface ReviewReport {
  engineId: string;
  engineName: string;
  totalPlies: number;
  completedPlies: number;
  status: ReviewAnalysisStatus;
  errorMessage?: string;
  /** 初始局面（history[0]）的红方视角评分 cp */
  initialEvalRedCp: number;
  finalSuggestion?: Pick<MoveReviewItem, 'bestMove' | 'onlyMove'>;
  /** 逐手评测映射（key = ply，1..N） */
  items: Record<number, MoveReviewItem>;
}

export interface SavedMatchMove {
  from: Position;
  to: Position;
  notation: string;
}

export interface SavedMatchRecord {
  id: string;
  savedAt: number;
  title: string;
  initialFen: string;
  mode: 'standard' | 'preset' | 'ai-sparring';
  aiDifficulty?: string;
  aiSide?: Side;
  winner: Side | null;
  finishReason: 'checkmate' | 'stalemate';
  moves: SavedMatchMove[];
}
