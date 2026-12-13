import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { getStationConfig } from '../data';
import { CrowdEngine } from '../simulation/CrowdEngine';
import { useSimStore } from '../store/useSimStore';
import { ArchitectureMesh } from './ArchitectureMesh';
import { MonumentCrowdMesh } from './MonumentCrowdMesh';
import { TrainsAndPSDs } from './TrainsAndPSDs';
import { useReducedMotion } from './useReducedMotion';
import { useThemePalette } from './useThemePalette';
import { VerticalLinksMesh } from './VerticalLinksMesh';

interface CameraRigProps {
  stationId: string;
  cameraPreset: 'iso' | 'top' | 'side';
  cameraPresetSeq: number;
  reducedMotion: boolean;
}

function CameraRig({
  stationId,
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
    const station = getStationConfig(stationId);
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
  }, [stationId, cameraPreset, cameraPresetSeq, reducedMotion, camera]);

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
      maxDistance={115}
      onStart={() => {
        // Cancel programmatic camera glide immediately if the user grabs OrbitControls.
        isAnimating.current = false;
      }}
    />
  );
}

function SceneContent() {
  const stationId = useSimStore((s) => s.stationId);
  const isPlaying = useSimStore((s) => s.isPlaying);
  const speed = useSimStore((s) => s.speed);
  const crowdLevel = useSimStore((s) => s.crowdLevel);
  const concourseMode = useSimStore((s) => s.concourseMode);
  const cameraPreset = useSimStore((s) => s.cameraPreset);
  const cameraPresetSeq = useSimStore((s) => s.cameraPresetSeq);
  const highlightedRole = useSimStore((s) => s.highlightedRole);
  const resetSeq = useSimStore((s) => s.resetSeq);

  const station = getStationConfig(stationId);
  const { palette } = useThemePalette();
  const reducedMotion = useReducedMotion();

  const engineRef = useRef<CrowdEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CrowdEngine(station, crowdLevel);
  }

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.reset(station, useSimStore.getState().crowdLevel);
    useSimStore.getState().setStats(engine.getStats());
  }, [station, resetSeq]);

  useEffect(() => {
    engineRef.current?.setCrowdLevel(crowdLevel);
  }, [crowdLevel]);

  const handleStatsTick = () => {
    const engine = engineRef.current;
    if (engine) {
      useSimStore.getState().setStats(engine.getStats());
    }
  };

  return (
    <>
      <color attach="background" args={[palette.canvasBg]} />
      <hemisphereLight
        args={[palette.ambientSky, palette.ambientGround, 0.92]}
      />
      <directionalLight
        position={[24, 38, 28]}
        intensity={1.15}
        color={palette.keyLight}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-camera-near={5}
        shadow-camera-far={95}
        shadow-bias={-0.0004}
      />
      <directionalLight
        position={[-22, 18, -24]}
        intensity={0.35}
        color={palette.fillLight}
      />

      <CameraRig
        stationId={stationId}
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

export function StationScene() {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 26, near: 0.5, far: 250, position: [30, 26, 34] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      className="h-full w-full block"
    >
      <SceneContent />
    </Canvas>
  );
}
