import { describe, expect, it } from 'vitest';
import { SpatialHash } from '../src/simulation/SpatialHash';

describe('SpatialHash', () => {
  it('finds neighbors across cell boundaries on the same floor and isolates other floors', () => {
    const hash = new SpatialHash();
    hash.insert(0, 1, 0.74, 0.74);
    hash.insert(1, 1, 0.76, 0.76);
    hash.insert(2, 1, 10.0, 10.0);
    hash.insert(3, 0, 0.75, 0.75);

    const neighbors: number[] = [];
    hash.queryNeighbors(1, 0.74, 0.74, neighbors);

    expect(neighbors).toContain(0);
    expect(neighbors).toContain(1);
    expect(neighbors).not.toContain(2);
    expect(neighbors).not.toContain(3);

    hash.clear();
    hash.queryNeighbors(1, 0.74, 0.74, neighbors);
    expect(neighbors).toHaveLength(0);
  });
});
