import type { Position } from '../engine/xiangqi';

export interface EngineMove {
  from: Position;
  to: Position;
}

export type EngineScore =
  | { kind: 'cp'; value: number }
  | { kind: 'mate'; plies: number };

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'searching' | 'error' | 'disposed';

export interface EngineDescriptor {
  id: string;
  name: string;
  description?: string;
}

export const DIFFICULTY_PRESETS = {
  beginner: { label: '入门', description: '' },
  casual: { label: '业余', description: '' },
  club: { label: '进阶', description: '' },
  master: { label: '大师', description: '' },
} as const;

export function listAIEngines(): EngineDescriptor[] {
  return [];
}
