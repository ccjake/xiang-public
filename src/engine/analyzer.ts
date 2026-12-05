/**
 * 《棋理透视》局势分析与可视化算法引擎 (Phase 2: Tactical Board Analyzer)
 *
 * 纯函数实现，基于 Phase 1 规则引擎计算：
 * 1. pieceSafetyMap：全盘每颗棋子的保护重数、威胁重数、攻防来源与安全等级
 * 2. controlGrid：9x10 交叉点的红黑火力控制力场与争夺强度
 * 3. tacticalLines：保护网、直接攻击线与炮架瞄准射线
 * 4. moveQualityMap / evaluateMoveQuality：选中棋子全部合法落点的安全性评估
 */

import {
  BOARD_COLS,
  BOARD_ROWS,
  BoardGrid,
  BoardState,
  Move,
  Piece,
  Position,
  Side,
  applyMoveToGrid,
  getLegalMovesForPiece,
  getPieceValue,
  isInCheck,
  isMoveStrictlyLegal,
  oppositeSide,
  posKey,
  scanPieceTactics,
} from './xiangqi';

export type SafetyLevel = 'safe' | 'warning' | 'danger' | 'neutral';

export interface TacticalActor {
  pos: Position;
  piece: Piece;
  value: number;
  /** 若该攻击/保护来自炮，则记录所依托的炮架坐标 */
  mount?: Position;
}

export interface PieceSafetyInfo {
  piece: Piece;
  pos: Position;
  key: string;
  value: number;
  /** 被己方直接保护的重数 */
  protectorsCount: number;
  /** 被敌方直接攻击的重数 */
  attackersCount: number;
  protectors: TacticalActor[];
  attackers: TacticalActor[];
  /** 安全光环状态：safe=绿呼吸, warning=黄边框, danger=红闪烁, neutral=无光环 */
  safetyLevel: SafetyLevel;
  /** 简短棋理原因说明，供悬停/教学纠错提示使用 */
  reason: string;
}

export interface ControlCell {
  row: number;
  col: number;
  redControl: number;
  blackControl: number;
  /** 红方净控制力（正偏红，负偏蓝） */
  netControl: number;
  /** 双方争夺激烈程度（红黑控制力均高时为咽喉要道） */
  contestIntensity: number;
}

export type TacticalLineKind =
  | 'protect'
  | 'attack'
  | 'cannon-attack'
  | 'cannon-protect';

export interface TacticalLine {
  id: string;
  kind: TacticalLineKind;
  side: Side;
  from: Position;
  to: Position;
  mount?: Position;
  fromPiece: Piece;
  toPiece: Piece;
  /** 是否构成高危威胁（无根挂起或以小瞄大） */
  isHighRisk: boolean;
}

export type MoveQualityLevel = 'safe' | 'blunder';

export interface MoveQualityInfo {
  move: Move;
  toKey: string;
  quality: MoveQualityLevel;
  /** 落子后该位置面临的敌方合法反吃重数 */
  enemyAttackersAfter: number;
  /** 落子后该位置拥有的己方保护重数 */
  allyProtectorsAfter: number;
  /** 落子后是否形成将军 */
  givesCheck: boolean;
  /** 落子后是否直接将死对方 */
  givesCheckmate: boolean;
  /** 落点评价说明 */
  reason: string;
}

export interface BoardAnalysisSummary {
  redMaterial: number;
  blackMaterial: number;
  redControlTotal: number;
  blackControlTotal: number;
  redDangerPieces: PieceSafetyInfo[];
  blackDangerPieces: PieceSafetyInfo[];
  redWarningPieces: PieceSafetyInfo[];
  blackWarningPieces: PieceSafetyInfo[];
  contestedSquares: ControlCell[];
}

export interface BoardAnalysis {
  /** key 为 "row,col" */
  pieceSafetyMap: Record<string, PieceSafetyInfo>;
  /** 10 x 9 交叉点控制力场 */
  controlGrid: ControlCell[][];
  /** 全盘保护线、攻击线与炮架射线 */
  tacticalLines: TacticalLine[];
  /** 若传入了选中位置，则返回该棋子所有合法落点的质量映射（key 为落点 "row,col"） */
  moveQualityMap: Record<string, MoveQualityInfo>;
  /** 全局局势汇总，供教学面板和错着诊断使用 */
  summary: BoardAnalysisSummary;
}

