/**
 * 《棋理透视》Phase 5 — 武学技能树状态管理与持久化 (Zustand + localStorage)
 */

import { create } from 'zustand';
import { StateStorage, createJSONStorage, persist } from 'zustand/middleware';
import { SKILL_TREE_DEFINITIONS } from '../data/skillTreeData';
import { SkillNode, SkillTier, SkillUnlockStatus } from '../types/skill';

export const SKILL_STORAGE_KEY = 'qili-toushi-skill-tree-v1';

const memoryFallbackMap = new Map<string, string>();
const safeStorage: StateStorage = {
  getItem: (name) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(name);
    }
    return memoryFallbackMap.get(name) ?? null;
  },
  setItem: (name, value) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(name, value);
    } else {
      memoryFallbackMap.set(name, value);
    }
  },
  removeItem: (name) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(name);
    } else {
      memoryFallbackMap.delete(name);
    }
  },
};

interface PersistedSkillProgress {
  tier: SkillTier;
  customName: string | null;
  unlockedAt?: number;
  masteredAt?: number;
}

export interface SkillStoreState {
  /** 全部技能节点字典（key 为 skill.id） */
  skills: Record<string, SkillNode>;
  /** 当前挂载的“实战悬赏”技能 ID（同一时间仅挂载 1 个，需 tier >= 1） */
  activeBountySkillId: string | null;

  // Actions
  /** 推进技能至指定阶位（仅允许向上晋升，防止降级覆盖） */
  upgradeSkillTier: (skillId: string, targetTier: SkillTier) => boolean;
  /** 完成基础教学演示 -> 晋升至 1 阶铜色 */
  completeTutorial: (skillId: string) => boolean;
  /** 完成全部变式残局盲测 -> 晋升至 2 阶银色 */
  completeQuiz: (skillId: string) => boolean;
  /** 实战悬赏命中触发 -> 晋升至 3 阶金色大成（同时清空当前悬赏槽） */
  completeBountyInMatch: (skillId: string) => boolean;
  /** 设为 / 取消实战悬赏目标（要求技能已达到 1 阶及以上） */
  setActiveBounty: (skillId: string | null) => boolean;
  /** 为已达 3 阶金色大成的招式赐予独门称号 */
  setCustomSkillName: (skillId: string, customName: string) => boolean;
  /** 重置全部武学进度（用于测试或重修） */
  resetAllSkills: () => void;
}

/** 从静态定义构建初始技能字典 */
export function buildInitialSkills(
  savedProgress?: Record<string, PersistedSkillProgress>
): Record<string, SkillNode> {
  const map: Record<string, SkillNode> = {};
  for (const def of SKILL_TREE_DEFINITIONS) {
    const saved = savedProgress?.[def.id];
    map[def.id] = {
      ...def,
      tier: saved?.tier ?? 0,
      customName: saved?.customName ?? null,
      unlockedAt: saved?.unlockedAt,
      masteredAt: saved?.masteredAt,
    };
  }
  return map;
}

/** 判断某技能节点是否已解锁（无前置或全部前置节点均达到 tier >= 1） */
export function isSkillUnlocked(
  skills: Record<string, SkillNode>,
  skillId: string
): boolean {
  const node = skills[skillId];
  if (!node) return false;
  if (node.prerequisites.length === 0) return true;
  return node.prerequisites.every((preId) => (skills[preId]?.tier ?? 0) >= 1);
}

/** 计算技能节点的 UI 展示状态（locked / available / copper / silver / gold） */
export function getSkillUnlockStatus(
  skills: Record<string, SkillNode>,
  skillId: string
): SkillUnlockStatus {
  const node = skills[skillId];
  if (!node) return 'locked';
  if (!isSkillUnlocked(skills, skillId)) return 'locked';
  if (node.tier >= 3) return 'gold';
  if (node.tier === 2) return 'silver';
  if (node.tier === 1) return 'copper';
  return 'available';
}

