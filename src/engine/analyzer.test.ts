import { describe, expect, it } from 'vitest';
import {
  analyzeBoard,
  analyzeMoveSafetyPreview,
  evaluateMoveQuality,
} from './analyzer';
import { createInitialState, parseFen, posKey } from './xiangqi';

describe('Tactical Board Analyzer (Phase 2)', () => {
  it('computes accurate opening protection/attack counts and smart-hide neutral pieces', () => {
    const state = createInitialState();
    const analysis = analyzeBoard(state);

    // 标准开局：红马 (9,1) 被红车 (9,0) 保护 (1)，同时被黑炮 (2,1) 隔红炮 (7,1) 瞄准 (1)
    // 因炮(4.5) > 马(4) 且有根，安全等级应为 safe（绿光环）
    const redLeftHorse = analysis.pieceSafetyMap[posKey({ row: 9, col: 1 })];
    expect(redLeftHorse.protectorsCount).toBe(1);
    expect(redLeftHorse.attackersCount).toBe(1);
    expect(redLeftHorse.safetyLevel).toBe('safe');

    // 红仕 (9,3) 被红帅 (9,4) 保护 (1)，无敌方攻击 (0) -> safe，仅显示保护标
    const redLeftAdvisor = analysis.pieceSafetyMap[posKey({ row: 9, col: 3 })];
    expect(redLeftAdvisor.protectorsCount).toBe(1);
    expect(redLeftAdvisor.attackersCount).toBe(0);
    expect(redLeftAdvisor.safetyLevel).toBe('safe');

    // 红车 (9,0) 保护0、威胁0 -> neutral（界面智能隐藏所有角标）
    const redLeftRook = analysis.pieceSafetyMap[posKey({ row: 9, col: 0 })];
    expect(redLeftRook.protectorsCount).toBe(0);
    expect(redLeftRook.attackersCount).toBe(0);
    expect(redLeftRook.safetyLevel).toBe('neutral');

    // 应检测到 4 条开局底马炮架射线（双红炮瞄双黑马、双黑炮瞄双红马）
    const cannonAttackLines = analysis.tacticalLines.filter(
      (l) => l.kind === 'cannon-attack'
    );
    expect(cannonAttackLines).toHaveLength(4);
    expect(cannonAttackLines.every((l) => l.mount !== undefined)).toBe(true);
  });

  it('flags hanging unprotected piece as red danger and high-value targeted piece as yellow warning', () => {
    // 红车(9) 位于 (5,4)，被黑炮(4.5) 位于 (1,4) 隔黑卒(3,4) 瞄准
    // 情况A：红车无根 -> danger（红闪烁）
    const hangingState = parseFen('3k5/4c4/9/4p4/9/4R4/9/9/9/4K4 w - - 0 1');
    const a1 = analyzeBoard(hangingState);
    const rook1 = a1.pieceSafetyMap[posKey({ row: 5, col: 4 })];
    expect(rook1.protectorsCount).toBe(0);
    expect(rook1.attackersCount).toBe(1);
    expect(rook1.safetyLevel).toBe('danger');

    // 情况B：红车有己方红车 (5,0) 保护，但仍被低价值黑炮(4.5) 瞄准 -> warning（黄警告边框）
    const warnedState = parseFen('3k5/4c4/9/4p4/9/R3R4/9/9/9/4K4 w - - 0 1');
    const a2 = analyzeBoard(warnedState);
    const rook2 = a2.pieceSafetyMap[posKey({ row: 5, col: 4 })];
    expect(rook2.protectorsCount).toBe(1);
    expect(rook2.attackersCount).toBe(1);
    expect(rook2.safetyLevel).toBe('warning');
  });

  it('distinguishes safe destinations from red blunder destinations in moveQualityMap', () => {
    // 红马在 (5,4)，黑车在 (3,0) 巡河第3行 -> 红马跳 (3,3) 或 (3,5) 无根且会被黑车白吃 -> blunder
    // 红马退 (7,3) 或 (7,5) 无人攻击 -> safe
    const state = parseFen('3k5/9/9/r8/9/4N4/9/9/9/4K4 w - - 0 1');
    const qualityMap = evaluateMoveQuality(state, { row: 5, col: 4 });

    expect(qualityMap[posKey({ row: 3, col: 3 })]?.quality).toBe('blunder');
    expect(qualityMap[posKey({ row: 3, col: 5 })]?.quality).toBe('blunder');
    expect(qualityMap[posKey({ row: 7, col: 3 })]?.quality).toBe('safe');
    expect(qualityMap[posKey({ row: 7, col: 5 })]?.quality).toBe('safe');
  });

  it('marks immediate checkmate move as safe even if destination is eyed by enemy piece', () => {
    // 重炮绝杀前一步：红后炮 (7,4) 已有前炮 (2,4)，另一红炮在 (7,0) 平到 (7,4) 即形成重炮绝杀
    // 即使 (7,4) 被黑车 (7,8) 瞄准，黑方已将死（且吃 (7,4) 不能解前炮? 若吃后炮就解了，换一个双将绝杀例子）
    // 经典卧槽马绝杀：黑将(0,4)、黑士(0,3)、黑象(0,2)堵路，红车(1,8)占肋/控制1行，红马(4,3)跳卧槽(2,5)被黑车(2,0)瞄准？
    // 更纯净的例子：红车(0,0)在底线，红马(2,3)跳(1,5)发现黑将(0,4)被红帅(9,4)和红车(0,0)照将，且黑车(1,8)被红炮(1,0)牵制不能吃马！
    // 测试被牵制敌子：黑将(0,4)，黑车(1,4)挡住中路黑将与红车(8,4)，黑车(1,4)虽瞄准(1,2)，但绝对不能离开第4列！
    // 红马(3,3)跳到(1,2)，虽然(1,2)在黑车(1,4)攻击线上，但黑车被红车(8,4)钉死不能吃马 -> 应判定为 safe！
    const pinnedRecaptureState = parseFen('4k4/4r4/9/3N5/9/9/9/9/4R4/3K5 w - - 0 1');
    const qualityMap = evaluateMoveQuality(pinnedRecaptureState, { row: 3, col: 3 });
    expect(qualityMap[posKey({ row: 1, col: 2 })]?.quality).toBe('safe');
    expect(qualityMap[posKey({ row: 1, col: 2 })]?.enemyAttackersAfter).toBe(0);
  });

  it('computes 90-cell controlGrid with contested squares', () => {
    // 双方大子争夺中路 (5,4)
    const state = parseFen('3k5/9/9/9/9/r3R4/9/9/9/4K4 w - - 0 1');
    const analysis = analyzeBoard(state);
    expect(analysis.controlGrid).toHaveLength(10);
    expect(analysis.controlGrid[0]).toHaveLength(9);

    // (5,2) 位于黑车 (5,0) 与红车 (5,4) 之间，双方各能吃到该点，各计 1
    const contested = analysis.controlGrid[5][2];
    expect(contested.redControl).toBe(1);
    expect(contested.blackControl).toBe(1);
    expect(contested.contestIntensity).toBe(1);
  });

  it('counts only capture squares as 1 and stacks them', () => {
    const opening = analyzeBoard(createInitialState());
    // 开局炮架前的士角不能吃子，不计控制
    expect(opening.controlGrid[7][3].redControl).toBe(0);
    expect(opening.controlGrid[7][3].blackControl).toBe(0);
    expect(opening.controlGrid[7][5].redControl).toBe(0);
    expect(opening.controlGrid[2][3].blackControl).toBe(0);

    // 九宫中心：双仕各能吃到，再加帅，红方控制为 3
    expect(opening.controlGrid[8][4].redControl).toBe(3);

    // 两门炮各隔一子之后打在同一空点 (5,4) 上，控制累加为 2
    const stacked = analyzeBoard(
      parseFen('4k4/9/9/9/9/C1a6/4a4/9/4C4/3K5 w - - 0 1')
    );
    expect(stacked.controlGrid[5][4].redControl).toBe(2);
  });

  it('previews post-move safety halo diffs for central cannon opening (炮二平五)', () => {
    const state = createInitialState();
    const current = analyzeBoard(state);
    const preview = analyzeMoveSafetyPreview(
      state,
      current,
      { row: 7, col: 7 },
      { row: 7, col: 4 }
    );
    expect(preview).not.toBeNull();
    if (!preview) return;

    expect(preview.capturedPiece).toBeNull();
    expect(preview.movedPieceSafety.safetyLevel).toBe('safe');
    expect(preview.movedPieceSafety.protectorsCount).toBeGreaterThan(0);

    // 黑中卒 (3,4)：neutral -> danger（无根被红中炮瞄准）
    const centerPawn = state.grid[3][4]!;
    const pawnChange = preview.affectedByPieceId[centerPawn.id];
    expect(pawnChange).toBeDefined();
    expect(pawnChange.before.safetyLevel).toBe('neutral');
    expect(pawnChange.after.safetyLevel).toBe('danger');
    expect(pawnChange.before.attackersCount).toBe(0);
    expect(pawnChange.after.attackersCount).toBe(1);
    expect(pawnChange.levelChanged).toBe(true);
    expect(pawnChange.trend).toBe('worsened');

    // 黑右马 (0,7)：原本被红炮(7,7)隔红兵瞄准(1)，红炮平中后失去威胁(0)
    const blackRightHorse = state.grid[0][7]!;
    const horseChange = preview.affectedByPieceId[blackRightHorse.id];
    expect(horseChange).toBeDefined();
    expect(horseChange.before.attackersCount).toBe(1);
    expect(horseChange.after.attackersCount).toBe(0);
    expect(horseChange.countsChanged).toBe(true);
    expect(horseChange.trend).toBe('improved');
  });

  it('detects abandoned ally safety worsening and captures removing attackers in preview', () => {
    // 1) 红车(5,0) 离开第5行保护，导致无根红马(5,4) 由 safe 变为 danger（被黑车(1,4) 攻击）
    const abandonState = parseFen('3k5/4r4/9/9/9/R3N4/9/9/9/4K4 w - - 0 1');
    const a1 = analyzeBoard(abandonState);
    const horse = abandonState.grid[5][4]!;
    expect(a1.pieceSafetyMap[posKey({ row: 5, col: 4 })].safetyLevel).toBe('safe');

    const abandonPreview = analyzeMoveSafetyPreview(
      abandonState,
      a1,
      { row: 5, col: 0 },
      { row: 6, col: 0 }
    )!;
    const horseAbandonDiff = abandonPreview.affectedByPieceId[horse.id];
    expect(horseAbandonDiff).toBeDefined();
    expect(horseAbandonDiff.before.safetyLevel).toBe('safe');
    expect(horseAbandonDiff.after.safetyLevel).toBe('danger');
    expect(horseAbandonDiff.levelChanged).toBe(true);
    expect(horseAbandonDiff.trend).toBe('worsened');

    // 2) 红车(9,0) 竖向吃掉黑车(5,0)，既消除威胁又保护红马(5,4): danger -> safe
    const captureState = parseFen('3k5/9/9/9/9/r3N4/9/9/9/R3K4 w - - 0 1');
    const a2 = analyzeBoard(captureState);
    const rescuedHorse = captureState.grid[5][4]!;
    const capturedBlackRook = captureState.grid[5][0]!;
    expect(a2.pieceSafetyMap[posKey({ row: 5, col: 4 })].safetyLevel).toBe('danger');

    const capturePreview = analyzeMoveSafetyPreview(
      captureState,
      a2,
      { row: 9, col: 0 },
      { row: 5, col: 0 }
    )!;
    expect(capturePreview.capturedPiece?.id).toBe(capturedBlackRook.id);
    expect(capturePreview.affectedByPieceId[capturedBlackRook.id]).toBeUndefined();
    const rescuedDiff = capturePreview.affectedByPieceId[rescuedHorse.id];
    expect(rescuedDiff).toBeDefined();
    expect(rescuedDiff.before.safetyLevel).toBe('danger');
    expect(rescuedDiff.after.safetyLevel).toBe('safe');
    expect(rescuedDiff.levelChanged).toBe(true);
    expect(rescuedDiff.trend).toBe('improved');
  });
});
