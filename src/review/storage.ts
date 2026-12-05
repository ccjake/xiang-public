import {
  applyMove,
  getGameStatus,
  getPieceLabel,
  parseFen,
  toChineseNotation,
} from '../engine/xiangqi';
import type { HistoryEntry } from '../store/gameStore';
import type { SavedMatchMove, SavedMatchRecord } from './types';

const STORAGE_KEY = 'qili-toushi:saved-matches:v1';
const MAX_SAVED_MATCHES = 15;

function getStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function listSavedMatches(): SavedMatchRecord[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedMatchRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveMatchRecord(record: SavedMatchRecord): SavedMatchRecord[] {
  const current = listSavedMatches().filter((item) => item.id !== record.id);
  const next = [record, ...current].slice(0, MAX_SAVED_MATCHES);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota/private-mode storage errors
    }
  }
  return next;
}

export function deleteSavedMatch(id: string): SavedMatchRecord[] {
  const next = listSavedMatches().filter((item) => item.id !== id);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

/** 从存档记录的无损初始 FEN 与着法列表重建完整历史快照栈 */
export function rebuildHistoryFromSavedMatch(
  record: SavedMatchRecord
): HistoryEntry[] {
  return rebuildRecordedHistory(record.title, record.initialFen, record.moves);
}

export function rebuildRecordedHistory(
  title: string, initialFen: string, moves: readonly SavedMatchMove[]
): HistoryEntry[] {
  let state = parseFen(initialFen);
  const entries: HistoryEntry[] = [
    {
      state,
      lastMove: null,
      notation: null,
      commentary: `${title} · 复盘起点局面`,
    },
  ];

  for (const m of moves) {
    try {
      const res = applyMove(state, m.from, m.to);
      const notation = m.notation || toChineseNotation(state.grid, res.move);
      const status = getGameStatus(res.nextState);
      let commentary = `${res.move.piece.side === 'red' ? '红方' : '黑方'}走【${notation}】`;
      if (status.status === 'checkmate') {
        commentary += ` —— 绝杀！${status.winner === 'red' ? '红方' : '黑方'}获胜。`;
      } else if (status.status === 'stalemate') {
        commentary += ` —— 困毙！${status.winner === 'red' ? '红方' : '黑方'}获胜。`;
      } else if (status.inCheck) {
        commentary += ' —— 将军！';
      } else if (res.move.captured) {
        commentary += `，吃掉对方「${getPieceLabel(res.move.captured)}」。`;
      } else {
        commentary += '。';
      }
      entries.push({
        state: res.nextState,
        lastMove: res.move,
        notation,
        commentary,
      });
      state = res.nextState;
    } catch {
      break;
    }
  }

  return entries;
}
