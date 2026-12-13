import type {
  CrowdLevel,
  FloorConfig,
  FloorId,
  PassengerRole,
  PlatformConfig,
  Rect2D,
  StationLayoutConfig,
} from '../types/station';
import { clampPointToRect, isPointInRect, rectEdges } from '../data/geometry';
import {
  buildDoorAnchors,
  type DoorAnchor,
  sampleDoorIndex,
} from './DoorDistribution';
import { ElevatorController } from './ElevatorController';
import { FloorGraph } from './FloorGraph';
import { clamp, createSeededRng, safeDivide } from './math';
import { SpatialHash } from './SpatialHash';
import { type AlightEmitEvent, TrainController } from './TrainController';

export const MAX_AGENTS = 1200;
const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;
const SEPARATION_RADIUS = 0.44;
const COUNTER_FLOW_RADIUS = 0.95;
const ELEVATOR_SHARE = 0.13;
const CUTOUT_PUSH_MARGIN = 0.20;
const CUTOUT_STEER_MARGIN = 0.30;
const CUTOUT_WAYPOINT_OFFSET = 0.45;

export type AgentState =
  | 'INACTIVE'
  | 'WALK_TO_VERTICAL'
  | 'WAIT_ELEVATOR'
  | 'RIDE_VERTICAL'
  | 'WALK_TO_DOOR_SLOT'
  | 'WAITING_QUEUE'
  | 'BOARDING_TRAIN'
  | 'WALK_TO_UP_VERTICAL'
  | 'WALK_TO_EXIT_GATE';

export interface AgentSlot {
  active: boolean;
  role: PassengerRole;
  state: AgentState;
  floorId: FloorId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  walkPhase: number;
  speedFactor: number;
  targetX: number;
  targetZ: number;
  goalFloor: FloorId;
  targetGroupIdx: number;
  targetDoorIdx: number;
  queueOrder: number;
  activeLinkId: string | null;
  linkProgress: number;
  linkAtBottom: boolean;
  platformId: string | null;
  waitStartSec: number;
  boardTimer: number;
  inRideVisual: boolean;
}

export interface BoardingDoorGroup {
  index: number;
  platform: PlatformConfig;
  trackId: string;
  psdSide: 'north' | 'south';
  psdZ: number;
  inwardDirZ: number;
  facingYaw: number;
  anchors: DoorAnchor[];
  queueCounts: number[];
}

export interface SimulationStats {
  totalActive: number;
  waitingCount: number;
  platformCount: number;
  concourseCount: number;
  boardingCount: number;
  alightingCount: number;
  transferCount: number;
  throughputPerMin: number;
  avgWaitSec: number;
}

function floorIdToIndex(floorId: FloorId): number {
  switch (floorId) {
    case 'B1':
      return 0;
    case 'B2':
      return 1;
    case 'B3':
      return 2;
  }
}

export class CrowdEngine {
  readonly agents: AgentSlot[];
  readonly spatialHash = new SpatialHash();
  station: StationLayoutConfig;
  crowdLevel: CrowdLevel;
  trains: TrainController;
  elevators: ElevatorController;
  floorGraph: FloorGraph;
  doorGroups: BoardingDoorGroup[] = [];

  private rng = createSeededRng(2026);
  private simTime = 0;
  private accumulator = 0;
  private spawnAccumulator = 0;
  private floorMap = new Map<FloorId, FloorConfig>();
  private platformMap = new Map<string, PlatformConfig>();
  private linkNextEntryTime = new Map<string, number>();
  private neighborScratch: number[] = [];
  private boardDoorCooldown = new Map<string, number>();
  private throughputTimestamps: number[] = [];
  private avgWaitSec = 8.5;
  private activeCount = 0;

  constructor(station: StationLayoutConfig, crowdLevel: CrowdLevel = 'peak') {
    this.agents = Array.from({ length: MAX_AGENTS }, () => this.createEmptySlot());
    this.station = station;
    this.crowdLevel = crowdLevel;
    this.floorGraph = new FloorGraph(station);
    this.trains = new TrainController(station, crowdLevel, this.rng);
    this.elevators = new ElevatorController(station);
    this.reset(station, crowdLevel);
  }

  setCrowdLevel(level: CrowdLevel): void {
    this.crowdLevel = level;
    this.trains.setCrowdLevel(level);
  }

  reset(station: StationLayoutConfig, crowdLevel: CrowdLevel): void {
    this.station = station;
    this.crowdLevel = crowdLevel;
    this.rng = createSeededRng(2026);
    this.simTime = 0;
    this.accumulator = 0;
    this.spawnAccumulator = 0;
    this.activeCount = 0;
    this.throughputTimestamps = [];
    this.avgWaitSec = crowdLevel === 'peak' ? 10.5 : 7.0;

    for (let i = 0; i < MAX_AGENTS; i++) {
      this.agents[i].active = false;
      this.agents[i].state = 'INACTIVE';
      this.agents[i].inRideVisual = false;
    }

    this.floorMap.clear();
    for (const f of station.floors) {
      this.floorMap.set(f.id, f);
    }

    this.platformMap.clear();
    for (const p of station.platforms) {
      this.platformMap.set(p.id, p);
    }

    this.linkNextEntryTime.clear();
    for (const link of station.verticalLinks) {
      this.linkNextEntryTime.set(link.id, 0);
    }

    this.floorGraph = new FloorGraph(station);
    this.trains = new TrainController(station, crowdLevel, this.rng);
    this.elevators = new ElevatorController(station);
    this.boardDoorCooldown.clear();
    this.buildDoorGroups();
    this.prefillInitialCrowd();
  }

