import { beforeEach, describe, expect, it } from 'vitest';
import { analyzeBoard } from '../engine/analyzer';
import {
  applyMove,
  getGameStatus,
  parseFen,
  posKey,
  toChineseNotation,
} from '../engine/xiangqi';
import {
  getSkillDisplayName,
  getSkillUnlockStatus,
  isSkillUnlocked,
  useSkillStore,
} from '../store/useSkillStore';
import { SKILL_DEFINITION_MAP, SKILL_TREE_DEFINITIONS } from './skillTreeData';

describe('Phase 5 Skill Tree Data & Persisted Store Verification', () => {
  beforeEach(() => {
    useSkillStore.getState().resetAllSkills();
  });

  it('contains all 6 required interconnected nodes with valid prerequisite references', () => {
    const ids = SKILL_TREE_DEFINITIONS.map((s) => s.id);
    expect(ids).toEqual([
      'core_root',
      'op_central_cannon',
      'trap_poison_pawn',
      'tac_slot_horse',
      'tac_double_cannon',
      'ult_horse_cannon',
    ]);

    for (const def of SKILL_TREE_DEFINITIONS) {
      for (const preId of def.prerequisites) {
        expect(SKILL_DEFINITION_MAP[preId], `Missing prereq ${preId}`).toBeDefined();
      }
    }

    // 验证飞刀与双前置奥义配置
    expect(SKILL_DEFINITION_MAP['trap_poison_pawn'].badgeType).toBe('feidao');
    expect(SKILL_DEFINITION_MAP['trap_poison_pawn'].quizVariants).toHaveLength(2);
    expect(
      SKILL_DEFINITION_MAP['trap_poison_pawn'].quizVariants.some((q) => q.isMirrored)
    ).toBe(true);
    expect(SKILL_DEFINITION_MAP['ult_horse_cannon'].prerequisites).toEqual([
      'tac_slot_horse',
      'tac_double_cannon',
    ]);
    expect(SKILL_DEFINITION_MAP['ult_horse_cannon'].badgeType).toBe('ultimate');
  });

  it('validates every single tutorial FEN, legal move sequence, and Chinese notation across all 6 nodes', () => {
    for (const def of SKILL_TREE_DEFINITIONS) {
      let state = parseFen(def.tutorialData.initialFen);
      expect(def.tutorialData.steps.length).toBeGreaterThan(0);

      for (const step of def.tutorialData.steps) {
        expect(
          state.turn,
          `${def.id} tutorial step ${step.notation} turn`
        ).toBe(step.side);
        const { nextState, move } = applyMove(state, step.from, step.to);
        expect(
          toChineseNotation(state.grid, move),
          `${def.id} tutorial notation mismatch`
        ).toBe(step.notation);
        state = nextState;
      }

      // 杀法节点教学终点应严格达成绝杀
      if (def.category === 'tactics') {
        const endStatus = getGameStatus(state);
        expect(
          endStatus.status,
          `${def.id} tutorial should end in checkmate`
        ).toBe('checkmate');
        expect(endStatus.winner).toBe('red');
      }
    }
  });

  it('validates core_root tutorial actually turns a hanging red piece into a protected safe piece', () => {
    const core = SKILL_DEFINITION_MAP['core_root'];
    const beforeState = parseFen(core.tutorialData.initialFen);
    const beforeAnalysis = analyzeBoard(beforeState);
    const horseKey = posKey({ row: 5, col: 4 });
    expect(beforeAnalysis.pieceSafetyMap[horseKey].safetyLevel).toBe('danger');
    expect(beforeAnalysis.pieceSafetyMap[horseKey].protectorsCount).toBe(0);

    const step = core.tutorialData.steps[0];
    const { nextState } = applyMove(beforeState, step.from, step.to);
    const afterAnalysis = analyzeBoard(nextState);
    expect(afterAnalysis.pieceSafetyMap[horseKey].protectorsCount).toBe(1);
    expect(afterAnalysis.pieceSafetyMap[horseKey].safetyLevel).toBe('safe');
  });

  it('validates every single quiz variant (including mirrored traps & checkmates) across all 6 nodes', () => {
    for (const def of SKILL_TREE_DEFINITIONS) {
      expect(def.quizVariants.length).toBeGreaterThanOrEqual(2);

      for (const variant of def.quizVariants) {
        let state = parseFen(variant.initialFen);
        for (const step of variant.steps) {
          expect(
            state.turn,
            `${variant.id} step ${step.notation} turn`
          ).toBe(step.side);
          const { nextState, move } = applyMove(state, step.from, step.to);
          expect(
            toChineseNotation(state.grid, move),
            `${variant.id} notation mismatch`
          ).toBe(step.notation);
          state = nextState;
        }

        if (def.category === 'tactics') {
          const endStatus = getGameStatus(state);
          expect(
            endStatus.status,
            `${variant.id} should end in strict checkmate`
          ).toBe('checkmate');
          expect(endStatus.winner).toBe('red');
        }
      }
    }
  });

  it('enforces prerequisite unlocking, dual-prereq fusion ultimate, bounty gating, and custom naming', () => {
    const store = useSkillStore.getState();

    // 初始仅 core_root 可学习，其余均锁定
    expect(isSkillUnlocked(store.skills, 'core_root')).toBe(true);
    expect(getSkillUnlockStatus(store.skills, 'core_root')).toBe('available');
    expect(isSkillUnlocked(store.skills, 'op_central_cannon')).toBe(false);
    expect(isSkillUnlocked(store.skills, 'ult_horse_cannon')).toBe(false);

    // 0 阶不可设为实战悬赏
    expect(store.setActiveBounty('core_root')).toBe(false);

    // 完成 core_root 教学 -> 1 阶铜色，并解锁中炮、卧槽马、重炮
    expect(store.completeTutorial('core_root')).toBe(true);
    let s = useSkillStore.getState();
    expect(getSkillUnlockStatus(s.skills, 'core_root')).toBe('copper');
    expect(isSkillUnlocked(s.skills, 'op_central_cannon')).toBe(true);
    expect(isSkillUnlocked(s.skills, 'tac_slot_horse')).toBe(true);
    expect(isSkillUnlocked(s.skills, 'tac_double_cannon')).toBe(true);
    expect(isSkillUnlocked(s.skills, 'trap_poison_pawn')).toBe(false);
    expect(isSkillUnlocked(s.skills, 'ult_horse_cannon')).toBe(false);

    // 仅点亮卧槽马，马后炮仍锁定（双前置）
    expect(s.completeTutorial('tac_slot_horse')).toBe(true);
    s = useSkillStore.getState();
    expect(isSkillUnlocked(s.skills, 'ult_horse_cannon')).toBe(false);

    // 再点亮重炮绝杀，双前置满足 -> 马后炮解锁！
    expect(s.completeTutorial('tac_double_cannon')).toBe(true);
    s = useSkillStore.getState();
    expect(isSkillUnlocked(s.skills, 'ult_horse_cannon')).toBe(true);

    // 完成马后炮教学(1阶) -> 盲测(2阶银) -> 挂载悬赏 -> 实战触发(3阶金) -> 自定义赐名
    expect(s.completeTutorial('ult_horse_cannon')).toBe(true);
    expect(useSkillStore.getState().completeQuiz('ult_horse_cannon')).toBe(true);
    expect(
      getSkillUnlockStatus(useSkillStore.getState().skills, 'ult_horse_cannon')
    ).toBe('silver');

    expect(useSkillStore.getState().setActiveBounty('ult_horse_cannon')).toBe(true);
    expect(useSkillStore.getState().activeBountySkillId).toBe('ult_horse_cannon');

    expect(
      useSkillStore.getState().completeBountyInMatch('ult_horse_cannon')
    ).toBe(true);
    s = useSkillStore.getState();
    expect(getSkillUnlockStatus(s.skills, 'ult_horse_cannon')).toBe('gold');
    expect(s.activeBountySkillId).toBeNull();

    // 金色大成后可赐名
    expect(s.setCustomSkillName('ult_horse_cannon', '九霄惊雷马后炮')).toBe(true);
    expect(
      getSkillDisplayName(useSkillStore.getState().skills['ult_horse_cannon'])
    ).toBe('九霄惊雷马后炮');
  });
});
