/**
 * 《棋理透视》内置教学与背谱关卡数据 (MVP 3大经典局势)
 *
 * 1. 默认标准开局（自由探索控制力场与开局保护网）
 * 2. 经典定式：中炮过河车对屏风马（前 10 回合 = 20 半回合，带逐步棋理点评）
 * 3. 经典杀法残局：卧槽马 + 挂角马绝杀训练（含红色危险落点陷阱测试）
 */

import { INITIAL_FEN, Position, Side } from '../engine/xiangqi';

export interface LessonStep {
  from: Position;
  to: Position;
  side: Side;
  /** 中文标准记谱 */
  notation: string;
  /** 本步棋理点评 */
  commentary: string;
  /** 战术目镜观察重点提示 */
  gogglesTip?: string;
}

export type LessonMode = 'free' | 'guided-opening' | 'endgame-puzzle';

export interface LessonScenario {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  mode: LessonMode;
  initialFen: string;
  /** 在演练模式下，玩家执哪一方（自由模式可双方走棋） */
  playerSide: Side | 'both';
  /** 开局/初始局面的总览解说 */
  introCommentary: string;
  /** 按谱演练步骤序列（自由模式为空） */
  steps: LessonStep[];
  /** 推荐默认开启的战术目镜图层 */
  recommendedLayers: {
    safetyHalo: boolean;
    moveQuality: boolean;
    tacticalLines: boolean;
    controlHeatmap: boolean;
  };
}