  step(rawDt: number): void {
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const clampedDt = Math.min(rawDt, 0.05);
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.fixedStep(FIXED_DT);
      this.accumulator -= FIXED_DT;
      substeps++;
    }
    if (substeps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
      this.accumulator = 0;
    }
  }

  getStats(): SimulationStats {
    let totalActive = 0;
    let waitingCount = 0;
    let platformCount = 0;
    let concourseCount = 0;
    let boardingCount = 0;
    let alightingCount = 0;
    let transferCount = 0;

    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = this.agents[i];
      if (!a.active) continue;
      totalActive++;
      if (a.state === 'WALK_TO_DOOR_SLOT' || a.state === 'WAITING_QUEUE') {
        waitingCount++;
      }
      if (a.floorId === 'B1') {
        concourseCount++;
      } else {
        platformCount++;
      }
      if (a.role === 'boarding') boardingCount++;
      else if (a.role === 'alighting') alightingCount++;
      else transferCount++;
    }

    const windowSec = 15;
    const cutoff = this.simTime - windowSec;
    while (
      this.throughputTimestamps.length > 0 &&
      this.throughputTimestamps[0] < cutoff
    ) {
      this.throughputTimestamps.shift();
    }
    const elapsedWindow = Math.max(4, Math.min(windowSec, this.simTime || 4));
    const throughputPerMin = Math.round(
      safeDivide(this.throughputTimestamps.length * 60, elapsedWindow, 0),
    );

    return {
      totalActive,
      waitingCount,
      platformCount,
      concourseCount,
      boardingCount,
      alightingCount,
      transferCount,
      throughputPerMin,
      avgWaitSec: Number(this.avgWaitSec.toFixed(1)),
    };
  }

  private createEmptySlot(): AgentSlot {
    return {
      active: false,
      role: 'boarding',
      state: 'INACTIVE',
      floorId: 'B2',
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      yaw: 0,
      walkPhase: 0,
      speedFactor: 1,
      targetX: 0,
      targetZ: 0,
      goalFloor: 'B2',
      targetGroupIdx: -1,
      targetDoorIdx: -1,
      queueOrder: 0,
      activeLinkId: null,
      linkProgress: 0,
      linkAtBottom: true,
      platformId: null,
      waitStartSec: 0,
      boardTimer: 0,
      inRideVisual: false,
    };
  }

  private buildDoorGroups(): void {
    this.doorGroups = [];
    for (const platform of this.station.platforms) {
      const downEntries: Array<[number, number]> = [];
      for (const link of this.station.verticalLinks) {
        if (
          link.fromFloor === platform.floorId &&
          (link.direction === 'down' || link.direction === 'bidirectional') &&
          isPointInRect(link.bottomPos[0], link.bottomPos[1], platform.bounds, -0.3)
        ) {
          downEntries.push(link.bottomPos);
        }
      }
      if (downEntries.length === 0) {
        downEntries.push([platform.bounds.x, platform.bounds.z]);
      }

      for (const edge of platform.psdEdges) {
        if (edge.allowedFlow !== 'board' && edge.allowedFlow !== 'both') continue;
        const track = this.station.tracks.find((t) => t.id === edge.trackId);
        if (
          !track ||
          track.serviceType === 'express' ||
          track.doorPolicy.boardSide === 'none'
        ) {
          continue;
        }
        const psdZ =
          platform.bounds.z +
          (edge.side === 'north'
            ? -platform.bounds.depth / 2
            : platform.bounds.depth / 2);
        const inwardDirZ = edge.side === 'north' ? 1 : -1;
        const facingYaw = edge.side === 'north' ? Math.PI : 0;
        const doorPoints = edge.doorXPositions.map((dx) => ({ x: dx, z: psdZ }));
        const anchors = buildDoorAnchors(doorPoints, downEntries, this.station.crowd);

        this.doorGroups.push({
          index: this.doorGroups.length,
          platform,
          trackId: edge.trackId,
          psdSide: edge.side,
          psdZ,
          inwardDirZ,
          facingYaw,
          anchors,
          queueCounts: new Array<number>(anchors.length).fill(0),
        });
      }
    }
  }

  private prefillInitialCrowd(): void {
    if (this.doorGroups.length === 0) return;
    const scale = this.crowdLevel === 'peak' ? 1.0 : 0.45;
    const count = Math.round(this.station.crowd.initialWaitingCount * scale);

    for (let i = 0; i < count; i++) {
      const groupIdx = i % this.doorGroups.length;
      const group = this.doorGroups[groupIdx];
      const doorIdx = sampleDoorIndex(
        group.anchors,
        group.queueCounts,
        this.station.crowd.overflowGamma,
        this.rng,
      );
      const order = group.queueCounts[doorIdx];
      group.queueCounts[doorIdx] += 1;
      const [qx, qz] = this.getQueueSlotPosition(group, doorIdx, order);
      const slot = this.allocAgent();
      if (!slot) break;
      const floorElev = this.floorMap.get(group.platform.floorId)?.elevationY ?? 0;

      slot.role = 'boarding';
      slot.state = 'WAITING_QUEUE';
      slot.floorId = group.platform.floorId;
      slot.goalFloor = group.platform.floorId;
      slot.platformId = group.platform.id;
      slot.x = qx;
      slot.y = floorElev;
      slot.z = qz;
      slot.vx = 0;
      slot.vz = 0;
      slot.yaw = group.facingYaw;
      slot.walkPhase = this.rng() * Math.PI * 2;
      slot.speedFactor = 0.92 + this.rng() * 0.16;
      slot.targetX = qx;
      slot.targetZ = qz;
      slot.targetGroupIdx = groupIdx;
      slot.targetDoorIdx = doorIdx;
      slot.queueOrder = order;
      slot.waitStartSec = -this.rng() * 6;
    }

    // Seed inbound concourse walkers so B1 inflow is immediately active on Frame 0.
    const concourseSeed = this.crowdLevel === 'peak' ? 28 : 12;
    for (let i = 0; i < concourseSeed; i++) {
      this.spawnConcoursePassenger(true);
    }
  }

  private allocAgent(): AgentSlot | null {
    for (let i = 0; i < MAX_AGENTS; i++) {
      if (!this.agents[i].active) {
        const slot = this.agents[i];
        slot.active = true;
        slot.inRideVisual = false;
        slot.activeLinkId = null;
        slot.boardTimer = 0;
        this.activeCount++;
        return slot;
      }
    }
    return null;
  }

  private releaseAgent(slot: AgentSlot): void {
    if (!slot.active) return;
    slot.active = false;
    slot.state = 'INACTIVE';
    slot.inRideVisual = false;
    slot.activeLinkId = null;
    this.activeCount = Math.max(0, this.activeCount - 1);
  }

  private fixedStep(dt: number): void {
    this.simTime += dt;

    // 1. Spawn concourse boarding passengers
    const spawnRate =
      this.crowdLevel === 'peak'
        ? this.station.crowd.peakSpawnRate
        : this.station.crowd.offPeakSpawnRate;
    this.spawnAccumulator += spawnRate * dt;
    while (this.spawnAccumulator >= 1) {
      this.spawnAccumulator -= 1;
      if (this.activeCount < MAX_AGENTS - 80) {
        this.spawnConcoursePassenger(false);
      }
    }

    // 2. Step trains & emit alighting passengers
    this.trains.step(dt, (ev) => this.handleTrainAlight(ev));

    // 3. Step elevators
    this.elevators.step(
      dt,
      (agentIdx) => {
        const a = this.agents[agentIdx];
        if (!a || !a.active) return;
        a.state = 'RIDE_VERTICAL';
        a.inRideVisual = false;
      },
      (agentIdx, linkId, atBottom) => {
        const a = this.agents[agentIdx];
        if (!a || !a.active) return;
        const ep = this.floorGraph.getEndpoints(linkId);
        if (!ep) {
          this.releaseAgent(a);
          return;
        }
        a.inRideVisual = false;
        const arrivedFloor = atBottom ? ep.link.fromFloor : ep.link.toFloor;
        const landing = atBottom ? ep.bottomLanding : ep.topLanding;
        a.floorId = arrivedFloor;
        a.y = this.floorMap.get(arrivedFloor)?.elevationY ?? 0;
        a.x = landing[0] + (this.rng() - 0.5) * 0.35;
        a.z = landing[1] + (this.rng() - 0.5) * 0.35;
        this.onArrivedFloorFromVertical(a);
      },
    );

    // 4. Refresh per-door queue counts & slot positions
    this.refreshQueueSlots();

    // 5. Rebuild spatial hash for same-floor walking/waiting agents
    this.spatialHash.clear();
    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = this.agents[i];
      if (!a.active || a.state === 'RIDE_VERTICAL' || a.inRideVisual) continue;
      this.spatialHash.insert(i, floorIdToIndex(a.floorId), a.x, a.z);
    }

    // 6. Step agent movement, physics, and transitions
    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = this.agents[i];
      if (!a.active) continue;
      this.stepAgent(i, a, dt);
    }

    // 7. Admit front queued agents into open boarding doors
    this.processDoorBoarding(dt);
  }

  private spawnConcoursePassenger(advancePartial: boolean): void {
    if (this.doorGroups.length === 0) return;
    const concourse = this.station.floors.find((f) => f.isConcourse) ?? this.station.floors[0];
    const entryGates = (concourse.gates ?? []).filter((g) => g.role === 'entry');
    const gate =
      entryGates.length > 0
        ? entryGates[Math.floor(this.rng() * entryGates.length)]
        : null;

    const groupIdx = Math.floor(this.rng() * this.doorGroups.length);
    const group = this.doorGroups[groupIdx];
    const preferElevator = this.rng() < ELEVATOR_SHARE;

    const spawnX = gate
      ? gate.position[0] + (this.rng() - 0.5) * 1.6
      : (this.rng() - 0.5) * 32;
    const spawnZ = gate
      ? gate.position[1] + (this.rng() - 0.5) * 1.4
      : (this.rng() - 0.5) * 6;

    const hop = this.floorGraph.findNextHopLink(
      concourse.id,
      group.platform.floorId,
      spawnX,
      spawnZ,
      group.platform,
      preferElevator,
    );
    if (!hop) return;

    const slot = this.allocAgent();
    if (!slot) return;

    const landing =
      hop.link.fromFloor === concourse.id ? hop.bottomLanding : hop.topLanding;
    slot.role = 'boarding';
    slot.state = 'WALK_TO_VERTICAL';
    slot.floorId = concourse.id;
    slot.y = concourse.elevationY;
    slot.x = advancePartial ? (spawnX + landing[0]) * 0.5 : spawnX;
    slot.z = advancePartial ? (spawnZ + landing[1]) * 0.5 : spawnZ;
    slot.vx = 0;
    slot.vz = 0;
    slot.yaw = Math.atan2(landing[0] - slot.x, landing[1] - slot.z);
    slot.walkPhase = this.rng() * Math.PI * 2;
    slot.speedFactor = 0.92 + this.rng() * 0.16;
    slot.goalFloor = group.platform.floorId;
    slot.targetGroupIdx = groupIdx;
    slot.targetDoorIdx = -1;
    slot.platformId = group.platform.id;
    slot.activeLinkId = hop.link.id;
    slot.targetX = landing[0];
    slot.targetZ = landing[1];
  }

  private handleTrainAlight(ev: AlightEmitEvent): void {
    // ev.alightSide is the train's door side; the adjoining platform edge faces the opposite direction.
    const expectedPlatformSide: 'north' | 'south' =
      ev.alightSide === 'north' ? 'south' : 'north';
    const platform = this.station.platforms.find((p) =>
      p.psdEdges.some(
        (e) =>
          e.trackId === ev.trackId &&
          e.side === expectedPlatformSide &&
          (e.allowedFlow === 'alight' || e.allowedFlow === 'both'),
      ),
    );
    if (!platform) return;

    const slot = this.allocAgent();
    if (!slot) return;

    const psdZ =
      platform.bounds.z +
      (expectedPlatformSide === 'north'
        ? -platform.bounds.depth / 2
        : platform.bounds.depth / 2);
    const inwardDirZ = expectedPlatformSide === 'north' ? 1 : -1;

    slot.floorId = ev.floorId;
    slot.y = this.floorMap.get(ev.floorId)?.elevationY ?? 0;
    slot.x = ev.doorX + (this.rng() - 0.5) * 0.32;
    slot.z = psdZ + inwardDirZ * 0.35;
    slot.vx = 0;
    slot.vz = inwardDirZ * 1.1;
    slot.yaw = Math.atan2(0, inwardDirZ);
    slot.walkPhase = this.rng() * Math.PI * 2;
    slot.speedFactor = 0.92 + this.rng() * 0.16;
    slot.platformId = platform.id;

    // Decide whether passenger transfers to another track or exits station.
    const otherGroups = this.doorGroups.filter((g) => g.trackId !== ev.trackId);
    if (otherGroups.length > 0 && this.rng() < this.station.crowd.transferRatio) {
      const targetGroup = otherGroups[Math.floor(this.rng() * otherGroups.length)];
      slot.role = 'transfer';
      slot.targetGroupIdx = targetGroup.index;
      slot.goalFloor = targetGroup.platform.floorId;

      if (targetGroup.platform.id === platform.id) {
        // Same-platform cross-transfer (e.g., Island platform)
        const doorIdx = sampleDoorIndex(
          targetGroup.anchors,
          targetGroup.queueCounts,
          this.station.crowd.overflowGamma,
          this.rng,
        );
        slot.targetDoorIdx = doorIdx;
        slot.waitStartSec = this.simTime;
        const [qx, qz] = this.getQueueSlotPosition(
          targetGroup,
          doorIdx,
          targetGroup.queueCounts[doorIdx],
        );
        slot.targetX = qx;
        slot.targetZ = qz;
        slot.state = 'WALK_TO_DOOR_SLOT';
        return;
      }

      // Different-floor transfers (e.g. stacked B2<->B3) travel directly between floors;
      // same-floor cross-platform transfers (Side/Spanish) ascend to concourse first.
      if (targetGroup.platform.floorId !== slot.floorId) {
        const hop = this.floorGraph.findNextHopLink(
          slot.floorId,
          targetGroup.platform.floorId,
          slot.x,
          slot.z,
          platform,
          this.rng() < ELEVATOR_SHARE,
        );
        if (!hop) {
          this.releaseAgent(slot);
          return;
        }
        const landing =
          hop.link.fromFloor === slot.floorId ? hop.bottomLanding : hop.topLanding;
        slot.activeLinkId = hop.link.id;
        slot.targetX = landing[0];
        slot.targetZ = landing[1];
        slot.state = 'WALK_TO_VERTICAL';
        return;
      }

      // Cross-platform transfer via concourse (e.g., Side or Spanish platforms)
      this.routeUpToConcourse(slot, platform);
      return;
    }

    slot.role = 'alighting';
    this.routeUpToConcourse(slot, platform);
  }

  private routeUpToConcourse(slot: AgentSlot, currentPlatform: PlatformConfig): void {
    const concourse = this.station.floors.find((f) => f.isConcourse) ?? this.station.floors[0];
    const preferElevator = this.rng() < ELEVATOR_SHARE;
    const hop = this.floorGraph.findNextHopLink(
      slot.floorId,
      concourse.id,
      slot.x,
      slot.z,
      currentPlatform,
      preferElevator,
    );
    if (!hop) {
      this.releaseAgent(slot);
      return;
    }
    const landing =
      hop.link.fromFloor === slot.floorId ? hop.bottomLanding : hop.topLanding;
    slot.goalFloor = concourse.id;
    slot.activeLinkId = hop.link.id;
    slot.targetX = landing[0];
    slot.targetZ = landing[1];
    slot.state = 'WALK_TO_UP_VERTICAL';
  }

  private onArrivedFloorFromVertical(a: AgentSlot): void {
    const concourse = this.station.floors.find((f) => f.isConcourse) ?? this.station.floors[0];

    if (a.role === 'alighting') {
      if (a.floorId !== concourse.id) {
        a.platformId =
          this.station.platforms.find((p) => p.floorId === a.floorId)?.id ??
          a.platformId;
        const hop = this.floorGraph.findNextHopLink(
          a.floorId,
          concourse.id,
          a.x,
          a.z,
          null,
          this.rng() < ELEVATOR_SHARE,
        );
        if (!hop) {
          this.releaseAgent(a);
          return;
        }
        const landing =
          hop.link.fromFloor === a.floorId ? hop.bottomLanding : hop.topLanding;
        a.activeLinkId = hop.link.id;
        a.targetX = landing[0];
        a.targetZ = landing[1];
        a.state = 'WALK_TO_UP_VERTICAL';
        return;
      }
      const exits = (concourse.gates ?? []).filter((g) => g.role === 'exit');
      if (exits.length === 0) {
        this.releaseAgent(a);
        return;
      }
      let bestGate = exits[0];
      let bestDistSq = Infinity;
      for (const g of exits) {
        const dx = g.position[0] - a.x;
        const dz = g.position[1] - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestGate = g;
        }
      }
      a.targetX = bestGate.position[0];
      a.targetZ = bestGate.position[1];
      a.state = 'WALK_TO_EXIT_GATE';
      return;
    }

    // Boarding or transfer passenger continuing toward target platform
    const group = this.doorGroups[a.targetGroupIdx];
    if (!group) {
      this.releaseAgent(a);
      return;
    }

    if (a.floorId !== group.platform.floorId) {
      const hop = this.floorGraph.findNextHopLink(
        a.floorId,
        group.platform.floorId,
        a.x,
        a.z,
        group.platform,
        this.rng() < ELEVATOR_SHARE,
      );
      if (!hop) {
        this.releaseAgent(a);
        return;
      }
      const landing =
        hop.link.fromFloor === a.floorId ? hop.bottomLanding : hop.topLanding;
      a.activeLinkId = hop.link.id;
      a.targetX = landing[0];
      a.targetZ = landing[1];
      a.state = 'WALK_TO_VERTICAL';
      return;
    }

    // Arrived on boarding platform: dynamically sample door using escalator decay + overflow
    a.platformId = group.platform.id;
    const doorIdx = sampleDoorIndex(
      group.anchors,
      group.queueCounts,
      this.station.crowd.overflowGamma,
      this.rng,
    );
    a.targetDoorIdx = doorIdx;
    a.waitStartSec = this.simTime;
    const order = group.queueCounts[doorIdx];
    group.queueCounts[doorIdx] += 1;
    const [qx, qz] = this.getQueueSlotPosition(group, doorIdx, order);
    a.targetX = qx;
    a.targetZ = qz;
    a.state = 'WALK_TO_DOOR_SLOT';
  }

  private refreshQueueSlots(): void {
    for (const group of this.doorGroups) {
      group.queueCounts.fill(0);
    }

    // Collect waiting agents per (group, door) and rank by proximity to the door.
    const buckets = new Map<number, number[]>();
    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = this.agents[i];
      if (!a.active) continue;
      if (a.state !== 'WAITING_QUEUE' && a.state !== 'WALK_TO_DOOR_SLOT') continue;
      if (a.targetGroupIdx < 0 || a.targetDoorIdx < 0) continue;
      const key = (a.targetGroupIdx << 8) | a.targetDoorIdx;
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(i);
    }

    for (const [key, list] of buckets.entries()) {
      const groupIdx = key >> 8;
      const doorIdx = key & 0xff;
      const group = this.doorGroups[groupIdx];
      if (!group) continue;
      const door = group.anchors[doorIdx];
      if (!door) continue;

      list.sort((ia, ib) => {
        const a = this.agents[ia];
        const b = this.agents[ib];
        const da = (a.x - door.x) ** 2 + (a.z - group.psdZ) ** 2;
        const db = (b.x - door.x) ** 2 + (b.z - group.psdZ) ** 2;
        return da - db;
      });

      group.queueCounts[doorIdx] = list.length;
      for (let order = 0; order < list.length; order++) {
        const a = this.agents[list[order]];
        a.queueOrder = order;
        const [qx, qz] = this.getQueueSlotPosition(group, doorIdx, order);
        a.targetX = qx;
        a.targetZ = qz;
      }
    }
  }

  private getQueueSlotPosition(
    group: BoardingDoorGroup,
    doorIndex: number,
    order: number,
  ): [number, number] {
    const door = group.anchors[doorIndex];
    if (!door) return [group.platform.bounds.x, group.platform.bounds.z];

    const col = order % 2 === 0 ? -1 : 1;
    const row = Math.floor(order / 2);

    let x: number;
    let z: number;
    if (row < 5) {
      x = door.x + col * 0.52;
      z = group.psdZ + group.inwardDirZ * (0.68 + row * 0.48);
    } else {
      const extra = row - 5;
      const fanCol = (order % 4) - 1.5;
      x = door.x + fanCol * 0.54;
      z = group.psdZ + group.inwardDirZ * (0.68 + 4.4 * 0.48 + Math.min(extra, 4) * 0.42);
    }

    return clampPointToRect(x, z, group.platform.bounds, 0.4);
  }

  private processDoorBoarding(dt: number): void {
    for (const [k, cd] of this.boardDoorCooldown.entries()) {
      this.boardDoorCooldown.set(k, Math.max(0, cd - dt));
    }

    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = this.agents[i];
      if (!a.active || a.state !== 'WAITING_QUEUE') continue;
      if (a.queueOrder > 1) continue;
      const group = this.doorGroups[a.targetGroupIdx];
      if (!group) continue;
      if (!this.trains.canBoardDoor(group.trackId, a.targetDoorIdx)) continue;

      const door = group.anchors[a.targetDoorIdx];
      if (!door) continue;
      const distSq = (a.x - a.targetX) ** 2 + (a.z - a.targetZ) ** 2;
      if (distSq > 0.45) continue;

      const doorKey = `${group.trackId}:${a.targetDoorIdx}`;
      if ((this.boardDoorCooldown.get(doorKey) ?? 0) > 0) continue;

      if (!this.trains.recordBoarding(group.trackId)) continue;
      // Dedicated one-way boarding doors (Spanish Solution) clear ~1.7x faster than mixed doors.
      const isDedicatedBoard = group.platform.flowRole === 'boarding_only';
      this.boardDoorCooldown.set(doorKey, isDedicatedBoard ? 0.16 : 0.36);

      const waitDuration = Math.max(0, this.simTime - a.waitStartSec);
      this.avgWaitSec = this.avgWaitSec * 0.96 + waitDuration * 0.04;
      a.state = 'BOARDING_TRAIN';
      a.targetX = door.x;
      a.targetZ = group.psdZ - group.inwardDirZ * 0.9;
      a.boardTimer = 0;
    }
  }

  private stepAgent(agentIdx: number, a: AgentSlot, dt: number): void {
    switch (a.state) {
      case 'RIDE_VERTICAL': {
        this.stepVerticalRide(agentIdx, a, dt);
        return;
      }

      case 'WAIT_ELEVATOR': {
        if (!a.activeLinkId) {
          this.releaseAgent(a);
          return;
        }
        const ep = this.floorGraph.getEndpoints(a.activeLinkId);
        if (!ep) {
          this.releaseAgent(a);
          return;
        }
        const atBottom = ep.link.fromFloor === a.floorId;
        const qPos = this.elevators.getQueuePosition(a.activeLinkId, agentIdx, atBottom);
        if (qPos) {
          const qdx = qPos[0] - a.x;
          const qdz = qPos[1] - a.z;
          const qDist = Math.hypot(qdx, qdz);
          if (qDist > 0.14) {
            const qSpeed = 0.95;
            this.applyLocalForces(
              agentIdx,
              a,
              (qdx / qDist) * qSpeed,
              (qdz / qDist) * qSpeed,
              qSpeed,
              dt,
            );
          } else {
            a.vx = 0;
            a.vz = 0;
            a.yaw = Math.atan2(-1, 0);
          }
        }
        return;
      }

      case 'BOARDING_TRAIN': {
        a.boardTimer += dt;
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.25 || a.boardTimer > 1.2) {
          this.throughputTimestamps.push(this.simTime);
          this.releaseAgent(a);
          return;
        }
        const speed = 1.65;
        a.vx = (dx / dist) * speed;
        a.vz = (dz / dist) * speed;
        a.x += a.vx * dt;
        a.z += a.vz * dt;
        a.yaw = Math.atan2(a.vx, a.vz);
        a.walkPhase += speed * dt * 6.5;
        return;
      }

      default:
        break;
    }

    const dx = a.targetX - a.x;
    const dz = a.targetZ - a.z;
    const dist = Math.hypot(dx, dz);

    // Check state completion at target
    if (a.state === 'WALK_TO_DOOR_SLOT' && dist < 0.28) {
      a.state = 'WAITING_QUEUE';
    } else if (a.state === 'WALK_TO_EXIT_GATE' && dist < 0.75) {
      this.throughputTimestamps.push(this.simTime);
      this.releaseAgent(a);
      return;
    } else if (
      (a.state === 'WALK_TO_VERTICAL' || a.state === 'WALK_TO_UP_VERTICAL') &&
      a.activeLinkId
    ) {
      const ep = this.floorGraph.getEndpoints(a.activeLinkId);
      if (!ep) {
        this.releaseAgent(a);
        return;
      }
      const atBottom = ep.link.fromFloor === a.floorId;
      if (ep.link.kind === 'elevator' && dist < 1.45) {
        a.state = 'WAIT_ELEVATOR';
        a.vx = 0;
        a.vz = 0;
        this.elevators.enqueue(ep.link.id, agentIdx, atBottom);
        return;
      }
      if (ep.link.kind !== 'elevator' && dist < 0.95) {
        const dirKey = `${ep.link.id}:${atBottom ? 'up' : 'down'}`;
        const nextAllowed = this.linkNextEntryTime.get(dirKey) ?? 0;
        if (this.simTime < nextAllowed) {
          // Gentle forward pressure keeps the funnel queue feeding without stalling outside entry radius.
          const dirX = dist > 1e-4 ? dx / dist : 0;
          const dirZ = dist > 1e-4 ? dz / dist : 0;
          this.applyLocalForces(agentIdx, a, dirX * 0.35, dirZ * 0.35, 0.45, dt);
          return;
        }
        const cap = ep.link.capacityPerSec ?? 2.0;
        this.linkNextEntryTime.set(
          dirKey,
          Math.max(this.simTime, nextAllowed) + safeDivide(1, cap, 0.5),
        );
        a.state = 'RIDE_VERTICAL';
        a.linkProgress = 0;
        a.linkAtBottom = atBottom;
        a.vx = 0;
        a.vz = 0;
        return;
      }
    }

    let baseSpeed = 1.45 * a.speedFactor;
    if (a.state === 'WAITING_QUEUE') {
      baseSpeed = dist > 0.12 ? 0.95 : 0;
    }

    const [steerX, steerZ] = this.computeSteeredTarget(a);
    const sdx = steerX - a.x;
    const sdz = steerZ - a.z;
    const sDist = Math.hypot(sdx, sdz);
    const dirX = sDist > 1e-4 ? sdx / sDist : 0;
    const dirZ = sDist > 1e-4 ? sdz / sDist : 0;
    const desiredVx = dirX * baseSpeed;
    const desiredVz = dirZ * baseSpeed;

    this.applyLocalForces(agentIdx, a, desiredVx, desiredVz, baseSpeed, dt);

    if (a.state === 'WAITING_QUEUE' && dist < 0.18) {
      const group = this.doorGroups[a.targetGroupIdx];
      if (group) {
        a.yaw = group.facingYaw;
      }
    }
  }

  private computeSteeredTarget(a: AgentSlot): [number, number] {
    const floor = this.floorMap.get(a.floorId);
    if (!floor || floor.cutouts.length === 0) {
      return [a.targetX, a.targetZ];
    }

    let hitHole: Rect2D | null = null;
    let bestT = Infinity;
    for (const hole of floor.cutouts) {
      const tEnter = this.segmentIntersectsRect(
        a.x,
        a.z,
        a.targetX,
        a.targetZ,
        hole,
        CUTOUT_STEER_MARGIN,
      );
      if (tEnter !== null && tEnter < bestT) {
        bestT = tEnter;
        hitHole = hole;
      }
    }

    if (!hitHole) {
      return [a.targetX, a.targetZ];
    }

    const e = rectEdges(hitHole);
    const minX = e.minX - CUTOUT_WAYPOINT_OFFSET;
    const maxX = e.maxX + CUTOUT_WAYPOINT_OFFSET;
    const minZ = e.minZ - CUTOUT_WAYPOINT_OFFSET;
    const maxZ = e.maxZ + CUTOUT_WAYPOINT_OFFSET;

    const candidates: Array<[number, number]> = [
      [minX, minZ],
      [minX, maxZ],
      [maxX, minZ],
      [maxX, maxZ],
    ];

    let bestCorner: [number, number] | null = null;
    let bestDistToTarget = Infinity;
    const currentDistToTarget = Math.hypot(a.targetX - a.x, a.targetZ - a.z);

    for (const [cx, cz] of candidates) {
      if (!isPointInRect(cx, cz, floor.slabBounds, 0.55)) continue;
      if (Math.hypot(cx - a.x, cz - a.z) < 0.25) continue;
      let blocked = false;
      for (const hole of floor.cutouts) {
        if (isPointInRect(cx, cz, hole, -CUTOUT_PUSH_MARGIN)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      // Only steer to corners visible around the obstacle (using margin < CUTOUT_PUSH_MARGIN
      // so agents already resting on the push boundary can always see outer corners).
      if (this.segmentIntersectsRect(a.x, a.z, cx, cz, hitHole, 0.05) !== null) {
        continue;
      }

      const dTarget = Math.hypot(a.targetX - cx, a.targetZ - cz);
      if (dTarget < bestDistToTarget && dTarget < currentDistToTarget + 0.6) {
        bestDistToTarget = dTarget;
        bestCorner = [cx, cz];
      }
    }

    return bestCorner ?? [a.targetX, a.targetZ];
  }

  private segmentIntersectsRect(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    rect: Rect2D,
    margin: number,
  ): number | null {
    const e = rectEdges(rect);
    const minX = e.minX - margin;
    const maxX = e.maxX + margin;
    const minZ = e.minZ - margin;
    const maxZ = e.maxZ + margin;

    const dx = x2 - x1;
    const dz = z2 - z1;
    let t0 = 0;
    let t1 = 1;

    const checks: Array<[number, number]> = [
      [-dx, x1 - minX],
      [dx, maxX - x1],
      [-dz, z1 - minZ],
      [dz, maxZ - z1],
    ];

    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return null;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return null;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return null;
          if (r < t1) t1 = r;
        }
      }
    }

    return t0 <= t1 ? t0 : null;
  }

  private applyLocalForces(
    agentIdx: number,
    a: AgentSlot,
    desiredVx: number,
    desiredVz: number,
    maxSpeed: number,
    dt: number,
  ): void {
    this.spatialHash.queryNeighbors(
      floorIdToIndex(a.floorId),
      a.x,
      a.z,
      this.neighborScratch,
    );

    let sepX = 0;
    let sepZ = 0;
    let opposingCount = 0;
    let avoidX = 0;
    let avoidZ = 0;

    for (let k = 0; k < this.neighborScratch.length; k++) {
      const otherIdx = this.neighborScratch[k];
      if (otherIdx === agentIdx) continue;
      const b = this.agents[otherIdx];
      if (!b.active) continue;

      const rx = a.x - b.x;
      const rz = a.z - b.z;
      const dSq = rx * rx + rz * rz;
      if (dSq < 1e-6) {
        sepX += (agentIdx % 2 === 0 ? 1 : -1) * 0.4;
        sepZ += (agentIdx % 3 === 0 ? 1 : -1) * 0.4;
        continue;
      }
      const d = Math.sqrt(dSq);

      // Rule 1: Personal space separation
      if (d < SEPARATION_RADIUS) {
        const push = ((SEPARATION_RADIUS - d) / SEPARATION_RADIUS) * 3.4;
        sepX += (rx / d) * push;
        sepZ += (rz / d) * push;
      }

      // Rule 2: Counter-flow friction & gentle right-hand sidestep
      if (d < COUNTER_FLOW_RADIUS) {
        const dot = desiredVx * b.vx + desiredVz * b.vz;
        if (dot < -0.15) {
          opposingCount++;
          const invD = 1 / Math.max(0.25, d);
          // Sidestep perpendicular to desired motion
          const spd = Math.hypot(desiredVx, desiredVz);
          if (spd > 0.1) {
            avoidX += (-desiredVz / spd) * invD * 0.35;
            avoidZ += (desiredVx / spd) * invD * 0.35;
          }
        }
      }
    }

    const damping =
      opposingCount > 0 ? clamp(1 - opposingCount * 0.14, 0.46, 0.86) : 1.0;

    let vx = desiredVx * damping + sepX + avoidX;
    let vz = desiredVz * damping + sepZ + avoidZ;

    const effectiveCap = Math.max(0.45, maxSpeed * damping + 0.35);
    const speed = Math.hypot(vx, vz);
    if (speed > effectiveCap) {
      const scale = effectiveCap / speed;
      vx *= scale;
      vz *= scale;
    }

    a.vx = a.vx * 0.45 + vx * 0.55;
    a.vz = a.vz * 0.45 + vz * 0.55;
    a.x += a.vx * dt;
    a.z += a.vz * dt;

    this.constrainToFloorGeometry(a);

    const moveSpeed = Math.hypot(a.vx, a.vz);
    if (moveSpeed > 0.12) {
      a.yaw = Math.atan2(a.vx, a.vz);
      a.walkPhase += moveSpeed * dt * 6.2;
    }
  }

  private constrainToFloorGeometry(a: AgentSlot): void {
    const floor = this.floorMap.get(a.floorId);
    if (!floor) return;

    if (floor.isConcourse) {
      const [cx, cz] = clampPointToRect(a.x, a.z, floor.slabBounds, 0.4);
      a.x = cx;
      a.z = cz;
    } else if (a.platformId) {
      const plat = this.platformMap.get(a.platformId);
      if (plat) {
        const [cx, cz] = clampPointToRect(a.x, a.z, plat.bounds, 0.35);
        a.x = cx;
        a.z = cz;
      }
    }
    for (const hole of floor.cutouts) {
      this.pushOutOfRect(a, hole, CUTOUT_PUSH_MARGIN);
    }
  }

  private pushOutOfRect(a: AgentSlot, rect: Rect2D, margin: number): void {
    const e = rectEdges(rect);
    const minX = e.minX - margin;
    const maxX = e.maxX + margin;
    const minZ = e.minZ - margin;
    const maxZ = e.maxZ + margin;
    if (a.x <= minX || a.x >= maxX || a.z <= minZ || a.z >= maxZ) return;

    const dLeft = a.x - minX;
    const dRight = maxX - a.x;
    const dTop = a.z - minZ;
    const dBottom = maxZ - a.z;
    const minDist = Math.min(dLeft, dRight, dTop, dBottom);

    if (minDist === dLeft) a.x = minX;
    else if (minDist === dRight) a.x = maxX;
    else if (minDist === dTop) a.z = minZ;
    else a.z = maxZ;
  }

  private stepVerticalRide(agentIdx: number, a: AgentSlot, dt: number): void {
    if (!a.activeLinkId) {
      this.releaseAgent(a);
      return;
    }
    const ep = this.floorGraph.getEndpoints(a.activeLinkId);
    if (!ep) {
      this.releaseAgent(a);
      return;
    }
    if (ep.link.kind === 'elevator') {
      const el = this.elevators.getElevator(ep.link.id);
      if (el) {
        const slotPos = this.elevators.getRiderSlot(ep.link.id, agentIdx);
        a.x = slotPos ? slotPos[0] : ep.link.bottomPos[0];
        a.z = slotPos ? slotPos[1] : ep.link.bottomPos[1];
        a.y = el.cabY + 0.08;
        a.yaw = Math.atan2(1, 0);
      }
      return;
    }

    const duration = ep.link.kind === 'escalator' ? 4.2 : 4.8;
    a.linkProgress = clamp(a.linkProgress + dt / duration, 0, 1);

    const startPos = a.linkAtBottom ? ep.link.bottomPos : ep.link.topPos;
    const endPos = a.linkAtBottom ? ep.link.topPos : ep.link.bottomPos;
    const startY = this.floorMap.get(
      a.linkAtBottom ? ep.link.fromFloor : ep.link.toFloor,
    )?.elevationY ?? 0;
    const endY = this.floorMap.get(
      a.linkAtBottom ? ep.link.toFloor : ep.link.fromFloor,
    )?.elevationY ?? 3.8;

    a.x = startPos[0] + (endPos[0] - startPos[0]) * a.linkProgress;
    a.z = startPos[1] + (endPos[1] - startPos[1]) * a.linkProgress;
    a.y = startY + (endY - startY) * a.linkProgress;
    a.yaw = Math.atan2(endPos[0] - startPos[0], endPos[1] - startPos[1]);
    if (ep.link.kind === 'stairs') {
      a.walkPhase += dt * 7.5;
    }

    if (a.linkProgress >= 1) {
      const arrivedFloor = a.linkAtBottom ? ep.link.toFloor : ep.link.fromFloor;
      const landing = a.linkAtBottom ? ep.topLanding : ep.bottomLanding;
      a.floorId = arrivedFloor;
      a.y = this.floorMap.get(arrivedFloor)?.elevationY ?? 0;
      a.x = landing[0] + (this.rng() - 0.5) * 0.3;
      a.z = landing[1] + (this.rng() - 0.5) * 0.3;
      a.activeLinkId = null;
      this.onArrivedFloorFromVertical(a);
    }
  }
}
