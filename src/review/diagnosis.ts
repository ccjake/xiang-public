import { analyzeBoard } from '../engine/analyzer';
import {
  type BoardState,
  type Position,
  applyMove,
  getGameStatus,
  getPieceLabel,
  getPieceValue,
  posKey,
  samePos,
  toFen,
} from '../engine/xiangqi';
import type {
  MoveClassification,
  MoveReviewItem,
  ReviewDiagnosis,
  ReviewPuzzleItem,
  ReviewReport,
} from './types';

function pushUniquePos(list: Position[], pos: Position) {
  if (!list.some((p) => samePos(p, pos))) {
    list.push(pos);
  }
}

/**
 * L3 核心：融合引擎评估差异（MoveReviewItem）与战术分析器（analyzeBoard），
 * 将冷冰冰的 cp 损益自动翻译成《棋理透视》风格的中文棋理归因，并产出错题重练种子。
 */
export function buildMoveDiagnosis(
  preState: BoardState,
  item: MoveReviewItem
): ReviewDiagnosis | undefined {
  if (item.classification === 'best' || item.classification === 'good') {
    return undefined;
  }
  if (
    samePos(item.playedMove.from, item.bestMove.from) &&
    samePos(item.playedMove.to, item.bestMove.to)
  ) {
    return undefined;
  }

  let afterPlayedState: BoardState;
  let afterBestState: BoardState;
  try {
    afterPlayedState = applyMove(
      preState,
      item.playedMove.from,
      item.playedMove.to
    ).nextState;
    afterBestState = applyMove(
      preState,
      item.bestMove.from,
      item.bestMove.to
    ).nextState;
  } catch {
    return undefined;
  }

  const beforeAnalysis = analyzeBoard(preState);
  const afterPlayed = analyzeBoard(afterPlayedState);
  const afterBest = analyzeBoard(afterBestState);

  const side = item.side;
  const reasons: string[] = [];
  const highlightedPositions: Position[] = [];

  const bestStatus = getGameStatus(afterBestState);
  const playedStatus = getGameStatus(afterPlayedState);

  const preWinningMate =
    side === 'red' ? item.scoreBeforeRedCp >= 8500 : item.scoreBeforeRedCp <= -8500;
  const postWinningMate =
    side === 'red' ? item.scoreAfterRedCp >= 8500 : item.scoreAfterRedCp <= -8500;
  const preLosingMate =
    side === 'red' ? item.scoreBeforeRedCp <= -8500 : item.scoreBeforeRedCp >= 8500;
  const postLosingMate =
    side === 'red' ? item.scoreAfterRedCp <= -8500 : item.scoreAfterRedCp >= 8500;

  // 1. 错失绝杀 / 困毙 / 必杀，或走入被杀
  if (bestStatus.status === 'checkmate' || bestStatus.status === 'stalemate') {
    reasons.push(
      `错失直接${bestStatus.status === 'stalemate' ? '困毙' : '绝杀'}良机：改走正着【${item.bestMoveNotation}】即可当场终结对局。`
    );
  } else if (preWinningMate && !postWinningMate) {
    reasons.push(
      `错失连环胜势杀机：此时正着【${item.bestMoveNotation}】可直接锁定胜局。`
    );
  } else if (!preLosingMate && postLosingMate) {
    reasons.push(
      `致命防线失守：走出【${item.notation}】后己方陷入连将绝杀危险，应改走【${item.bestMoveNotation}】巩固防守。`
    );
  }

  // 2. 检查实战走法是否造成己方新无根挂起子（danger）
  const beforeDangerIds = new Set(
    (side === 'red'
      ? beforeAnalysis.summary.redDangerPieces
      : beforeAnalysis.summary.blackDangerPieces
    ).map((p) => p.piece.id)
  );
  const afterPlayedDanger =
    side === 'red'
      ? afterPlayed.summary.redDangerPieces
      : afterPlayed.summary.blackDangerPieces;
  const afterBestDangerIds = new Set(
    (side === 'red'
      ? afterBest.summary.redDangerPieces
      : afterBest.summary.blackDangerPieces
    ).map((p) => p.piece.id)
  );

  for (const dp of afterPlayedDanger) {
    if (!beforeDangerIds.has(dp.piece.id) && !afterBestDangerIds.has(dp.piece.id)) {
      const label = getPieceLabel(dp.piece);
      reasons.push(
        `送子 / 丢根警报：此步导致己方「${label}」陷入无根受攻状态（🛡0 vs ⚔${dp.attackersCount}）。`
      );
      pushUniquePos(highlightedPositions, dp.pos);
    }
  }

  // 3. 检查高价值子陷入黄色兑子亏损预警（warning）
  const beforeWarnIds = new Set(
    (side === 'red'
      ? beforeAnalysis.summary.redWarningPieces
      : beforeAnalysis.summary.blackWarningPieces
    ).map((p) => p.piece.id)
  );
  const afterPlayedWarn =
    side === 'red'
      ? afterPlayed.summary.redWarningPieces
      : afterPlayed.summary.blackWarningPieces;
  const afterBestWarnIds = new Set(
    (side === 'red'
      ? afterBest.summary.redWarningPieces
      : afterBest.summary.blackWarningPieces
    ).map((p) => p.piece.id)
  );

  for (const wp of afterPlayedWarn) {
    if (!beforeWarnIds.has(wp.piece.id) && !afterBestWarnIds.has(wp.piece.id)) {
      const label = getPieceLabel(wp.piece);
      reasons.push(
        `兑子亏损预警：己方「${label}」遭到对方低价值子瞄准或火力压制（🛡${wp.protectorsCount} vs ⚔${wp.attackersCount}）。`
      );
      pushUniquePos(highlightedPositions, wp.pos);
    }
  }

  // 4. 落点自身攻防重数失衡（避开前面已被 danger/warning 覆盖的同位置重复提示）
  const movedSafety = afterPlayed.pieceSafetyMap[posKey(item.playedMove.to)];
  if (
    movedSafety &&
    movedSafety.attackersCount > movedSafety.protectorsCount &&
    !highlightedPositions.some((p) => samePos(p, item.playedMove.to))
  ) {
    reasons.push(
      `落点火力失衡：「${getPieceLabel(item.playedMove.piece)}」落位后保护 🛡${movedSafety.protectorsCount} 低于威胁 ⚔${movedSafety.attackersCount}。`
    );
    pushUniquePos(highlightedPositions, item.playedMove.to);
  }

  // 5. 漏吃大子或错失将军先手
  const bestCaptured = preState.grid[item.bestMove.to.row]?.[item.bestMove.to.col] ?? null;
  const playedCapturedVal = item.playedMove.captured
    ? getPieceValue(item.playedMove.captured, item.playedMove.to.row)
    : 0;
  const bestCapturedVal = bestCaptured
    ? getPieceValue(bestCaptured, item.bestMove.to.row)
    : 0;

  if (bestCaptured && bestCapturedVal - playedCapturedVal >= 2) {
    reasons.push(
      `错失得子良机：改走【${item.bestMoveNotation}】可直接吃掉对方「${getPieceLabel(bestCaptured)}」。`
    );
  } else if (bestStatus.inCheck && !playedStatus.inCheck) {
    reasons.push(
      `错过先手照将：正着【${item.bestMoveNotation}】可直接将军并压缩对手应招空间。`
    );
  }

  // 6. 对比控制力场净落差
  const playedNetControl =
    side === 'red'
      ? afterPlayed.summary.redControlTotal - afterPlayed.summary.blackControlTotal
      : afterPlayed.summary.blackControlTotal - afterPlayed.summary.redControlTotal;
  const bestNetControl =
    side === 'red'
      ? afterBest.summary.redControlTotal - afterBest.summary.blackControlTotal
      : afterBest.summary.blackControlTotal - afterBest.summary.redControlTotal;

  if (bestNetControl - playedNetControl >= 1.5 && reasons.length < 3) {
    reasons.push(
      `要道控制落后：正着【${item.bestMoveNotation}】可多抢占 ${(
        bestNetControl - playedNetControl
      ).toFixed(1)} 点全盘控制力。`
    );
  }

  // 7. 纯深算隐性亏损兜底文案
  if (reasons.length === 0) {
    const pvHint =
      item.pvNotations.length > 1
        ? `（后续参考：${item.pvNotations.slice(0, 3).join(' → ')}）`
        : '';
    reasons.push(
      `虽未直接丢子，但让出先手约 ${(item.cpLoss / 100).toFixed(
        1
      )} 分；改走【${item.bestMoveNotation}】更能主导后续进攻${pvHint}。`
    );
  }

  if (highlightedPositions.length === 0) {
    pushUniquePos(highlightedPositions, item.playedMove.to);
  }

  return {
    summary: reasons[0],
    reasons: reasons.slice(0, 3),
    highlightedPositions,
    puzzleSeed: {
      fen: toFen(preState),
      expectedFrom: item.bestMove.from,
      expectedTo: item.bestMove.to,
      expectedNotation: item.bestMoveNotation,
    },
  };
}

