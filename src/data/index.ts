import type { StationLayoutConfig } from '../types/station';
import { ISLAND_STATION } from './island';
import { SIDE_STATION } from './side';
import { SPANISH_STATION } from './spanish';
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
});

// Fail fast at module boot if any station topology has misaligned doors or overlapping cutouts.
assertStationRegistryValid(STATION_REGISTRY);

export const STATION_LIST: readonly StationLayoutConfig[] = Object.freeze([
  STATION_REGISTRY.island,
  STATION_REGISTRY.side,
  STATION_REGISTRY.spanish,
]);

export function getStationConfig(stationId: string): StationLayoutConfig {
  return STATION_REGISTRY[stationId] ?? STATION_REGISTRY.island;
}
