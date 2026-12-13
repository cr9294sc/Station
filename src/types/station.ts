export type FloorId = 'B1' | 'B2' | 'B3';
export type PassengerRole = 'boarding' | 'alighting' | 'transfer';
export type PlatformType = 'island' | 'side';
export type PlatformFlowRole = 'mixed' | 'boarding_only' | 'alighting_only';
export type TrainServiceType = 'local' | 'express' | 'turnback';
export type ConcourseMode = 'translucent' | 'solid' | 'hidden';
export type CameraPresetId = 'iso' | 'top' | 'side';
export type CrowdLevel = 'off_peak' | 'peak';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Rect2D {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface GateConfig {
  id: string;
  position: [number, number];
  role: 'entry' | 'exit';
}

export interface FloorConfig {
  id: FloorId;
  label: string;
  elevationY: number;
  isConcourse?: boolean;
  slabBounds: Rect2D;
  cutouts: Rect2D[];
  gates?: GateConfig[];
}

export interface PsdEdgeConfig {
  side: 'north' | 'south';
  trackId: string;
  doorXPositions: number[];
  allowedFlow: 'both' | 'board' | 'alight';
}

export interface PlatformConfig {
  id: string;
  floorId: FloorId;
  type: PlatformType;
  flowRole: PlatformFlowRole;
  bounds: Rect2D;
  psdEdges: PsdEdgeConfig[];
}

export interface DoorPolicyConfig {
  alightSide: 'north' | 'south' | 'both' | 'none';
  boardSide: 'north' | 'south' | 'both' | 'none';
  boardOpenDelaySec: number;
  dwellSec: number;
}

export interface TrackConfig {
  id: string;
  floorId: FloorId;
  z: number;
  direction: 1 | -1;
  lineColor: string;
  serviceType: TrainServiceType;
  headwaySec: number;
  initialPhaseSec: number;
  carCount: number;
  carLength: number;
  carGap: number;
  doorLocalOffsets: number[];
  trainCapacity: number;
  terminalEnd?: 'west' | 'east';
  stopX?: number;
  doorPolicy: DoorPolicyConfig;
}

export interface VerticalLinkConfig {
  id: string;
  kind: 'escalator' | 'stairs' | 'elevator';
  fromFloor: FloorId;
  toFloor: FloorId;
  direction: 'up' | 'down' | 'bidirectional';
  bottomPos: [number, number];
  topPos: [number, number];
  width: number;
  capacityPerSec?: number;
  cabCapacity?: number;
}

export interface StructuralShellConfig {
  outerWallsZ: number[];
  portalRibXPositions: number[];
  showRibsWithConcourse: boolean;
}

export interface CrowdModelConfig {
  decayLambda: number;
  baseDoorWeight: number;
  overflowGamma: number;
  offPeakSpawnRate: number;
  peakSpawnRate: number;
  transferRatio: number;
  initialWaitingCount: number;
}

export interface OperatingModeConfig {
  id: string;
  label: string;
  description: string;
  trackOverrides: Record<string, Partial<TrackConfig>>;
  transferRatio?: number;
}

export interface StationLayoutConfig {
  id: string;
  name: string;
  enName: string;
  category: 'basic' | 'high_capacity' | 'overtaking' | 'vertical' | 'special';
  summary: string;
  pros: string[];
  cons: string[];
  realWorldExamples: Array<{ city: string; station: string; note?: string }>;
  floors: FloorConfig[];
  platforms: PlatformConfig[];
  tracks: TrackConfig[];
  verticalLinks: VerticalLinkConfig[];
  shell: StructuralShellConfig;
  crowd: CrowdModelConfig;
  operatingModes?: OperatingModeConfig[];
  cameraPresets: Record<CameraPresetId, { pos: Vec3; target: Vec3 }>;
}
