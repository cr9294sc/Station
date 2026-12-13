import { Users } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import type { PassengerRole } from '../types/station';
import { useSimStore } from '../store/useSimStore';

interface RoleLegendItem {
  role: PassengerRole;
  label: string;
  dotClass: string;
  hasRing?: boolean;
}

const ROLE_LEGENDS: readonly RoleLegendItem[] = [
  { role: 'boarding', label: '进站乘车', dotClass: 'bg-boarding' },
  { role: 'alighting', label: '到站出站', dotClass: 'bg-alighting' },
  { role: 'transfer', label: '同台/绕行换乘', dotClass: 'bg-transfer', hasRing: true },
];

export function StatsBadge() {
  const { stats, highlightedRole, compareMode, toggleHighlightedRole } = useSimStore(
    useShallow((s) => ({
      stats: s.stats,
      highlightedRole: s.highlightedRole,
      compareMode: s.compareMode,
      toggleHighlightedRole: s.toggleHighlightedRole,
    })),
  );

  if (compareMode) {
    return null;
  }

  return (
    <GlassCard
      material="tinted"
      role="region"
      aria-label="实时客流指标与角色筛选"
      className="fixed top-4 right-4 z-20 hidden sm:flex flex-col gap-3 rounded-[22px] border border-border bg-surface-solid px-4 py-3 text-ink"
    >
      <div className="flex items-center gap-4 text-xs">
        <div className="flex items-center gap-1.5 text-ink-muted">
          <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          <span>站台滞留</span>
          <strong className="tabular-nums text-[15px] font-semibold text-ink">
            {stats.platformCount}
          </strong>
        </div>

        <div className="h-3.5 w-px bg-border" aria-hidden="true" />

        <div className="flex items-center gap-1.5 text-ink-muted">
          <span>门前候车</span>
          <strong className="tabular-nums text-[15px] font-semibold text-ink">
            {stats.waitingCount}
          </strong>
        </div>

        <div className="h-3.5 w-px bg-border" aria-hidden="true" />

        <div className="flex items-center gap-1.5 text-ink-muted">
          <span>周转率</span>
          <strong className="tabular-nums text-[15px] font-semibold text-ink">
            {stats.throughputPerMin}
          </strong>
          <span>人/分</span>
        </div>
      </div>

      <div
        role="group"
        aria-label="按乘客流向高亮筛选"
        className="flex items-center gap-1.5"
      >
        {ROLE_LEGENDS.map((item) => {
          const isPressed = highlightedRole === item.role;
          return (
            <button
              key={item.role}
              type="button"
              aria-pressed={isPressed}
              onClick={() => toggleHighlightedRole(item.role)}
              className={
                isPressed
                  ? 'apple-hit inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-canvas motion-safe-transition'
                  : 'apple-hit inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink motion-safe-transition'
              }
            >
              <span
                aria-hidden="true"
                className={`relative inline-block h-2.5 w-2.5 rounded-full ${item.dotClass}`}
              >
                {item.hasRing && (
                  <span className="absolute -inset-0.5 rounded-full border border-current opacity-80" />
                )}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}
