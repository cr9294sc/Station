const CELL_SIZE = 0.75;
const INV_CELL_SIZE = 1 / CELL_SIZE;

function packCellKey(floorIndex: number, cx: number, cz: number): number {
  // Coordinates are bounded well within +-200m (cell range +-267), so 10-bit offsets avoid collisions.
  return ((floorIndex + 4) << 20) | (((cx + 512) & 0x3ff) << 10) | ((cz + 512) & 0x3ff);
}

export class SpatialHash {
  private readonly cellMap = new Map<number, number>();
  private readonly buckets: number[][] = [];
  private activeBucketCount = 0;

  clear(): void {
    for (let i = 0; i < this.activeBucketCount; i++) {
      this.buckets[i].length = 0;
    }
    this.activeBucketCount = 0;
    this.cellMap.clear();
  }

  insert(agentIndex: number, floorIndex: number, x: number, z: number): void {
    const cx = Math.floor(x * INV_CELL_SIZE);
    const cz = Math.floor(z * INV_CELL_SIZE);
    const key = packCellKey(floorIndex, cx, cz);
    let bucketIdx = this.cellMap.get(key);
    if (bucketIdx === undefined) {
      bucketIdx = this.activeBucketCount++;
      if (bucketIdx >= this.buckets.length) {
        this.buckets.push([]);
      }
      this.cellMap.set(key, bucketIdx);
    }
    this.buckets[bucketIdx].push(agentIndex);
  }

  queryNeighbors(floorIndex: number, x: number, z: number, outIndices: number[]): void {
    outIndices.length = 0;
    const cx = Math.floor(x * INV_CELL_SIZE);
    const cz = Math.floor(z * INV_CELL_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = packCellKey(floorIndex, cx + dx, cz + dz);
        const bucketIdx = this.cellMap.get(key);
        if (bucketIdx === undefined) continue;
        const bucket = this.buckets[bucketIdx];
        for (let i = 0; i < bucket.length; i++) {
          outIndices.push(bucket[i]);
        }
      }
    }
  }
}
