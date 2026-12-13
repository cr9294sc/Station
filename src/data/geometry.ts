import type { Rect2D, TrackConfig } from '../types/station';

export const STANDARD_CAR_LENGTH = 10.5;
export const STANDARD_CAR_GAP = 0.5;
export const STANDARD_DOOR_OFFSETS: readonly number[] = [-3.2, 0, 3.2];

export function getTrainTotalLength(
  carCount: number,
  carLength: number,
  carGap: number,
): number {
  if (carCount <= 0) return 0;
  return carCount * carLength + (carCount - 1) * carGap;
}

export function getCarCenterX(
  carIndex: number,
  carCount: number,
  carLength: number,
  carGap: number,
  trainCenterX = 0,
): number {
  const totalLen = getTrainTotalLength(carCount, carLength, carGap);
  const firstCenter = -totalLen / 2 + carLength / 2;
  return trainCenterX + firstCenter + carIndex * (carLength + carGap);
}

export function getTrainDoorXPositions(
  track: Pick<TrackConfig, 'carCount' | 'carLength' | 'carGap' | 'doorLocalOffsets' | 'stopX'>,
): number[] {
  const stopX = track.stopX ?? 0;
  const positions: number[] = [];
  for (let c = 0; c < track.carCount; c++) {
    const carCenter = getCarCenterX(c, track.carCount, track.carLength, track.carGap, stopX);
    for (const offset of track.doorLocalOffsets) {
      positions.push(Number((carCenter + offset).toFixed(4)));
    }
  }
  return positions.sort((a, b) => a - b);
}

export function rectEdges(rect: Rect2D) {
  const halfW = rect.width / 2;
  const halfD = rect.depth / 2;
  return {
    minX: rect.x - halfW,
    maxX: rect.x + halfW,
    minZ: rect.z - halfD,
    maxZ: rect.z + halfD,
  };
}

export function rectsOverlap(a: Rect2D, b: Rect2D, epsilon = 1e-4): boolean {
  const ea = rectEdges(a);
  const eb = rectEdges(b);
  return (
    ea.minX < eb.maxX - epsilon &&
    ea.maxX > eb.minX + epsilon &&
    ea.minZ < eb.maxZ - epsilon &&
    ea.maxZ > eb.minZ + epsilon
  );
}

export function rectContains(outer: Rect2D, inner: Rect2D, epsilon = 1e-4): boolean {
  const eo = rectEdges(outer);
  const ei = rectEdges(inner);
  return (
    ei.minX >= eo.minX - epsilon &&
    ei.maxX <= eo.maxX + epsilon &&
    ei.minZ >= eo.minZ - epsilon &&
    ei.maxZ <= eo.maxZ + epsilon
  );
}

export function isPointInRect(x: number, z: number, rect: Rect2D, margin = 0): boolean {
  const halfW = Math.max(0, rect.width / 2 - margin);
  const halfD = Math.max(0, rect.depth / 2 - margin);
  return x >= rect.x - halfW && x <= rect.x + halfW && z >= rect.z - halfD && z <= rect.z + halfD;
}

export function clampPointToRect(
  x: number,
  z: number,
  rect: Rect2D,
  margin = 0.35,
): [number, number] {
  const halfW = Math.max(0.1, rect.width / 2 - margin);
  const halfD = Math.max(0.1, rect.depth / 2 - margin);
  const cx = Math.min(rect.x + halfW, Math.max(rect.x - halfW, x));
  const cz = Math.min(rect.z + halfD, Math.max(rect.z - halfD, z));
  return [cx, cz];
}
