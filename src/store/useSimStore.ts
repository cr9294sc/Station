import { create } from 'zustand';
import { getStationConfig } from '../data';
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
  operatingModeId: string | null;
  compareMode: boolean;
  compareStationId: string;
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
  compareStats: SimulationStats;

  setStationId: (stationId: string, stationName: string) => void;
  setOperatingModeId: (modeId: string, label: string) => void;
  toggleCompareMode: () => void;
  setCompareStationId: (stationId: string, stationName: string) => void;
  togglePlay: () => void;
  setSpeed: (speed: SimSpeed) => void;
  setCrowdLevel: (level: CrowdLevel) => void;
  setConcourseMode: (mode: ConcourseMode) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  toggleHighlightedRole: (role: PassengerRole) => void;
  setSidebarOpen: (open: boolean) => void;
  triggerReset: () => void;
  setStats: (stats: SimulationStats) => void;
  setCompareStats: (stats: SimulationStats) => void;
}

const isDesktopDefault =
  typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;

export const useSimStore = create<SimState>((set) => ({
  stationId: 'island',
  operatingModeId: null,
  compareMode: false,
  compareStationId: 'spanish',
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
  compareStats: INITIAL_STATS,

  setStationId: (stationId, stationName) =>
    set((s) => {
      const nextStation = getStationConfig(stationId);
      const defaultMode = nextStation.operatingModes?.[0]?.id ?? null;
      return {
        stationId,
        operatingModeId: defaultMode,
        cameraPreset: 'iso',
        cameraPresetSeq: s.cameraPresetSeq + 1,
        announcement: `已切换至${stationName}`,
      };
    }),

  setOperatingModeId: (operatingModeId, label) =>
    set((s) => ({
      operatingModeId,
      resetSeq: s.resetSeq + 1,
      announcement: `已切换至${label}模式`,
    })),

  toggleCompareMode: () =>
    set((s) => {
      const nextCompare = !s.compareMode;
      const fallbackRight = s.stationId === 'spanish' ? 'island' : 'spanish';
      const nextRight =
        s.compareStationId === s.stationId ? fallbackRight : s.compareStationId;
      return {
        compareMode: nextCompare,
        compareStationId: nextRight,
        resetSeq: s.resetSeq + 1,
        cameraPresetSeq: s.cameraPresetSeq + 1,
        announcement: nextCompare ? '已开启双屏同步对比模式' : '已退出双屏对比模式',
      };
    }),

  setCompareStationId: (compareStationId, stationName) =>
    set((s) => ({
      compareStationId,
      resetSeq: s.resetSeq + 1,
      cameraPresetSeq: s.cameraPresetSeq + 1,
      announcement: `右侧对比站台已切换至${stationName}`,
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
  setCompareStats: (compareStats) => set({ compareStats }),
}));
