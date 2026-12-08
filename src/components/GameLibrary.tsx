import type { LibraryGame, OpeningFilter } from '../data/gameLibrary';

interface GameLibraryProps {
  onImportRecord: () => void;
  activeTab: 'browse' | 'compare';
  setActiveTab: (tab: 'browse' | 'compare') => void;
  hidden: boolean;
  onBack: () => void;
  onOpenGame: (game: LibraryGame, startAnalysis: boolean, opening?: OpeningFilter, openingPath?: string) => void;
}

export function GameLibrary(_props: GameLibraryProps) {
  return null;
}
