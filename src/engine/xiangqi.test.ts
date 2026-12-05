import { describe, expect, it } from 'vitest';
import { useGameStore } from '../store/gameStore';
import {
  INITIAL_FEN,
  applyMove,
  areKingsFacing,
  createInitialState,
  getAllLegalMoves,
  getGameStatus,
  getLegalMovesForPiece,
  getPieceValue,
  isInCheck,
  isInPalace,
  parseFen,
  scanPieceTactics,
  toChineseNotation,
  toFen,
  verifyEngineIntegrity,
} from './xiangqi';

describe('Xiangqi Core Rules Engine (Phase 1)', () => {
  it('passes built-in verifyEngineIntegrity() with 100% pass rate', () => {
    const report = verifyEngineIntegrity();
    for (const c of report.cases) {
      expect(c.passed, `${c.name}: ${c.detail}`).toBe(true);
    }
    expect(report.allPassed).toBe(true);
    expect(report.passedCount).toBe(report.totalCount);
  });

  describe('FEN import / export', () => {
    it('round-trips initial FEN and supports alternative E/H/r notation', () => {
      const init = createInitialState();
      expect(toFen(init)).toBe(INITIAL_FEN);

      const alt = parseFen(
        'rheapaeHr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR r - - 0 1'
      );
      expect(alt.turn).toBe('red');
      expect(alt.grid[0][1]?.type).toBe('horse');
      expect(alt.grid[0][2]?.type).toBe('elephant');
      expect(alt.grid[0][7]?.side).toBe('red');
      expect(alt.grid[0][7]?.type).toBe('horse');
    });

    it('rejects malformed FEN strings', () => {
      expect(() => parseFen('')).toThrow();
      expect(() => parseFen('9/9/9 w')).toThrow();
      expect(() => parseFen('8/9/9/9/9/9/9/9/9/9 w')).toThrow();
      expect(() => parseFen('4x4/9/9/9/9/9/9/9/9/4K4 w')).toThrow();
    });
  });

  describe('Standard opening & move application', () => {
    it('generates exactly 44 legal moves for Red and Black from opening', () => {
      const redStart = createInitialState();
      expect(getAllLegalMoves(redStart, 'red')).toHaveLength(44);
      expect(getAllLegalMoves(redStart, 'black')).toHaveLength(44);
    });

    it('applies 中炮开局 炮二平五 and preserves piece IDs & turn progression', () => {
      const s0 = createInitialState();
      const cannonId = s0.grid[7][7]?.id;
      expect(cannonId).toBeDefined();

      const { nextState: s1, move: m1 } = applyMove(
        s0,
        { row: 7, col: 7 },
        { row: 7, col: 4 }
      );
      expect(toChineseNotation(s0.grid, m1)).toBe('炮二平五');
      expect(s1.turn).toBe('black');
      expect(s1.grid[7][4]?.id).toBe(cannonId);
      expect(s1.grid[7][7]).toBeNull();
      expect(s1.fullMoveNumber).toBe(1);

      // 黑方 马8进7: (0,7) -> (2,6)
      const { nextState: s2, move: m2 } = applyMove(
        s1,
        { row: 0, col: 7 },
        { row: 2, col: 6 }
      );
      expect(toChineseNotation(s1.grid, m2)).toBe('马8进7');
      expect(s2.turn).toBe('red');
      expect(s2.fullMoveNumber).toBe(2);
    });
  });

  describe('Piece-specific rules', () => {
    it('enforces 蹩马腿 for both Red and Black horses', () => {
      // 黑马在 (3,4)，仅右侧 (3,5) 有子，应挡住 (2,6) 和 (4,6)，其余 6 步均可走
      const state = parseFen('3k5/9/9/4nP3/9/9/9/9/9/4K4 b - - 0 1');
      const moves = getLegalMovesForPiece(state, { row: 3, col: 4 });
      expect(moves).toHaveLength(6);
      expect(moves.some((m) => m.to.row === 2 && m.to.col === 6)).toBe(false);
      expect(moves.some((m) => m.to.row === 4 && m.to.col === 6)).toBe(false);
    });

    it('enforces 塞象眼 and 象不过河 for Black elephants too', () => {
      // 黑象在 (4,2) 河口，向下过河 (6,0)/(6,4) 禁止；左上象眼 (3,1) 有子阻挡，仅可退 (2,4)
      const state = parseFen('3k5/9/9/1P7/2b6/9/9/9/9/4K4 b - - 0 1');
      const moves = getLegalMovesForPiece(state, { row: 4, col: 2 });
      expect(moves).toHaveLength(1);
      expect(moves[0].to).toEqual({ row: 2, col: 4 });
    });

    it('restricts King and Advisor strictly inside the 3x3 palace', () => {
      // 红帅在 (7,3) 九宫左上角，仅可走 (7,4) 和 (8,3)
      const state = parseFen('5k3/9/9/9/9/9/9/3K5/9/9 w - - 0 1');
      const kingMoves = getLegalMovesForPiece(state, { row: 7, col: 3 });
      expect(kingMoves).toHaveLength(2);
      expect(kingMoves.every((m) => isInPalace('red', m.to.row, m.to.col))).toBe(true);
    });

    it('enforces Pawn forward-only before river and horizontal+forward after river (no backward)', () => {
      // 黑卒未过河 (4,4): 仅可进 (5,4)
      const bBefore = parseFen('3k5/9/9/9/4p4/9/9/9/9/4K4 b - - 0 1');
      const m1 = getLegalMovesForPiece(bBefore, { row: 4, col: 4 });
      expect(m1.map((m) => m.to)).toEqual([{ row: 5, col: 4 }]);

      // 黑卒已过河 (5,4): 可进 (6,4)、左 (5,3)、右 (5,5)，不可退 (4,4)
      const bAfter = parseFen('3k5/9/9/9/9/4p4/9/9/9/4K4 b - - 0 1');
      const m2 = getLegalMovesForPiece(bAfter, { row: 5, col: 4 });
      expect(m2).toHaveLength(3);
      expect(m2.some((m) => m.to.row === 4)).toBe(false);
    });

    it('enforces Cannon non-capture sliding and exact single-mount capture', () => {
      // 红炮 (5,1)，右侧有 (5,3) 炮架，(5,6) 敌车，(5,8) 敌马
      const state = parseFen('3k5/9/9/9/9/1C1p2r1n/9/9/9/4K4 w - - 0 1');
      const moves = getLegalMovesForPiece(state, { row: 5, col: 1 });
      const row5Cols = moves
        .filter((m) => m.to.row === 5)
        .map((m) => m.to.col)
        .sort((a, b) => a - b);
      // 横向可走到 (5,0), (5,2)，并隔 (5,3) 打 (5,6)；不可吃 (5,3)，不可落 (5,4)/(5,5)，不可打 (5,8)
      expect(row5Cols).toEqual([0, 2, 6]);

      // 扫描炮的战术信息应记录炮架坐标 (5,3)
      const scan = scanPieceTactics(state.grid, { row: 5, col: 1 });
      const rookTarget = scan.attackedEnemies.find(
        (t) => t.pos.row === 5 && t.pos.col === 6
      );
      expect(rookTarget?.mount).toEqual({ row: 5, col: 3 });
    });
  });

  describe('Flying General, Self-Check Filtering & Game Status', () => {
    it('prevents King from moving into Flying General opposition', () => {
      // 黑将 (0,3)，红帅 (9,4)，中间第3列无子，红帅不可平 (9,3)
      const state = parseFen('3k5/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
      const kingMoves = getLegalMovesForPiece(state, { row: 9, col: 4 });
      expect(kingMoves.some((m) => m.to.row === 9 && m.to.col === 3)).toBe(false);
      expect(kingMoves).toHaveLength(2); // (8,4) 和 (9,5)
    });

    it('detects Flying General directly with areKingsFacing & isInCheck', () => {
      const facing = parseFen('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
      expect(areKingsFacing(facing.grid)).toBe(true);
      expect(isInCheck(facing.grid, 'red')).toBe(true);
      expect(isInCheck(facing.grid, 'black')).toBe(true);
    });

    it('forbids moving a piece to become a cannon mount that exposes own king to check', () => {
      // 黑炮 (2,4)，红帅 (9,4)，目前中间无子不将军；红车在 (5,0) 不可横移至 (5,4) 给黑炮送炮架！
      const state = parseFen('3k5/9/4c4/9/9/R8/9/9/9/4K4 w - - 0 1');
      expect(isInCheck(state.grid, 'red')).toBe(false);
      const rookMoves = getLegalMovesForPiece(state, { row: 5, col: 0 });
      expect(rookMoves.some((m) => m.to.row === 5 && m.to.col === 4)).toBe(false);
    });

    it('forbids unblocking an enemy horse leg when that horse would check own king', () => {
      // 红帅 (9,4)，黑马 (7,3)，红兵/红车 (8,3) 蹩住黑马腿；若红车移开则黑马立即将死/将军红帅
      const state = parseFen('3k5/9/9/9/9/9/9/3n5/3R5/4K4 w - - 0 1');
      expect(isInCheck(state.grid, 'red')).toBe(false);
      const rookMoves = getLegalMovesForPiece(state, { row: 8, col: 3 });
      // 唯一合法走法是直接吃掉 (7,3) 黑马！其余离开 (8,3) 的走法均会松开马腿导致送将
      expect(rookMoves).toHaveLength(1);
      expect(rookMoves[0].to).toEqual({ row: 7, col: 3 });
    });

    it('treats stalemate (困毙) as a loss for the side to move', () => {
      // 黑将 (0,3) 无法动：(0,4) 被红帅 (9,4) 飞将控制，(1,3) 被红车 (1,8) 控制，且当前未被将军 -> 困毙判红胜
      const stalemate = parseFen('3k5/8R/9/9/9/9/9/9/9/4K4 b - - 0 1');
      const status = getGameStatus(stalemate);
      expect(status.inCheck).toBe(false);
      expect(status.status).toBe('stalemate');
      expect(status.winner).toBe('red');
    });

    it('detects missing king defensively and blocks further moves after checkmate', () => {
      const noBlackKing = parseFen('9/9/9/9/9/9/9/9/9/4K4 b - - 0 1');
      expect(getGameStatus(noBlackKing)).toMatchObject({
        status: 'checkmate',
        winner: 'red',
        legalMoveCount: 0,
      });

      const store = useGameStore.getState();
      store.selectLesson('wocao-guajiao-endgame');
      store.setGuidedMode(false);
      // 卧槽挂角两步绝杀
      expect(useGameStore.getState().attemptMove({ row: 2, col: 8 }, { row: 1, col: 6 })).toBe(true);
      expect(useGameStore.getState().attemptMove({ row: 0, col: 4 }, { row: 1, col: 4 })).toBe(true);
      expect(useGameStore.getState().attemptMove({ row: 4, col: 4 }, { row: 2, col: 3 })).toBe(true);

      const finalState = useGameStore.getState().history[useGameStore.getState().currentIndex].state;
      expect(getGameStatus(finalState)).toMatchObject({
        status: 'checkmate',
        winner: 'red',
        legalMoveCount: 0,
      });
      // 将死后棋盘已锁定，任何尝试落子都应被拒绝
      expect(useGameStore.getState().attemptMove({ row: 6, col: 7 }, { row: 6, col: 6 })).toBe(false);
      store.selectLesson('standard-opening');
    });

    it('evaluates piece values accurately including river-crossed pawns', () => {
      expect(getPieceValue({ id: '1', side: 'red', type: 'rook' }, 9)).toBe(9);
      expect(getPieceValue({ id: '2', side: 'red', type: 'cannon' }, 7)).toBe(4.5);
      expect(getPieceValue({ id: '3', side: 'red', type: 'horse' }, 9)).toBe(4);
      expect(getPieceValue({ id: '4', side: 'red', type: 'advisor' }, 9)).toBe(2);
      expect(getPieceValue({ id: '5', side: 'red', type: 'elephant' }, 9)).toBe(2);
      expect(getPieceValue({ id: '6', side: 'red', type: 'pawn' }, 5)).toBe(1);
      expect(getPieceValue({ id: '7', side: 'red', type: 'pawn' }, 4)).toBe(2);
      expect(getPieceValue({ id: '8', side: 'black', type: 'pawn' }, 4)).toBe(1);
      expect(getPieceValue({ id: '9', side: 'black', type: 'pawn' }, 5)).toBe(2);
    });
  });
});
