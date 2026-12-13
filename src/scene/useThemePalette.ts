import { useEffect, useState } from 'react';
import { type DioramaPalette, getThemePalette } from '../theme/palette';

export function useThemePalette(): { isDark: boolean; palette: DioramaPalette } {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (ev: MediaQueryListEvent) => setIsDark(ev.matches);
    setIsDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return { isDark, palette: getThemePalette(isDark) };
}