/** 获取技能展示名称（若有金色赐名则优先展示） */
export function getSkillDisplayName(skill: SkillNode): string {
  return skill.customName?.trim() ? skill.customName.trim() : skill.name;
}

export const useSkillStore = create<SkillStoreState>()(
  persist(
    (set, get) => ({
      skills: buildInitialSkills(),
      activeBountySkillId: null,

      upgradeSkillTier: (skillId: string, targetTier: SkillTier): boolean => {
        const { skills } = get();
        const node = skills[skillId];
        if (!node) return false;
        if (!isSkillUnlocked(skills, skillId)) return false;
        if (targetTier <= node.tier) return false;

        const now = Date.now();
        set({
          skills: {
            ...skills,
            [skillId]: {
              ...node,
              tier: targetTier,
              unlockedAt: node.unlockedAt ?? now,
              masteredAt: targetTier === 3 ? now : node.masteredAt,
            },
          },
        });
        return true;
      },

      completeTutorial: (skillId: string): boolean => {
        return get().upgradeSkillTier(skillId, 1);
      },

      completeQuiz: (skillId: string): boolean => {
        const { skills } = get();
        const node = skills[skillId];
        if (!node || !isSkillUnlocked(skills, skillId)) return false;
        return get().upgradeSkillTier(skillId, 2);
      },

      completeBountyInMatch: (skillId: string): boolean => {
        const { skills, activeBountySkillId } = get();
        const node = skills[skillId];
        if (!node || !isSkillUnlocked(skills, skillId) || node.tier < 1) {
          return false;
        }
        const now = Date.now();
        set({
          skills: {
            ...skills,
            [skillId]: {
              ...node,
              tier: 3,
              unlockedAt: node.unlockedAt ?? now,
              masteredAt: now,
            },
          },
          activeBountySkillId:
            activeBountySkillId === skillId ? null : activeBountySkillId,
        });
        return true;
      },

      setActiveBounty: (skillId: string | null): boolean => {
        if (skillId === null) {
          set({ activeBountySkillId: null });
          return true;
        }
        const { skills } = get();
        const node = skills[skillId];
        // 仅当技能已达到 1 阶（铜色）及以上时才可设为实战悬赏
        if (!node || node.tier < 1) return false;
        set({ activeBountySkillId: skillId });
        return true;
      },

      setCustomSkillName: (skillId: string, customName: string): boolean => {
        const { skills } = get();
        const node = skills[skillId];
        if (!node || node.tier < 3) return false;
        const cleaned = customName.trim().slice(0, 16);
        set({
          skills: {
            ...skills,
            [skillId]: {
              ...node,
              customName: cleaned || null,
            },
          },
        });
        return true;
      },

      resetAllSkills: () => {
        set({
          skills: buildInitialSkills(),
          activeBountySkillId: null,
        });
      },
    }),
    {
      name: SKILL_STORAGE_KEY,
      storage: createJSONStorage(() => safeStorage),
      // 仅持久化动态进度，静态关卡/FEN 永远读取最新定义，避免版本迭代脏数据
      partialize: (state) => {
        const progress: Record<string, PersistedSkillProgress> = {};
        for (const [id, node] of Object.entries(state.skills)) {
          progress[id] = {
            tier: node.tier,
            customName: node.customName,
            unlockedAt: node.unlockedAt,
            masteredAt: node.masteredAt,
          };
        }
        return {
          progress,
          activeBountySkillId: state.activeBountySkillId,
        };
      },
      merge: (persistedState, currentState) => {
        const parsed = persistedState as
          | {
              progress?: Record<string, PersistedSkillProgress>;
              activeBountySkillId?: string | null;
            }
          | undefined;
        const mergedSkills = buildInitialSkills(parsed?.progress);
        const bountyId = parsed?.activeBountySkillId ?? null;
        const validBounty =
          bountyId && (mergedSkills[bountyId]?.tier ?? 0) >= 1 ? bountyId : null;
        return {
          ...currentState,
          skills: mergedSkills,
          activeBountySkillId: validBounty,
        };
      },
    }
  )
);
