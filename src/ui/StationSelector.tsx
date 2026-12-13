import { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Layers,
  MapPin,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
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
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-expanded={false}
          aria-controls="station-guide-drawer"
          className="glass-panel toolbar-btn inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-ink shadow-sm hover:bg-surface-hover motion-safe-transition"
        >
          <Layers className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>{activeStation.name}</span>
          <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <aside
      id="station-guide-drawer"
      aria-label="站台结构与科普说明"
      className="glass-panel fixed top-4 left-4 z-20 flex w-80 max-w-[calc(100dvw-2rem)] max-h-[calc(100dvh-7.5rem)] flex-col rounded-2xl shadow-lg overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <h1 className="truncate text-sm font-semibold text-ink">
            地铁站台空间科普（8 类）
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="收起科普说明面板"
          aria-expanded={true}
          aria-controls="station-guide-drawer"
          className="toolbar-btn inline-flex items-center justify-center rounded-lg p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Station switcher (8 topologies) */}
      <div
        role="group"
        aria-label="选择站台布局"
        className="grid grid-cols-2 gap-1 border-b border-border p-2"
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
                  ? 'toolbar-btn rounded-xl bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink shadow-xs motion-safe-transition'
                  : 'toolbar-btn rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink motion-safe-transition'
              }
            >
              {SHORT_NAMES[st.id] ?? st.name}
            </button>
          );
        })}
      </div>

      {/* Operating mode switcher for stations with multi-mode operations (e.g. Dual-Island) */}
      {modes.length > 0 && activeMode && (
        <div className="border-b border-border px-3 py-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <GitBranch className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>运营模式切换</span>
          </div>
          <div role="group" aria-label="选择运营模式" className="grid grid-cols-2 gap-1">
            {modes.map((m) => {
              const selected = m.id === activeMode.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setOperatingModeId(m.id, m.label)}
                  className={
                    selected
                      ? 'toolbar-btn rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-canvas'
                      : 'toolbar-btn rounded-lg border border-border px-2 py-1 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-ink-muted leading-snug">{activeMode.description}</p>
        </div>
      )}

      {/* Educational content */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4 text-xs leading-relaxed">
        <header className="space-y-1">
          <h2 className="text-base font-semibold text-ink">{activeStation.name}</h2>
          <p className="text-xs font-medium text-ink-muted">{activeStation.enName}</p>
          <p className="pt-1 text-xs text-ink">{activeStation.summary}</p>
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

        <section className="space-y-1.5 border-t border-border pt-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>典型真实车站</span>
          </h3>
          <ul className="space-y-1 text-ink-muted">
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