const SEVERITY_RANK: Record<MoveClassification, number> = {
  blunder: 3,
  mistake: 2,
  inaccuracy: 1,
  good: 0,
  best: 0,
};

/** 从完整复盘报告中提取最值得重练的 1~N 道关键错题 */
export function extractReviewPuzzles(
  report: ReviewReport | null,
  maxCount = 3
): ReviewPuzzleItem[] {
  if (!report) return [];
  const list: ReviewPuzzleItem[] = [];

  for (const item of Object.values(report.items)) {
    if (!item.diagnosis?.puzzleSeed) continue;
    const seed = item.diagnosis.puzzleSeed;
    list.push({
      ply: item.ply,
      side: item.side,
      playedNotation: item.notation,
      classification: item.classification,
      cpLoss: item.cpLoss,
      diagnosis: item.diagnosis,
      fen: seed.fen,
      expectedFrom: seed.expectedFrom,
      expectedTo: seed.expectedTo,
      expectedNotation: seed.expectedNotation,
    });
  }

  list.sort((a, b) => {
    const rankDiff =
      SEVERITY_RANK[b.classification] - SEVERITY_RANK[a.classification];
    if (rankDiff !== 0) return rankDiff;
    if (b.cpLoss !== a.cpLoss) return b.cpLoss - a.cpLoss;
    return a.ply - b.ply;
  });

  return list.slice(0, maxCount);
}
