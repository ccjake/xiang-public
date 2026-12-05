import type { HistoryEntry } from '../store/gameStore';

export interface OpeningOutcomeCounts {
  count: number;
  redWins?: number;
  blackWins?: number;
  draws?: number;
  unknown?: number;
  avgPlies?: number;
}

export interface OpeningFilter extends OpeningOutcomeCounts {
  id: string;
  name: string;
  start: number;
  ecco?: string | null;
  typicalMoves?: string;
}

export type LibrarySummary = [
  id: string,
  openingId: string,
  red: string | null,
  black: string | null,
  event: string | null,
  date: string | null,
  result: string,
  plies: number,
  ecco: string | null,
];

export type LibraryGame = [summary: LibrarySummary, initialFen: string, movesIccs: string];

export function rebuildLibraryHistory(_game: LibraryGame): HistoryEntry[] {
  return [];
}
