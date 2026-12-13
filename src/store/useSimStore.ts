import { create } from 'zustand';
import type {
  CameraPresetId,
  ConcourseMode,
  CrowdLevel,
  PassengerRole,
} from '../types/station';
import type { SimulationStats } from '../simulation/CrowdEngine';

export type SimSpeed = 0.5 | 1 | 2;

const INITIAL_STATS: SimulationStats = {
  totalActive: 0,
  waitingCount: 0,
  platformCount: 0,
  concourseCount: 0,
  boardingCount: 0,
  alightingCount: 0,
  transferCount: 0,
  throughputPerMin: 0,
  avgWaitSec: 0,
};

interface SimState {
  stationId: string;
  isPlaying: boolean;
  speed: SimSpeed;
  crowdLevel: CrowdLevel;
  concourseMode: ConcourseMode;
  cameraPreset: CameraPresetId;
  cameraPresetSeq: number;
  highlightedRole: PassengerRole | null;
  isSidebarOpen: boolean;
  resetSeq: number;
  announcement: string;
  stats: SimulationStats;

  setStationId: (stationId: string, stationName: string) => void;
  togglePlay: () => void;
  setSpeed: (speed: SimSpeed) => void;
  setCrowdLevel: (level: CrowdLevel) => void;
  setConcourseMode: (mode: ConcourseMode) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  toggleHighlightedRole: (role: PassengerRole) => void;
  setSidebarOpen: (open: boolean) => void;
  triggerReset: () => void;
  setStats: (stats: SimulationStats) => void;
}

const isDesktopDefault =
  typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;

export const useSimStore = create<SimState>((set) => ({
  stationId: 'island',
  isPlaying: true,
  speed: 1,
  crowdLevel: 'peak',
  concourseMode: 'translucent',
  cameraPreset: 'iso',
  cameraPresetSeq: 0,
  highlightedRole: null,
  isSidebarOpen: isDesktopDefault,
  resetSeq: 0,
  announcement: '',
  stats: INITIAL_STATS,

  setStationId: (stationId, stationName) =>
    set((s) => ({
      stationId,
      cameraPreset: 'iso',
      cameraPresetSeq: s.cameraPresetSeq + 1,
      announcement: `已切换至${stationName}`,
    })),

  togglePlay: () =>
    set((s) => ({
      isPlaying: !s.isPlaying,
      announcement: s.isPlaying ? '仿真已暂停' : '仿真已继续',
    })),

  setSpeed: (speed) => set({ speed }),

  setCrowdLevel: (crowdLevel) =>
    set({
      crowdLevel,
      announcement: crowdLevel === 'peak' ? '已切换至高峰客流' : '已切换至平峰客流',
    }),

  setConcourseMode: (concourseMode) => set({ concourseMode }),

  setCameraPreset: (cameraPreset) =>
    set((s) => ({
      cameraPreset,
      cameraPresetSeq: s.cameraPresetSeq + 1,
    })),

  toggleHighlightedRole: (role) =>
    set((s) => ({
      highlightedRole: s.highlightedRole === role ? null : role,
    })),

  setSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),

  triggerReset: () =>
    set((s) => ({
      resetSeq: s.resetSeq + 1,
      announcement: '已重置当前站台仿真',
    })),

  setStats: (stats) => set({ stats }),
}));
