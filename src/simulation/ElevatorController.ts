import type { FloorId, StationLayoutConfig, VerticalLinkConfig } from '../types/station';
import { clamp } from './math';

export type ElevatorState =
  | 'IDLE_BOTTOM'
  | 'LOADING_BOTTOM'
  | 'MOVING_UP'
  | 'UNLOADING_TOP'
  | 'LOADING_TOP'
  | 'IDLE_TOP'
  | 'MOVING_DOWN'
  | 'UNLOADING_BOTTOM';

export interface ElevatorRuntime {
  readonly link: VerticalLinkConfig;
  readonly bottomY: number;
  readonly topY: number;
  readonly cabCapacity: number;
  state: ElevatorState;
  cabY: number;
  doorOpen: number;
  stateTimer: number;
  completedTrips: number;
  waitingBottom: number[];
  waitingTop: number[];
  riders: number[];
}

const LOAD_WAIT_SEC = 1.25;
const QUICK_DEPART_SEC = 0.55;
const UNLOAD_WAIT_SEC = 0.65;
const TRAVEL_SEC = 2.0;

export class ElevatorController {
  readonly elevators: ElevatorRuntime[] = [];
  private readonly byLinkId = new Map<string, ElevatorRuntime>();

  constructor(station: StationLayoutConfig) {
    const floorElev = new Map<FloorId, number>();
    for (const f of station.floors) {
      floorElev.set(f.id, f.elevationY);
    }

    for (const link of station.verticalLinks) {
      if (link.kind !== 'elevator') continue;
      const fromY = floorElev.get(link.fromFloor) ?? 0;
      const toY = floorElev.get(link.toFloor) ?? 3.8;
      const bottomY = Math.min(fromY, toY);
      const topY = Math.max(fromY, toY);
      const runtime: ElevatorRuntime = {
        link,
        bottomY,
        topY,
        cabCapacity: link.cabCapacity ?? 8,
        state: 'IDLE_BOTTOM',
        cabY: bottomY,
        doorOpen: 0,
        stateTimer: 0,
        completedTrips: 0,
        waitingBottom: [],
        waitingTop: [],
        riders: [],
      };
      this.elevators.push(runtime);
      this.byLinkId.set(link.id, runtime);
    }
  }

  getElevator(linkId: string): ElevatorRuntime | undefined {
    return this.byLinkId.get(linkId);
  }

  enqueue(linkId: string, agentIndex: number, atBottom: boolean): void {
    const el = this.byLinkId.get(linkId);
    if (!el) return;
    const queue = atBottom ? el.waitingBottom : el.waitingTop;
    if (!queue.includes(agentIndex) && !el.riders.includes(agentIndex)) {
      queue.push(agentIndex);
    }
  }

  getQueuePosition(
    linkId: string,
    agentIndex: number,
    atBottom: boolean,
  ): [number, number] | null {
    const el = this.byLinkId.get(linkId);
    if (!el) return null;
    const queue = atBottom ? el.waitingBottom : el.waitingTop;
    const order = Math.max(0, queue.indexOf(agentIndex));
    const basePos = atBottom ? el.link.bottomPos : el.link.topPos;
    const landingX = basePos[0] + el.link.width / 2 + 0.8;
    const col = order % 3;
    const row = Math.floor(order / 3);
    return [landingX + row * 0.44, basePos[1] + (col - 1) * 0.44];
  }

  getRiderSlot(linkId: string, agentIndex: number): [number, number] | null {
    const el = this.byLinkId.get(linkId);
    if (!el) return null;
    const slot = Math.max(0, el.riders.indexOf(agentIndex));
    const col = slot % 3;
    const row = Math.floor(slot / 3);
    return [
      el.link.bottomPos[0] + (col - 1) * 0.34,
      el.link.bottomPos[1] + (row - 0.8) * 0.36,
    ];
  }

  step(
    dt: number,
    onBoarded: (agentIndex: number, linkId: string, atBottom: boolean) => void,
    onArrived: (agentIndex: number, linkId: string, atBottom: boolean) => void,
  ): void {
    for (const el of this.elevators) {
      this.stepElevator(el, dt, onBoarded, onArrived);
    }
  }

