import type { CrowdLevel, StationLayoutConfig, TrackConfig } from '../types/station';
import { clamp, safeDivide } from './math';

export type TrainPhase =
  | 'HEADWAY_WAIT'
  | 'APPROACHING'
  | 'DOOR_PHASE_1'
  | 'DOOR_PHASE_2'
  | 'DWELL'
  | 'DOOR_CLOSING'
  | 'DEPARTING'
  | 'EXPRESS_PASS';

export interface AlightEmitEvent {
  trackId: string;
  floorId: TrackConfig['floorId'];
  doorIndex: number;
  doorX: number;
  alightSide: 'north' | 'south';
}

export interface TrainRuntime {
  readonly track: TrackConfig;
  readonly doorLocalWorldOffsets: number[];
  phase: TrainPhase;
  x: number;
  speed: number;
  activeDirection: 1 | -1;
  alightDoorOpen: number;
  boardDoorOpen: number;
  phaseElapsed: number;
  dwellElapsed: number;
  carOccupancy: number;
  alightingRemaining: number[];
  alightAccumulator: number[];
  totalToAlight: number;
  totalAlighted: number;
  departedCount: number;
}

const APPROACH_DIST = 68;
const APPROACH_TIME = 4.2;
const DEPART_DIST = 68;
const DEPART_TIME = 3.6;
const DOOR_ANIM_TIME = 0.85;
const EXPRESS_DIST = 84;
const EXPRESS_SPEED = 28;

export class TrainController {
  readonly trains: TrainRuntime[] = [];
  private readonly trainByTrack = new Map<string, TrainRuntime>();

  constructor(
    station: StationLayoutConfig,
    private crowdLevel: CrowdLevel,
    private readonly rng: () => number,
  ) {
    for (let i = 0; i < station.tracks.length; i++) {
      const track = station.tracks[i];
      const doorOffsets = this.computeDoorOffsets(track);
      const runtime: TrainRuntime = {
        track,
        doorLocalWorldOffsets: doorOffsets,
        phase: 'HEADWAY_WAIT',
        x: (track.stopX ?? 0) - track.direction * APPROACH_DIST,
        speed: 0,
        activeDirection: track.direction,
        alightDoorOpen: 0,
        boardDoorOpen: 0,
        phaseElapsed: 0,
        dwellElapsed: 0,
        carOccupancy: Math.round(track.trainCapacity * 0.45),
        alightingRemaining: new Array<number>(doorOffsets.length).fill(0),
        alightAccumulator: new Array<number>(doorOffsets.length).fill(0),
        totalToAlight: 0,
        totalAlighted: 0,
        departedCount: 0,
      };
      this.trains.push(runtime);
      this.trainByTrack.set(track.id, runtime);
    }

    // Stagger initial phases so one train arrives shortly after Frame 0 while others follow.
    for (let i = 0; i < this.trains.length; i++) {
      const tr = this.trains[i];
      if (tr.track.serviceType === 'express') {
        const waitDur = this.getHeadwayWaitDuration(tr.track);
        tr.phase = 'HEADWAY_WAIT';
        tr.phaseElapsed = Math.max(0, waitDur - Math.max(1.5, tr.track.initialPhaseSec));
      } else if (i === 0) {
        tr.phase = 'APPROACHING';
        tr.phaseElapsed = clamp(tr.track.initialPhaseSec * 0.6, 0.8, APPROACH_TIME - 1.2);
      } else {
        const waitTotal = this.getHeadwayWaitDuration(tr.track);
        tr.phase = 'HEADWAY_WAIT';
        tr.phaseElapsed = clamp(waitTotal - tr.track.initialPhaseSec, 0, waitTotal);
      }
    }
  }

  setCrowdLevel(level: CrowdLevel): void {
    this.crowdLevel = level;
  }

  getTrain(trackId: string): TrainRuntime | undefined {
    return this.trainByTrack.get(trackId);
  }

  canBoardDoor(trackId: string, doorIndex?: number): boolean {
    const tr = this.trainByTrack.get(trackId);
    if (!tr) return false;
    if (tr.track.doorPolicy.boardSide === 'none') return false;
    if (tr.carOccupancy >= tr.track.trainCapacity) return false;
    if (
      tr.phase !== 'DOOR_PHASE_2' &&
      tr.phase !== 'DWELL' &&
      tr.phase !== 'DOOR_PHASE_1'
    ) {
      return false;
    }
    if (tr.boardDoorOpen < 0.72) return false;

    if (tr.track.doorPolicy.boardSide !== tr.track.doorPolicy.alightSide) {
      return true;
    }
    if (
      doorIndex !== undefined &&
      (tr.alightingRemaining[doorIndex] ?? 0) > 0 &&
      tr.dwellElapsed < tr.track.doorPolicy.dwellSec - 3.5
    ) {
      return false;
    }
    const alightFraction = safeDivide(tr.totalAlighted, tr.totalToAlight, 1);
    return alightFraction >= 0.6 || tr.dwellElapsed >= 1.2;
  }

