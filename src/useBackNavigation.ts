import { useLayoutEffect, useRef } from 'react';

/** 每个可退出的界面占一层历史。首页沿用浏览器原来的条目。 */
export function useBackNavigation(layers: Array<() => void>) {
  const current = useRef(layers);
  const navigating = useRef(false);

  useLayoutEffect(() => {
    current.current = layers;
  });

  useLayoutEffect(() => {
    const history = window.history;
    const syncDepth = () => {
      if (navigating.current) return;
      const depth = history.state?.xiangDepth ?? 0;
      const target = current.current.length;
      if (depth > target) {
        // 页面内返回、关闭抽屉或刷新后，消费对应的站内记录。
        navigating.current = true;
        history.go(target - depth);
        return;
      }
      for (let i = depth + 1; i <= target; i++) {
        history.pushState({ ...history.state, xiangDepth: i }, '');
      }
    };
    const onPop = (event: PopStateEvent) => {
      if (navigating.current) {
        navigating.current = false;
        syncDepth();
        return;
      }
      const depth = event.state?.xiangDepth ?? 0;
      if (depth > current.current.length) {
        // 已退出的对局无法仅凭历史深度恢复。
        syncDepth();
        return;
      }
      for (const exit of current.current.slice(depth).reverse()) exit();
    };
    window.addEventListener('popstate', onPop);
    syncDepth();
    return () => window.removeEventListener('popstate', onPop);
  }, [layers.length]);
}