  private stepElevator(
    el: ElevatorRuntime,
    dt: number,
    onBoarded: (agentIndex: number, linkId: string, atBottom: boolean) => void,
    onArrived: (agentIndex: number, linkId: string, atBottom: boolean) => void,
  ): void {
    el.stateTimer += dt;

    switch (el.state) {
      case 'IDLE_BOTTOM': {
        el.cabY = el.bottomY;
        el.doorOpen = 0;
        if (el.waitingBottom.length > 0) {
          el.state = 'LOADING_BOTTOM';
          el.stateTimer = 0;
        } else if (el.waitingTop.length > 0) {
          el.state = 'MOVING_UP';
          el.stateTimer = 0;
        }
        break;
      }

      case 'LOADING_BOTTOM': {
        el.cabY = el.bottomY;
        el.doorOpen = clamp(el.stateTimer / 0.3, 0, 1);
        while (el.waitingBottom.length > 0 && el.riders.length < el.cabCapacity) {
          const agentIdx = el.waitingBottom.shift()!;
          el.riders.push(agentIdx);
          onBoarded(agentIdx, el.link.id, true);
        }
        const readyQuick =
          el.riders.length > 0 &&
          el.waitingBottom.length === 0 &&
          el.stateTimer >= QUICK_DEPART_SEC;
        if (
          el.riders.length >= el.cabCapacity ||
          readyQuick ||
          (el.stateTimer >= LOAD_WAIT_SEC && el.riders.length > 0)
        ) {
          el.state = 'MOVING_UP';
          el.stateTimer = 0;
          el.doorOpen = 0;
        } else if (el.stateTimer >= LOAD_WAIT_SEC && el.riders.length === 0) {
          el.state = el.waitingTop.length > 0 ? 'MOVING_UP' : 'IDLE_BOTTOM';
          el.stateTimer = 0;
          el.doorOpen = 0;
        }
        break;
      }

      case 'MOVING_UP': {
        el.doorOpen = 0;
        const u = clamp(el.stateTimer / TRAVEL_SEC, 0, 1);
        const ease = u * u * (3 - 2 * u);
        el.cabY = el.bottomY + (el.topY - el.bottomY) * ease;
        if (u >= 1) {
          el.cabY = el.topY;
          el.completedTrips += 1;
          el.state = el.riders.length > 0 ? 'UNLOADING_TOP' : 'LOADING_TOP';
          el.stateTimer = 0;
        }
        break;
      }

      case 'UNLOADING_TOP': {
        el.cabY = el.topY;
        el.doorOpen = clamp(el.stateTimer / 0.28, 0, 1);
        if (el.stateTimer >= 0.25 && el.riders.length > 0) {
          while (el.riders.length > 0) {
            const agentIdx = el.riders.shift()!;
            onArrived(agentIdx, el.link.id, false);
          }
        }
        if (el.stateTimer >= UNLOAD_WAIT_SEC) {
          el.state =
            el.waitingTop.length > 0
              ? 'LOADING_TOP'
              : el.waitingBottom.length > 0
                ? 'MOVING_DOWN'
                : 'IDLE_TOP';
          el.stateTimer = 0;
        }
        break;
      }

      case 'IDLE_TOP': {
        el.cabY = el.topY;
        el.doorOpen = 0;
        if (el.waitingTop.length > 0) {
          el.state = 'LOADING_TOP';
          el.stateTimer = 0;
        } else if (el.waitingBottom.length > 0) {
          el.state = 'MOVING_DOWN';
          el.stateTimer = 0;
        }
        break;
      }

      case 'LOADING_TOP': {
        el.cabY = el.topY;
        el.doorOpen = clamp(el.stateTimer / 0.3, 0, 1);
        while (el.waitingTop.length > 0 && el.riders.length < el.cabCapacity) {
          const agentIdx = el.waitingTop.shift()!;
          el.riders.push(agentIdx);
          onBoarded(agentIdx, el.link.id, false);
        }
        const readyQuick =
          el.riders.length > 0 &&
          el.waitingTop.length === 0 &&
          el.stateTimer >= QUICK_DEPART_SEC;
        if (
          el.riders.length >= el.cabCapacity ||
          readyQuick ||
          (el.stateTimer >= LOAD_WAIT_SEC && el.riders.length > 0)
        ) {
          el.state = 'MOVING_DOWN';
          el.stateTimer = 0;
          el.doorOpen = 0;
        } else if (el.stateTimer >= LOAD_WAIT_SEC && el.riders.length === 0) {
          el.state = el.waitingBottom.length > 0 ? 'MOVING_DOWN' : 'IDLE_TOP';
          el.stateTimer = 0;
          el.doorOpen = 0;
        }
        break;
      }

      case 'MOVING_DOWN': {
        el.doorOpen = 0;
        const u = clamp(el.stateTimer / TRAVEL_SEC, 0, 1);
        const ease = u * u * (3 - 2 * u);
        el.cabY = el.topY + (el.bottomY - el.topY) * ease;
        if (u >= 1) {
          el.cabY = el.bottomY;
          el.completedTrips += 1;
          el.state = el.riders.length > 0 ? 'UNLOADING_BOTTOM' : 'LOADING_BOTTOM';
          el.stateTimer = 0;
        }
        break;
      }

      case 'UNLOADING_BOTTOM': {
        el.cabY = el.bottomY;
        el.doorOpen = clamp(el.stateTimer / 0.28, 0, 1);
        if (el.stateTimer >= 0.25 && el.riders.length > 0) {
          while (el.riders.length > 0) {
            const agentIdx = el.riders.shift()!;
            onArrived(agentIdx, el.link.id, true);
          }
        }
        if (el.stateTimer >= UNLOAD_WAIT_SEC) {
          el.state =
            el.waitingBottom.length > 0
              ? 'LOADING_BOTTOM'
              : el.waitingTop.length > 0
                ? 'MOVING_UP'
                : 'IDLE_BOTTOM';
          el.stateTimer = 0;
        }
        break;
      }
    }
  }
}
