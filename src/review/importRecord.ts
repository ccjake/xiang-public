import { INITIAL_FEN, parseFen } from '../engine/xiangqi';
import { rebuildRecordedHistory } from './storage';

export interface ImportedRecord {
  tags: Record<string, string>;
  moves: string[];
}

export function readImportedRecords(input: string): ImportedRecord[] {
  const source = input.trim();
  if (!source) throw new Error('请选择文件或粘贴棋谱。');
  if (/^[a-z\d]+(?:\/[a-z\d]+){9}(?:\s|$)/i.test(source)) {
    return [{ tags: { FEN: source }, moves: [] }];
  }

  const records: ImportedRecord[] = [];
  let record: ImportedRecord = { tags: {}, moves: [] };
  let variations = 0;
  const finish = () => {
    if (record.moves.length || Object.keys(record.tags).length) records.push(record);
    record = { tags: {}, moves: [] };
  };
  const tokens = /\[(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]|\{[^}]*\}|;[^\r\n]*|^%[^\r\n]*|[()]|\d+\.+|\$\d+|[^\s()[\]{};]+|./gm;
  for (const match of source.matchAll(tokens)) {
    const [token, tag, value] = match;
    if (!token.trim() || /^[{;%]/.test(token)) continue;
    if (token === '(') { variations++; continue; }
    if (token === ')') {
      if (!variations) throw new Error('棋谱中有未配对的变例括号。');
      variations--;
      continue;
    }
    if (variations) continue;
    if (tag) {
      if (record.moves.length || (tag === 'Game' && record.tags.Game)) finish();
      record.tags[tag] = value.replace(/\\(["\\])/g, '$1');
      continue;
    }
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)) {
      record.tags.Result = token;
      finish();
    } else if (!/^(\d+\.+|\$\d+|[!?]+)$/.test(token)) {
      record.moves.push(token);
    }
  }
  if (variations) throw new Error('棋谱中有未闭合的变例。');
  finish();
  if (!records.length) throw new Error('没有读到棋谱。');
  return records;
}

export function rebuildImportedRecord(record: ImportedRecord, title: string) {
  const { tags, moves } = record;
  if (tags.Game && tags.Game.toLowerCase() !== 'chinese chess') throw new Error('请选择中国象棋棋谱。');
  if (tags.Format && tags.Format.toUpperCase() !== 'ICCS') throw new Error('目前支持 ICCS 坐标记谱。');
  if (!moves.length && !tags.FEN) throw new Error('棋谱没有着法或初始 FEN。');
  const fen = tags.FEN ?? INITIAL_FEN;
  try {
    const parts = fen.trim().split(/\s+/);
    if (parts[1] && !/^[wrb]$/i.test(parts[1])) throw new Error();
    const pieces = parseFen(fen).grid.flat();
    for (const side of ['red', 'black']) {
      if (pieces.filter(piece => piece?.type === 'king' && piece.side === side).length !== 1) throw new Error();
    }
  } catch {
    throw new Error('初始 FEN 无效，请检查棋盘、行棋方和双方将帅。');
  }
  const coordinates = moves.map((move, index) => {
    const match = /^([a-i])([0-9])-?([a-i])([0-9])[!?]*$/i.exec(move);
    if (!match) throw new Error(`第 ${index + 1} 着「${move}」不是有效的 ICCS 坐标。`);
    return {
      from: { col: match[1].toLowerCase().charCodeAt(0) - 97, row: 9 - Number(match[2]) },
      to: { col: match[3].toLowerCase().charCodeAt(0) - 97, row: 9 - Number(match[4]) },
      notation: '',
    };
  });
  const history = rebuildRecordedHistory(title, fen, coordinates);
  if (history.length !== moves.length + 1) throw new Error(`第 ${history.length} 着「${moves[history.length - 1]}」不合法。`);
  return history;
}
