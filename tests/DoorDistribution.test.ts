import { describe, expect, it } from 'vitest';
import {
  buildDoorAnchors,
  computeDynamicDoorWeights,
  sampleDoorIndex,
} from '../src/simulation/DoorDistribution';
import { createSeededRng, safeDivide } from '../src/simulation/math';

describe('DoorDistribution and math guards', () => {
  it('guards divisors against zero and non-finite inputs', () => {
    expect(safeDivide(10, 0, -1)).toBe(-1);
    expect(safeDivide(Number.NaN, 2, 0)).toBe(0);
    expect(safeDivide(10, Number.POSITIVE_INFINITY, 5)).toBe(5);
    expect(safeDivide(9, 3, 0)).toBe(3);
  });

  it('assigns strictly higher base weight to doors closer to downward escalators', () => {
    const doors = [
      { x: -18, z: 4.2 },
      { x: -12.5, z: 4.2 },
      { x: 0, z: 4.2 },
    ];
    const downEntries: Array<[number, number]> = [[-12.5, 0]];
    const anchors = buildDoorAnchors(doors, downEntries, {
      decayLambda: 0.16,
      baseDoorWeight: 0.06,
    });

    expect(anchors[1].baseWeight).toBeGreaterThan(anchors[0].baseWeight);
    expect(anchors[0].baseWeight).toBeGreaterThan(anchors[2].baseWeight);
    expect(anchors[2].baseWeight).toBeGreaterThan(0.06);
  });

  it('shifts probability toward adjacent doors when nearest door queue overflows', () => {
    const anchors = buildDoorAnchors(
      [
        { x: -12.5, z: 4.2 },
        { x: -9.5, z: 4.2 },
      ],
      [[-12.5, 0]],
      { decayLambda: 0.16, baseDoorWeight: 0.06 },
    );

    const balancedWeights = computeDynamicDoorWeights(anchors, [0, 0], 1.0);
    const congestedWeights = computeDynamicDoorWeights(anchors, [24, 0], 1.0);

    expect(balancedWeights[0]).toBeGreaterThan(balancedWeights[1]);
    expect(congestedWeights[0]).toBeLessThan(congestedWeights[1]);
  });

  it('samples valid door indices deterministically with a seeded RNG', () => {
    const anchors = buildDoorAnchors(
      [
        { x: -10, z: 4 },
        { x: 0, z: 4 },
        { x: 10, z: 4 },
      ],
      [[0, 0]],
      { decayLambda: 0.16, baseDoorWeight: 0.06 },
    );
    const rng = createSeededRng(42);
    const counts = [0, 0, 0];
    for (let i = 0; i < 300; i++) {
      const idx = sampleDoorIndex(anchors, [0, 0, 0], 1.0, rng);
      counts[idx]++;
    }
    expect(counts[1]).toBeGreaterThan(counts[0]);
    expect(counts[1]).toBeGreaterThan(counts[2]);
  });
});
