/**
 * 《棋理透视》底层中国象棋规则引擎 (Xiangqi Core Rules Engine)
 *
 * 坐标系约定（红下黑上，与标准 FEN 从上到下一致）：
 * - 行 row: 0 ~ 9（0 为黑方底线，4 为黑方河界，5 为红方河界，9 为红方底线）
 * - 列 col: 0 ~ 8（0 为红方九路 / 黑方1路，8 为红方一路 / 黑方9路）
 * - 九宫格：黑方 row ∈ [0, 2], col ∈ [3, 5]；红方 row ∈ [7, 9], col ∈ [3, 5]
 * - 楚河汉界：位于 row 4 与 row 5 之间
 */

export const BOARD_ROWS = 10;
export const BOARD_COLS = 9;

export type Side = 'red' | 'black';

export type PieceType =
  | 'king'
  | 'advisor'
  | 'elephant'
  | 'horse'
  | 'rook'
  | 'cannon'
  | 'pawn';

export interface Piece {
  /** 棋子唯一稳定 ID，用于动画追踪与 React key */
  id: string;
  side: Side;
  type: PieceType;
}

export interface Position {
  row: number;
  col: number;
}

export type BoardGrid = (Piece | null)[][];

export interface BoardState {
  grid: BoardGrid;
  turn: Side;
  halfMoveClock: number;
  fullMoveNumber: number;
}

export interface Move {
  from: Position;
  to: Position;
  piece: Piece;
  captured: Piece | null;
}

export type GameStatusType = 'playing' | 'check' | 'checkmate' | 'stalemate';

export interface GameStatus {
  status: GameStatusType;
  inCheck: boolean;
  winner: Side | null;
  legalMoveCount: number;
}

/** 单颗棋子的攻防/射线原始扫描结果（供 Phase 2 局势分析复用） */
export interface PieceTacticalScan {
  /** 可直接吃到的敌方棋子坐标 */
  attackedEnemies: Array<{ pos: Position; mount?: Position }>;
  /** 可直接保护的己方棋子坐标 */
  protectedAllies: Array<{ pos: Position; mount?: Position }>;
  /** 火力控制的空位坐标（含炮架后的空位） */
  controlledEmpty: Array<{ pos: Position; mount?: Position }>;
}

export interface EngineVerificationCase {
  name: string;
  passed: boolean;
  detail: string;
}

export interface EngineVerificationReport {
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  cases: EngineVerificationCase[];
}

/** 标准中国象棋开局 FEN */
export const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

/** 棋子中文名称映射 */
export const PIECE_LABELS: Record<Side, Record<PieceType, string>> = {
  red: {
    king: '帅',
    advisor: '仕',
    elephant: '相',
    horse: '马',
    rook: '车',
    cannon: '炮',
    pawn: '兵',
  },
  black: {
    king: '将',
    advisor: '士',
    elephant: '象',
    horse: '马',
    rook: '车',
    cannon: '炮',
    pawn: '卒',
  },
};

const FEN_CHAR_TO_TYPE: Record<string, PieceType> = {
  k: 'king',
  a: 'advisor',
  b: 'elephant',
  e: 'elephant',
  n: 'horse',
  h: 'horse',
  r: 'rook',
  c: 'cannon',
  p: 'pawn',
};

const TYPE_TO_FEN_CHAR: Record<PieceType, string> = {
  king: 'k',
  advisor: 'a',
  elephant: 'b',
  horse: 'n',
  rook: 'r',
  cannon: 'c',
  pawn: 'p',
};

const ORTHOGONAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const DIAGONAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** 马的 8 个跳跃偏移及对应蹩马腿偏移 [dr, dc, legDr, legDc] */
const HORSE_JUMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-2, -1, -1, 0],
  [-2, 1, -1, 0],
  [2, -1, 1, 0],
  [2, 1, 1, 0],
  [-1, -2, 0, -1],
  [1, -2, 0, -1],
  [-1, 2, 0, 1],
  [1, 2, 0, 1],
];

/** 象的 4 个飞象偏移及对应塞象眼偏移 [dr, dc, eyeDr, eyeDc] */
const ELEPHANT_JUMPS: ReadonlyArray<readonly [number, number, number, number]> = [
  [-2, -2, -1, -1],
  [-2, 2, -1, 1],
  [2, -2, 1, -1],
  [2, 2, 1, 1],
];

export function oppositeSide(side: Side): Side {
  return side === 'red' ? 'black' : 'red';
}

export function isInBounds(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_ROWS && col >= 0 && col < BOARD_COLS;
}

