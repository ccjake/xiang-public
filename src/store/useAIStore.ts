import { create } from 'zustand';
import type { EngineScore, EngineStatus } from '../ai';
import type { Side } from '../engine/xiangqi';

export type PresetDifficulty = 'beginner' | 'casual' | 'club' | 'master';

interface DisabledAIStore {
  enabled: boolean;
  aiSide: Side;
  difficulty: PresetDifficulty;
  engineId: string;
  status: EngineStatus;
  isThinking: boolean;
  lastScore: EngineScore | null;
  lastScoreSide: Side | null;
  lastDepth: number | null;
  errorMessage: string | null;
  setEnabled: (_enabled: boolean) => void;
  setAISide: (_side: Side) => void;
  setDifficulty: (_difficulty: PresetDifficulty) => void;
  setEngineId: (_id: string) => void;
  configureSparring: (_config: { enabled?: boolean; aiSide?: Side; difficulty?: PresetDifficulty }) => void;
  clearError: () => void;
}

export const useAIStore = create<DisabledAIStore>(() => ({
  enabled: false,
  aiSide: 'black',
  difficulty: 'casual',
  engineId: '',
  status: 'idle',
  isThinking: false,
  lastScore: null,
  lastScoreSide: null,
  lastDepth: null,
  errorMessage: null,
  setEnabled: () => {},
  setAISide: () => {},
  setDifficulty: () => {},
  setEngineId: () => {},
  configureSparring: () => {},
  clearError: () => {},
}));
