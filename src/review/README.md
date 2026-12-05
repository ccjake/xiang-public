# 《棋理透视》对局复盘系统架构（`src/review/`）

本目录负责《棋理透视》的**独立复盘体系**。**L1 + L2 + L3 全部三层能力已落地完成**：

- **L1（基础回放 + 无损变招试演 + 完赛存档）**
- **L2（可插拔 AI 逐手扫描 + 局势走势图 + 错正着对比箭头 + 推荐变化推演）**
- **L3（人话棋理诊断 + 问题棋子高亮 + 本局错题重练）**

---

## 一、模块与核心能力

### 模块目录
- [types.ts](file:///c:/Users/96513/Documents/xiang/src/review/types.ts)：`MoveClassification`、`MoveReviewItem`、`ReviewReport`、`ReviewDiagnosis`、`ReviewPuzzleItem`、`SavedMatchRecord`
- [analyzer.ts](file:///c:/Users/96513/Documents/xiang/src/review/analyzer.ts)：
  - 红方视角归一化与胜率映射：`scoreToRedPerspective` / `scoreToRedCp` / `scoreToWinRatePct`
  - 着法分级 `classifyMove`（`best` / `good` / `inaccuracy` / `mistake` / `blunder`）
  - 流式整盘扫描 `runGameReviewAnalysis()`（基于 `src/ai` 的 `createAIEngine(engineId)`，对 `N` 步对局共搜索 `N+1` 次，绝杀/困毙终局跳过搜素直接赋值 `±10000` cp，支持 `AbortSignal` 与中途停止，并自动调用 `buildMoveDiagnosis()` 生成 L3 诊断）
- [diagnosis.ts](file:///c:/Users/96513/Documents/xiang/src/review/diagnosis.ts)：
  - **L3 人话棋理诊断 `buildMoveDiagnosis()`**：联合 `analyzeBoard()` 对比实战落子与引擎首选着法的战术差异（漏杀/送杀、无根挂起 `danger`、兑子亏损 `warning`、落点火力失衡、漏吃大子、错过将军、控制力落差、深算亏损兜底），定位问题棋子坐标并生成 `puzzleSeed`。
  - **L3 错题提取 `extractReviewPuzzles()`**：按严重等级与 `cpLoss` 挑选整局最具价值的 1～3 道错题。
- [storage.ts](file:///c:/Users/96513/Documents/xiang/src/review/storage.ts)：基于 `localStorage`（key: `qili-toushi:saved-matches:v1`，最多保留 15 盘）的完赛自动存档与 `rebuildHistoryFromSavedMatch()` 无损棋谱重建
- [useReviewStore.ts](file:///c:/Users/96513/Documents/xiang/src/store/useReviewStore.ts)：复盘模式开关、自动播放、分支快照（`branchOriginIndex` / `mainHistorySnapshot` / `branchLabel`）、`ReviewReport` 与错题重练队列状态机
- [ReviewBar.tsx](file:///c:/Users/96513/Documents/xiang/src/components/ReviewBar.tsx)：极简底部复盘栏（SVG 局势折线图、错手标点、红/绿错正着对比、L3 人话诊断卡片、「演练推荐变化」及「本局错题重练」交互面板）
- [Board.tsx](file:///c:/Users/96513/Documents/xiang/src/components/Board.tsx)：`#layer-review-arrows` 复盘对比箭头层与 L3 问题棋子脉冲高亮环 (`reviewHighlights`)

### 关键设计原则
1. **引擎完全可插拔**：`runGameReviewAnalysis()` 只调用 `createAIEngine(engineId)`，未来把 `Fairy-Stockfish (WASM)` 换成自研引擎时，复盘分析无需任何改动。
2. **无损分支试演**：在复盘主线落子或点击「演练推荐变化」前，先把原局 `history` 存入 `useReviewStore.mainHistorySnapshot`，随时点击「返回原局主线」即可恢复原谱与原进度。
3. **自动隔离 AI 陪练**：进入复盘模式后 `useAISparring` 自动停用，避免回看某步时触发 AI 误落子。

---

## 二、评分与着法分级规则（已实测）

| 指标 / 级别 | 条件（`cpLoss` 为行棋方相对引擎最优解的损失） | UI 展示 |
| :--- | :--- | :--- |
| `best` | 实战着法与引擎首选 `bestMove` 完全一致 | `最佳 ★` |
| `good` | 非首选但 `cpLoss ≤ 45` 且未漏杀/送杀 | `稳健 ✓` |
| `inaccuracy` | `45 < cpLoss ≤ 120` | `缓手 ?!` + 棋盘红/绿对比箭头 |
| `mistake` | `120 < cpLoss ≤ 280` | `失误 ?` + 走势图橙点 + 对比箭头 |
| `blunder` | `cpLoss > 280`，或错过己方将杀 (`missedMate`) / 走入被杀 (`allowedMate`) | `败着 ??` + 走势图红点 + 对比箭头 |

> 注：所有评分在内部统一通过 `scoreToRedPerspective()` 转为**红方视角**（`+` 红优 / `-` 黑优），再经 `scoreToWinRatePct()`（Logistic 平滑映射至 `2%..98%`）绘制折线图。

---

## 三、L3 棋理归因与错题重练说明（已实现）

1. **自动棋理诊断**：在 [analyzer.ts](file:///c:/Users/96513/Documents/xiang/src/review/analyzer.ts) 为任意 `inaccuracy | mistake | blunder` 生成 `MoveReviewItem` 后自动写入 `diagnosis`，包含主归因 `summary`、最多 3 条 `reasons`、棋盘问题子坐标 `highlightedPositions` 与 `puzzleSeed`。
2. **本局错题重练闭环**：AI 全盘分析完成后，点击 [ReviewBar.tsx](file:///c:/Users/96513/Documents/xiang/src/components/ReviewBar.tsx) 的「错题重练（N 题）」，即可直接还原错手前局面让玩家在原棋盘盲走破解（支持错着重试、提示正着绿箭头、完成后一键恢复原复盘主线）。
3. **后续可选联动**：如需与「武学星盘」打通，只需在错题重练单题答对或通关后调用 `useSkillStore.completeBountyInMatch(...)`。
