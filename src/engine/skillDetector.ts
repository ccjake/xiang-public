/**
 * 《棋理透视》Phase 5 — 实战悬赏技能识别引擎 (Skill Trigger Detector)
 *
 * 在自由对弈模式中，每步合法落子后检测当前局面与走法是否触发了
 * 玩家挂载的「实战悬赏」武学特征，命中后晋升 3 阶金色大成。
 */

import { BoardState, Move, getGameStatus, isInCheck, oppositeSide, posKey } from './xiangqi';
import { analyzeBoard } from './analyzer';
import { SkillNode } from '../types/skill';

export interface SkillDetectionContext {
  skill: SkillNode;
  beforeState: BoardState;
  afterState: BoardState;
  lastMove: Move;
  /** 本局近期着法历史（包含 lastMove 在末尾） */
  recentMoves: Move[];
}

export interface SkillDetectionResult {
  triggered: boolean;
  reason?: string;
}

const MAJOR_TYPES = new Set(['rook', 'horse', 'cannon']);

/** 判断坐标是否为对方九宫外侧的“卧槽位” */
function isEnemySlotHorseSquare(row: number, col: number, movingSide: 'red' | 'black'): boolean {
  if (movingSide === 'red') {
    return row === 1 && (col === 2 || col === 6);
  }
  return row === 8 && (col === 2 || col === 6);
}

/**
 * 纯函数：检测某步实战落子是否触发了指定武学技能的金色悬赏条件
 */