export function isInPalace(side: Side, row: number, col: number): boolean {
  if (col < 3 || col > 5) return false;
  return side === 'red' ? row >= 7 && row <= 9 : row >= 0 && row <= 2;
}

export function hasCrossedRiver(side: Side, row: number): boolean {
  return side === 'red' ? row <= 4 : row >= 5;
}

export function posKey(pos: Position): string {
  return `${pos.row},${pos.col}`;
}

export function samePos(a: Position, b: Position): boolean {
  return a.row === b.row && a.col === b.col;
}

export function getPieceLabel(piece: Piece): string {
  return PIECE_LABELS[piece.side][piece.type];
}

/**
 * 获取子力标准估值（用于 Phase 2 安全评估与兑子盈亏判断）
 * 车=9, 马=4, 炮=4.5, 士=2, 象=2, 过河兵=2, 未过河兵=1, 帅/将=1000
 */
export function getPieceValue(piece: Piece, row: number): number {
  switch (piece.type) {
    case 'king':
      return 1000;
    case 'rook':
      return 9;
    case 'cannon':
      return 4.5;
    case 'horse':
      return 4;
    case 'advisor':
      return 2;
    case 'elephant':
      return 2;
    case 'pawn':
      return hasCrossedRiver(piece.side, row) ? 2 : 1;
  }
}

export function createEmptyGrid(): BoardGrid {
  return Array.from({ length: BOARD_ROWS }, () =>
    Array.from({ length: BOARD_COLS }, () => null)
  );
}

export function cloneGrid(grid: BoardGrid): BoardGrid {
  return grid.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function cloneState(state: BoardState): BoardState {
  return {
    grid: cloneGrid(state.grid),
    turn: state.turn,
    halfMoveClock: state.halfMoveClock,
    fullMoveNumber: state.fullMoveNumber,
  };
}

/**
 * 从 FEN 字符串解析棋局状态
 * 支持标准 UCCI/WXF FEN（允许 B/E 表示象、N/H 表示马、w/r 表示红方先行）
 */
export function parseFen(fen: string): BoardState {
  const trimmed = fen.trim();
  if (!trimmed) {
    throw new Error('Invalid FEN: string is empty');
  }

  const parts = trimmed.split(/\s+/);
  const boardPart = parts[0];
  const turnPart = parts[1] ?? 'w';
  const halfMoveClock = parts[4] !== undefined ? Number.parseInt(parts[4], 10) : 0;
  const fullMoveNumber = parts[5] !== undefined ? Number.parseInt(parts[5], 10) : 1;

  const ranks = boardPart.split('/');
  if (ranks.length !== BOARD_ROWS) {
    throw new Error(`Invalid FEN: expected ${BOARD_ROWS} ranks, got ${ranks.length}`);
  }

  const grid = createEmptyGrid();
  const idCounters: Record<string, number> = {};

  for (let row = 0; row < BOARD_ROWS; row++) {
    const rankStr = ranks[row];
    let col = 0;

    for (let i = 0; i < rankStr.length; i++) {
      const ch = rankStr[i];
      if (ch >= '1' && ch <= '9') {
        col += Number.parseInt(ch, 10);
      } else {
        const lower = ch.toLowerCase();
        const type = FEN_CHAR_TO_TYPE[lower];
        if (!type) {
          throw new Error(`Invalid FEN: unknown piece character "${ch}" at row ${row}`);
        }
        if (col >= BOARD_COLS) {
          throw new Error(`Invalid FEN: row ${row} exceeds ${BOARD_COLS} columns`);
        }

        const side: Side = ch === ch.toUpperCase() ? 'red' : 'black';
        const prefix = `${side[0]}_${type}`;
        const index = idCounters[prefix] ?? 0;
        idCounters[prefix] = index + 1;

        grid[row][col] = {
          id: `${prefix}_${index}`,
          side,
          type,
        };
        col += 1;
      }
    }

    if (col !== BOARD_COLS) {
      throw new Error(
        `Invalid FEN: row ${row} has ${col} columns, expected ${BOARD_COLS}`
      );
    }
  }

  const turnLower = turnPart.toLowerCase();
  let turn: Side;
  if (turnLower === 'w' || turnLower === 'r' || turnLower === 'red') {
    turn = 'red';
  } else if (turnLower === 'b' || turnLower === 'black') {
    turn = 'black';
  } else {
    throw new Error(`Invalid FEN: unknown turn indicator "${turnPart}"`);
  }

  return {
    grid,
    turn,
    halfMoveClock: Number.isNaN(halfMoveClock) ? 0 : Math.max(0, halfMoveClock),
    fullMoveNumber: Number.isNaN(fullMoveNumber) ? 1 : Math.max(1, fullMoveNumber),
  };
}

/**
 * 将 BoardState 导出为标准中国象棋 FEN 字符串
 */
export function toFen(state: BoardState): string {
  const rankStrings: string[] = [];

  for (let row = 0; row < BOARD_ROWS; row++) {
    let rankStr = '';
    let emptyCount = 0;

    for (let col = 0; col < BOARD_COLS; col++) {
      const piece = state.grid[row][col];
      if (!piece) {
        emptyCount += 1;
      } else {
        if (emptyCount > 0) {
          rankStr += String(emptyCount);
          emptyCount = 0;
        }
        const ch = TYPE_TO_FEN_CHAR[piece.type];
        rankStr += piece.side === 'red' ? ch.toUpperCase() : ch;
      }
    }

    if (emptyCount > 0) {
      rankStr += String(emptyCount);
    }
    rankStrings.push(rankStr);
  }

  const turnChar = state.turn === 'red' ? 'w' : 'b';
  return `${rankStrings.join('/')} ${turnChar} - - ${state.halfMoveClock} ${state.fullMoveNumber}`;
}

export function createInitialState(): BoardState {
  return parseFen(INITIAL_FEN);
}

/** 查找指定一方的帅/将位置 */
export function findKing(grid: BoardGrid, side: Side): Position | null {
  const startRow = side === 'red' ? 7 : 0;
  const endRow = side === 'red' ? 9 : 2;
  for (let row = startRow; row <= endRow; row++) {
    for (let col = 3; col <= 5; col++) {
      const p = grid[row][col];
      if (p && p.side === side && p.type === 'king') {
        return { row, col };
      }
    }
  }
  // 兜底全盘扫描（适配残局自定义测试）
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const p = grid[row][col];
      if (p && p.side === side && p.type === 'king') {
        return { row, col };
      }
    }
  }
  return null;
}