  recordBoarding(trackId: string): boolean {
    const tr = this.trainByTrack.get(trackId);
    if (!tr || tr.carOccupancy >= tr.track.trainCapacity) return false;
    tr.carOccupancy += 1;
    return true;
  }

  step(dt: number, onAlight: (ev: AlightEmitEvent) => void): void {
    for (const tr of this.trains) {
      this.stepTrain(tr, dt, onAlight);
    }
  }

  private stepTrain(
    tr: TrainRuntime,
    dt: number,
    onAlight: (ev: AlightEmitEvent) => void,
  ): void {
    const stopX = tr.track.stopX ?? 0;
    tr.phaseElapsed += dt;

    switch (tr.phase) {
      case 'HEADWAY_WAIT': {
        tr.x = stopX - tr.activeDirection * APPROACH_DIST;
        tr.speed = 0;
        tr.alightDoorOpen = 0;
        tr.boardDoorOpen = 0;
        const waitDur = this.getHeadwayWaitDuration(tr.track);
        if (tr.phaseElapsed >= waitDur) {
          tr.phaseElapsed = 0;
          if (tr.track.serviceType === 'express') {
            tr.phase = 'EXPRESS_PASS';
            tr.x = -tr.activeDirection * EXPRESS_DIST;
          } else {
            tr.phase = 'APPROACHING';
          }
        }
        break;
      }

      case 'EXPRESS_PASS': {
        tr.speed = EXPRESS_SPEED;
        tr.x += tr.activeDirection * EXPRESS_SPEED * dt;
        if (Math.abs(tr.x) >= EXPRESS_DIST) {
          tr.phase = 'HEADWAY_WAIT';
          tr.phaseElapsed = 0;
          tr.speed = 0;
        }
        break;
      }

      case 'APPROACHING': {
        const u = clamp(tr.phaseElapsed / APPROACH_TIME, 0, 1);
        const inv = 1 - u;
        const ease = 1 - inv * inv * inv;
        const startX = stopX - tr.activeDirection * APPROACH_DIST;
        tr.x = startX + (stopX - startX) * ease;
        tr.speed = ((3 * inv * inv) / APPROACH_TIME) * APPROACH_DIST;
        if (u >= 1) {
          tr.x = stopX;
          tr.speed = 0;
          this.beginDocking(tr);
        }
        break;
      }

      case 'DOOR_PHASE_1': {
        tr.dwellElapsed += dt;
        tr.alightDoorOpen = clamp(tr.phaseElapsed / DOOR_ANIM_TIME, 0, 1);
        if (tr.track.doorPolicy.boardOpenDelaySec <= 0) {
          tr.boardDoorOpen = tr.alightDoorOpen;
        } else {
          tr.boardDoorOpen = 0;
        }
        this.emitAlightingPassengers(tr, dt, onAlight);

        const delay = tr.track.doorPolicy.boardOpenDelaySec;
        if (delay > 0 && tr.phaseElapsed >= delay) {
          tr.phase = 'DOOR_PHASE_2';
          tr.phaseElapsed = 0;
        } else if (delay <= 0 && tr.phaseElapsed >= DOOR_ANIM_TIME) {
          tr.phase = 'DWELL';
          tr.phaseElapsed = 0;
        }
        break;
      }

      case 'DOOR_PHASE_2': {
        tr.dwellElapsed += dt;
        tr.alightDoorOpen = 1;
        tr.boardDoorOpen = clamp(tr.phaseElapsed / DOOR_ANIM_TIME, 0, 1);
        this.emitAlightingPassengers(tr, dt, onAlight);
        if (tr.phaseElapsed >= DOOR_ANIM_TIME) {
          tr.boardDoorOpen = 1;
          tr.phase = 'DWELL';
          tr.phaseElapsed = 0;
        }
        break;
      }

      case 'DWELL': {
        tr.dwellElapsed += dt;
        tr.alightDoorOpen = 1;
        tr.boardDoorOpen = 1;
        this.emitAlightingPassengers(tr, dt, onAlight);
        if (tr.dwellElapsed >= tr.track.doorPolicy.dwellSec) {
          tr.phase = 'DOOR_CLOSING';
          tr.phaseElapsed = 0;
        }
        break;
      }

      case 'DOOR_CLOSING': {
        const u = clamp(tr.phaseElapsed / DOOR_ANIM_TIME, 0, 1);
        tr.alightDoorOpen = 1 - u;
        tr.boardDoorOpen = 1 - u;
        if (u >= 1) {
          tr.alightDoorOpen = 0;
          tr.boardDoorOpen = 0;
          tr.phase = 'DEPARTING';
          tr.phaseElapsed = 0;
          if (tr.track.serviceType === 'turnback') {
            tr.activeDirection = (tr.activeDirection === 1 ? -1 : 1) as 1 | -1;
          }
        }
        break;
      }

      case 'DEPARTING': {
        const u = clamp(tr.phaseElapsed / DEPART_TIME, 0, 1);
        const ease = u * u * u;
        tr.x = stopX + tr.activeDirection * DEPART_DIST * ease;
        tr.speed = ((3 * u * u) / DEPART_TIME) * DEPART_DIST;
        if (u >= 1) {
          tr.phase = 'HEADWAY_WAIT';
          tr.phaseElapsed = 0;
          tr.speed = 0;
          tr.departedCount += 1;
          if (tr.track.serviceType === 'turnback') {
            // Reset incoming direction so the next turnback train enters from the open end.
            tr.activeDirection = tr.track.direction;
          }
          const loadFactor = this.crowdLevel === 'peak' ? 0.68 : 0.35;
          tr.carOccupancy = Math.round(
            tr.track.trainCapacity * (loadFactor + this.rng() * 0.16),
          );
        }
        break;
      }
    }
  }