export function detectBountyTrigger(ctx: SkillDetectionContext): SkillDetectionResult {
  const { skill, beforeState, afterState, lastMove, recentMoves } = ctx;
  const side = lastMove.piece.side;
  const enemySide = oppositeSide(side);
  const triggerType = skill.triggerCondition.type;

  const afterStatus = getGameStatus(afterState);
  if (skill.triggerCondition.requiresCheckmate && afterStatus.status !== 'checkmate') {
    return { triggered: false };
  }

  switch (triggerType) {
    /* 1. 心眼・识根护子：走一步棋让己方原本红闪烁挂起（无根受攻）的子获得保护并转为安全 */
    case 'add_root_save_hanging': {
      const beforeAnalysis = analyzeBoard(beforeState);
      const afterAnalysis = analyzeBoard(afterState);

      const beforeDanger =
        side === 'red'
          ? beforeAnalysis.summary.redDangerPieces
          : beforeAnalysis.summary.blackDangerPieces;

      for (const dp of beforeDanger) {
        // 寻找这颗曾经无根挂起的棋子在落子后的新位置（它本身不动或被其他棋子加根）
        if (dp.piece.id === lastMove.piece.id) continue;
        const afterInfo = afterAnalysis.pieceSafetyMap[posKey(dp.pos)];
        if (
          afterInfo &&
          afterInfo.piece.id === dp.piece.id &&
          afterInfo.protectorsCount > 0 &&
          afterInfo.safetyLevel === 'safe'
        ) {
          return {
            triggered: true,
            reason: `妙手驰援！成功为原本无根挂起的己方棋子加根（🛡${afterInfo.protectorsCount}），转危为安！`,
          };
        }
      }
      return { triggered: false };
    }

    /* 2. 阵法・当头中炮：炮平五路中轴，且借炮架瞄准敌方中路棋子 */
    case 'central_cannon_control': {
      if (lastMove.piece.type !== 'cannon' || lastMove.to.col !== 4) {
        return { triggered: false };
      }
      const afterAnalysis = analyzeBoard(afterState);
      const hasCenterCannonThreat = afterAnalysis.tacticalLines.some(
        (line) =>
          line.kind === 'cannon-attack' &&
          line.side === side &&
          line.from.row === lastMove.to.row &&
          line.from.col === 4 &&
          line.to.col === 4 &&
          line.mount !== undefined
      );
      if (hasCenterCannonThreat) {
        return {
          triggered: true,
          reason: '当头中炮已成！借中路炮架直指敌方腹心，牢牢掌控中轴热力场！',
        };
      }
      return { triggered: false };
    }

    /* 3. 飞刀・毒卒诱马：炮打中路目标带将并瞄准大子，或炮将军后紧接着抽吃敌方大子 */
    case 'poison_pawn_trap': {
      if (lastMove.piece.type !== 'cannon') {
        return { triggered: false };
      }
      const afterAnalysis = analyzeBoard(afterState);

      // 形态 A：炮击中轴 (col=4) 吃子并直接将军，同时横向/纵向瞄准对方大子（车/马/炮）
      if (
        lastMove.to.col === 4 &&
        lastMove.captured !== null &&
        isInCheck(afterState.grid, enemySide)
      ) {
        const aimsAtMajor = afterAnalysis.tacticalLines.some(
          (line) =>
            line.kind === 'cannon-attack' &&
            line.side === side &&
            line.from.row === lastMove.to.row &&
            line.from.col === lastMove.to.col &&
            MAJOR_TYPES.has(line.toPiece.type)
        );
        if (aimsAtMajor) {
          return {
            triggered: true,
            reason: '飞刀命中！炮轰中路带将并同步锁定敌方大子，形成致命抽吃！',
          };
        }
      }

      // 形态 B：本步炮直接吃掉对方大子（车/马/炮），且己方上一手是中路炮击/将军
      if (lastMove.captured && MAJOR_TYPES.has(lastMove.captured.type)) {
        const prevOwnMove = [...recentMoves]
          .slice(0, -1)
          .reverse()
          .find((m) => m.piece.side === side);
        if (
          prevOwnMove &&
          prevOwnMove.piece.type === 'cannon' &&
          prevOwnMove.to.col === 4
        ) {
          return {
            triggered: true,
            reason: '飞刀兑现！借中炮先手成功抽吃敌方主力大子！',
          };
        }
      }
      return { triggered: false };
    }

    /* 4. 杀法・卧槽马：己方马跃入敌方卧槽位将军，或卧槽马配合完成绝杀 */
    case 'slot_horse_check': {
      if (
        lastMove.piece.type === 'horse' &&
        isEnemySlotHorseSquare(lastMove.to.row, lastMove.to.col, side) &&
        isInCheck(afterState.grid, enemySide)
      ) {
        return {
          triggered: true,
          reason: '卧槽马出击！跃马卧槽直接照将，锁死敌将九宫命脉！',
        };
      }

      // 或者本步将死对方时，己方卧槽位正驻守着一匹马参与锁宫
      if (afterStatus.status === 'checkmate') {
        const slotRows = side === 'red' ? [1] : [8];
        for (const r of slotRows) {
          for (const c of [2, 6]) {
            const p = afterState.grid[r][c];
            if (p && p.side === side && p.type === 'horse') {
              return {
                triggered: true,
                reason: '卧槽马锁宫绝杀！马踏卧槽配合主力彻底封死敌将退路！',
              };
            }
          }
        }
      }
      return { triggered: false };
    }

    /* 5. 杀法・重炮绝杀：双炮一线重叠（前炮作后炮炮架）形成将军或绝杀 */
    case 'double_cannon_mate': {
      if (!isInCheck(afterState.grid, enemySide)) {
        return { triggered: false };
      }
      const afterAnalysis = analyzeBoard(afterState);
      const hasDoubleCannonCheck = afterAnalysis.tacticalLines.some((line) => {
        if (
          line.kind !== 'cannon-attack' ||
          line.side !== side ||
          line.toPiece.type !== 'king' ||
          !line.mount
        ) {
          return false;
        }
        const mountPiece = afterState.grid[line.mount.row]?.[line.mount.col];
        return mountPiece?.side === side && mountPiece?.type === 'cannon';
      });

      if (hasDoubleCannonCheck) {
        return {
          triggered: true,
          reason:
            afterStatus.status === 'checkmate'
              ? '重炮绝杀！双炮成线前后呼应，敌方垫子亦成炮架，无解制胜！'
              : '重炮照将成形！双炮同线重叠，杀气凌人！',
        };
      }
      return { triggered: false };
    }

    /* 6. 秘奥义・马后炮：以己方马作炮架配合后炮完成将死 */
    case 'horse_behind_cannon_mate': {
      if (afterStatus.status !== 'checkmate') {
        return { triggered: false };
      }
      const afterAnalysis = analyzeBoard(afterState);
      const hasHorseBehindCannonMate = afterAnalysis.tacticalLines.some((line) => {
        if (
          line.kind !== 'cannon-attack' ||
          line.side !== side ||
          line.toPiece.type !== 'king' ||
          !line.mount
        ) {
          return false;
        }
        const mountPiece = afterState.grid[line.mount.row]?.[line.mount.col];
        return mountPiece?.side === side && mountPiece?.type === 'horse';
      });

      if (hasHorseBehindCannonMate) {
        return {
          triggered: true,
          reason: '秘奥义・马后炮绝杀！前马锁宫、后炮凌空，天衣无缝！',
        };
      }
      return { triggered: false };
    }
  }
}