/**
 * 判断红黑双方的将帅是否直接照面（飞将违规状态）
 * 若双将同列且中间无任何棋子遮挡，返回 true
 */
export function areKingsFacing(grid: BoardGrid): boolean {
  const redKing = findKing(grid, 'red');
  const blackKing = findKing(grid, 'black');
  if (!redKing || !blackKing) return false;
  if (redKing.col !== blackKing.col) return false;

  const minRow = Math.min(redKing.row, blackKing.row);
  const maxRow = Math.max(redKing.row, blackKing.row);
  for (let r = minRow + 1; r < maxRow; r++) {
    if (grid[r][redKing.col] !== null) {
      return false;
    }
  }
  return true;
}

/**
 * 扫描单颗棋子的全部攻击目标、保护目标与控制空位
 * 严格遵循：蹩马腿、塞象眼、九宫限制、象不过河、过河兵横走、炮隔山打牛
 */
export function scanPieceTactics(grid: BoardGrid, pos: Position): PieceTacticalScan {
  const result: PieceTacticalScan = {
    attackedEnemies: [],
    protectedAllies: [],
    controlledEmpty: [],
  };

  if (!isInBounds(pos.row, pos.col)) return result;
  const piece = grid[pos.row][pos.col];
  if (!piece) return result;

  const recordTarget = (nr: number, nc: number, mount?: Position) => {
    const target = grid[nr][nc];
    const entry = mount ? { pos: { row: nr, col: nc }, mount } : { pos: { row: nr, col: nc } };
    if (!target) {
      result.controlledEmpty.push(entry);
    } else if (target.side === piece.side) {
      result.protectedAllies.push(entry);
    } else {
      result.attackedEnemies.push(entry);
    }
  };

  switch (piece.type) {
    case 'king': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (isInPalace(piece.side, nr, nc)) {
          recordTarget(nr, nc);
        }
      }
      // 飞将威胁检测：若同列面向对方将帅且中间无子，则对方将帅处于攻击范围内
      const step = piece.side === 'red' ? -1 : 1;
      for (let nr = pos.row + step; isInBounds(nr, pos.col); nr += step) {
        const blocking = grid[nr][pos.col];
        if (blocking) {
          if (blocking.side !== piece.side && blocking.type === 'king') {
            result.attackedEnemies.push({ pos: { row: nr, col: pos.col } });
          }
          break;
        }
      }
      break;
    }

    case 'advisor': {
      for (const [dr, dc] of DIAGONAL_DIRS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (isInPalace(piece.side, nr, nc)) {
          recordTarget(nr, nc);
        }
      }
      break;
    }

    case 'elephant': {
      for (const [dr, dc, eyeDr, eyeDc] of ELEPHANT_JUMPS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (!isInBounds(nr, nc)) continue;
        // 象不过河
        if (hasCrossedRiver(piece.side, nr)) continue;
        // 塞象眼检查
        const eyeRow = pos.row + eyeDr;
        const eyeCol = pos.col + eyeDc;
        if (grid[eyeRow][eyeCol] !== null) continue;
        recordTarget(nr, nc);
      }
      break;
    }

    case 'horse': {
      for (const [dr, dc, legDr, legDc] of HORSE_JUMPS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (!isInBounds(nr, nc)) continue;
        // 蹩马腿检查
        const legRow = pos.row + legDr;
        const legCol = pos.col + legDc;
        if (grid[legRow][legCol] !== null) continue;
        recordTarget(nr, nc);
      }
      break;
    }

    case 'rook': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        let nr = pos.row + dr;
        let nc = pos.col + dc;
        while (isInBounds(nr, nc)) {
          const cell = grid[nr][nc];
          if (!cell) {
            result.controlledEmpty.push({ pos: { row: nr, col: nc } });
          } else {
            if (cell.side === piece.side) {
              result.protectedAllies.push({ pos: { row: nr, col: nc } });
            } else {
              result.attackedEnemies.push({ pos: { row: nr, col: nc } });
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'cannon': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        let nr = pos.row + dr;
        let nc = pos.col + dc;
        let mount: Position | null = null;

        while (isInBounds(nr, nc)) {
          const cell = grid[nr][nc];
          if (!mount) {
            // 炮架之前：空位仅可移动，不构成直接吃子威胁；遇到第一颗子作为炮架
            if (cell) {
              mount = { row: nr, col: nc };
            }
          } else {
            // 炮架之后（隔山打牛）：控制架后空位，攻击/保护第二颗子后终止射线
            if (!cell) {
              result.controlledEmpty.push({ pos: { row: nr, col: nc }, mount });
            } else {
              if (cell.side === piece.side) {
                result.protectedAllies.push({ pos: { row: nr, col: nc }, mount });
              } else {
                result.attackedEnemies.push({ pos: { row: nr, col: nc }, mount });
              }
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'pawn': {
      const forwardDr = piece.side === 'red' ? -1 : 1;
      const fr = pos.row + forwardDr;
      if (isInBounds(fr, pos.col)) {
        recordTarget(fr, pos.col);
      }
      // 过河兵可左右横走
      if (hasCrossedRiver(piece.side, pos.row)) {
        if (isInBounds(pos.row, pos.col - 1)) {
          recordTarget(pos.row, pos.col - 1);
        }
        if (isInBounds(pos.row, pos.col + 1)) {
          recordTarget(pos.row, pos.col + 1);
        }
      }
      break;
    }
  }

  return result;
}

/**
 * 生成指定位置棋子的伪合法走法（满足棋子自身走法规则，尚未过滤送将与飞将）
 */
export function getPseudoLegalMoves(grid: BoardGrid, pos: Position): Move[] {
  if (!isInBounds(pos.row, pos.col)) return [];
  const piece = grid[pos.row][pos.col];
  if (!piece) return [];

  const moves: Move[] = [];
  const pushMove = (nr: number, nc: number) => {
    const target = grid[nr][nc];
    if (target && target.side === piece.side) return;
    moves.push({
      from: { row: pos.row, col: pos.col },
      to: { row: nr, col: nc },
      piece,
      captured: target,
    });
  };

  switch (piece.type) {
    case 'king': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (isInPalace(piece.side, nr, nc)) {
          pushMove(nr, nc);
        }
      }
      break;
    }

    case 'advisor': {
      for (const [dr, dc] of DIAGONAL_DIRS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (isInPalace(piece.side, nr, nc)) {
          pushMove(nr, nc);
        }
      }
      break;
    }

    case 'elephant': {
      for (const [dr, dc, eyeDr, eyeDc] of ELEPHANT_JUMPS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (!isInBounds(nr, nc)) continue;
        if (hasCrossedRiver(piece.side, nr)) continue;
        if (grid[pos.row + eyeDr][pos.col + eyeDc] !== null) continue;
        pushMove(nr, nc);
      }
      break;
    }

    case 'horse': {
      for (const [dr, dc, legDr, legDc] of HORSE_JUMPS) {
        const nr = pos.row + dr;
        const nc = pos.col + dc;
        if (!isInBounds(nr, nc)) continue;
        if (grid[pos.row + legDr][pos.col + legDc] !== null) continue;
        pushMove(nr, nc);
      }
      break;
    }

    case 'rook': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        let nr = pos.row + dr;
        let nc = pos.col + dc;
        while (isInBounds(nr, nc)) {
          const target = grid[nr][nc];
          if (!target) {
            pushMove(nr, nc);
          } else {
            if (target.side !== piece.side) {
              pushMove(nr, nc);
            }
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'cannon': {
      for (const [dr, dc] of ORTHOGONAL_DIRS) {
        let nr = pos.row + dr;
        let nc = pos.col + dc;
        let jumped = false;

        while (isInBounds(nr, nc)) {
          const target = grid[nr][nc];
          if (!jumped) {
            if (!target) {
              pushMove(nr, nc);
            } else {
              jumped = true;
            }
          } else {
            if (target) {
              if (target.side !== piece.side) {
                pushMove(nr, nc);
              }
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
      break;
    }

    case 'pawn': {
      const forwardDr = piece.side === 'red' ? -1 : 1;
      const fr = pos.row + forwardDr;
      if (isInBounds(fr, pos.col)) {
        pushMove(fr, pos.col);
      }
      if (hasCrossedRiver(piece.side, pos.row)) {
        if (isInBounds(pos.row, pos.col - 1)) {
          pushMove(pos.row, pos.col - 1);
        }
        if (isInBounds(pos.row, pos.col + 1)) {
          pushMove(pos.row, pos.col + 1);
        }
      }
      break;
    }
  }

  return moves;
}

/**
 * 纯函数：在不校验合法性的前提下，返回落子后的新棋盘（用于送将模拟与局势分析）
 */
export function applyMoveToGrid(
  grid: BoardGrid,
  from: Position,
  to: Position
): BoardGrid {
  const next = cloneGrid(grid);
  const moving = next[from.row][from.col];
  next[to.row][to.col] = moving;
  next[from.row][from.col] = null;
  return next;
}

/**
 * 获取所有正在攻击目标格子（target）的指定阵营（attackerSide）棋子位置
 * - 若目标格是空位：返回火力控制该空位的敌方棋子（含隔炮架瞄准该空位的炮）
 * - 若目标格有对方棋子：返回可直接吃掉它的棋子
 * - 若目标格有己方棋子：返回可直接保护它的棋子
 */
export function getAttackersOfSquare(
  grid: BoardGrid,
  target: Position,
  attackerSide: Side
): Array<{ pos: Position; piece: Piece; mount?: Position }> {
  const attackers: Array<{ pos: Position; piece: Piece; mount?: Position }> = [];
  const targetCell = grid[target.row][target.col];

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const piece = grid[r][c];
      if (!piece || piece.side !== attackerSide) continue;

      const scan = scanPieceTactics(grid, { row: r, col: c });
      const list = !targetCell
        ? scan.controlledEmpty
        : targetCell.side === attackerSide
          ? scan.protectedAllies
          : scan.attackedEnemies;

      for (const hit of list) {
        if (hit.pos.row === target.row && hit.pos.col === target.col) {
          attackers.push({ pos: { row: r, col: c }, piece, mount: hit.mount });
          break;
        }
      }
    }
  }

  return attackers;
}

/** 判断目标格子是否受到指定阵营的直接攻击 */
export function isSquareAttackedBy(
  grid: BoardGrid,
  target: Position,
  attackerSide: Side
): boolean {
  return getAttackersOfSquare(grid, target, attackerSide).length > 0;
}

/**
 * 判断指定阵营（side）当前是否被将军（含对方棋子直接照将与将帅照面飞将）
 */
export function isInCheck(grid: BoardGrid, side: Side): boolean {
  const kingPos = findKing(grid, side);
  if (!kingPos) return false;
  if (areKingsFacing(grid)) return true;
  return isSquareAttackedBy(grid, kingPos, oppositeSide(side));
}

/**
 * 判断某步伪合法走法在规则上是否严格合法（过滤送将与将帅照面）
 */
export function isMoveStrictlyLegal(grid: BoardGrid, move: Move): boolean {
  const nextGrid = applyMoveToGrid(grid, move.from, move.to);
  if (areKingsFacing(nextGrid)) return false;
  if (isInCheck(nextGrid, move.piece.side)) return false;
  return true;
}

/**
 * 获取指定位置棋子的所有严格合法走法（已过滤送将与飞将）
 * @param enforceTurn 若为 true，则仅在棋子属于当前行棋方时返回走法
 */
export function getLegalMovesForPiece(
  state: BoardState,
  pos: Position,
  enforceTurn = true
): Move[] {
  if (!isInBounds(pos.row, pos.col)) return [];
  const piece = state.grid[pos.row][pos.col];
  if (!piece) return [];
  if (enforceTurn && piece.side !== state.turn) return [];

  const pseudoMoves = getPseudoLegalMoves(state.grid, pos);
  return pseudoMoves.filter((move) => isMoveStrictlyLegal(state.grid, move));
}

/**
 * 获取指定阵营（默认当前行棋方）的全盘所有严格合法走法
 */
export function getAllLegalMoves(state: BoardState, side: Side = state.turn): Move[] {
  const allMoves: Move[] = [];
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const piece = state.grid[row][col];
      if (!piece || piece.side !== side) continue;
      const pseudo = getPseudoLegalMoves(state.grid, { row, col });
      for (const move of pseudo) {
        if (isMoveStrictlyLegal(state.grid, move)) {
          allMoves.push(move);
        }
      }
    }
  }
  return allMoves;
}

/**
 * 执行一步合法走法，返回全新的不可变 BoardState
 * 若走法不合法，抛出错误
 */
export function applyMove(
  state: BoardState,
  from: Position,
  to: Position
): { nextState: BoardState; move: Move } {
  const legalMoves = getLegalMovesForPiece(state, from, true);
  const matched = legalMoves.find((m) => samePos(m.to, to));
  if (!matched) {
    throw new Error(
      `Illegal move from (${from.row},${from.col}) to (${to.row},${to.col}) for ${state.turn}`
    );
  }

  const nextGrid = applyMoveToGrid(state.grid, from, to);
  const nextTurn = oppositeSide(state.turn);
  const nextHalfMove = matched.captured ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    state.turn === 'black' ? state.fullMoveNumber + 1 : state.fullMoveNumber;

  return {
    nextState: {
      grid: nextGrid,
      turn: nextTurn,
      halfMoveClock: nextHalfMove,
      fullMoveNumber: nextFullMove,
    },
    move: matched,
  };
}

/**
 * 评估当前对局状态（正常对弈 / 被将军 / 绝杀 / 困毙）
 * 注：中国象棋规则中，困毙（无合法走法）亦判负。
 */
export function getGameStatus(state: BoardState): GameStatus {
  const turnKing = findKing(state.grid, state.turn);
  const opponentKing = findKing(state.grid, oppositeSide(state.turn));
  if (!turnKing) {
    return {
      status: 'checkmate',
      inCheck: true,
      winner: oppositeSide(state.turn),
      legalMoveCount: 0,
    };
  }
  if (!opponentKing) {
    return {
      status: 'checkmate',
      inCheck: false,
      winner: state.turn,
      legalMoveCount: 0,
    };
  }

  const inCheck = isInCheck(state.grid, state.turn);
  const legalMoves = getAllLegalMoves(state, state.turn);

  if (legalMoves.length === 0) {
    return {
      status: inCheck ? 'checkmate' : 'stalemate',
      inCheck,
      winner: oppositeSide(state.turn),
      legalMoveCount: 0,
    };
  }

  return {
    status: inCheck ? 'check' : 'playing',
    inCheck,
    winner: null,
    legalMoveCount: legalMoves.length,
  };
}

const RED_NUMERALS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function formatFileNumber(side: Side, col: number): string {
  // 红方从右到左为 一 ~ 九 (col 8 -> 一, col 0 -> 九)
  // 黑方从左到右为 1 ~ 9 (col 0 -> 1, col 8 -> 9)
  return side === 'red' ? RED_NUMERALS[9 - col] : String(col + 1);
}

function formatStepNumber(side: Side, steps: number): string {
  return side === 'red' ? RED_NUMERALS[steps] : String(steps);
}

/**
 * 将一步走法转换为标准中国象棋中文纵线记谱（如：炮二平五、马八进七、车九平八）
 */
export function toChineseNotation(grid: BoardGrid, move: Move): string {
  const { piece, from, to } = move;
  const label = getPieceLabel(piece);

  // 检查同纵线是否存在同类己方棋子，用于前/后消歧
  const sameFileRows: number[] = [];
  if (piece.type !== 'king' && piece.type !== 'advisor' && piece.type !== 'elephant') {
    for (let r = 0; r < BOARD_ROWS; r++) {
      const cell = grid[r][from.col];
      if (cell && cell.side === piece.side && cell.type === piece.type) {
        sameFileRows.push(r);
      }
    }
  }

  let prefix: string;
  if (sameFileRows.length >= 2) {
    // 红方 row 越小越靠前；黑方 row 越大越靠前
    const sorted =
      piece.side === 'red'
        ? [...sameFileRows].sort((a, b) => a - b)
        : [...sameFileRows].sort((a, b) => b - a);
    const idx = sorted.indexOf(from.row);
    if (sorted.length === 2) {
      prefix = `${idx === 0 ? '前' : '后'}${label}`;
    } else if (sorted.length === 3) {
      const tags = ['前', '中', '后'];
      prefix = `${tags[idx] ?? '前'}${label}`;
    } else {
      prefix = `${formatStepNumber(piece.side, idx + 1)}${label}`;
    }
  } else {
    prefix = `${label}${formatFileNumber(piece.side, from.col)}`;
  }

  let action: string;
  let dest: string;

  if (from.row === to.row) {
    action = '平';
    dest = formatFileNumber(piece.side, to.col);
  } else {
    const isForward =
      piece.side === 'red' ? to.row < from.row : to.row > from.row;
    action = isForward ? '进' : '退';

    const isDiagonalMover =
      piece.type === 'horse' ||
      piece.type === 'elephant' ||
      piece.type === 'advisor';
    if (isDiagonalMover) {
      dest = formatFileNumber(piece.side, to.col);
    } else {
      dest = formatStepNumber(piece.side, Math.abs(to.row - from.row));
    }
  }

  return `${prefix}${action}${dest}`;
}

/**
 * 内置引擎完整性自检函数（Phase 1 验证）
 * 逐项验证 FEN 往返、开局合法步数、蹩马腿、塞象眼、九宫限制、象不过河、
 * 过河兵横走、炮隔山打牛、飞将禁令、送将过滤与绝杀判定。
 */
export function verifyEngineIntegrity(): EngineVerificationReport {
  const cases: EngineVerificationCase[] = [];

  const check = (name: string, passed: boolean, detail: string) => {
    cases.push({ name, passed, detail });
  };

  // 1. FEN 解析与导出往返一致性
  const initState = createInitialState();
  const roundTripFen = toFen(initState);
  check(
    '标准开局 FEN 往返一致性',
    roundTripFen === INITIAL_FEN,
    roundTripFen === INITIAL_FEN
      ? 'INITIAL_FEN 解析与导出完全一致'
      : `期望 ${INITIAL_FEN}，实际 ${roundTripFen}`
  );

  // 2. 标准开局红方合法走法总数 = 44
  // 红方开局：2车各2(4) + 2马各2(4) + 2象各2(4) + 2士各1(2) + 1帅(1) + 2炮各12(24) + 5兵各1(5) = 44
  const openingMoves = getAllLegalMoves(initState, 'red');
  check(
    '标准开局红方合法着法总数 (44步)',
    openingMoves.length === 44,
    `计算得到 ${openingMoves.length} 步合法走法`
  );

  // 3. 蹩马腿测试（黑将置4路即col=3，避免中路飞将干扰）
  const horseBlockedState = parseFen('3k5/9/9/9/4p4/3pNp3/4p4/9/9/4K4 w - - 0 1');
  const horseBlockedMoves = getLegalMovesForPiece(horseBlockedState, { row: 5, col: 4 });
  const horseFreeState = parseFen('3k5/9/9/9/9/4N4/9/9/9/4K4 w - - 0 1');
  const horseFreeMoves = getLegalMovesForPiece(horseFreeState, { row: 5, col: 4 });
  check(
    '蹩马腿规则校验',
    horseBlockedMoves.length === 0 && horseFreeMoves.length === 8,
    `四面蹩腿=${horseBlockedMoves.length} 步（应为0），空盘自由马=${horseFreeMoves.length} 步（应为8）`
  );

  // 4. 塞象眼 & 象不过河测试
  const elephantState = parseFen('3k5/9/9/9/9/4B4/3p5/9/9/4K4 w - - 0 1');
  // 红相位于 (5,4)，向上走会过河（禁止），左下方象眼 (6,3) 被黑卒塞住，仅右下方 (7,6) 可走
  const elephantMoves = getLegalMovesForPiece(elephantState, { row: 5, col: 4 });
  const elephantPassed =
    elephantMoves.length === 1 &&
    elephantMoves[0].to.row === 7 &&
    elephantMoves[0].to.col === 6;
  check(
    '塞象眼与象不过河校验',
    elephantPassed,
    `河口红相合法走法数=${elephantMoves.length}，落点=(${elephantMoves[0]?.to.row},${elephantMoves[0]?.to.col})`
  );

  // 5. 士/帅九宫格限制校验
  const palaceState = parseFen('3k5/9/9/9/9/9/9/4A4/4K4/9 w - - 0 1');
  // 红仕在 (7,4) 仅可退往九宫内 (8,3)/(8,5)（不能出九宫到 row=6）
  const advisorMoves = getLegalMovesForPiece(palaceState, { row: 7, col: 4 });
  const advisorAllInPalace =
    advisorMoves.length === 2 &&
    advisorMoves.every((m) => isInPalace('red', m.to.row, m.to.col));
  check(
    '士/帅九宫格边界校验',
    advisorAllInPalace,
    `九宫顶边红仕合法走法数=${advisorMoves.length}（均严格位于九宫内）`
  );

  // 6. 过河兵横走与未过河兵直走校验
  const pawnState = parseFen('3k5/9/9/9/4P4/4P4/9/9/9/4K4 w - - 0 1');
  // (4,4) 已过河：可进(3,4)、左(4,3)、右(4,5) 共3步；(5,4) 未过河且前方(4,4)有己方兵：0步
  const crossedPawnMoves = getLegalMovesForPiece(pawnState, { row: 4, col: 4 });
  const homePawnState = parseFen('3k5/9/9/9/9/4P4/9/9/9/4K4 w - - 0 1');
  const homePawnMoves = getLegalMovesForPiece(homePawnState, { row: 5, col: 4 });
  check(
    '兵卒过河横走与禁止后退校验',
    crossedPawnMoves.length === 3 &&
      homePawnMoves.length === 1 &&
      homePawnMoves[0].to.row === 4 &&
      homePawnMoves[0].to.col === 4,
    `过河兵=${crossedPawnMoves.length} 步，未过河兵=${homePawnMoves.length} 步`
  );

  // 7. 炮隔山打牛校验
  const cannonState = parseFen('3k5/9/4r4/9/4p4/9/4C4/9/9/4K4 w - - 0 1');
  // 红炮在 (6,4)，上方炮架黑卒在 (4,4)，隔山可打 (2,4) 黑车，不可直吃 (4,4)，不可越过 (2,4)
  const cannonMoves = getLegalMovesForPiece(cannonState, { row: 6, col: 4 });
  const canCaptureRook = cannonMoves.some((m) => m.to.row === 2 && m.to.col === 4);
  const cannotCaptureMount = !cannonMoves.some((m) => m.to.row === 4 && m.to.col === 4);
  const cannotDoubleJump = !cannonMoves.some((m) => m.to.row === 0 && m.to.col === 4);
  check(
    '炮隔山打牛（不可直吃炮架、不可隔两子）',
    canCaptureRook && cannotCaptureMount && cannotDoubleJump,
    `可隔山打车=${canCaptureRook}，禁吃炮架=${cannotCaptureMount}，禁隔两子=${cannotDoubleJump}`
  );

  // 8. 将帅不能照面（飞将禁令）校验
  const flyingState = parseFen('4k4/9/9/9/4R4/9/9/9/9/4K4 w - - 0 1');
  // 红车位于 (4,4) 挡住双将照面，因此红车绝对不能横向离开第4列！
  const pinnedRookMoves = getLegalMovesForPiece(flyingState, { row: 4, col: 4 });
  const rookStaysOnKingFile =
    pinnedRookMoves.length > 0 && pinnedRookMoves.every((m) => m.to.col === 4);
  check(
    '将帅照面（飞将牵制）禁令校验',
    rookStaysOnKingFile,
    `中路遮挡车仅保留纵线 ${pinnedRookMoves.length} 步，横向移开已全部拦截`
  );

  // 9. 送将合法性过滤校验（牵制子不能移开暴露本方老帅给敌车）
  const pinState = parseFen('3k5/9/9/9/9/9/9/4r4/4A4/4K4 w - - 0 1');
  // 黑车在 (7,4) 瞄准红帅 (9,4)，中间红仕在 (8,4) 被钉死，无法斜走
  const pinnedAdvisorMoves = getLegalMovesForPiece(pinState, { row: 8, col: 4 });
  check(
    '送将过滤（绝对牵制子禁动）校验',
    pinnedAdvisorMoves.length === 0,
    `被黑车牵制的护帅红仕合法走法数=${pinnedAdvisorMoves.length}（应为0）`
  );

  // 10. 绝杀（Checkmate）判定校验（双车错 / 重炮 / 闷宫）
  const checkmateState = parseFen('3aka3/9/4C4/9/9/9/9/4C4/9/4K4 b - - 0 1');
  // 黑将 (0,4) 两侧黑士 (0,3)(0,5)，中路双红炮 (2,4)(7,4) 重炮绝杀（黑将不可下 (1,4)，因仍受 (7,4) 炮以 (2,4) 炮为架照将）
  const mateStatus = getGameStatus(checkmateState);
  check(
    '绝杀状态判定（重炮绝杀）校验',
    mateStatus.status === 'checkmate' && mateStatus.winner === 'red',
    `状态=${mateStatus.status}，胜方=${mateStatus.winner}，黑方合法着法=${mateStatus.legalMoveCount}`
  );

  const passedCount = cases.filter((c) => c.passed).length;
  return {
    allPassed: passedCount === cases.length,
    passedCount,
    totalCount: cases.length,
    cases,
  };
}
