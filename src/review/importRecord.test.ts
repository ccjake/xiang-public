import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '../engine/xiangqi';
import { readImportedRecords, rebuildImportedRecord } from './importRecord';

describe('record import', () => {
  it('reads multiple games and replays only the ICCS main line', () => {
    const records = readImportedRecords(`
[Game "Chinese Chess"]
[Red "甲"]
[Format "ICCS"]
1.H2-E2 {首着} (1.B0-C2 (1.H0-G2)) B9-C7 $1 1-0
[Game "Chinese Chess"]
[Format "ICCS"]
1.B0-C2 *
`);
    expect(records).toHaveLength(2);
    expect(records[0].tags.Red).toBe('甲');
    expect(records[0].tags.Result).toBe('1-0');
    expect(rebuildImportedRecord(records[0], '测试')).toHaveLength(3);
    expect(rebuildImportedRecord(records[1], '测试')).toHaveLength(2);
  });

  it('opens a FEN as a single position and rejects illegal moves', () => {
    expect(rebuildImportedRecord(readImportedRecords(INITIAL_FEN)[0], '测试')).toHaveLength(1);
    expect(() => rebuildImportedRecord(readImportedRecords('1. A0-A9 *')[0], '测试')).toThrow('第 1 着');
  });
});
