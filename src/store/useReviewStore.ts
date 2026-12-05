import { create } from 'zustand';
import type { ReviewPuzzleItem, ReviewReport } from '../review';
import type { HistoryEntry } from './gameStore';

export type DrillStatus = 'idle' | 'solving' | 'wrong' | 'solved' | 'all-done';

interface ReviewStoreState {
  isReviewMode: boolean;
  isAutoPlayingReview: boolean;
  branchOriginIndex: number | null;
  mainHistorySnapshot: HistoryEntry[] | null;
  branchLabel: string | null;
  report: ReviewReport | null;

  drillQueue: ReviewPuzzleItem[];
  drillIndex: number;
  drillStatus: DrillStatus;
  drillFeedback: string | null;
  drillShowHint: boolean;
  drillSolvedCount: number;

  enterReview: () => void;
  exitReview: () => void;
  setAutoPlayingReview: (playing: boolean) => void;
  startBranch: (
    originIndex: number,
    snapshot: HistoryEntry[],
    label?: string
  ) => void;
  clearBranch: () => void;
  setReport: (report: ReviewReport | null) => void;
  startDrill: (
    puzzles: ReviewPuzzleItem[],
    originIndex: number,
    snapshot: HistoryEntry[]
  ) => void;
  markDrillWrong: (feedback: string) => void;
  markDrillSolved: (feedback: string) => void;
  advanceDrill: () => void;
  revealDrillHint: () => void;
  exitDrill: () => void;
  resetReviewState: () => void;
}

const IDLE_DRILL_STATE = {
  drillQueue: [] as ReviewPuzzleItem[],
  drillIndex: 0,
  drillStatus: 'idle' as DrillStatus,
  drillFeedback: null as string | null,
  drillShowHint: false,
  drillSolvedCount: 0,
};

export const useReviewStore = create<ReviewStoreState>((set) => ({
  isReviewMode: false,
  isAutoPlayingReview: false,
  branchOriginIndex: null,
  mainHistorySnapshot: null,
  branchLabel: null,
  report: null,
  ...IDLE_DRILL_STATE,

  enterReview: () =>
    set({
      isReviewMode: true,
      isAutoPlayingReview: false,
    }),

  exitReview: () =>
    set({
      isReviewMode: false,
      isAutoPlayingReview: false,
      branchOriginIndex: null,
      mainHistorySnapshot: null,
      branchLabel: null,
      ...IDLE_DRILL_STATE,
    }),

  setAutoPlayingReview: (isAutoPlayingReview) => set({ isAutoPlayingReview }),

  startBranch: (originIndex, snapshot, label = '变招试演') =>
    set({
      branchOriginIndex: originIndex,
      mainHistorySnapshot: snapshot,
      branchLabel: label,
      isAutoPlayingReview: false,
    }),

  clearBranch: () =>
    set({
      branchOriginIndex: null,
      mainHistorySnapshot: null,
      branchLabel: null,
      isAutoPlayingReview: false,
    }),

  setReport: (report) => set({ report }),

  startDrill: (puzzles, originIndex, snapshot) =>
    set((prev) => ({
      branchOriginIndex:
        prev.branchOriginIndex !== null ? prev.branchOriginIndex : originIndex,
      mainHistorySnapshot:
        prev.mainHistorySnapshot !== null ? prev.mainHistorySnapshot : snapshot,
      branchLabel: '错题重练',
      isAutoPlayingReview: false,
      drillQueue: puzzles,
      drillIndex: 0,
      drillStatus: puzzles.length > 0 ? 'solving' : 'idle',
      drillFeedback: null,
      drillShowHint: false,
      drillSolvedCount: 0,
    })),

  markDrillWrong: (drillFeedback) =>
    set({
      drillStatus: 'wrong',
      drillFeedback,
    }),

  markDrillSolved: (drillFeedback) =>
    set((prev) => ({
      drillStatus: 'solved',
      drillFeedback,
      drillSolvedCount: prev.drillSolvedCount + 1,
    })),

  advanceDrill: () =>
    set((prev) => {
      if (prev.drillIndex + 1 < prev.drillQueue.length) {
        return {
          drillIndex: prev.drillIndex + 1,
          drillStatus: 'solving',
          drillFeedback: null,
          drillShowHint: false,
        };
      }
      return {
        drillStatus: 'all-done',
      };
    }),

  revealDrillHint: () => set({ drillShowHint: true }),

  exitDrill: () =>
    set({
      branchOriginIndex: null,
      mainHistorySnapshot: null,
      branchLabel: null,
      isAutoPlayingReview: false,
      ...IDLE_DRILL_STATE,
    }),

  resetReviewState: () =>
    set({
      isReviewMode: false,
      isAutoPlayingReview: false,
      branchOriginIndex: null,
      mainHistorySnapshot: null,
      branchLabel: null,
      report: null,
      ...IDLE_DRILL_STATE,
    }),
}));
