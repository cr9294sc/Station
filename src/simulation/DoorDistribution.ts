import type { CrowdModelConfig } from '../types/station';
import { safeDivide } from './math';

export interface DoorAnchor {
  doorIndex: number;
  x: number;
  z: number;
  nearestDownDistance: number;
  baseWeight: number;
}

export const COMFORT_QUEUE_PER_DOOR = 7;

export function buildDoorAnchors(
  doorPositions: Array<{ x: number; z: number }>,
  downEntryPoints: Array<[number, number]>,
  crowd: Pick<CrowdModelConfig, 'decayLambda' | 'baseDoorWeight'>,
): DoorAnchor[] {
  return doorPositions.map((door, doorIndex) => {
    let minDist = Infinity;
    for (const [vx, vz] of downEntryPoints) {
      const dist = Math.hypot(door.x - vx, door.z - vz);
      if (dist < minDist) {
        minDist = dist;
      }
    }
    if (!Number.isFinite(minDist)) {
      minDist = 0;
    }
    const baseWeight = Math.exp(-crowd.decayLambda * minDist) + crowd.baseDoorWeight;
    return {
      doorIndex,
      x: door.x,
      z: door.z,
      nearestDownDistance: minDist,
      baseWeight,
    };
  });
}

export function computeDynamicDoorWeights(
  anchors: readonly DoorAnchor[],
  queueCounts: readonly number[],
  overflowGamma: number,
  comfortSize = COMFORT_QUEUE_PER_DOOR,
): number[] {
  const weights = new Array<number>(anchors.length);
  for (let i = 0; i < anchors.length; i++) {
    const q = Math.max(0, queueCounts[i] ?? 0);
    const ratio = safeDivide(q, comfortSize, 0);
    const denom = 1 + overflowGamma * ratio * ratio;
    weights[i] = safeDivide(anchors[i].baseWeight, denom, anchors[i].baseWeight);
  }
  return weights;
}

export function sampleDoorIndex(
  anchors: readonly DoorAnchor[],
  queueCounts: readonly number[],
  overflowGamma: number,
  rng: () => number,
): number {
  if (anchors.length === 0) return 0;
  const weights = computeDynamicDoorWeights(anchors, queueCounts, overflowGamma);
  let total = 0;
  for (let i = 0; i < weights.length; i++) {
    total += weights[i];
  }
  if (total <= 0 || !Number.isFinite(total)) {
    return Math.min(anchors.length - 1, Math.floor(rng() * anchors.length));
  }
  let target = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i];
    if (target <= 0) {
      return i;
    }
  }
  return anchors.length - 1;
}
