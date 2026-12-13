import type { StationLayoutConfig } from '../types/station';
import { DUAL_ISLAND_STATION } from './dualIsland';
import { ISLAND_STATION } from './island';
import { ISLAND_SIDE_STATION } from './islandSide';
import { resolveStationMode } from './mode';
import { SIDE_STATION } from './side';
import { SPANISH_STATION } from './spanish';
import { STACKED_SIDE_STATION } from './stackedSide';
import { STAGGERED_SIDE_STATION } from './staggeredSide';
import { TERMINAL_STATION } from './terminal';
import { assertStationRegistryValid } from './validate';

function withStationDefaults(station: StationLayoutConfig): StationLayoutConfig {
  return {
    ...station,
    operatingModes: station.operatingModes ?? [],
  };
}

export const STATION_REGISTRY: Readonly<Record<string, StationLayoutConfig>> = Object.freeze({
  [ISLAND_STATION.id]: withStationDefaults(ISLAND_STATION),
  [SIDE_STATION.id]: withStationDefaults(SIDE_STATION),
  [SPANISH_STATION.id]: withStationDefaults(SPANISH_STATION),
  [ISLAND_SIDE_STATION.id]: withStationDefaults(ISLAND_SIDE_STATION),
  [DUAL_ISLAND_STATION.id]: withStationDefaults(DUAL_ISLAND_STATION),
  [STACKED_SIDE_STATION.id]: withStationDefaults(STACKED_SIDE_STATION),
  [TERMINAL_STATION.id]: withStationDefaults(TERMINAL_STATION),
  [STAGGERED_SIDE_STATION.id]: withStationDefaults(STAGGERED_SIDE_STATION),
});

// Fail fast at module boot if any station topology or operating mode is invalid.
assertStationRegistryValid(STATION_REGISTRY);

export const STATION_LIST: readonly StationLayoutConfig[] = Object.freeze([
  STATION_REGISTRY.island,
  STATION_REGISTRY.side,
  STATION_REGISTRY.spanish,
  STATION_REGISTRY.island_side,
  STATION_REGISTRY.dual_island,
  STATION_REGISTRY.stacked_side,
  STATION_REGISTRY.terminal,
  STATION_REGISTRY.staggered_side,
]);

export function getStationConfig(
  stationId: string,
  operatingModeId?: string | null,
): StationLayoutConfig {
  const base = STATION_REGISTRY[stationId] ?? STATION_REGISTRY.island;
  return resolveStationMode(base, operatingModeId);
}
