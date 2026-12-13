import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, View } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { useShallow } from 'zustand/react/shallow';
import { getStationConfig, STATION_LIST } from '../data';
import { CrowdEngine, type SimulationStats } from '../simulation/CrowdEngine';
import { useSimStore, type SimSpeed } from '../store/useSimStore';
import type { DioramaPalette } from '../theme/palette';
import type {
  CameraPresetId,
  ConcourseMode,
  CrowdLevel,
  PassengerRole,
  StationLayoutConfig,
} from '../types/station';
import { ArchitectureMesh } from './ArchitectureMesh';
import { MonumentCrowdMesh } from './MonumentCrowdMesh';
import { TrainsAndPSDs } from './TrainsAndPSDs';
import { useReducedMotion } from './useReducedMotion';
import { useThemePalette } from './useThemePalette';
import { VerticalLinksMesh } from './VerticalLinksMesh';

interface CameraRigProps {
  station: StationLayoutConfig;
  cameraPreset: CameraPresetId;
  cameraPresetSeq: number;
  reducedMotion: boolean;
}

function CameraRig({
  station,
  cameraPreset,
  cameraPresetSeq,
  reducedMotion,
}: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(30, 26, 34));
  const desiredTarget = useRef(new THREE.Vector3(0, 1.2, 0));
  const isAnimating = useRef(false);

  useEffect(() => {
    const preset = station.cameraPresets[cameraPreset];
    desiredPos.current.set(preset.pos.x, preset.pos.y, preset.pos.z);
    desiredTarget.current.set(preset.target.x, preset.target.y, preset.target.z);

    if (reducedMotion) {
      camera.position.copy(desiredPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(desiredTarget.current);
        controlsRef.current.update();
      }
      isAnimating.current = false;
    } else {
      isAnimating.current = true;
    }
  }, [station.id, cameraPreset, cameraPresetSeq, reducedMotion, camera]);

  useFrame((_, dt) => {
    if (!isAnimating.current || !controlsRef.current) return;
    const alpha = 1 - Math.exp(-6.5 * Math.min(dt, 0.05));
    camera.position.lerp(desiredPos.current, alpha);
    controlsRef.current.target.lerp(desiredTarget.current, alpha);
    controlsRef.current.update();

    if (
      camera.position.distanceToSquared(desiredPos.current) < 0.02 &&
      controlsRef.current.target.distanceToSquared(desiredTarget.current) < 0.02
    ) {
      camera.position.copy(desiredPos.current);
      controlsRef.current.target.copy(desiredTarget.current);
      controlsRef.current.update();
      isAnimating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={0.14}
      maxPolarAngle={Math.PI / 2 - 0.14}
      minDistance={18}
      maxDistance={125}
      onStart={() => {
        // Cancel programmatic camera glide immediately if the user grabs OrbitControls.
        isAnimating.current = false;
      }}
    />
  );
}

interface StationWorldProps {
  station: StationLayoutConfig;
  isPlaying: boolean;
  speed: SimSpeed;
  crowdLevel: CrowdLevel;
  concourseMode: ConcourseMode;
  cameraPreset: CameraPresetId;
  cameraPresetSeq: number;
  highlightedRole: PassengerRole | null;
  resetSeq: number;
  palette: DioramaPalette;
  reducedMotion: boolean;
  onStatsUpdate: (stats: SimulationStats) => void;
}

function StationWorld({
  station,
  isPlaying,
  speed,
  crowdLevel,
  concourseMode,
  cameraPreset,
  cameraPresetSeq,
  highlightedRole,
  resetSeq,
  palette,
  reducedMotion,
  onStatsUpdate,
}: StationWorldProps) {
  const engineRef = useRef<CrowdEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CrowdEngine(station, crowdLevel);
  }

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.reset(station, useSimStore.getState().crowdLevel);
    onStatsUpdate(engine.getStats());
  }, [station, resetSeq]);

  useEffect(() => {
    engineRef.current?.setCrowdLevel(crowdLevel);
  }, [crowdLevel]);

  const handleStatsTick = () => {
    const engine = engineRef.current;
    if (engine) {
      onStatsUpdate(engine.getStats());
    }
  };

  const initialCam = station.cameraPresets.iso.pos;

  return (
    <>
      <color attach="background" args={[palette.canvasBg]} />
      <PerspectiveCamera
        makeDefault
        fov={26}
        near={0.5}
        far={260}
        position={[initialCam.x, initialCam.y, initialCam.z]}
      />
      <hemisphereLight
        args={[palette.ambientSky, palette.ambientGround, 0.92]}
      />
      <directionalLight
        position={[24, 38, 28]}
        intensity={1.15}
        color={palette.keyLight}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-near={5}
        shadow-camera-far={105}
        shadow-bias={-0.0004}
      />
      <directionalLight
        position={[-22, 18, -24]}
        intensity={0.35}
        color={palette.fillLight}
      />

      <CameraRig
        station={station}
        cameraPreset={cameraPreset}
        cameraPresetSeq={cameraPresetSeq}
        reducedMotion={reducedMotion}
      />

      <ArchitectureMesh
        station={station}
        concourseMode={concourseMode}
        palette={palette}
      />
      <VerticalLinksMesh
        station={station}
        engineRef={engineRef}
        palette={palette}
        isPlaying={isPlaying}
        speed={speed}
        reducedMotion={reducedMotion}
      />
      <TrainsAndPSDs
        station={station}
        engineRef={engineRef}
        palette={palette}
      />
      <MonumentCrowdMesh
        engineRef={engineRef}
        palette={palette}
        isPlaying={isPlaying}
        speed={speed}
        highlightedRole={highlightedRole}
        reducedMotion={reducedMotion}
        onStatsTick={handleStatsTick}
      />
    </>
  );
}

