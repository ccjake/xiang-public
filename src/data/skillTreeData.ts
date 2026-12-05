/**
 * 《棋理透视》Phase 5 — 内置 MVP 6 大连通武学技能节点数据
 *
 * 拓扑结构：
 *                [trap_poison_pawn 飞刀·毒卒诱马]
 *                             ▲
 *                [op_central_cannon 阵法·当头中炮]
 *                             ▲
 *   (左侧开局星系) ◄── [core_root 心眼·识根护子] ──► (右侧杀法星系)
 *                        ├──► [tac_slot_horse 杀法·卧槽马] ──┐
 *                        └──► [tac_double_cannon 杀法·重炮绝杀] ┴──► [ult_horse_cannon 秘奥义·马后炮]
 */

import { INITIAL_FEN } from '../engine/xiangqi';
import { SkillNodeDefinition } from '../types/skill';

export const SKILL_TREE_DEFINITIONS: SkillNodeDefinition[] = [
  /* ==================== 1. 中心原点：心眼通识 ==================== */
  {
    id: 'core_root',
    name: '心眼・识根护子',
    category: 'core',
    badgeType: 'default',
    prerequisites: [],
    position: { x: 480, y: 330 },
    tagline: '无根之子如浮萍，一着加根化险为夷。',
    description:
      '象棋最基础的攻防心法是辨明每颗棋子的“根”（保护重数）。凡无根且落入敌方火力范围之子，皆会亮起红色闪烁警报；及时调子驰援加根，即可转危为安。',
    tutorialData: {
      // 黑车 (3,4) 正瞄准无根红马 (5,4)；红车 (7,2) 平五路 (7,4) 为红马加根！
      initialFen: '3k5/9/9/4r4/9/4N4/9/2R6/9/4K4 w - - 0 1',
      playerSide: 'red',
      objective: '观察中路红马的红色闪烁警报（🛡0 / ⚔1），移动红车为其加上保护之根。',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: false,
      },
      steps: [
        {
          from: { row: 7, col: 2 },
          to: { row: 7, col: 4 },
          side: 'red',
          notation: '车七平五',
          explanation:
            '红车平占中路，直接为中路红马叠加 🛡1 保护！红马由“无根红闪烁”瞬间转为“绿色呼吸安全光环”，黑车再也不敢轻举妄动。',
          gogglesFocus: '注意中路红马右上角出现 🛡1 绿标，并连接起红车至红马的绿色保护虚线。',
        },
      ],
    },
    quizVariants: [
      {
        id: 'core_root_q1',
        title: '变式一 · 跳马护中炮',
        description: '黑车沿中路瞄准无根红炮，请一步跳马为红炮加根解除警报。',
        initialFen: '3k5/9/4r4/9/9/9/4C4/9/9/4K2N1 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 9, col: 7 },
            to: { row: 7, col: 6 },
            side: 'red',
            notation: '马二进三',
            explanation: '跃正马精准护住中路红炮，化无根为有根！',
          },
        ],
      },
      {
        id: 'core_root_q2',
        title: '变式二 · 镜像左马驰援',
        description: '左右镜像局势：请调动左翼红马，迅速为中路挂起的红炮提供保护。',
        isMirrored: true,
        initialFen: '5k3/9/4r4/9/9/9/4C4/9/9/1N2K4 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 9, col: 1 },
            to: { row: 7, col: 2 },
            side: 'red',
            notation: '马八进七',
            explanation: '左马跃起护炮，稳固中路阵型！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'add_root_save_hanging',
      bountyTitle: '实战识根护子',
      bountyDescription: '在自由对弈中，走一步棋使己方原本处于“红色无根挂起”状态的棋子获得保护并脱离危险。',
    },
  },

  /* ==================== 2. 左侧星系：阵法・当头中炮 ==================== */
  {
    id: 'op_central_cannon',
    name: '阵法・当头中炮',
    category: 'opening',
    badgeType: 'default',
    prerequisites: ['core_root'],
    position: { x: 260, y: 250 },
    tagline: '当头一炮镇中宫，千军万马抢先手。',
    description:
      '中炮是中国象棋最具威慑力的开局主旋律。借中兵为天然炮架直指敌方中卒与老将，瞬间拉高中路热力控制力，迫使对手第一时间应防。',
    tutorialData: {
      initialFen: INITIAL_FEN,
      playerSide: 'red',
      objective: '架起当头中炮掌控中路热力场，并在黑方跳马护卒后出动正马巩固中兵炮架。',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: true,
      },
      steps: [
        {
          from: { row: 7, col: 7 },
          to: { row: 7, col: 4 },
          side: 'red',
          notation: '炮二平五',
          explanation:
            '架起当头炮！中路立即浮现贯穿中兵炮架的橙红瞄准射线，黑方中卒瞬间亮起无根红警报，中轴热力场强势转红。',
          gogglesFocus: '观察中路控制力热力图大幅偏红，以及黑中卒的 ⚔1 警报。',
        },
        {
          from: { row: 0, col: 7 },
          to: { row: 2, col: 6 },
          side: 'black',
          notation: '马8进7',
          explanation: '黑方被迫优先跃马保护中卒，解除中路燃眉之急。',
        },
        {
          from: { row: 9, col: 7 },
          to: { row: 7, col: 6 },
          side: 'red',
          notation: '马二进三',
          explanation:
            '红方跳正马为中兵（炮架）加上 🛡1 保护，同时让出一路直车通道，中炮阵型先手确立！',
          gogglesFocus: '中兵炮架获 🛡1 绿标护体，右翼出车线路彻底畅通。',
        },
      ],
    },
    quizVariants: [
      {
        id: 'op_central_cannon_q1',
        title: '变式一 · 左翼当头炮',
        description: '黑方先挺 3 路卒试探，请架起左路当头炮并跟进左正马巩固炮架。',
        isMirrored: true,
        initialFen:
          'rnbakabnr/9/1c5c1/p3p1p1p/2p6/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 7, col: 1 },
            to: { row: 7, col: 4 },
            side: 'red',
            notation: '炮八平五',
            explanation: '左炮平中同样先声夺人，直指黑方中路！',
          },
          {
            from: { row: 0, col: 1 },
            to: { row: 2, col: 2 },
            side: 'black',
            notation: '马2进3',
            explanation: '黑方跳马护中卒。',
          },
          {
            from: { row: 9, col: 1 },
            to: { row: 7, col: 2 },
            side: 'red',
            notation: '马八进七',
            explanation: '跃起左正马保护中兵炮架，完成左翼中炮出子！',
          },
        ],
      },
      {
        id: 'op_central_cannon_q2',
        title: '变式二 · 中路空门当头将',
        description: '黑方疏忽丢弃中卒，请抓住战机架中炮直接照将，再进中兵扩大优势。',
        initialFen:
          'rnbakabnr/9/1c5c1/p1p3p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 7, col: 7 },
            to: { row: 7, col: 4 },
            side: 'red',
            notation: '炮二平五',
            explanation: '趁黑方中路空虚直接借中兵架炮照将！',
          },
          {
            from: { row: 0, col: 3 },
            to: { row: 1, col: 4 },
            side: 'black',
            notation: '士4进5',
            explanation: '黑方被迫补士化解将杀。',
          },
          {
            from: { row: 6, col: 4 },
            to: { row: 5, col: 4 },
            side: 'red',
            notation: '兵五进一',
            explanation: '急进中兵步步紧逼，牢牢掌控中路制空权！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'central_cannon_control',
      bountyTitle: '实战架设当头中炮',
      bountyDescription: '在自由对弈中走出当头中炮（炮平五路），借炮架瞄准敌方中路目标并取得中路控制优势。',
    },
  },

  /* ==================== 3. 左侧星系：飞刀・毒卒诱马 ==================== */
  {
    id: 'trap_poison_pawn',
    name: '飞刀・毒卒诱马',
    category: 'opening',
    badgeType: 'feidao',
    prerequisites: ['op_central_cannon'],
    position: { x: 95, y: 155 },
    tagline: '弃兵设饵引敌贪，炮打中象抽大车。',
    description:
      '极具欺骗性的布局飞刀！红方故意挺起七路无根“毒兵”，引诱卡在中路的黑马离位贪吃；一旦黑马离开中轴，红方中炮瞬间打通炮路，炮打中象将军同时隔山抽吃黑方大车！',
    tutorialData: {
      // 黑马在 (4,4) 挡住中路红炮 (7,4) 瞄准黑中象 (2,4)；红兵 (6,2) 进 (5,2) 设下毒饵！
      initialFen: '4ka3/4a4/r1p1b4/9/4n4/4P4/2P6/4C4/9/4K4 w - - 0 1',
      playerSide: 'red',
      objective: '挺起七路毒兵引诱黑马贪吃，待中路打开后立即炮打中象将军，顺势抽吃黑方大车！',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: true,
      },
      steps: [
        {
          from: { row: 6, col: 2 },
          to: { row: 5, col: 2 },
          side: 'red',
          notation: '兵七进一',
          explanation:
            '妙手弃兵设饵！七路红兵看似无根白送，实则诱使封锁中轴的黑马离开 (4,4) 咽喉要位。',
          gogglesFocus: '注意中路红炮目前被黑马与中兵双子阻隔，只要黑马一动，炮路立即贯通！',
        },
        {
          from: { row: 4, col: 4 },
          to: { row: 5, col: 2 },
          side: 'black',
          notation: '马5进3',
          explanation: '黑马贪吃落入圈套！中轴线上仅剩红中兵一颗炮架，黑方中象瞬间暴露在炮口之下！',
        },
        {
          from: { row: 7, col: 4 },
          to: { row: 2, col: 4 },
          side: 'red',
          notation: '炮五进五',
          explanation:
            '飞刀出鞘！红炮借中兵为架轰掉黑中象，同时借黑士 (1,4) 照将黑将，横向又借 (2,2) 黑卒瞄准黑方边车——一箭双雕！',
          gogglesFocus: '观察红炮落位后同时射出两条橙红炮架射线：向上照将、向左锁车！',
        },
        {
          from: { row: 1, col: 4 },
          to: { row: 0, col: 3 },
          side: 'black',
          notation: '士5退4',
          explanation: '黑方被迫撤士拆架应将，九路大车已然暴露无遗。',
        },
        {
          from: { row: 2, col: 4 },
          to: { row: 2, col: 0 },
          side: 'red',
          notation: '炮五平九',
          explanation: '隔山轰掉黑方大车！弃一兵净赚一象一车，飞刀陷阱完美兑现！',
          gogglesFocus: '子力差瞬间拉大，红方胜势确立！',
        },
      ],
    },
    quizVariants: [
      {
        id: 'trap_poison_pawn_q1',
        title: '变式一 · 七路毒兵实战盲测',
        description: '关闭落点提示，独立完成“弃七兵诱马 -> 炮打中象将军 -> 抽车”完整飞刀连招。',
        initialFen: '4ka3/4a4/r1p1b4/9/4n4/4P4/2P6/4C4/9/4K4 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 6, col: 2 },
            to: { row: 5, col: 2 },
            side: 'red',
            notation: '兵七进一',
            explanation: '弃七路毒兵诱使黑马离位。',
          },
          {
            from: { row: 4, col: 4 },
            to: { row: 5, col: 2 },
            side: 'black',
            notation: '马5进3',
            explanation: '黑马贪吃中计。',
          },
          {
            from: { row: 7, col: 4 },
            to: { row: 2, col: 4 },
            side: 'red',
            notation: '炮五进五',
            explanation: '炮打中象带将抽车！',
          },
          {
            from: { row: 1, col: 4 },
            to: { row: 0, col: 3 },
            side: 'black',
            notation: '士5退4',
            explanation: '黑士被迫退避应将。',
          },
          {
            from: { row: 2, col: 4 },
            to: { row: 2, col: 0 },
            side: 'red',
            notation: '炮五平九',
            explanation: '抽吃黑车大获全胜！',
          },
        ],
      },
      {
        id: 'trap_poison_pawn_q2',
        title: '变式二 · 左右镜像（三路毒兵抽右车）',
        description: '棋盘左右完全镜像翻转！请在无落点提示下，通过三路弃兵完成右翼炮打中象抽车。',
        isMirrored: true,
        initialFen: '3ak4/4a4/4b1p1r/9/4n4/4P4/6P2/4C4/9/4K4 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 6, col: 6 },
            to: { row: 5, col: 6 },
            side: 'red',
            notation: '兵三进一',
            explanation: '镜像弃三路毒兵，诱使中路黑马向右跳出！',
          },
          {
            from: { row: 4, col: 4 },
            to: { row: 5, col: 6 },
            side: 'black',
            notation: '马5进7',
            explanation: '黑马贪吃三路兵，让开中轴。',
          },
          {
            from: { row: 7, col: 4 },
            to: { row: 2, col: 4 },
            side: 'red',
            notation: '炮五进五',
            explanation: '炮打中象照将，同时向右瞄准黑方 9 路车！',
          },
          {
            from: { row: 1, col: 4 },
            to: { row: 0, col: 5 },
            side: 'black',
            notation: '士5退6',
            explanation: '黑士被迫退位解将。',
          },
          {
            from: { row: 2, col: 4 },
            to: { row: 2, col: 8 },
            side: 'red',
            notation: '炮五平一',
            explanation: '精准抽吃黑方右翼大车，镜像盲测通关！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'poison_pawn_trap',
      bountyTitle: '实战施展毒卒诱马飞刀',
      bountyDescription: '在自由对弈中通过炮打中象/中卒将军并成功抽吃对方大子（车/马/炮），完成飞刀反击！',
    },
  },

  /* ==================== 4. 右侧星系：杀法・卧槽马 ==================== */
  {
    id: 'tac_slot_horse',
    name: '杀法・卧槽马',
    category: 'tactics',
    badgeType: 'default',
    prerequisites: ['core_root'],
    position: { x: 700, y: 205 },
    tagline: '马踏卧槽锁九宫，老将失位难回天。',
    description:
      '卧槽马位于敌方九宫肋道外侧二路底象前一点（红攻黑为 (1,2) 或 (1,6)）。一马卧槽不仅直接将军，更同时封锁黑将上下退路，配合大车即可雷霆绝杀。',
    tutorialData: {
      initialFen: '3aka3/9/9/5N3/9/9/9/9/R8/3K5 w - - 0 1',
      playerSide: 'red',
      objective: '先跃卧槽马将军逼黑将进宫失位，再以大车横扫二路完成绝杀。',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: true,
      },
      steps: [
        {
          from: { row: 3, col: 5 },
          to: { row: 1, col: 6 },
          side: 'red',
          notation: '马四进三',
          explanation:
            '跃马卧槽！黑将亮起红色警报，左右均被己方黑士堵死，且卧槽马同时辐射封锁了中宫上下两点。',
          gogglesFocus: '观察红马绿色安全光环与指向黑将的红色威胁线，黑将唯一下移一途。',
        },
        {
          from: { row: 0, col: 4 },
          to: { row: 1, col: 4 },
          side: 'black',
          notation: '将5进1',
          explanation: '黑将被迫离底进宫，恰好踏入红车二路伏击线。',
        },
        {
          from: { row: 8, col: 0 },
          to: { row: 1, col: 0 },
          side: 'red',
          notation: '车九进七',
          explanation:
            '横车绝杀！红车封锁整条横线，卧槽马卡死 (0,4) 与 (2,4) 上下两翼，黑将插翅难逃！',
          gogglesFocus: '红马控制点与红车控制线交织成密不透风的绝杀火力网。',
        },
      ],
    },
    quizVariants: [
      {
        id: 'tac_slot_horse_q1',
        title: '变式一 · 左翼卧槽镜像杀',
        description: '左翼对称局势，请在无落点提示下完成左路卧槽马配合右车绝杀。',
        isMirrored: true,
        initialFen: '3aka3/9/9/3N5/9/9/9/9/8R/5K3 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 3, col: 3 },
            to: { row: 1, col: 2 },
            side: 'red',
            notation: '马六进七',
            explanation: '左翼卧槽马照将！',
          },
          {
            from: { row: 0, col: 4 },
            to: { row: 1, col: 4 },
            side: 'black',
            notation: '将5进1',
            explanation: '黑将被迫进宫。',
          },
          {
            from: { row: 8, col: 8 },
            to: { row: 1, col: 8 },
            side: 'red',
            notation: '车一进七',
            explanation: '横车锁宫，完美绝杀！',
          },
        ],
      },
      {
        id: 'tac_slot_horse_q2',
        title: '变式二 · 避车卧槽绝杀',
        description: '黑车暗伏 8 路纵线虎视眈眈，请避开危险落点跃入卧槽完成绝杀。',
        initialFen: '3aka3/9/8N/9/9/9/7r1/9/R8/3K5 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 2, col: 8 },
            to: { row: 1, col: 6 },
            side: 'red',
            notation: '马一进三',
            explanation: '避开受黑车控制的 8 路，精准切入卧槽位照将！',
          },
          {
            from: { row: 0, col: 4 },
            to: { row: 1, col: 4 },
            side: 'black',
            notation: '将5进1',
            explanation: '黑将唯一应着。',
          },
          {
            from: { row: 8, col: 0 },
            to: { row: 1, col: 0 },
            side: 'red',
            notation: '车九进七',
            explanation: '车马合璧绝杀！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'slot_horse_check',
      bountyTitle: '实战卧槽马绝杀',
      bountyDescription: '在自由对弈中，令己方马跃入敌方卧槽位形成将军或配合子力完成绝杀。',
    },
  },

  /* ==================== 5. 右侧星系：杀法・重炮绝杀 ==================== */
  {
    id: 'tac_double_cannon',
    name: '杀法・重炮绝杀',
    category: 'tactics',
    badgeType: 'default',
    prerequisites: ['core_root'],
    position: { x: 700, y: 455 },
    tagline: '双炮一线成重影，垫子反作借力台。',
    description:
      '重炮杀法是利用双炮同线重叠，后炮以前炮为炮架直轰老将。敌方既无法向前退避（仍受后炮照将），也无法在中间垫子（垫子反成前炮的新炮架），威力无解！',
    tutorialData: {
      initialFen: '3aka3/9/4C4/9/9/9/9/1C7/9/3K5 w - - 0 1',
      playerSide: 'red',
      objective: '调动后炮与前炮中路重叠，体会“垫子反成炮架”的重炮无解杀机。',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: false,
      },
      steps: [
        {
          from: { row: 7, col: 1 },
          to: { row: 7, col: 4 },
          side: 'red',
          notation: '炮八平五',
          explanation:
            '重炮绝杀！后炮以前炮 (2,4) 为炮架直接照将；黑将进 (1,4) 仍在炮口下，黑士垫 (1,4) 则反成前炮炮架，一步锁死！',
          gogglesFocus: '注意中路亮起贯穿前炮准星的橙红色炮架瞄准射线！',
        },
      ],
    },
    quizVariants: [
      {
        id: 'tac_double_cannon_q1',
        title: '变式一 · 底线横向重炮',
        description: '重炮不仅限于纵线！请在底线构建横向双炮重叠，一步完成绝杀。',
        initialFen: '3ak1C2/4p4/5a3/9/8C/9/9/9/9/3K5 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 4, col: 8 },
            to: { row: 0, col: 8 },
            side: 'red',
            notation: '炮一进四',
            explanation: '沉底形成底线横向重炮，黑将退无可退，一击绝杀！',
          },
        ],
      },
      {
        id: 'tac_double_cannon_q2',
        title: '变式二 · 借士逼退成重炮',
        description: '先借黑方中士为炮架将军迫使其退位，再调后炮中路重叠绝杀！',
        initialFen: '4ka3/4a4/3p1p3/2C6/9/9/9/7C1/9/3K5 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 3, col: 2 },
            to: { row: 3, col: 4 },
            side: 'red',
            notation: '炮七平五',
            explanation: '先借黑方中士为炮架照将，同时红帅控制 4 路封锁黑将左移！',
          },
          {
            from: { row: 1, col: 4 },
            to: { row: 0, col: 3 },
            side: 'black',
            notation: '士5退4',
            explanation: '黑士被迫退位拆架，反而堵死了黑将的最后侧门。',
          },
          {
            from: { row: 7, col: 7 },
            to: { row: 7, col: 4 },
            side: 'red',
            notation: '炮二平五',
            explanation: '双炮归中重叠，经典重炮绝杀！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'double_cannon_mate',
      bountyTitle: '实战重炮绝杀',
      bountyDescription: '在自由对弈中，以双炮同线重叠（前炮作后炮炮架）形成将军或直接将死对手。',
    },
  },

  /* ==================== 6. 双前置融合奥义：秘奥义・马后炮 ==================== */
  {
    id: 'ult_horse_cannon',
    name: '秘奥义・马后炮',
    category: 'tactics',
    badgeType: 'ultimate',
    prerequisites: ['tac_slot_horse', 'tac_double_cannon'],
    position: { x: 910, y: 330 },
    tagline: '前马锁宫步步紧，后炮凌空定乾坤。',
    description:
      '融合“马控九宫”与“炮架穿透”两大杀法精髓的镇派绝学！前马居宫心外一步锁死敌将左右两翼，后炮紧随其后借马为架直轰老将，无需他子即可独立绝杀！',
    tutorialData: {
      initialFen: '3k5/3p5/9/9/5N3/9/7C1/9/9/5K3 w - - 0 1',
      playerSide: 'red',
      objective: '先跳马照将把黑将逼回中宫，再平炮马后形成经典“马后炮”绝杀！',
      forcedLayers: {
        safetyHalo: true,
        moveQuality: true,
        tacticalLines: true,
        controlHeatmap: true,
      },
      steps: [
        {
          from: { row: 4, col: 5 },
          to: { row: 2, col: 4 },
          side: 'red',
          notation: '马四进五',
          explanation:
            '跃马占领中路要津并直接照将黑将！同时该马已提前封死了黑将左侧 (0,3) 与右侧 (0,5) 两大退路。',
          gogglesFocus: '注意红马位于 (2,4) 时，同时控制 (0,3) 与 (0,5) 两个九宫角点！',
        },
        {
          from: { row: 0, col: 3 },
          to: { row: 0, col: 4 },
          side: 'black',
          notation: '将4平5',
          explanation: '黑将被迫逃入中宫，恰好落入马后炮的死亡射线！',
        },
        {
          from: { row: 6, col: 7 },
          to: { row: 6, col: 4 },
          side: 'red',
          notation: '炮二平五',
          explanation:
            '秘奥义・马后炮绝杀！红炮借红马为炮架隔山照将，前马封死左右、后炮封死前后，天罗地网一击毙命！',
          gogglesFocus: '前马亮起橙色炮架准星环，与后炮共同织出无解绝杀线！',
        },
      ],
    },
    quizVariants: [
      {
        id: 'ult_horse_cannon_q1',
        title: '变式一 · 右翼镜像马后炮',
        description: '左右镜像局势，请在盲测下独立走出跳马逼宫 + 平炮马后炮绝杀。',
        isMirrored: true,
        initialFen: '5k3/5p3/9/9/3N5/9/1C7/9/9/3K5 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 4, col: 3 },
            to: { row: 2, col: 4 },
            side: 'red',
            notation: '马六进五',
            explanation: '左马跃中照将，逼迫黑将退回中宫！',
          },
          {
            from: { row: 0, col: 5 },
            to: { row: 0, col: 4 },
            side: 'black',
            notation: '将6平5',
            explanation: '黑将唯一合法应着。',
          },
          {
            from: { row: 6, col: 1 },
            to: { row: 6, col: 4 },
            side: 'red',
            notation: '炮八平五',
            explanation: '平炮马后，绝杀无解！',
          },
        ],
      },
      {
        id: 'ult_horse_cannon_q2',
        title: '变式二 · 跃马造架一步绝杀',
        description: '后炮已埋伏中路，黑车潜伏在侧。请敏锐发现一步“跃马造架”的马后炮绝杀！',
        initialFen: '4k4/9/9/9/3N5/4C4/5r3/9/9/3K5 w - - 0 1',
        playerSide: 'red',
        steps: [
          {
            from: { row: 4, col: 3 },
            to: { row: 2, col: 4 },
            side: 'red',
            notation: '马六进五',
            explanation:
              '神来之笔！红马主动跳入中路成为后炮的炮架，瞬间触发闪击马后炮绝杀，黑车鞭长莫及！',
          },
        ],
      },
    ],
    triggerCondition: {
      type: 'horse_behind_cannon_mate',
      bountyTitle: '实战秘奥义・马后炮绝杀',
      bountyDescription: '在自由对弈中，以己方马作炮架配合后炮形成“马后炮”将死对手！',
      requiresCheckmate: true,
    },
  },
];

export const SKILL_DEFINITION_MAP: Record<string, SkillNodeDefinition> =
  Object.fromEntries(SKILL_TREE_DEFINITIONS.map((def) => [def.id, def]));
