import type { Side } from '../engine/xiangqi';
import type { EngineStatus } from './index';
import type { PresetDifficulty } from '../store/useAIStore';

export function useAISparring(_options: unknown) {
  return {
    enabled: false,
    aiSide: 'black' as Side,
    difficulty: 'casual' as PresetDifficulty,
    status: 'idle' as EngineStatus,
    isThinking: false,
    errorMessage: null as string | null,
    cancelSearch: () => {},
    triggerRetry: () => {},
  };
}
