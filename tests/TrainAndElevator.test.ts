import { describe, expect, it } from 'vitest';
import { STATION_REGISTRY } from '../src/data';
import { ElevatorController } from '../src/simulation/ElevatorController';
import { createSeededRng } from '../src/simulation/math';
import { TrainController } from '../src/simulation/TrainController';

describe('TrainController and ElevatorController', () => {
  it('opens outer alighting doors before center boarding doors on Spanish station', () => {
    const spanish = STATION_REGISTRY.spanish;
    const tc = new TrainController(spanish, 'peak', createSeededRng(10));
    const trackN = tc.getTrain('track-n')!;

    let sawAlightOnlyPhase = false;
    let sawBothOpenPhase = false;

    for (let i = 0; i < 400; i++) {
      tc.step(0.05, () => {});
      if (trackN.alightDoorOpen > 0.5 && trackN.boardDoorOpen === 0) {
        sawAlightOnlyPhase = true;
      }
      if (trackN.alightDoorOpen > 0.9 && trackN.boardDoorOpen > 0.9) {
        sawBothOpenPhase = true;
        break;
      }
    }

    expect(sawAlightOnlyPhase).toBe(true);
    expect(sawBothOpenPhase).toBe(true);
  });

  it('enforces elevator cabCapacity=8 and completes bidirectional trips', () => {
    const island = STATION_REGISTRY.island;
    const ec = new ElevatorController(island);
    const boarded: number[] = [];
    const arrived: Array<{ idx: number; atBottom: boolean }> = [];

    for (let i = 0; i < 10; i++) {
      ec.enqueue('elev-c', i, true);
    }

    for (let step = 0; step < 300; step++) {
      ec.step(
        0.05,
        (idx) => boarded.push(idx),
        (idx, _linkId, atBottom) => arrived.push({ idx, atBottom }),
      );
    }

    // First batch must cap at 8, then remaining 2 ride on the subsequent cycle
    expect(boarded.slice(0, 8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(arrived.filter((a) => !a.atBottom).length).toBeGreaterThanOrEqual(8);
    expect(ec.getElevator('elev-c')!.completedTrips).toBeGreaterThanOrEqual(2);
  });
});