export const LESSONS: LessonScenario[] = [
  {
    id: 'standard-opening',
    title: '标准开局 · 全局透视',
    subtitle: '自由对弈模式，观察初始保护关系、暗藏炮架与控制力场',
    badge: '自由推演',
    mode: 'free',
    initialFen: INITIAL_FEN,
    playerSide: 'both',
    introCommentary:
      '标准开局下，双马各自受底车 1 重保护，同时隔着己方炮架正处于对方炮口的远程瞄准之下；中路与九宫形成对称的保护结构。点击任意棋子即可透视安全落点与危险送子点。',
    steps: [],
    recommendedLayers: {
      safetyHalo: true,
      moveQuality: false,
      tacticalLines: false,
      controlHeatmap: true,
    },
  },
  {
    id: 'zhongpao-pingfengma',
    title: '中炮过河车对屏风马',
    subtitle: '经典布局前 10 回合（20 步）按谱演练与逐步棋理点评',
    badge: '经典定式',
    mode: 'guided-opening',
    initialFen: INITIAL_FEN,
    playerSide: 'red',
    introCommentary:
      '“中炮对屏风马”是中国象棋最具代表性的布局体系。你将执红方按谱演练前 10 回合（黑方由系统自动应招），也可随时切换自由模式拆解变着，通过战术目镜直观观察双方中路火力与子力攻防重数如何演变。',
    steps: [
      {
        from: { row: 7, col: 7 },
        to: { row: 7, col: 4 },
        side: 'red',
        notation: '炮二平五',
        commentary:
          '架起当头炮！中炮借中兵为炮架直指黑方中卒与老将，瞬间大幅抬升红方中轴线的控制力场。',
        gogglesTip: '注意中路出现贯穿中兵的红色炮架瞄准射线，黑方中卒变为无根红警报！',
      },
      {
        from: { row: 0, col: 7 },
        to: { row: 2, col: 6 },
        side: 'black',
        notation: '马8进7',
        commentary:
          '黑方跳正马护住中卒，这是应对当头炮最稳健的第一手。',
        gogglesTip: '黑方中卒获得 🛡️1 保护，红警报立即解除转为绿色安全光环！',
      },
      {
        from: { row: 9, col: 7 },
        to: { row: 7, col: 6 },
        side: 'red',
        notation: '马二进三',
        commentary:
          '红方跃起右正马，既巩固中兵根基，又为一路大车让出纵线通道。',
        gogglesTip: '红方中兵获得 🛡️1 保护，右翼河口控制力增强。',
      },
      {
        from: { row: 0, col: 8 },
        to: { row: 0, col: 7 },
        side: 'black',
        notation: '车9平8',
        commentary:
          '黑方出动直车抢占 8 路要道，随时准备过河或配合平炮兑车。',
        gogglesTip: '黑方 8 路纵线热力明显转蓝。',
      },
      {
        from: { row: 9, col: 8 },
        to: { row: 9, col: 7 },
        side: 'red',
        notation: '车一平二',
        commentary:
          '红方同步出直车，与黑方 8 路车形成纵线遥相对峙，抢占先手出击权。',
        gogglesTip: '二路/八路纵线红蓝交织，成为首个激烈争夺的咽喉通道。',
      },
      {
        from: { row: 0, col: 1 },
        to: { row: 2, col: 2 },
        side: 'black',
        notation: '马2进3',
        commentary:
          '黑方双正马齐出，经典“屏风马”阵型正式落成！两匹马互为犄角，稳守中路。',
        gogglesTip: '观察黑方中卒：保护重数升至 🛡️2，中炮威胁被彻底化解！',
      },
      {
        from: { row: 6, col: 2 },
        to: { row: 5, col: 2 },
        side: 'red',
        notation: '兵七进一',
        commentary:
          '挺起七路兵，限制黑方 3 路马跃进，同时为红方左马打通七路通道。',
        gogglesTip: '七路兵推进至河口，为下一阶段过河车与活马铺路。',
      },
      {
        from: { row: 3, col: 6 },
        to: { row: 4, col: 6 },
        side: 'black',
        notation: '卒7进1',
        commentary:
          '黑方针锋相对挺起 7 路卒，活通右马马路，防止被红方七路兵压制。',
        gogglesTip: '红兵与黑卒在七路河界隔河相望，河口争夺升温。',
      },
      {
        from: { row: 9, col: 7 },
        to: { row: 3, col: 7 },
        side: 'red',
        notation: '车二进六',
        commentary:
          '过河车强袭！红车直插黑方卒林线，既威胁平三路压马，又大范围压缩黑方活动空间。',
        gogglesTip: '观察热力图：红方大车将大片红色控制区直接推进至黑方腹地！',
      },
      {
        from: { row: 2, col: 7 },
        to: { row: 2, col: 8 },
        side: 'black',
        notation: '炮8平9',
        commentary:
          '平炮亮车兑车！屏风马经典反击手段：让开 8 路纵线，以 8 路车直接对攻红方过河车。',
        gogglesTip: '红车与黑车之间出现双向红色攻击线，红车必须做出决断！',
      },
      {
        from: { row: 3, col: 7 },
        to: { row: 0, col: 7 },
        side: 'red',
        notation: '车二进三',
        commentary:
          '红方果断兑车，换掉黑方已出动的主力直车，保持中路与出子速度优势。',
        gogglesTip: '红车深入底线吃车，形成等价大子交换。',
      },
      {
        from: { row: 2, col: 6 },
        to: { row: 0, col: 7 },
        side: 'black',
        notation: '马7退8',
        commentary:
          '黑方回马吃车完成兑子，虽然 7 路马退回底线，但化解了红方过河车的全部压力。',
        gogglesTip: '黑方中卒保护重数由 🛡️2 降为 🛡️1，中路防御略有松动。',
      },
      {
        from: { row: 9, col: 1 },
        to: { row: 7, col: 2 },
        side: 'red',
        notation: '马八进七',
        commentary:
          '红方迅速跳出左正马，双马互保中兵，同时准备出动九路大车形成合围。',
        gogglesTip: '红方中兵叠加至 🛡️2 保护，中路攻防一体。',
      },
      {
        from: { row: 0, col: 2 },
        to: { row: 2, col: 4 },
        side: 'black',
        notation: '象3进5',
        commentary:
          '黑方飞象补厚中路，增强对红方中炮与急进中兵的抗打击能力。',
        gogglesTip: '黑方中卒重新获得象的护卫，恢复至 🛡️2 防线。',
      },
      {
        from: { row: 7, col: 1 },
        to: { row: 7, col: 0 },
        side: 'red',
        notation: '炮八平九',
        commentary:
          '平边炮让出八路直道，准备出动最后一大子（九路车）抢占关键肋道。',
        gogglesTip: '红方九路车即将投入战场，出子效率领先。',
      },
      {
        from: { row: 0, col: 0 },
        to: { row: 0, col: 1 },
        side: 'black',
        notation: '车1平2',
        commentary:
          '黑方同样加快左车出动，为 2 路炮提供坚实保护并抢夺边肋主动权。',
        gogglesTip: '黑方 2 路炮获得车 🛡️1 保护，形成车炮联动。',
      },
      {
        from: { row: 9, col: 0 },
        to: { row: 9, col: 1 },
        side: 'red',
        notation: '车九平八',
        commentary:
          '红方主力大车就位！沿着八路纵线直接施压黑方 2 路炮与底车。',
        gogglesTip: '注意红车与黑炮之间形成直接远程攻击线，八路纵线火花四溅。',
      },
      {
        from: { row: 0, col: 3 },
        to: { row: 1, col: 4 },
        side: 'black',
        notation: '士4进5',
        commentary:
          '黑方补士稳固九宫，连接双象双士，使老将固若金汤。',
        gogglesTip: '黑方九宫保护网加密，防御结构完整。',
      },
      {
        from: { row: 6, col: 4 },
        to: { row: 5, col: 4 },
        side: 'red',
        notation: '兵五进一',
        commentary:
          '急进中兵吹响中局总攻号角！红方依托双马和中炮掩护，向黑方腹心正面施压。',
        gogglesTip: '中路咽喉位置红蓝激烈交织，中炮攻势蓄势待发。',
      },
      {
        from: { row: 2, col: 8 },
        to: { row: 1, col: 8 },
        side: 'black',
        notation: '炮9退1',
        commentary:
          '黑方退边炮蓄势，既避免被红方牵制，又准备平七路反打与重新跃出底马。前 10 回合经典定式演练圆满完成！',
        gogglesTip: '双方布阵完毕，现在可以点击“自由推演”继续按自己的思路拆解中局！',
      },
    ],
    recommendedLayers: {
      safetyHalo: true,
      moveQuality: false,
      tacticalLines: false,
      controlHeatmap: false,
    },
  },
  {
    id: 'wocao-guajiao-endgame',
    title: '卧槽马 + 挂角马绝杀训练',
    subtitle: '红方先行两步绝杀，避开黑车暗伏的红色危险落点',
    badge: '杀法残局',
    mode: 'endgame-puzzle',
    initialFen: '4ka3/2P6/5ap1N/9/4N4/4R4/7r1/9/9/3K5 w - - 0 1',
    playerSide: 'red',
    introCommentary:
      '经典双马连环杀局！黑方 8 路车潜伏在河界虎视眈眈，红方双马的多个看似诱人的跳点其实是“红色叉号”送子陷阱。请开启【落点质量透视】，先用卧槽马将黑将逼下九宫，再用挂角马闪车完成绝杀！',
    steps: [
      {
        from: { row: 2, col: 8 },
        to: { row: 1, col: 6 },
        side: 'red',
        notation: '马一进三',
        commentary:
          '妙手卧槽马！避开受黑车控制的 (0,7)、(4,7) 两个红色送子陷阱，一举跳入卧槽位将军，同时锁死黑将退回中路的通道。',
        gogglesTip: '观察黑将：左侧受红帅飞将封锁、右侧被己方黑士堵死，被迫下移！',
      },
      {
        from: { row: 0, col: 4 },
        to: { row: 1, col: 4 },
        side: 'black',
        notation: '将5进1',
        commentary:
          '黑将别无选择，被迫进宫一步躲避卧槽马照将，恰好落入红方中路闪击陷阱！',
        gogglesTip: '黑将已进入红方中路大车与中马的闪击射程，绝杀时机已到！',
      },
      {
        from: { row: 4, col: 4 },
        to: { row: 2, col: 3 },
        side: 'red',
        notation: '马五进七',
        commentary:
          '挂角马闪车绝杀！红马跃居挂角位瞬间锁死黑将向右 (1,5) 的唯一退路，同时闪出五路大车照将；左侧有红方过河兵封锁，上下有卧槽马与大车夹击，黑将无路可逃！',
        gogglesTip: '卧槽马封上下、挂角马锁右翼、过河兵卡左路、中车直捣黄龙——完美杀局！',
      },
    ],
    recommendedLayers: {
      safetyHalo: true,
      moveQuality: false,
      tacticalLines: false,
      controlHeatmap: false,
    },
  },
];

export function getLessonById(id: string): LessonScenario {
  return LESSONS.find((l) => l.id === id) ?? LESSONS[0];
}
