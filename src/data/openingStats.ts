import type { OpeningOutcomeCounts } from './gameLibrary';

export interface OpeningRates {
  total: number;
  known: number;
  redWins: number;
  blackWins: number;
  draws: number;
  unknown: number;
  redWinRate: number;
  blackWinRate: number;
  drawRate: number;
  redScoreRate: number;
  decisiveRate: number;
  avgPlies: number | null;
}

export function getOpeningRates(_stats?: OpeningOutcomeCounts | null): OpeningRates {
  return {
    total: 0, known: 0, redWins: 0, blackWins: 0, draws: 0, unknown: 0,
    redWinRate: 0, blackWinRate: 0, drawRate: 0, redScoreRate: 0, decisiveRate: 0, avgPlies: null,
  };
}

export function getOutcomeMeta(_result: string | null | undefined) {
  return {
    code: '*', label: '未知', shortScore: '?',
    badgeClass: '', dotClass: '', textClass: '',
  };
}
