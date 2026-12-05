import { describe, expect, it } from 'vitest';
import { evaluateMoveQuality } from '../engine/analyzer';
import {
  applyMove,
  getGameStatus,
  parseFen,
  posKey,
  toChineseNotation,
} from '../engine/xiangqi';
import { LESSONS, getLessonById } from './lessons';

describe('Built-in Lessons & Endgame Verification', () => {
  it('validates all 20 plies (10 rounds) of 中炮过河车对屏风马 with exact legal moves & notation', () => {
    const lesson = getLessonById('zhongpao-pingfengma');
    expect(lesson.steps).toHaveLength(20);

    let state = parseFen(lesson.initialFen);
    for (let i = 0; i < lesson.steps.length; i++) {
      const step = lesson.steps[i];
      expect(state.turn, `Step ${i + 1} (${step.notation}) turn`).toBe(step.side);
      const { nextState, move } = applyMove(state, step.from, step.to);
      expect(toChineseNotation(state.grid, move)).toBe(step.notation);
      state = nextState;
    }
  });

  it('validates 卧槽马 + 挂角马绝杀训练: red blunder traps exist and sequence ends in strict checkmate', () => {
    const puzzle = getLessonById('wocao-guajiao-endgame');
    let state = parseFen(puzzle.initialFen);

    // 验证第一步：右马 (2,8) 存在黑车埋伏的红色危险落点，且卧槽位 (1,6) 为安全落点
    const step1Quality = evaluateMoveQuality(state, { row: 2, col: 8 });
    expect(step1Quality[posKey({ row: 0, col: 7 })]?.quality).toBe('blunder');
    expect(step1Quality[posKey({ row: 4, col: 7 })]?.quality).toBe('blunder');
    expect(step1Quality[posKey({ row: 1, col: 6 })]?.quality).toBe('safe');
    expect(step1Quality[posKey({ row: 1, col: 6 })]?.givesCheck).toBe(true);

    // 执行第一步 卧槽马 (2,8) -> (1,6)
    const r1 = applyMove(state, puzzle.steps[0].from, puzzle.steps[0].to);
    expect(toChineseNotation(state.grid, r1.move)).toBe(puzzle.steps[0].notation);
    state = r1.nextState;

    // 验证黑方仅有唯一合法应着 (0,4) -> (1,4)
    const afterStep1Status = getGameStatus(state);
    expect(afterStep1Status.inCheck).toBe(true);
    expect(afterStep1Status.legalMoveCount).toBe(1);

    // 执行黑方被迫应着 (0,4) -> (1,4)
    const r2 = applyMove(state, puzzle.steps[1].from, puzzle.steps[1].to);
    state = r2.nextState;

    // 验证第三步：中马 (4,4) 跳挂角位 (2,3) 判定为 safe + givesCheckmate，且为唯一绝杀落点
    const step3Quality = evaluateMoveQuality(state, { row: 4, col: 4 });
    expect(step3Quality[posKey({ row: 2, col: 3 })]?.quality).toBe('safe');
    expect(step3Quality[posKey({ row: 2, col: 3 })]?.givesCheckmate).toBe(true);
    const checkmateMoves = Object.values(step3Quality).filter((q) => q.givesCheckmate);
    expect(checkmateMoves).toHaveLength(1);

    // 执行第三步 挂角马闪车绝杀 (4,4) -> (2,3)
    const r3 = applyMove(state, puzzle.steps[2].from, puzzle.steps[2].to);
    state = r3.nextState;

    const finalStatus = getGameStatus(state);
    expect(finalStatus.status).toBe('checkmate');
    expect(finalStatus.winner).toBe('red');
  });

  it('has valid FEN for every built-in lesson', () => {
    for (const lesson of LESSONS) {
      expect(() => parseFen(lesson.initialFen)).not.toThrow();
    }
  });
});
