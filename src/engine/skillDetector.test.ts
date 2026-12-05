import { describe, expect, it } from 'vitest';
import { SKILL_DEFINITION_MAP } from '../data/skillTreeData';
import { buildInitialSkills } from '../store/useSkillStore';
import { applyMove, parseFen } from './xiangqi';
import { detectBountyTrigger } from './skillDetector';

describe('Phase 5 Live Bounty Skill Detector (skillDetector.ts)', () => {
  const skills = buildInitialSkills();

  it('detects core_root (add_root_save_hanging) when saving a hanging piece', () => {
    const def = SKILL_DEFINITION_MAP['core_root'];
    const before = parseFen(def.tutorialData.initialFen);
    const step = def.tutorialData.steps[0];
    const { nextState: after, move } = applyMove(before, step.from, step.to);

    const res = detectBountyTrigger({
      skill: skills['core_root'],
      beforeState: before,
      afterState: after,
      lastMove: move,
      recentMoves: [move],
    });
    expect(res.triggered).toBe(true);
  });

  it('detects op_central_cannon when playing 炮二平五', () => {
    const def = SKILL_DEFINITION_MAP['op_central_cannon'];
    const before = parseFen(def.tutorialData.initialFen);
    const step = def.tutorialData.steps[0];
    const { nextState: after, move } = applyMove(before, step.from, step.to);

    const res = detectBountyTrigger({
      skill: skills['op_central_cannon'],
      beforeState: before,
      afterState: after,
      lastMove: move,
      recentMoves: [move],
    });
    expect(res.triggered).toBe(true);
  });

  it('detects trap_poison_pawn on center cannon check + rook fork', () => {
    const def = SKILL_DEFINITION_MAP['trap_poison_pawn'];
    let state = parseFen(def.tutorialData.initialFen);
    const historyMoves = [];
    // Play steps 0, 1, 2 (兵七进一, 马5进3, 炮五进五)
    for (let i = 0; i < 3; i++) {
      const s = def.tutorialData.steps[i];
      const before = state;
      const { nextState, move } = applyMove(state, s.from, s.to);
      historyMoves.push(move);
      if (i === 2) {
        const res = detectBountyTrigger({
          skill: skills['trap_poison_pawn'],
          beforeState: before,
          afterState: nextState,
          lastMove: move,
          recentMoves: historyMoves,
        });
        expect(res.triggered).toBe(true);
      }
      state = nextState;
    }
  });

  it('detects tac_slot_horse on Wocao horse check', () => {
    const def = SKILL_DEFINITION_MAP['tac_slot_horse'];
    const before = parseFen(def.tutorialData.initialFen);
    const step = def.tutorialData.steps[0];
    const { nextState: after, move } = applyMove(before, step.from, step.to);

    const res = detectBountyTrigger({
      skill: skills['tac_slot_horse'],
      beforeState: before,
      afterState: after,
      lastMove: move,
      recentMoves: [move],
    });
    expect(res.triggered).toBe(true);
  });

  it('detects tac_double_cannon on double cannon checkmate', () => {
    const def = SKILL_DEFINITION_MAP['tac_double_cannon'];
    const before = parseFen(def.tutorialData.initialFen);
    const step = def.tutorialData.steps[0];
    const { nextState: after, move } = applyMove(before, step.from, step.to);

    const res = detectBountyTrigger({
      skill: skills['tac_double_cannon'],
      beforeState: before,
      afterState: after,
      lastMove: move,
      recentMoves: [move],
    });
    expect(res.triggered).toBe(true);
  });

  it('detects ult_horse_cannon strictly on Horse-Behind-Cannon checkmate', () => {
    const def = SKILL_DEFINITION_MAP['ult_horse_cannon'];
    const variant2 = def.quizVariants[1];
    const before = parseFen(variant2.initialFen);
    const step = variant2.steps[0];
    const { nextState: after, move } = applyMove(before, step.from, step.to);

    const res = detectBountyTrigger({
      skill: skills['ult_horse_cannon'],
      beforeState: before,
      afterState: after,
      lastMove: move,
      recentMoves: [move],
    });
    expect(res.triggered).toBe(true);
  });
});
