import { Columns2, Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
} from '@/components/liquid-glass/glass-button-group';
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuGroup,
  GlassMenuLabel,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass/glass-tabs';
import type { CameraPresetId, ConcourseMode, CrowdLevel } from '../types/station';
import { type SimSpeed, useSimStore } from '../store/useSimStore';

const SPEED_OPTIONS: readonly { value: SimSpeed; label: string }[] = [
  { value: 0.5, label: '0.5× 慢放' },
  { value: 1, label: '1× 标准' },
  { value: 2, label: '2× 加速' },
];

const CROWD_OPTIONS: readonly GlassTabOption<CrowdLevel>[] = [
  { value: 'off_peak', label: '平峰' },
  { value: 'peak', label: '高峰' },
];

const CONCOURSE_OPTIONS: readonly { value: ConcourseMode; label: string }[] = [
  { value: 'translucent', label: 'B1 站厅半透' },
  { value: 'solid', label: 'B1 站厅实心' },
  { value: 'hidden', label: '隐藏 B1 站厅' },
];

const CAMERA_OPTIONS: readonly GlassTabOption<CameraPresetId>[] = [
  { value: 'iso', label: '等轴测' },
  { value: 'top', label: '正俯视' },
  { value: 'side', label: '侧剖面' },
];

export function ControlDock() {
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
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-3">
        <div
          role="region"
          aria-label="仿真控制栏"
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-3"
        >
          {/* Group 1: Transport & Display Menu (one prominent accent action) */}
          <GlassButtonGroup aria-label="仿真播放与视图操作" size="md">
            <GlassButtonGroup size="md" className="bg-accent text-accent-ink">
              <GlassButtonGroupItem
                reveal={isPlaying ? '暂停' : '播放'}
                onClick={togglePlay}
                className="sm:[--glass-open:1]"
              >
                {isPlaying ? <Pause /> : <Play />}
              </GlassButtonGroupItem>
            </GlassButtonGroup>

            <GlassButtonGroup
              size="md"
              className="border border-border bg-surface-solid text-ink"
            >
              <GlassButtonGroupItem reveal="重置" onClick={triggerReset}>
                <RotateCcw />
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                reveal={compareMode ? '退出对比' : '双屏对比'}
                aria-pressed={compareMode}
                onClick={toggleCompareMode}
                className={compareMode ? 'text-accent font-semibold' : undefined}
              >
                <Columns2 />
              </GlassButtonGroupItem>
            </GlassButtonGroup>

            <GlassMenu>
              <GlassButtonGroup
                size="md"
                className="border border-border bg-surface-solid text-ink"
              >
                <GlassMenuTrigger asChild>
                  <GlassButtonGroupItem
                    aria-label="倍速与站厅显示选项"
                    className="px-0"
                  >
                    <SlidersHorizontal />
                  </GlassButtonGroupItem>
                </GlassMenuTrigger>
              </GlassButtonGroup>
              <GlassMenuContent side="top" align="end" className="min-w-48">
                <GlassMenuGroup>
                  <GlassMenuLabel>仿真倍速</GlassMenuLabel>
                  <GlassMenuRadioGroup
                    value={String(speed)}
                    onValueChange={(next) => {
                      const parsed = Number(next);
                      if (parsed === 0.5 || parsed === 1 || parsed === 2) {
                        setSpeed(parsed);
                      }
                    }}
                  >
                    {SPEED_OPTIONS.map((opt) => (
                      <GlassMenuRadioItem
                        key={opt.value}
                        value={String(opt.value)}
                      >
                        {opt.label}
                      </GlassMenuRadioItem>
                    ))}
                  </GlassMenuRadioGroup>
                </GlassMenuGroup>
                <GlassMenuSeparator />
                <GlassMenuGroup>
                  <GlassMenuLabel>站厅切面</GlassMenuLabel>
                  <GlassMenuRadioGroup
                    value={concourseMode}
                    onValueChange={(next) => {
                      if (
                        next === 'translucent' ||
                        next === 'solid' ||
                        next === 'hidden'
                      ) {
                        setConcourseMode(next);
                      }
                    }}
                  >
                    {CONCOURSE_OPTIONS.map((opt) => (
                      <GlassMenuRadioItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </GlassMenuRadioItem>
                    ))}
                  </GlassMenuRadioGroup>
                </GlassMenuGroup>
              </GlassMenuContent>
            </GlassMenu>
          </GlassButtonGroup>

          {/* Group 2: Crowd intensity segmented control (40px md) */}
          <GlassTabs
            aria-label="客流强度"
            size="md"
            value={crowdLevel}
            onValueChange={setCrowdLevel}
            options={CROWD_OPTIONS}
          />

          {/* Group 3: Camera presets segmented control (40px md) */}
          <GlassTabs
            aria-label="相机视角预设"
            size="md"
            value={cameraPreset}
            onValueChange={setCameraPreset}
            options={CAMERA_OPTIONS}
          />
        </div>
      </div>

      {/* Screen-reader live region kept outside the toolbar */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