  private beginDocking(tr: TrainRuntime): void {
    tr.phase = 'DOOR_PHASE_1';
    tr.phaseElapsed = 0;
    tr.dwellElapsed = 0;
    tr.totalAlighted = 0;

    const policy = tr.track.doorPolicy;
    if (policy.alightSide === 'none') {
      tr.totalToAlight = 0;
      tr.alightingRemaining.fill(0);
      return;
    }

    const baseTotal =
      this.crowdLevel === 'peak'
        ? 44 + Math.floor(this.rng() * 18)
        : 16 + Math.floor(this.rng() * 10);

    // Distribute alighting passengers slightly heavier near middle cars.
    const doorCount = tr.doorLocalWorldOffsets.length;
    let remainingSum = 0;
    const weights: number[] = [];
    for (let i = 0; i < doorCount; i++) {
      const distNorm = Math.abs(i - (doorCount - 1) / 2) / Math.max(1, doorCount / 2);
      weights.push(1.25 - 0.5 * distNorm);
    }
    const weightTotal = weights.reduce((a, b) => a + b, 0);

    for (let i = 0; i < doorCount; i++) {
      const count = Math.max(
        1,
        Math.round((baseTotal * weights[i]) / Math.max(1e-4, weightTotal)),
      );
      tr.alightingRemaining[i] = count;
      tr.alightAccumulator[i] = 0.35;
      remainingSum += count;
    }

    tr.totalToAlight = remainingSum;
    tr.carOccupancy = Math.max(0, tr.carOccupancy - remainingSum);
  }

  private emitAlightingPassengers(
    tr: TrainRuntime,
    dt: number,
    onAlight: (ev: AlightEmitEvent) => void,
  ): void {
    if (tr.alightDoorOpen < 0.65) return;
    const rawSide = tr.track.doorPolicy.alightSide;
    if (rawSide === 'none') return;

    const emitRatePerDoor = this.crowdLevel === 'peak' ? 2.4 : 1.5;
    const stopX = tr.track.stopX ?? 0;

    for (let i = 0; i < tr.doorLocalWorldOffsets.length; i++) {
      if (tr.alightingRemaining[i] <= 0) continue;
      tr.alightAccumulator[i] += emitRatePerDoor * dt;
      while (tr.alightAccumulator[i] >= 1 && tr.alightingRemaining[i] > 0) {
        tr.alightAccumulator[i] -= 1;
        tr.alightingRemaining[i] -= 1;
        tr.totalAlighted += 1;
        const side: 'north' | 'south' =
          rawSide === 'both' ? (i % 2 === 0 ? 'north' : 'south') : rawSide;
        onAlight({
          trackId: tr.track.id,
          floorId: tr.track.floorId,
          doorIndex: i,
          doorX: stopX + tr.doorLocalWorldOffsets[i],
          alightSide: side,
        });
      }
    }
  }

  private computeDoorOffsets(track: TrackConfig): number[] {
    const totalLen =
      track.carCount * track.carLength + (track.carCount - 1) * track.carGap;
    const firstCenter = -totalLen / 2 + track.carLength / 2;
    const out: number[] = [];
    for (let c = 0; c < track.carCount; c++) {
      const center = firstCenter + c * (track.carLength + track.carGap);
      for (const local of track.doorLocalOffsets) {
        out.push(center + local);
      }
    }
    return out.sort((a, b) => a - b);
  }

  private getHeadwayWaitDuration(track: TrackConfig): number {
    const activeCycle =
      APPROACH_TIME + track.doorPolicy.dwellSec + DOOR_ANIM_TIME + DEPART_TIME;
    return Math.max(2.0, track.headwaySec - activeCycle);
  }
}
