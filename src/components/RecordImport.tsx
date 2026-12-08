import { useState } from 'react';
import { readImportedRecords, rebuildImportedRecord, type ImportedRecord } from '../review/importRecord';
import type { HistoryEntry } from '../store/gameStore';

interface Props {
  onBack: () => void;
  onOpen: (history: HistoryEntry[], record: ImportedRecord, index: number) => void;
}

export function RecordImport({ onBack, onOpen }: Props) {
  const [input, setInput] = useState('');
  const [records, setRecords] = useState<ImportedRecord[]>([]);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const open = (record: ImportedRecord, index: number) => {
    try {
      onOpen(rebuildImportedRecord(record, `导入棋谱 ${index + 1}`), record, index);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法打开棋谱。');
    }
  };

  const parse = (value: string) => {
    setError('');
    setSelected(0);
    setRecords([]);
    try {
      const parsed = readImportedRecords(value);
      setRecords(parsed);
      if (parsed.length === 1) open(parsed[0], 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '无法读取棋谱。');
    }
  };

  return (
    <main className="mx-auto w-full max-w-xl space-y-4 p-5">
      <button type="button" className="text-sm text-emerald-300" onClick={onBack}>返回棋谱查询</button>
      <h1 className="text-xl font-semibold">导入棋谱</h1>
      <label className="block space-y-2 text-sm">
        <span>选择 ICCS 棋谱文件</span>
        <input type="file" accept=".pgn,.pgns,.fen,.txt" disabled={reading} className="block w-full text-sm"
          onChange={async event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            setReading(true);
            try {
              const bytes = await file.arrayBuffer();
              let value: string;
              try { value = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
              catch { value = new TextDecoder('gb18030').decode(bytes); }
              parse(value);
            } catch {
              setError('无法读取文件。');
            } finally {
              setReading(false);
            }
          }} />
      </label>
      <form className="space-y-2" onSubmit={event => { event.preventDefault(); parse(input); }}>
        <label htmlFor="record-import-text" className="text-sm">或粘贴 ICCS 棋谱、FEN 局面</label>
        <textarea id="record-import-text" rows={6} value={input} onChange={event => setInput(event.target.value)}
          className="block w-full rounded-lg border border-stone-700 bg-stone-950 p-3 font-mono text-sm" />
        <button type="submit" disabled={reading || !input.trim()}
          className="rounded-lg bg-emerald-800 px-3 py-2 text-sm disabled:opacity-50">读取文本</button>
      </form>
      {records.length > 1 && (
        <div className="space-y-2">
          <label htmlFor="record-import-game" className="text-sm">选择对局（{records.length} 局）</label>
          <select id="record-import-game" value={selected} onChange={event => setSelected(Number(event.target.value))}
            className="block w-full rounded-lg border border-stone-700 bg-stone-950 p-2 text-sm">
            {records.map(({ tags }, index) => (
              <option key={index} value={index}>{[index + 1, tags.Event, `${tags.Red ?? '红方'} 对 ${tags.Black ?? '黑方'}`, tags.Result].filter(Boolean).join(' · ')}</option>
            ))}
          </select>
          <button type="button" className="rounded-lg bg-emerald-800 px-3 py-2 text-sm"
            onClick={() => { setError(''); open(records[selected], selected); }}>打开复盘</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    </main>
  );
}
