import type { LibraryGame, OpeningFilter } from '../data/gameLibrary';

interface GameLibraryProps {
  hidden: boolean;
  onBack: () => void;
  onOpenGame: (game: LibraryGame, startAnalysis: boolean, opening?: OpeningFilter, openingPath?: string) => void;
}

export function GameLibrary(_props: GameLibraryProps) {
  return null;
}