export type SafetyChangeTrend = 'improved' | 'worsened' | 'changed';

export interface PieceSafetyChange {
  pieceId: string;
  piece: Piece;
  beforePos: Position;
  afterPos: Position;
  before: PieceSafetyInfo;
  after: PieceSafetyInfo;
  levelChanged: boolean;
  countsChanged: boolean;
  trend: SafetyChangeTrend;
}

export interface MoveSafetyPreview {
  from: Position;
  to: Position;
  movingPiece: Piece;
  capturedPiece: Piece | null;
  nextAnalysis: BoardAnalysis;
  movedPieceSafety: PieceSafetyInfo;
  /** 以 piece.id 为键，记录所有安全等级或攻防重数发生变化的棋子（含移动棋子自身，不含被吃棋子） */
  affectedByPieceId: Record<string, PieceSafetyChange>;
}

const SAFETY_RANK: Record<SafetyLevel, number> = {
  danger: 0,
  warning: 1,
  neutral: 2,
  safe: 3,
};

/**
 * 落子预演分析：推演将 `from` 棋子落到 `to` 后的全新局面，
 * 计算所有存活棋子的最新安全状态与攻防重数，并标出与当前局面相比发生变化的棋子。
 */
export function analyzeMoveSafetyPreview(
  state: BoardState,
  currentAnalysis: BoardAnalysis,
  from: Position,
  to: Position
): MoveSafetyPreview | null {
  const movingPiece = state.grid[from.row]?.[from.col];
  if (!movingPiece) return null;

  const capturedPiece = state.grid[to.row]?.[to.col] ?? null;
  const nextGrid = applyMoveToGrid(state.grid, from, to);
  const nextState: BoardState = {
    grid: nextGrid,
    turn: oppositeSide(state.turn),
    halfMoveClock: capturedPiece ? 0 : state.halfMoveClock + 1,
    fullMoveNumber:
      state.turn === 'black' ? state.fullMoveNumber + 1 : state.fullMoveNumber,
  };

  const nextAnalysis = analyzeBoard(nextState);
  const movedPieceSafety = nextAnalysis.pieceSafetyMap[posKey(to)];
  if (!movedPieceSafety) return null;

  const beforeById: Record<string, PieceSafetyInfo> = {};
  for (const info of Object.values(currentAnalysis.pieceSafetyMap)) {
    beforeById[info.piece.id] = info;
  }

  const affectedByPieceId: Record<string, PieceSafetyChange> = {};
  for (const after of Object.values(nextAnalysis.pieceSafetyMap)) {
    const before = beforeById[after.piece.id];
    if (!before) continue;

    const levelChanged = before.safetyLevel !== after.safetyLevel;
    const countsChanged =
      before.protectorsCount !== after.protectorsCount ||
      before.attackersCount !== after.attackersCount;

    if (!levelChanged && !countsChanged) continue;

    let trend: SafetyChangeTrend;
    if (levelChanged) {
      trend =
        SAFETY_RANK[after.safetyLevel] > SAFETY_RANK[before.safetyLevel]
          ? 'improved'
          : 'worsened';
    } else {
      const delta =
        after.protectorsCount -
        before.protectorsCount -
        (after.attackersCount - before.attackersCount);
      trend = delta > 0 ? 'improved' : delta < 0 ? 'worsened' : 'changed';
    }

    affectedByPieceId[after.piece.id] = {
      pieceId: after.piece.id,
      piece: after.piece,
      beforePos: before.pos,
      afterPos: after.pos,
      before,
      after,
      levelChanged,
      countsChanged,
      trend,
    };
  }

  return {
    from,
    to,
    movingPiece,
    capturedPiece,
    nextAnalysis,
    movedPieceSafety,
    affectedByPieceId,
  };
}

function createEmptyControlGrid(): ControlCell[][] {
  return Array.from({ length: BOARD_ROWS }, (_, row) =>
    Array.from({ length: BOARD_COLS }, (_, col) => ({
      row,
      col,
      redControl: 0,
      blackControl: 0,
      netControl: 0,
      contestIntensity: 0,
    }))
  );
}

/**
 * 评估某颗棋子所有合法落点的安全性（Layer 2：落点质量透视）
 * 会结合合法反吃检验（过滤掉被牵制或无法应将的虚假反击），避免将绝杀好棋误判为送子。
 */
