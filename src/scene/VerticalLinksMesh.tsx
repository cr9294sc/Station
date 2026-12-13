import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { FloorId, StationLayoutConfig, VerticalLinkConfig } from '../types/station';
import type { DioramaPalette } from '../theme/palette';
import type { CrowdEngine } from '../simulation/CrowdEngine';

interface VerticalLinksMeshProps {
  station: StationLayoutConfig;
  engineRef: React.RefObject<CrowdEngine | null>;
  palette: DioramaPalette;
  isPlaying: boolean;
  speed: number;
  reducedMotion: boolean;
}

function createEscalatorStripeTexture(stepColor: string, grooveColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = stepColor;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = grooveColor;
    ctx.fillRect(0, 0, 14, 64);
    ctx.fillRect(32, 0, 14, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

interface RampTransform {
  centerX: number;
  centerY: number;
  centerZ: number;
  rotY: number;
  pitch: number;
  horizLen: number;
  rampLen: number;
  dy: number;
}

function computeRampTransform(
  link: VerticalLinkConfig,
  floorElev: Map<FloorId, number>,
): RampTransform {
  const bottomY = floorElev.get(link.fromFloor) ?? 0;
  const topY = floorElev.get(link.toFloor) ?? 3.8;
  const dx = link.topPos[0] - link.bottomPos[0];
  const dz = link.topPos[1] - link.bottomPos[1];
  const dy = topY - bottomY;
  const horizLen = Math.hypot(dx, dz);
  const rampLen = Math.hypot(horizLen, dy);
  return {
    centerX: (link.bottomPos[0] + link.topPos[0]) / 2,
    centerY: (bottomY + topY) / 2,
    centerZ: (link.bottomPos[1] + link.topPos[1]) / 2,
    rotY: Math.atan2(-dz, dx),
    pitch: Math.atan2(dy, Math.max(0.01, horizLen)),
    horizLen,
    rampLen,
    dy,
  };
}

export function VerticalLinksMesh({
  station,
  engineRef,
  palette,
  isPlaying,
  speed,
  reducedMotion,
}: VerticalLinksMeshProps) {
  const floorElev = useMemo(() => {
    const map = new Map<FloorId, number>();
    for (const f of station.floors) map.set(f.id, f.elevationY);
    return map;
  }, [station]);

  const upTexture = useMemo(() => {
    const t = createEscalatorStripeTexture(palette.escalatorStep, palette.escalatorRail);
    t.repeat.set(14, 1);
    return t;
  }, [palette.escalatorStep, palette.escalatorRail]);

  const downTexture = useMemo(() => {
    const t = createEscalatorStripeTexture(palette.escalatorStep, palette.escalatorRail);
    t.repeat.set(14, 1);
    return t;
  }, [palette.escalatorStep, palette.escalatorRail]);

  useEffect(() => {
    return () => {
      upTexture.dispose();
      downTexture.dispose();
    };
  }, [upTexture, downTexture]);

  const cabRefs = useRef<Map<string, THREE.Group>>(new Map());
  const cabDoorRefs = useRef<Map<string, THREE.Mesh>>(new Map());

  const escalators = useMemo(
    () => station.verticalLinks.filter((l) => l.kind === 'escalator'),
    [station],
  );
  const stairs = useMemo(
    () => station.verticalLinks.filter((l) => l.kind === 'stairs'),
    [station],
  );
  const elevators = useMemo(
    () => station.verticalLinks.filter((l) => l.kind === 'elevator'),
    [station],
  );

  useFrame((_, dt) => {
    if (isPlaying) {
      const scrollRate = (reducedMotion ? 0.35 : 1.45) * speed;
      upTexture.offset.x = (upTexture.offset.x - scrollRate * dt) % 1;
      downTexture.offset.x = (downTexture.offset.x + scrollRate * dt) % 1;
    }

    const engine = engineRef.current;
    if (!engine) return;
    for (const el of engine.elevators.elevators) {
      const cabGroup = cabRefs.current.get(el.link.id);
      if (cabGroup) {
        cabGroup.position.y = el.cabY + 0.85;
      }
      const doorMesh = cabDoorRefs.current.get(el.link.id);
      if (doorMesh) {
        doorMesh.scale.z = Math.max(0.08, 1 - el.doorOpen * 0.9);
      }
    }
  });

  return (
    <group name="vertical-links">
      {/* Escalators with animated directional step stripes */}
      {escalators.map((link) => {
        const tf = computeRampTransform(link, floorElev);
        const tex = link.direction === 'down' ? downTexture : upTexture;
        const accentColor =
          link.direction === 'down' ? palette.entryGate : palette.exitGate;
        return (
          <group
            key={link.id}
            position={[tf.centerX, tf.centerY, tf.centerZ]}
            rotation={[0, tf.rotY, 0]}
          >
            <group rotation={[0, 0, tf.pitch]}>
              {/* Truss body */}
              <mesh position={[0, -0.14, 0]} castShadow receiveShadow>
                <boxGeometry args={[tf.rampLen, 0.22, link.width]} />
                <meshStandardMaterial
                  color={palette.retainingWall}
                  roughness={0.75}
                  metalness={0.12}
                />
              </mesh>
              {/* Moving step belt */}
              <mesh position={[0, 0.01, 0]} receiveShadow>
                <boxGeometry args={[tf.rampLen - 0.1, 0.08, link.width - 0.22]} />
                <meshStandardMaterial
                  map={tex}
                  roughness={0.82}
                  metalness={0.05}
                />
              </mesh>
              {/* Left & right balustrades + handrails */}
              {[-link.width / 2 + 0.05, link.width / 2 - 0.05].map((rz, idx) => (
                <group key={idx} position={[0, 0.44, rz]}>
                  <mesh>
                    <boxGeometry args={[tf.rampLen, 0.68, 0.06]} />
                    <meshStandardMaterial
                      color={palette.psdGlass}
                      transparent
                      opacity={0.38}
                      roughness={0.2}
                    />
                  </mesh>
                  <mesh position={[0, 0.36, 0]}>
                    <boxGeometry args={[tf.rampLen + 0.1, 0.07, 0.09]} />
                    <meshStandardMaterial
                      color={accentColor}
                      roughness={0.45}
                      metalness={0.15}
                    />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        );
      })}

      {/* Procedural stepped stairs + center divider handrail */}
      {stairs.map((link) => {
        const tf = computeRampTransform(link, floorElev);
        const stepCount = 14;
        return (
          <group
            key={link.id}
            position={[tf.centerX, 0, tf.centerZ]}
            rotation={[0, tf.rotY, 0]}
          >
            {/* Under-stringer */}
            <group position={[0, tf.centerY - 0.12, 0]} rotation={[0, 0, tf.pitch]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[tf.rampLen, 0.18, link.width]} />
                <meshStandardMaterial
                  color={palette.retainingWall}
                  roughness={0.85}
                />
              </mesh>
              {/* Center divider handrail */}
              <mesh position={[0, 0.62, 0]}>
                <boxGeometry args={[tf.rampLen, 0.06, 0.07]} />
                <meshStandardMaterial
                  color={palette.escalatorRail}
                  roughness={0.4}
                  metalness={0.5}
                />
              </mesh>
              {[-link.width / 2 + 0.04, link.width / 2 - 0.04].map((rz, ri) => (
                <mesh key={ri} position={[0, 0.56, rz]}>
                  <boxGeometry args={[tf.rampLen, 0.52, 0.05]} />
                  <meshStandardMaterial
                    color={palette.psdFrame}
                    transparent
                    opacity={0.45}
                  />
                </mesh>
              ))}
            </group>

            {/* Individual treads */}
            {Array.from({ length: stepCount }, (_, s) => {
              const t = (s + 0.5) / stepCount;
              const sx = (t - 0.5) * tf.horizLen;
              const bottomY = floorElev.get(link.fromFloor) ?? 0;
              const sy = bottomY + t * tf.dy;
              return (
                <mesh
                  key={s}
                  position={[sx, sy - 0.06, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry
                    args={[tf.horizLen / stepCount + 0.04, 0.14, link.width - 0.14]}
                  />
                  <meshStandardMaterial
                    color={palette.platformTop}
                    roughness={0.88}
                  />
                </mesh>
              );
            })}
          </group>
        );
      })}

      {/* Accessible glass shaft elevators */}
      {elevators.map((link) => {
        const bottomY = floorElev.get(link.fromFloor) ?? 0;
        const topY = floorElev.get(link.toFloor) ?? 3.8;
        const shaftH = Math.abs(topY - bottomY) + 2.3;
        const shaftCenterY = Math.min(bottomY, topY) + shaftH / 2;
        const w = link.width;
        return (
          <group
            key={link.id}
            position={[link.bottomPos[0], 0, link.bottomPos[1]]}
          >
            {/* Outer glass shaft */}
            <mesh position={[0, shaftCenterY, 0]}>
              <boxGeometry args={[w, shaftH, w]} />
              <meshStandardMaterial
                color={palette.elevatorGlass}
                transparent
                opacity={0.22}
                depthWrite={false}
                roughness={0.15}
              />
            </mesh>
            {/* 4 corner structural mullions */}
            {[
              [-w / 2, -w / 2],
              [-w / 2, w / 2],
              [w / 2, -w / 2],
              [w / 2, w / 2],
            ].map(([mx, mz], mi) => (
              <mesh key={mi} position={[mx, shaftCenterY, mz]}>
                <boxGeometry args={[0.08, shaftH, 0.08]} />
                <meshStandardMaterial color={palette.psdFrame} roughness={0.5} />
              </mesh>
            ))}

            {/* Animated elevator cab */}
            <group
              ref={(node) => {
                if (node) cabRefs.current.set(link.id, node);
                else cabRefs.current.delete(link.id);
              }}
              position={[0, bottomY + 0.85, 0]}
            >
              <mesh castShadow>
                <boxGeometry args={[w - 0.24, 1.55, w - 0.24]} />
                <meshStandardMaterial
                  color={palette.elevatorCab}
                  transparent
                  opacity={0.42}
                  roughness={0.25}
                />
              </mesh>
              {/* Top glowing frame */}
              <mesh position={[0, 0.8, 0]}>
                <boxGeometry args={[w - 0.18, 0.1, w - 0.18]} />
                <meshStandardMaterial
                  color={palette.elevatorCab}
                  emissive={palette.elevatorCab}
                  emissiveIntensity={0.35}
                />
              </mesh>
              {/* Sliding door on +X face */}
              <mesh
                ref={(node) => {
                  if (node) cabDoorRefs.current.set(link.id, node);
                  else cabDoorRefs.current.delete(link.id);
                }}
                position={[w / 2 - 0.11, 0, 0]}
              >
                <boxGeometry args={[0.05, 1.4, w - 0.5]} />
                <meshStandardMaterial
                  color={palette.trainBody}
                  roughness={0.4}
                />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}
