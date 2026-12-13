import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  GitBranch,
  Layers,
  MapPin,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { getStationConfig, STATION_LIST } from '../data';
import { useSimStore } from '../store/useSimStore';

const SHORT_NAMES: Record<string, string> = {
  island: '标准岛式',
  side: '标准侧式',
  spanish: '西班牙式',
  island_side: '一岛一侧',
  dual_island: '双岛四线',
  stacked_side: '叠落侧式',
  terminal: '港湾尽头',
  staggered_side: '错位侧式',
};

export function StationSelector() {
  const {
    stationId,
    operatingModeId,
    compareMode,
    isSidebarOpen,
    setStationId,
    setOperatingModeId,
    setSidebarOpen,
  } = useSimStore(
    useShallow((s) => ({
      stationId: s.stationId,
      operatingModeId: s.operatingModeId,
      compareMode: s.compareMode,
      isSidebarOpen: s.isSidebarOpen,
      setStationId: s.setStationId,
      setOperatingModeId: s.setOperatingModeId,
      setSidebarOpen: s.setSidebarOpen,
    })),
  );

  const activeStation = getStationConfig(stationId, operatingModeId);
  const modes = activeStation.operatingModes ?? [];
  const activeMode =
    modes.find((m) => m.id === operatingModeId) ?? modes[0] ?? null;

  useEffect(() => {
    document.title = compareMode
      ? '双屏对比 | 地铁站台半 3D 客流仿真'
      : `${activeStation.name} | 地铁站台半 3D 客流仿真`;
  }, [activeStation.name, compareMode]);

  if (compareMode) {
    return null;
  }

  if (!isSidebarOpen) {
    return (
      <div className="fixed top-4 left-4 z-20">
        <GlassButton
          size="md"
          material="tinted"
          icon={<Layers />}
          iconPosition="start"
          onClick={() => setSidebarOpen(true)}
          aria-expanded={false}
          aria-controls="station-guide-drawer"
          className="border border-border bg-surface-solid text-ink"
        >
          {activeStation.name}
        </GlassButton>
      </div>
    );
  }

  return (
    <aside
      id="station-guide-drawer"
      aria-label="站台结构与科普说明"
      className="fixed top-4 left-4 z-20 flex w-80 max-w-[calc(100dvw-2rem)] max-h-[calc(100dvh-6.75rem)] flex-col overflow-hidden rounded-[22px] border border-border bg-surface-solid shadow-[0_14px_40px_-14px_rgba(15,23,42,0.18)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Layers className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <h1 className="truncate text-sm font-semibold tracking-[-0.01em] text-ink">
            地铁站台空间科普
          </h1>
          <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted tabular-nums">
            {STATION_LIST.length} 类
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="收起科普说明面板"
          aria-expanded={true}
          aria-controls="station-guide-drawer"
          className="apple-hit inline-flex items-center justify-center rounded-lg p-1 text-ink-muted hover:bg-surface-hover hover:text-ink motion-safe-transition"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Plain Apple sidebar switcher (glass stays on floating controls) */}
      <div
        role="group"
        aria-label="选择站台布局"
        className="grid grid-cols-2 gap-1.5 border-b border-border p-3"
      >
        {STATION_LIST.map((st) => {
          const isSelected = st.id === activeStation.id;
          return (
            <button
              key={st.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setStationId(st.id, st.name)}
              className={
                isSelected
                  ? 'apple-hit rounded-xl bg-accent-soft px-2.5 py-1.5 text-xs font-semibold text-accent motion-safe-transition'
                  : 'apple-hit rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink motion-safe-transition'
              }
            >
              {SHORT_NAMES[st.id] ?? st.name}
            </button>
          );
        })}
      </div>

      {/* Operating mode switcher using GlassTabs segmented control */}
      {modes.length > 0 && activeMode && (
        <div className="space-y-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <GitBranch className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>运营模式切换</span>
          </div>
          <GlassTabs
            aria-label="选择运营模式"
            size="md"
            value={activeMode.id}
            onValueChange={(nextId) => {
              const found = modes.find((m) => m.id === nextId);
              if (found) {
                setOperatingModeId(found.id, found.label);
              }
            }}
            options={modes.map((m) => ({ value: m.id, label: m.label }))}
          />
          <p className="text-xs leading-snug text-ink-muted">{activeMode.description}</p>
        </div>
      )}

      {/* Educational content */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs leading-relaxed">
        <header className="space-y-1">
          <h2 className="text-[17px] leading-snug font-semibold tracking-[-0.015em] text-ink">
            {activeStation.name}
          </h2>
          <p className="text-xs font-medium text-ink-muted">{activeStation.enName}</p>
          <p className="pt-1.5 text-[13px] leading-relaxed text-ink">{activeStation.summary}</p>
        </header>

        <section className="space-y-1.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-pro">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>空间与客流优势</span>
          </h3>
          <ul className="space-y-1.5 pl-1 text-ink-muted">
            {activeStation.pros.map((item, idx) => (
              <li key={idx} className="flex gap-2">
                <span aria-hidden="true" className="text-pro">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-1.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-con">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>运行局限与瓶颈</span>
          </h3>
          <ul className="space-y-1.5 pl-1 text-ink-muted">
            {activeStation.cons.map((item, idx) => (
              <li key={idx} className="flex gap-2">
                <span aria-hidden="true" className="text-con">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-1.5 border-t border-border pt-3.5">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>典型真实车站</span>
          </h3>
          <ul className="space-y-1.5 text-ink-muted">
            {activeStation.realWorldExamples.map((ex, idx) => (
              <li key={idx} className="flex flex-col">
                <span className="font-medium text-ink">
                  {ex.city} · {ex.station}
                </span>
                {ex.note && <span className="text-ink-muted">{ex.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </aside>
  );
}
