import type { StationLayoutConfig } from '../types/station';

export function resolveStationMode(
  station: StationLayoutConfig,
  modeId?: string | null,
): StationLayoutConfig {
  const modes = station.operatingModes ?? [];
  if (modes.length === 0) return station;

  const chosen = (modeId ? modes.find((m) => m.id === modeId) : undefined) ?? modes[0];
  if (!chosen) return station;

  return {
    ...station,
    tracks: station.tracks.map((track) => {
      const override = chosen.trackOverrides[track.id];
      return override ? { ...track, ...override } : track;
    }),
    crowd:
      chosen.transferRatio !== undefined
        ? { ...station.crowd, transferRatio: chosen.transferRatio }
        : station.crowd,
  };
}
