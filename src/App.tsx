import { Component, type ErrorInfo, type ReactNode } from 'react';
import { StationScene } from './scene/StationScene';
import { ControlDock } from './ui/ControlDock';
import { StationSelector } from './ui/StationSelector';
import { StatsBadge } from './ui/StatsBadge';

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('3D scene initialization failed:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center p-6 text-center">
          <div className="max-w-md space-y-2 rounded-[22px] border border-border bg-surface-solid p-6 shadow-lg">
            <h2 className="text-base font-semibold text-ink">无法初始化 3D 沙盘视图</h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              当前浏览器环境可能未启用 WebGL 硬件加速。请检查浏览器设置或切换至支持 WebGL 的现代浏览器后重试。
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <div className="relative h-dvh w-dvw overflow-hidden bg-canvas select-none">
      <main className="h-full w-full" aria-label="地铁站台半 3D 仿真视口">
        <SceneErrorBoundary>
          <StationScene />
        </SceneErrorBoundary>
      </main>
      <StationSelector />
      <StatsBadge />
      <ControlDock />
    </div>
  );
}
