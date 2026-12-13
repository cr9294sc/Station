import type { StationLayoutConfig } from '../types/station';
import { getTrainDoorXPositions, rectContains, rectsOverlap } from './geometry';
import { resolveStationMode } from './mode';

function validateSingleStationConfig(station: StationLayoutConfig): void {
  const errors: string[] = [];
  const prefix = `[Station:${station.id}]`;

  if (!station.id || !station.name) {
    errors.push(`${prefix} missing id or name`);
  }

  const floorMap = new Map<string, (typeof station.floors)[number]>();
  for (const floor of station.floors) {
    if (floorMap.has(floor.id)) {
      errors.push(`${prefix} duplicate floor id "${floor.id}"`);
    }
    floorMap.set(floor.id, floor);

    if (floor.slabBounds.width <= 0 || floor.slabBounds.depth <= 0) {
      errors.push(`${prefix} floor "${floor.id}" has non-positive slabBounds`);
    }

    for (let i = 0; i < floor.cutouts.length; i++) {
      const cutout = floor.cutouts[i];
      if (cutout.width <= 0 || cutout.depth <= 0) {
        errors.push(`${prefix} floor "${floor.id}" cutout[${i}] has non-positive dimensions`);
      }
      if (!rectContains(floor.slabBounds, cutout)) {
        errors.push(`${prefix} floor "${floor.id}" cutout[${i}] exceeds slabBounds`);
      }
      for (let j = i + 1; j < floor.cutouts.length; j++) {
        if (rectsOverlap(cutout, floor.cutouts[j])) {
          errors.push(
            `${prefix} floor "${floor.id}" cutout[${i}] overlaps cutout[${j}]`,
          );
        }
      }
    }
  }

  const trackMap = new Map<string, (typeof station.tracks)[number]>();
  for (const track of station.tracks) {
    if (trackMap.has(track.id)) {
      errors.push(`${prefix} duplicate track id "${track.id}"`);
    }
    trackMap.set(track.id, track);

    if (!floorMap.has(track.floorId)) {
      errors.push(`${prefix} track "${track.id}" references missing floor "${track.floorId}"`);
    }
    if (track.carCount <= 0 || track.carLength <= 0 || track.trainCapacity <= 0) {
      errors.push(`${prefix} track "${track.id}" has invalid train capacity or dimensions`);
    }
    if (track.headwaySec <= 0 || track.doorPolicy.dwellSec <= 0) {
      errors.push(`${prefix} track "${track.id}" has non-positive headway or dwellSec`);
    }
  }

  for (const platform of station.platforms) {
    if (!floorMap.has(platform.floorId)) {
      errors.push(
        `${prefix} platform "${platform.id}" references missing floor "${platform.floorId}"`,
      );
    }
    if (platform.bounds.width <= 0 || platform.bounds.depth <= 0) {
      errors.push(`${prefix} platform "${platform.id}" has non-positive bounds`);
    }

    for (const edge of platform.psdEdges) {
      const track = trackMap.get(edge.trackId);
      if (!track) {
        errors.push(
          `${prefix} platform "${platform.id}" PSD references missing track "${edge.trackId}"`,
        );
        continue;
      }
      if (track.floorId !== platform.floorId) {
        errors.push(
          `${prefix} platform "${platform.id}" PSD floor "${platform.floorId}" mismatches track "${track.id}" floor "${track.floorId}"`,
        );
      }
      const expectedDoors = getTrainDoorXPositions(track);
      if (expectedDoors.length !== edge.doorXPositions.length) {
        errors.push(
          `${prefix} platform "${platform.id}" PSD door count (${edge.doorXPositions.length}) mismatches track "${track.id}" (${expectedDoors.length})`,
        );
      } else {
        for (let k = 0; k < expectedDoors.length; k++) {
          if (Math.abs(expectedDoors[k] - edge.doorXPositions[k]) > 1e-2) {
            errors.push(
              `${prefix} platform "${platform.id}" PSD door[${k}] (${edge.doorXPositions[k]}) misaligned with train door (${expectedDoors[k]})`,
            );
          }
        }
      }
    }
  }

  for (const link of station.verticalLinks) {
    if (!floorMap.has(link.fromFloor) || !floorMap.has(link.toFloor)) {
      errors.push(
        `${prefix} verticalLink "${link.id}" references unknown floor (${link.fromFloor} -> ${link.toFloor})`,
      );
    }
    if (link.width <= 0) {
      errors.push(`${prefix} verticalLink "${link.id}" has non-positive width`);
    }
    if (link.kind === 'elevator') {
      if ((link.cabCapacity ?? 0) <= 0) {
        errors.push(`${prefix} elevator "${link.id}" must have positive cabCapacity`);
      }
    } else if ((link.capacityPerSec ?? 0) <= 0) {
      errors.push(`${prefix} link "${link.id}" must have positive capacityPerSec`);
    }
  }

  const { crowd } = station;
  if (
    !Number.isFinite(crowd.decayLambda) ||
    crowd.decayLambda <= 0 ||
    !Number.isFinite(crowd.baseDoorWeight) ||
    crowd.baseDoorWeight <= 0 ||
    !Number.isFinite(crowd.overflowGamma) ||
    crowd.overflowGamma < 0 ||
    crowd.offPeakSpawnRate <= 0 ||
    crowd.peakSpawnRate <= 0
  ) {
    errors.push(`${prefix} invalid crowd model parameters`);
  }

  if (errors.length > 0) {
    throw new Error(`Station config validation failed:\n${errors.join('\n')}`);
  }
}

export function assertStationValid(station: StationLayoutConfig): void {
  validateSingleStationConfig(station);
  for (const mode of station.operatingModes ?? []) {
    validateSingleStationConfig(resolveStationMode(station, mode.id));
  }
}

export function assertStationRegistryValid(
  registry: Record<string, StationLayoutConfig>,
): void {
  const entries = Object.values(registry);
  if (entries.length === 0) {
    throw new Error('Station registry cannot be empty');
  }
  for (const station of entries) {
    assertStationValid(station);
  }
}
