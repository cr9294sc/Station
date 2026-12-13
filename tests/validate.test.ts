import { describe, expect, it } from 'vitest';
import { getStationConfig, STATION_LIST, STATION_REGISTRY } from '../src/data';
import { getTrainDoorXPositions, rectsOverlap } from '../src/data/geometry';
import { assertStationValid } from '../src/data/validate';

describe('Station registry and topology validation', () => {
  it('validates all 8 stations and their operating modes in STATION_REGISTRY', () => {
    expect(STATION_LIST.length).toBe(8);
    for (const station of STATION_LIST) {
      expect(() => assertStationValid(station)).not.toThrow();
      for (const mode of station.operatingModes ?? []) {
        const resolved = getStationConfig(station.id, mode.id);
        expect(() => assertStationValid(resolved)).not.toThrow();
      }
    }
  });

  it('has zero overlapping cutouts on every floor across all 8 stations', () => {
    for (const station of STATION_LIST) {
      for (const floor of station.floors) {
        for (let i = 0; i < floor.cutouts.length; i++) {
          for (let j = i + 1; j < floor.cutouts.length; j++) {
            expect(rectsOverlap(floor.cutouts[i], floor.cutouts[j])).toBe(false);
          }
        }
      }
    }
  });

  it('aligns every PSD edge doorXPositions with its track train doors', () => {
    for (const station of STATION_LIST) {
      const trackById = new Map(station.tracks.map((t) => [t.id, t]));
      for (const platform of station.platforms) {
        for (const edge of platform.psdEdges) {
          const track = trackById.get(edge.trackId)!;
          const expected = getTrainDoorXPositions(track);
          expect(edge.doorXPositions).toEqual(expected);
        }
      }
    }
  });

  it('fails fast when a station config has misaligned doors or overlapping cutouts', () => {
    const broken = structuredClone(STATION_REGISTRY.island);
    broken.floors[0].cutouts.push({ ...broken.floors[0].cutouts[0] });
    broken.platforms[0].psdEdges[0].doorXPositions[0] += 1.5;

    expect(() => assertStationValid(broken)).toThrow(/overlaps|misaligned/);
  });
});
