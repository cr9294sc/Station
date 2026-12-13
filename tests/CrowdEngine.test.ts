import { describe, expect, it } from 'vitest';
import { STATION_LIST, STATION_REGISTRY } from '../src/data';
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
    const nearAvg =
      (nearDoors[0].count + nearDoors[1].count) / 2;
    const farAvg =
      (nearDoors[nearDoors.length - 1].count + nearDoors[nearDoors.length - 2].count) / 2;
    expect(nearAvg).toBeGreaterThan(farAvg);
  });

  it('maintains finite positions and valid bounds across 600 fixed steps on all P1 stations', () => {
    for (const station of STATION_LIST) {
      const engine = new CrowdEngine(station, 'peak');
      for (let i = 0; i < 600; i++) {
        engine.step(1 / 60);
      }

      for (let i = 0; i < MAX_AGENTS; i++) {
        const a = engine.agents[i];
        if (!a.active) continue;
        expect(Number.isFinite(a.x)).toBe(true);
        expect(Number.isFinite(a.y)).toBe(true);
        expect(Number.isFinite(a.z)).toBe(true);
        expect(Number.isFinite(a.vx)).toBe(true);
        expect(Number.isFinite(a.vz)).toBe(true);
        expect(Math.abs(a.x)).toBeLessThanOrEqual(26);
        expect(Math.abs(a.z)).toBeLessThanOrEqual(15);
      }

      const stats = engine.getStats();
      expect(stats.totalActive).toBeGreaterThan(0);
    }
  });

  it('demonstrates faster boarding / lower wait time on Spanish station than Island under identical peak demand', () => {
    const island = new CrowdEngine(STATION_REGISTRY.island, 'peak');
    const spanish = new CrowdEngine(STATION_REGISTRY.spanish, 'peak');

    let islandWaitSum = 0;
    let spanishWaitSum = 0;
    let samples = 0;

    // Simulate 60 seconds at 1/30s steps across two full train headways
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

  it('emits active alighting, inbound, and transfer flows across all P1 stations', () => {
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
  });

  it('prevents vertical-link deadlocks and keeps elevators cycling frequently over 120s peak', () => {
    for (const station of STATION_LIST) {
      const engine = new CrowdEngine(station, 'peak');

      // Run 105s warmup, snapshot positions, then run 15s more to verify nobody is permanently pinned
      for (let s = 0; s < 3150; s++) {
        engine.step(1 / 30);
      }

      const tracked = new Map<number, { x: number; z: number; state: string; linkId: string | null }>();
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
      expect(stuckCount).toBe(0);

      for (const el of engine.elevators.elevators) {
        expect(el.completedTrips).toBeGreaterThanOrEqual(4);
      }
    }
  });
});
