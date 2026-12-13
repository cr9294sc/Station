import { describe, expect, it } from 'vitest';
import { getStationConfig, STATION_LIST, STATION_REGISTRY } from '../src/data';
import { CrowdEngine, MAX_AGENTS } from '../src/simulation/CrowdEngine';

describe('CrowdEngine simulation', () => {
  it('prefills escalator-concentrated queues on Frame 0', () => {
    const engine = new CrowdEngine(STATION_REGISTRY.island, 'peak');
    const stats = engine.getStats();

    expect(stats.waitingCount).toBeGreaterThan(80);
    expect(stats.totalActive).toBeGreaterThan(95);

    const group = engine.doorGroups[0];
    const minDist = Math.min(...group.anchors.map((a) => a.nearestDownDistance));
    const maxDist = Math.max(...group.anchors.map((a) => a.nearestDownDistance));
    const nearDoors = group.anchors
      .map((a, idx) => ({ dist: a.nearestDownDistance, count: group.queueCounts[idx] }))
      .sort((a, b) => a.dist - b.dist);

    expect(maxDist).toBeGreaterThan(minDist);
    const nearAvg = (nearDoors[0].count + nearDoors[1].count) / 2;
    const farAvg =
      (nearDoors[nearDoors.length - 1].count + nearDoors[nearDoors.length - 2].count) / 2;
    expect(nearAvg).toBeGreaterThan(farAvg);
  });

  it('maintains finite positions and floor bounds across 600 fixed steps on all 8 stations', () => {
    for (const station of STATION_LIST) {
      const engine = new CrowdEngine(station, 'peak');
      for (let i = 0; i < 600; i++) {
        engine.step(1 / 60);
      }

      const maxHalfW = Math.max(...station.floors.map((f) => Math.abs(f.slabBounds.x) + f.slabBounds.width / 2));
      const maxHalfD = Math.max(...station.floors.map((f) => Math.abs(f.slabBounds.z) + f.slabBounds.depth / 2));

      for (let i = 0; i < MAX_AGENTS; i++) {
        const a = engine.agents[i];
        if (!a.active) continue;
        expect(Number.isFinite(a.x)).toBe(true);
        expect(Number.isFinite(a.y)).toBe(true);
        expect(Number.isFinite(a.z)).toBe(true);
        expect(Number.isFinite(a.vx)).toBe(true);
        expect(Number.isFinite(a.vz)).toBe(true);
        expect(Math.abs(a.x)).toBeLessThanOrEqual(maxHalfW + 2);
        expect(Math.abs(a.z)).toBeLessThanOrEqual(maxHalfD + 2);
      }

      const stats = engine.getStats();
      expect(stats.totalActive).toBeGreaterThan(0);
    }
  });

  it('demonstrates faster boarding / lower waiting buildup on Spanish station than Island under identical peak demand', () => {
    const island = new CrowdEngine(STATION_REGISTRY.island, 'peak');
    const spanish = new CrowdEngine(STATION_REGISTRY.spanish, 'peak');

    let islandWaitSum = 0;
    let spanishWaitSum = 0;
    let samples = 0;

    for (let s = 0; s < 1800; s++) {
      island.step(1 / 30);
      spanish.step(1 / 30);
      if (s >= 600 && s % 30 === 0) {
        islandWaitSum += island.getStats().waitingCount;
        spanishWaitSum += spanish.getStats().waitingCount;
        samples++;
      }
    }

    const islandAvgWaiting = islandWaitSum / samples;
    const spanishAvgWaiting = spanishWaitSum / samples;
    expect(spanishAvgWaiting).toBeLessThan(islandAvgWaiting);
  });

  it('emits active alighting, inbound, and transfer flows across all 8 stations', () => {
    for (const station of STATION_LIST) {
      const engine = new CrowdEngine(station, 'peak');
      let maxAlighting = 0;
      let maxConcourse = 0;
      let maxTransfer = 0;

      for (let s = 0; s < 1800; s++) {
        engine.step(1 / 30);
        const st = engine.getStats();
        if (st.alightingCount > maxAlighting) maxAlighting = st.alightingCount;
        if (st.concourseCount > maxConcourse) maxConcourse = st.concourseCount;
        if (st.transferCount > maxTransfer) maxTransfer = st.transferCount;
      }

      expect(maxAlighting).toBeGreaterThan(20);
      expect(maxConcourse).toBeGreaterThan(15);
      expect(maxTransfer).toBeGreaterThan(0);
    }
  }, 15000);

  it('supports multi-hop B1<->B2<->B3 circulation on stacked_side and operating modes on dual_island', () => {
    const stacked = new CrowdEngine(STATION_REGISTRY.stacked_side, 'peak');
    for (let s = 0; s < 1200; s++) {
      stacked.step(1 / 30);
    }
    let b2Count = 0;
    let b3Count = 0;
    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = stacked.agents[i];
      if (!a.active) continue;
      if (a.floorId === 'B2') b2Count++;
      if (a.floorId === 'B3') b3Count++;
    }
    expect(b2Count).toBeGreaterThan(10);
    expect(b3Count).toBeGreaterThan(10);

    const expressCfg = getStationConfig('dual_island', 'express_overtaking');
    const expressEngine = new CrowdEngine(expressCfg, 'peak');
    // Only outer local tracks should have boarding door groups; express inner tracks have none.
    expect(expressEngine.doorGroups.map((g) => g.trackId).sort()).toEqual([
      'track-outer-n',
      'track-outer-s',
    ]);
  });

  it('prevents vertical-link deadlocks and keeps elevators cycling frequently over 120s peak on all 8 stations', () => {
    for (const station of STATION_LIST) {
      const engine = new CrowdEngine(station, 'peak');

      for (let s = 0; s < 3150; s++) {
        engine.step(1 / 30);
      }

      const tracked = new Map<
        number,
        { x: number; z: number; state: string; linkId: string | null }
      >();
      for (let i = 0; i < MAX_AGENTS; i++) {
        const a = engine.agents[i];
        if (!a.active) continue;
        if (
          a.state === 'WALK_TO_VERTICAL' ||
          a.state === 'WALK_TO_UP_VERTICAL' ||
          a.state === 'WAIT_ELEVATOR'
        ) {
          tracked.set(i, { x: a.x, z: a.z, state: a.state, linkId: a.activeLinkId });
        }
      }

      for (let s = 0; s < 450; s++) {
        engine.step(1 / 30);
      }

      let stuckCount = 0;
      for (const [idx, prev] of tracked.entries()) {
        const cur = engine.agents[idx];
        if (!cur.active) continue;
        if (cur.state === prev.state && cur.activeLinkId === prev.linkId) {
          const moved = Math.hypot(cur.x - prev.x, cur.z - prev.z);
          if (moved < 0.6) {
            stuckCount++;
          }
        }
      }
      expect(stuckCount, `stuck agents on station ${station.id}`).toBe(0);

      for (const el of engine.elevators.elevators) {
        expect(
          el.completedTrips,
          `elevator ${el.link.id} on ${station.id}`,
        ).toBeGreaterThanOrEqual(4);
      }
    }
  }, 20000);
});