interface ComparePaneHudProps {
  label: string;
  selectedId: string;
  stats: SimulationStats;
  otherWaitingCount?: number;
  onSelectStation: (stationId: string, stationName: string) => void;
}

function ComparePaneHud({
  label,
  selectedId,
  stats,
  otherWaitingCount,
  onSelectStation,
}: ComparePaneHudProps) {
  const delta =
    otherWaitingCount !== undefined ? stats.waitingCount - otherWaitingCount : null;

  return (
    <div className="glass-panel pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 shadow-md">
      <div className="flex items-center gap-2">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        <select
          aria-label={`选择${label}站台`}
          value={selectedId}
          onChange={(e) => {
            const st = getStationConfig(e.target.value);
            onSelectStation(st.id, st.name);
          }}
          className="toolbar-btn rounded-lg border border-border bg-surface-elevated px-2 py-1 text-xs font-semibold text-ink"
        >
          {STATION_LIST.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-3 text-xs text-ink-muted">
        <span>
          滞留 <strong className="tabular-nums text-ink">{stats.platformCount}</strong>
        </span>
        <span>
          候车 <strong className="tabular-nums text-ink">{stats.waitingCount}</strong>
        </span>
        <span>
          等车 <strong className="tabular-nums text-ink">{stats.avgWaitSec}s</strong>
        </span>
        <span>
          周转 <strong className="tabular-nums text-ink">{stats.throughputPerMin}</strong>/分
        </span>
        {delta !== null && (
          <span
            className={
              delta < 0
                ? 'tabular-nums font-semibold text-pro'
                : delta > 0
                  ? 'tabular-nums font-semibold text-con'
                  : 'tabular-nums font-medium text-ink-muted'
            }
          >
            {delta > 0 ? `+${delta} 候车` : delta < 0 ? `${delta} 候车` : '持平'}
          </span>
        )}
      </div>
    </div>
  );
}

export function StationScene() {
  const containerRef = useRef<HTMLDivElement>(null!);
  const { palette } = useThemePalette();
  const reducedMotion = useReducedMotion();

  const {
    stationId,
    operatingModeId,
    compareMode,
    compareStationId,
    isPlaying,
    speed,
    crowdLevel,
    concourseMode,
    cameraPreset,
    cameraPresetSeq,
    highlightedRole,
    resetSeq,
    stats,
    compareStats,
    setStationId,
    setCompareStationId,
    setStats,
    setCompareStats,
  } = useSimStore(
    useShallow((s) => ({
      stationId: s.stationId,
      operatingModeId: s.operatingModeId,
      compareMode: s.compareMode,
      compareStationId: s.compareStationId,
      isPlaying: s.isPlaying,
      speed: s.speed,
      crowdLevel: s.crowdLevel,
      concourseMode: s.concourseMode,
      cameraPreset: s.cameraPreset,
      cameraPresetSeq: s.cameraPresetSeq,
      highlightedRole: s.highlightedRole,
      resetSeq: s.resetSeq,
      stats: s.stats,
      compareStats: s.compareStats,
      setStationId: s.setStationId,
      setCompareStationId: s.setCompareStationId,
      setStats: s.setStats,
      setCompareStats: s.setCompareStats,
    })),
  );

  const primaryStation = useMemo(
    () => getStationConfig(stationId, operatingModeId),
    [stationId, operatingModeId],
  );
  const rightStation = useMemo(
    () => getStationConfig(compareStationId),
    [compareStationId],
  );

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {!compareMode ? (
        <View className="h-full w-full">
          <StationWorld
            station={primaryStation}
            isPlaying={isPlaying}
            speed={speed}
            crowdLevel={crowdLevel}
            concourseMode={concourseMode}
            cameraPreset={cameraPreset}
            cameraPresetSeq={cameraPresetSeq}
            highlightedRole={highlightedRole}
            resetSeq={resetSeq}
            palette={palette}
            reducedMotion={reducedMotion}
            onStatsUpdate={setStats}
          />
        </View>
      ) : (
        <div className="grid h-full w-full grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
          <div className="relative h-full w-full overflow-hidden">
            <View className="h-full w-full">
              <StationWorld
                station={primaryStation}
                isPlaying={isPlaying}
                speed={speed}
                crowdLevel={crowdLevel}
                concourseMode={concourseMode}
                cameraPreset={cameraPreset}
                cameraPresetSeq={cameraPresetSeq}
                highlightedRole={highlightedRole}
                resetSeq={resetSeq}
                palette={palette}
                reducedMotion={reducedMotion}
                onStatsUpdate={setStats}
              />
            </View>
            <div className="pointer-events-none absolute top-3 inset-x-3 z-10">
              <ComparePaneHud
                label="左侧对比"
                selectedId={stationId}
                stats={stats}
                onSelectStation={setStationId}
              />
            </div>
          </div>

          <div className="relative h-full w-full overflow-hidden">
            <View className="h-full w-full">
              <StationWorld
                station={rightStation}
                isPlaying={isPlaying}
                speed={speed}
                crowdLevel={crowdLevel}
                concourseMode={concourseMode}
                cameraPreset={cameraPreset}
                cameraPresetSeq={cameraPresetSeq}
                highlightedRole={highlightedRole}
                resetSeq={resetSeq}
                palette={palette}
                reducedMotion={reducedMotion}
                onStatsUpdate={setCompareStats}
              />
            </View>
            <div className="pointer-events-none absolute top-3 inset-x-3 z-10">
              <ComparePaneHud
                label="右侧对比"
                selectedId={compareStationId}
                stats={compareStats}
                otherWaitingCount={stats.waitingCount}
                onSelectStation={setCompareStationId}
              />
            </div>
          </div>
        </div>
      )}

      {/* Single shared WebGL Canvas rendering one or both <View> viewports via gl.scissor */}
      <Canvas
        eventSource={containerRef}
        shadows
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
      >
        <View.Port />
      </Canvas>
    </div>
  );
}
