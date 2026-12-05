import { bambooWaterTheme } from './bamboo-water';
import type { BoardTheme } from './types';

/** 当前默认主体风格 */
export const DEFAULT_THEME_ID = bambooWaterTheme.id;

/**
 * 已注册主题。新增主题：在 themes/<id>/ 实现 BoardTheme，然后挂到这里。
 */
export const THEMES: Record<string, BoardTheme> = {
  [bambooWaterTheme.id]: bambooWaterTheme,
};

export function getTheme(id: string = DEFAULT_THEME_ID): BoardTheme {
  return THEMES[id] ?? THEMES[DEFAULT_THEME_ID];
}

/** 应用当前使用的主体（暂固定为默认；日后可接设置/store） */
export const activeTheme: BoardTheme = getTheme(DEFAULT_THEME_ID);

export function listThemes(): BoardTheme[] {
  return Object.values(THEMES);
}
