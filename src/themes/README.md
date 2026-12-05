# 棋盘主体风格（Board Themes）

每个子目录是一套完整的棋盘视觉 + **全部入场动画**。当前默认：`bamboo-water`（竹叶清潭）。

新建主题时，下列内容**都必须定义**（TypeScript 的 `BoardTheme` 会强制 `entrance.classes` / `entrance.camera` 等字段）。

## 必填清单

| 项 | 说明 |
|----|------|
| `id` / `name` / `description` | 主题标识与文案 |
| `palette` | 墨色、边框、兜底盘面色、页背景、落定透明度、控制热力配色（`heatmap`） |
| `entrance.fallMs` / `pullMs` | 落叶段 / 拉远段时长 |
| `entrance.getSpawnSchedule` | 棋子生长与冲击时序 |
| `entrance.classes` | 动画 class（见下） |
| `entrance.camera` | `fallCoverBoost`、`pullEasing`（整盘 CSS 镜头） |
| `entrance.spawnFx` | 是否渲染光晕/冲击波/火花层 |
| `entrance.entranceShake` | 是否震屏 |
| `entrance.spawnImpactSound` | 是否播放登场打击音 |
| `entrance.spawnRenderer` | `'svg'` 由 Board 做 CSS 出场；`'surface'` 由 Surface 画出场棋子，Board 在 `handoffAtMs` 后淡入 SVG |
| `interactions` | 交互反馈配置（`surfaceRipple`：棋子移动尾波/落子涟漪与鼠标点击涟漪） |
| `motion.css` | 实现上述 class 的关键帧与过渡 |

可选：`Surface`（3D/Canvas 盘面衬底。`rippleAt` 可选；`spawnRenderer: 'surface'` 时还要收 `pieces` 并实现 `setPieces`）、`preload`。

`SpawnSchedule.handoffAtMs` / `handoffMs` 必填。svg 出场填 0。surface 出场的 `handoffMs` 必须与 `pieceHandoff` 的 CSS 时长一致，`totalMs` 要盖住交接结束。

### `entrance.classes`

哪些 class 真正被动画，取决于 `spawnRenderer`。两种模式都要提供全部字段。

- `fade` — 边框/盘面透明度过渡  
- `gridHidden` / `gridDraw` — fall 藏网格、pull 描线画出  
- `pieceSpawn` / `pieceSpawnHeavy` — **svg 出场**：棋子本体淡入或生长。加重版时长须与普通版相同。surface 出场不挂到棋子上  
- `pieceLabelSpawn` — **svg 出场**：棋子文字。surface 出场不使用  
- `pieceHandoff` — **surface 出场**：交接时 SVG 棋子淡入（只动画 opacity，不能动 transform）。也用于 WebGL 不可用时的淡入。svg 出场可不做实质动画  
- `spawnBloom` / `spawnShock` / `spawnShockHeavy` / `spawnFlash` / `spawnSpark` / `spawnSparkHeavy` — 登场特效（`spawnFx: false` 时可不做实质动画）  
- `entranceShake` — 震屏（`entranceShake: false` 时可不做）  

## 目录约定

```
src/themes/
  types.ts                 # BoardTheme 等接口（必填契约）
  registry.ts              # THEMES + activeTheme
  index.ts
  bamboo-water/
    index.ts               # 导出 BoardTheme（须 import './motion.css'）
    entrance.ts            # 时长、落叶、MOTION_CLASSES、CAMERA、spawn
    motion.css             # 入场动画实现
    WaterSurface.tsx       # 可选衬底
    waterScene.ts          # 可选 Three.js
```

## 新增主题步骤

1. 复制 `bamboo-water/` → `src/themes/<your-id>/`
2. 改 class 前缀（避免冲突），同步改 `MOTION_CLASSES` 与 `motion.css`
3. 改 `palette` / 时长 / `camera` / spawn；按需替换或去掉 `Surface`
4. 在 `registry.ts` 的 `THEMES` 登记；若要默认启用，改 `DEFAULT_THEME_ID`

svg 出场时，棋子 CSS 时长要和 `getSpawnSchedule` 的 `impact` 对齐。surface 出场（bamboo-water）的时钟在 `entrance.ts`：水面下降 `SPAWN_DROP_MS`，顶面露出 `SPAWN_REVEAL_MS`（也是涟漪时刻），收干 `SPAWN_DRY_MS`，再按 `handoffAtMs` / `handoffMs` 淡入 SVG。