export function evaluateMoveQuality(
  state: BoardState,
  from: Position,
  enforceTurn = false
): Record<string, MoveQualityInfo> {
  const result: Record<string, MoveQualityInfo> = {};
  const piece = state.grid[from.row]?.[from.col];
  if (!piece) return result;

  const legalMoves = getLegalMovesForPiece(state, from, enforceTurn);
  const enemySide = oppositeSide(piece.side);

  for (const move of legalMoves) {
    const nextGrid = applyMoveToGrid(state.grid, move.from, move.to);
    const movingValue = getPieceValue(piece, move.to.row);
    const capturedValue = move.captured
      ? getPieceValue(move.captured, move.to.row)
      : 0;

    // 扫描落子后新棋盘上所有能合法反吃 move.to 的敌方棋子与能保护 move.to 的己方棋子
    const legalEnemyRecapturers: Array<{ piece: Piece; value: number }> = [];
    const allyProtectors: Array<{ piece: Piece; value: number }> = [];

    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const actor = nextGrid[r][c];
        if (!actor) continue;
        if (r === move.to.row && c === move.to.col) continue;

        const scan = scanPieceTactics(nextGrid, { row: r, col: c });
        if (actor.side === enemySide) {
          const hitsDest = scan.attackedEnemies.some(
            (t) => t.pos.row === move.to.row && t.pos.col === move.to.col
          );
          if (hitsDest) {
            // 校验敌方吃回这步是否严格合法（例如：敌方被将军且此吃子不能解将，或该敌子被牵制）
            const recaptureMove: Move = {
              from: { row: r, col: c },
              to: { row: move.to.row, col: move.to.col },
              piece: actor,
              captured: piece,
            };
            if (isMoveStrictlyLegal(nextGrid, recaptureMove)) {
              legalEnemyRecapturers.push({
                piece: actor,
                value: getPieceValue(actor, r),
              });
            }
          }
        } else {
          const protectsDest = scan.protectedAllies.some(
            (t) => t.pos.row === move.to.row && t.pos.col === move.to.col
          );
          if (protectsDest) {
            allyProtectors.push({
              piece: actor,
              value: getPieceValue(actor, r),
            });
          }
        }
      }
    }

    const givesCheck = isInCheck(nextGrid, enemySide);

    // 若形成将军，检查对方是否已无任何合法应着（绝杀优先判为极佳安全落点）
    let givesCheckmate = false;
    if (givesCheck) {
      const nextState: BoardState = {
        grid: nextGrid,
        turn: enemySide,
        halfMoveClock: move.captured ? 0 : state.halfMoveClock + 1,
        fullMoveNumber:
          piece.side === 'black' ? state.fullMoveNumber + 1 : state.fullMoveNumber,
      };
      let enemyHasAnyLegalMove = false;
      outer: for (let r = 0; r < BOARD_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS; c++) {
          const ep = nextGrid[r][c];
          if (!ep || ep.side !== enemySide) continue;
          if (getLegalMovesForPiece(nextState, { row: r, col: c }, true).length > 0) {
            enemyHasAnyLegalMove = true;
            break outer;
          }
        }
      }
      givesCheckmate = !enemyHasAnyLegalMove;
    }

    const enemyCount = legalEnemyRecapturers.length;
    const allyCount = allyProtectors.length;
    let quality: MoveQualityLevel = 'safe';
    let reason = '安全落点';

    if (givesCheckmate) {
      quality = 'safe';
      reason = '绝杀妙手！';
    } else if (enemyCount === 0) {
      quality = 'safe';
      reason = givesCheck
        ? '安全将军'
        : allyCount > 0
          ? `安全落点（有 ${allyCount} 重保护）`
          : '安全落点';
    } else if (allyCount === 0) {
      // 无根落点且会被敌方直接反吃
      if (capturedValue + 0.01 < movingValue) {
        quality = 'blunder';
        reason =
          capturedValue > 0
            ? '送子落点：吃小丢大且无己方保护'
            : '送子落点：此处无根且落入敌方攻击范围';
      } else {
        quality = 'safe';
        reason = '等价/赚子兑子';
      }
    } else {
      // 有保护，但需检查是否以大送小（低价值敌子吃掉我方高价值子，即便吃回仍净亏）
      const minEnemyVal = Math.min(...legalEnemyRecapturers.map((a) => a.value));
      if (minEnemyVal < movingValue && capturedValue + minEnemyVal + 0.01 < movingValue) {
        quality = 'blunder';
        reason = '亏子落点：虽有保护，但会被敌方低价值子强吃亏损';
      } else if (enemyCount > allyCount && capturedValue + 0.01 < movingValue) {
        quality = 'blunder';
        reason = `火力失衡：敌方 ${enemyCount} 重攻击大于己方 ${allyCount} 重保护`;
      } else {
        quality = 'safe';
        reason = `有根对抗（${allyCount} 护 vs ${enemyCount} 攻）`;
      }
    }

    const toKey = posKey(move.to);
    result[toKey] = {
      move,
      toKey,
      quality,
      enemyAttackersAfter: enemyCount,
      allyProtectorsAfter: allyCount,
      givesCheck,
      givesCheckmate,
      reason,
    };
  }

  return result;
}

