/**
 * 《棋理透视》Phase 5 — 武学技能树数据模型定义
 * 打通「交互式学招 (1阶铜) -> 变式盲测 (2阶银) -> 实战悬赏点亮 (3阶金)」闭环
 */

import { Position, Side } from '../engine/xiangqi';

/** 技能星系分类 */
export type SkillCategory =
  | 'core'    // 中心原点：心眼通识
  | 'opening' // 左侧星系：阵法与开局飞刀
  | 'tactics'; // 右侧星系：杀法绝学

/**
 * 技能四阶熟练度
 * - 0: 未修习（若前置已达 1 阶则可学习；否则未解锁）
 * - 1: 初窥门径（铜色 Copper，完成基础教学演示后获得）
 * - 2: 登堂入室（银色 Silver，完成全部变式残局盲测后获得）
 * - 3: 炉火纯青（金色 Gold，在实战对局中挂载悬赏并亲手触发获胜后获得）
 */
export type SkillTier = 0 | 1 | 2 | 3;

/** 技能特殊角标类型 */
export type SkillBadgeType = 'default' | 'feidao' | 'ultimate';

/** 单步教学 / 变式着法步骤 */
export interface SkillMoveStep {
  from: Position;
  to: Position;
  side: Side;
  /** 标准中文纵线记谱 */
  notation: string;
  /** 教学气泡解说文案（解释攻防重数或热力图变化） */
  explanation: string;
  /** 战术目镜高亮提示重点 */
  gogglesFocus?: string;
}

/** 教学演示关卡数据（通关升至 1 阶铜色） */
export interface SkillTutorialData {
  initialFen: string;
  playerSide: Side;
  objective: string;
  steps: SkillMoveStep[];
  /** 教学模式强制开启的战术目镜图层 */
  forcedLayers: {
    safetyHalo: boolean;
    moveQuality: boolean;
    tacticalLines: boolean;
    controlHeatmap: boolean;
  };
}

/** 变式残局盲测题（全部通关升至 2 阶银色，盲测自动关闭落点安全提示） */
export interface SkillQuizVariant {
  id: string;
  title: string;
  description: string;
  /** 是否为左右镜像翻转变式 */
  isMirrored?: boolean;
  initialFen: string;
  playerSide: Side;
  steps: SkillMoveStep[];
}

/** 实战悬赏触发条件类型（供后续 skillDetector.ts 检测并升至 3 阶金色） */
export type SkillTriggerType =
  | 'add_root_save_hanging'   // 给无根受攻子加根化险为夷
  | 'central_cannon_control'  // 走出当头中炮并形成中路炮架瞄准
  | 'poison_pawn_trap'        // 弃兵诱吃后炮打中象将军或抽吃大子
  | 'slot_horse_check'        // 卧槽马将军或卧槽马绝杀
  | 'double_cannon_mate'      // 重炮将军或重炮绝杀
  | 'horse_behind_cannon_mate'; // 马后炮绝杀

export interface SkillTriggerCondition {
  type: SkillTriggerType;
  /** 展示在实战右上角悬赏目标卡中的简明条件说明 */
  bountyTitle: string;
  bountyDescription: string;
  /** 是否要求该步同时达成将死（或仅在实战中成功触发特征即可） */
  requiresCheckmate?: boolean;
}

/** 技能树节点静态定义 */
export interface SkillNodeDefinition {
  id: string;
  /** 武学正名（如：心眼・识根护子） */
  name: string;
  category: SkillCategory;
  badgeType: SkillBadgeType;
  /** 前置技能 ID 列表（全部需达到 tier >= 1 才解锁本节点） */
  prerequisites: string[];
  /** 星盘画布逻辑坐标（推荐范围 x: 0~1000, y: 0~680） */
  position: { x: number; y: number };
  /** 一句话心法口诀 */
  tagline: string;
  /** 详细棋理背景说明 */
  description: string;
  tutorialData: SkillTutorialData;
  quizVariants: SkillQuizVariant[];
  triggerCondition: SkillTriggerCondition;
}

/** 玩家运行时技能节点完整状态（含持久化字段） */
export interface SkillNode extends SkillNodeDefinition {
  /** 玩家晋升 3 阶金色大成后的自定义“独门招式赐名” */
  customName: string | null;
  /** 当前熟练度阶段 0~3 */
  tier: SkillTier;
  /** 达成各阶段的时间戳（可选，用于成就展示） */
  unlockedAt?: number;
  masteredAt?: number;
}

/** 技能节点运行时展示状态 */
export type SkillUnlockStatus = 'locked' | 'available' | 'copper' | 'silver' | 'gold';
