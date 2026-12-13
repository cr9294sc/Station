import { useEffect, useRef } from 'react';
import { Pause, Play, RotateCcw, Eye, Camera, Flame, Columns2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import type { CameraPresetId, ConcourseMode, CrowdLevel } from '../types/station';
import { type SimSpeed, useSimStore } from '../store/useSimStore';

const SPEED_OPTIONS: readonly { value: SimSpeed; label: string }[] = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
];

const CROWD_OPTIONS: readonly { value: CrowdLevel; label: string }[] = [
  { value: 'off_peak', label: '平峰' },
  { value: 'peak', label: '高峰' },
];

const CONCOURSE_OPTIONS: readonly { value: ConcourseMode; label: string }[] = [
  { value: 'translucent', label: '站厅半透' },
  { value: 'solid', label: '站厅实心' },
  { value: 'hidden', label: '隐藏站厅' },
];

const CAMERA_OPTIONS: readonly { value: CameraPresetId; label: string }[] = [
  { value: 'iso', label: '等轴测' },
  { value: 'top', label: '正俯视' },
  { value: 'side', label: '侧剖面' },
];

function useToolbarRovingFocus(toolbarRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const getButtons = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));

    const initButtons = getButtons();
    initButtons.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const handleFocusIn = (ev: FocusEvent) => {
      const target = ev.target;
      if (!(target instanceof HTMLButtonElement)) return;
      const items = getButtons();
      if (!items.includes(target)) return;
      items.forEach((b) => {
        b.tabIndex = b === target ? 0 : -1;
      });
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
      const items = getButtons();
      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (currentIdx === -1 || items.length === 0) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;
      if (ev.key === 'ArrowRight') {
        nextIdx = (currentIdx + (rtl ? -1 : 1) + items.length) % items.length;
      } else if (ev.key === 'ArrowLeft') {
        nextIdx = (currentIdx + (rtl ? 1 : -1) + items.length) % items.length;
      } else if (ev.key === 'Home') {
        nextIdx = 0;
      } else if (ev.key === 'End') {
        nextIdx = items.length - 1;
      }

      if (nextIdx !== null) {
        ev.preventDefault();
        items[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', handleFocusIn);
    bar.addEventListener('keydown', handleKeyDown);
    return () => {
      bar.removeEventListener('focusin', handleFocusIn);
      bar.removeEventListener('keydown', handleKeyDown);
    };
  }, [toolbarRef]);
}

export function ControlDock() {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  useToolbarRovingFocus(toolbarRef);

  const {
    isPlaying,
    speed,
    crowdLevel,
    concourseMode,
    cameraPreset,
    compareMode,
    announcement,
    togglePlay,
    setSpeed,
    setCrowdLevel,
    setConcourseMode,
    setCameraPreset,
    toggleCompareMode,
    triggerReset,
  } = useSimStore(
    useShallow((s) => ({
      isPlaying: s.isPlaying,
      speed: s.speed,
      crowdLevel: s.crowdLevel,
      concourseMode: s.concourseMode,
      cameraPreset: s.cameraPreset,
      compareMode: s.compareMode,
      announcement: s.announcement,
      togglePlay: s.togglePlay,
      setSpeed: s.setSpeed,
      setCrowdLevel: s.setCrowdLevel,
      setConcourseMode: s.setConcourseMode,
      setCameraPreset: s.setCameraPreset,
      toggleCompareMode: s.toggleCompareMode,
      triggerReset: s.triggerReset,
    })),
  );

  return (
    <>
      <div className="fixed inset-x-0 bottom-4 z-20 flex justify-center px-3 pointer-events-none">
        <div
          ref={toolbarRef}
          role="toolbar"
          aria-label="仿真控制栏"
          {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          className="glass-panel pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl px-3 py-2 shadow-lg"
        >
          {/* Playback actions */}
          <div role="group" aria-label="播放控制" className="flex items-center gap-1">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? '暂停仿真' : '播放仿真'}
              title={isPlaying ? '暂停仿真' : '播放仿真'}
              className="toolbar-btn inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink motion-safe-transition"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isPlaying ? '暂停' : '播放'}</span>
            </button>

            <button
              type="button"
              onClick={triggerReset}
              aria-label="重置仿真"
              title="重置仿真"
              className="toolbar-btn inline-flex items-center justify-center rounded-xl px-2 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-5 w-px bg-border"
          />

          {/* Speed selector */}
          <div role="group" aria-label="仿真倍速" className="flex items-center gap-0.5">
            {SPEED_OPTIONS.map((opt) => {
              const active = speed === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSpeed(opt.value)}
                  className={
                    active
                      ? 'toolbar-btn rounded-xl bg-ink px-2.5 py-1.5 text-xs font-semibold text-canvas'
                      : 'toolbar-btn rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-5 w-px bg-border"
          />

          {/* Crowd intensity */}
          <div role="group" aria-label="客流强度" className="flex items-center gap-0.5">
            <Flame className="hidden md:block h-3.5 w-3.5 mx-1 text-ink-muted" aria-hidden="true" />
            {CROWD_OPTIONS.map((opt) => {
              const active = crowdLevel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCrowdLevel(opt.value)}
                  className={
                    active
                      ? 'toolbar-btn rounded-xl bg-ink px-2.5 py-1.5 text-xs font-semibold text-canvas'
                      : 'toolbar-btn rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-5 w-px bg-border"
          />

          {/* B1 Concourse transparency */}
          <div role="group" aria-label="B1 站厅显示模式" className="flex items-center gap-0.5">
            <Eye className="hidden md:block h-3.5 w-3.5 mx-1 text-ink-muted" aria-hidden="true" />
            {CONCOURSE_OPTIONS.map((opt) => {
              const active = concourseMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setConcourseMode(opt.value)}
                  className={
                    active
                      ? 'toolbar-btn rounded-xl bg-ink px-2.5 py-1.5 text-xs font-semibold text-canvas'
                      : 'toolbar-btn rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-5 w-px bg-border"
          />

          {/* Camera presets */}
          <div role="group" aria-label="相机视角预设" className="flex items-center gap-0.5">
            <Camera className="hidden md:block h-3.5 w-3.5 mx-1 text-ink-muted" aria-hidden="true" />
            {CAMERA_OPTIONS.map((opt) => {
              const active = cameraPreset === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCameraPreset(opt.value)}
                  className={
                    active
                      ? 'toolbar-btn rounded-xl bg-ink px-2.5 py-1.5 text-xs font-semibold text-canvas'
                      : 'toolbar-btn rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden sm:inline-block h-5 w-px bg-border"
          />

          {/* Split-screen comparison toggle */}
          <div role="group" aria-label="双屏对比视图" className="flex items-center">
            <button
              type="button"
              aria-pressed={compareMode}
              onClick={toggleCompareMode}
              className={
                compareMode
                  ? 'toolbar-btn inline-flex items-center gap-1.5 rounded-xl bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink'
                  : 'toolbar-btn inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
              }
            >
              <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>双屏对比</span>
            </button>
          </div>
        </div>
      </div>

      {/* Screen-reader live region kept outside the toolbar */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