/**
 * 纯函数：对整个棋盘执行全方位局势分析
 * @param board BoardState 或 BoardGrid
 * @param selectedPos 可选的当前选中/悬停棋子位置；传入后自动填充 moveQualityMap
 */
export function analyzeBoard(
  board: BoardState | BoardGrid,
  selectedPos?: Position | null
): BoardAnalysis {
  const state: BoardState = Array.isArray(board)
    ? { grid: board, turn: 'red', halfMoveClock: 0, fullMoveNumber: 1 }
    : board;
  const { grid } = state;

  const controlGrid = createEmptyControlGrid();
  const tacticalLines: TacticalLine[] = [];

  // 初始化全盘棋子槽位
  const safetyDraft: Record<string, PieceSafetyInfo> = {};
  let redMaterial = 0;
  let blackMaterial = 0;

  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const piece = grid[row][col];
      if (!piece) continue;
      const key = posKey({ row, col });
      const value = getPieceValue(piece, row);
      if (piece.type !== 'king') {
        if (piece.side === 'red') redMaterial += value;
        else blackMaterial += value;
      }
      safetyDraft[key] = {
        piece,
        pos: { row, col },
        key,
        value,
        protectorsCount: 0,
        attackersCount: 0,
        protectors: [],
        attackers: [],
        safetyLevel: 'neutral',
        reason: '',
      };
    }
  }

  // 逐子扫描攻击、保护与控制力场
  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const piece = grid[row][col];
      if (!piece) continue;

      const fromPos: Position = { row, col };
      const actorValue = getPieceValue(piece, row);
      const scan = scanPieceTactics(grid, fromPos);

      const addControl = (r: number, c: number) => {
        const cell = controlGrid[r][c];
        if (piece.side === 'red') cell.redControl += 1;
        else cell.blackControl += 1;
      };

      // 1) 能吃子的空位：该点若有敌子即可吃到。炮只计炮架之后，架前滑行空路不能吃子。
      for (const emptyHit of scan.controlledEmpty) {
        addControl(emptyHit.pos.row, emptyHit.pos.col);
      }

      // 2) 直接保护的己方棋子
      for (const allyHit of scan.protectedAllies) {
        const targetKey = posKey(allyHit.pos);
        const targetInfo = safetyDraft[targetKey];
        if (!targetInfo) continue;

        targetInfo.protectors.push({
          pos: fromPos,
          piece,
          value: actorValue,
          mount: allyHit.mount,
        });
        targetInfo.protectorsCount += 1;

        tacticalLines.push({
          id: `p_${piece.id}_${targetInfo.piece.id}`,
          kind: allyHit.mount ? 'cannon-protect' : 'protect',
          side: piece.side,
          from: fromPos,
          to: allyHit.pos,
          mount: allyHit.mount,
          fromPiece: piece,
          toPiece: targetInfo.piece,
          isHighRisk: false,
        });
      }

      // 3) 直接攻击的敌方棋子
      for (const enemyHit of scan.attackedEnemies) {
        const targetKey = posKey(enemyHit.pos);
        const targetInfo = safetyDraft[targetKey];
        if (!targetInfo) continue;

        targetInfo.attackers.push({
          pos: fromPos,
          piece,
          value: actorValue,
          mount: enemyHit.mount,
        });
        targetInfo.attackersCount += 1;

        addControl(enemyHit.pos.row, enemyHit.pos.col);

        tacticalLines.push({
          id: `a_${piece.id}_${targetInfo.piece.id}`,
          kind: enemyHit.mount ? 'cannon-attack' : 'attack',
          side: piece.side,
          from: fromPos,
          to: enemyHit.pos,
          mount: enemyHit.mount,
          fromPiece: piece,
          toPiece: targetInfo.piece,
          isHighRisk: actorValue < targetInfo.value,
        });
      }
    }
  }

  // 计算每颗棋子的安全等级光环
  const redDangerPieces: PieceSafetyInfo[] = [];
  const blackDangerPieces: PieceSafetyInfo[] = [];
  const redWarningPieces: PieceSafetyInfo[] = [];
  const blackWarningPieces: PieceSafetyInfo[] = [];

  for (const info of Object.values(safetyDraft)) {
    const { protectorsCount, attackersCount, value, piece, attackers } = info;

    if (piece.type === 'king' && attackersCount > 0) {
      info.safetyLevel = 'danger';
      info.reason = `正在被将军（${attackersCount} 重照将）`;
    } else if (attackersCount > 0 && protectorsCount === 0) {
      info.safetyLevel = 'danger';
      info.reason = `无根挂起：受到 ${attackersCount} 重敌方攻击且无己方保护`;
    } else if (attackersCount > 0 && protectorsCount > 0) {
      const minAttackerValue = Math.min(...attackers.map((a) => a.value));
      if (minAttackerValue < value) {
        info.safetyLevel = 'warning';
        info.reason = `兑子亏损预警：被更低价值敌子瞄准（${protectorsCount} 护 vs ${attackersCount} 攻）`;
      } else if (attackersCount > protectorsCount) {
        info.safetyLevel = 'warning';
        info.reason = `火力压制预警：敌方 ${attackersCount} 重攻击超过己方 ${protectorsCount} 重保护`;
      } else {
        info.safetyLevel = 'safe';
        info.reason = `有根且安全（${protectorsCount} 重保护抵御 ${attackersCount} 重威胁）`;
      }
    } else if (protectorsCount > 0) {
      info.safetyLevel = 'safe';
      info.reason = `有根稳固（${protectorsCount} 重保护）`;
    } else {
      info.safetyLevel = 'neutral';
      info.reason = '无攻防关联';
    }

    if (info.safetyLevel === 'danger') {
      if (piece.side === 'red') redDangerPieces.push(info);
      else blackDangerPieces.push(info);
    } else if (info.safetyLevel === 'warning') {
      if (piece.side === 'red') redWarningPieces.push(info);
      else blackWarningPieces.push(info);
    }
  }

  // 回填攻击线的高危标记（若目标无根挂起也视为高危攻击线）
  for (const line of tacticalLines) {
    if (line.kind === 'attack' || line.kind === 'cannon-attack') {
      const targetSafety = safetyDraft[posKey(line.to)];
      if (targetSafety && targetSafety.safetyLevel === 'danger') {
        line.isHighRisk = true;
      }
    }
  }

  // 汇总 90 格控制力场与咽喉要道
  let redControlTotal = 0;
  let blackControlTotal = 0;
  const contestedSquares: ControlCell[] = [];

  for (let row = 0; row < BOARD_ROWS; row++) {
    for (let col = 0; col < BOARD_COLS; col++) {
      const cell = controlGrid[row][col];
      cell.netControl = Number((cell.redControl - cell.blackControl).toFixed(2));
      cell.contestIntensity = Number(
        Math.min(cell.redControl, cell.blackControl).toFixed(2)
      );
      redControlTotal += cell.redControl;
      blackControlTotal += cell.blackControl;
      if (cell.contestIntensity >= 1.0) {
        contestedSquares.push(cell);
      }
    }
  }
  contestedSquares.sort((a, b) => b.contestIntensity - a.contestIntensity);

  const moveQualityMap = selectedPos
    ? evaluateMoveQuality(state, selectedPos, false)
    : {};

  return {
    pieceSafetyMap: safetyDraft,
    controlGrid,
    tacticalLines,
    moveQualityMap,
    summary: {
      redMaterial: Number(redMaterial.toFixed(1)),
      blackMaterial: Number(blackMaterial.toFixed(1)),
      redControlTotal: Number(redControlTotal.toFixed(1)),
      blackControlTotal: Number(blackControlTotal.toFixed(1)),
      redDangerPieces,
      blackDangerPieces,
      redWarningPieces,
      blackWarningPieces,
      contestedSquares,
    },
  };
}
