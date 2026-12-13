import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PassengerRole } from '../types/station';
import type { DioramaPalette } from '../theme/palette';
import { type CrowdEngine, MAX_AGENTS } from '../simulation/CrowdEngine';

interface MonumentCrowdMeshProps {
  engineRef: React.RefObject<CrowdEngine | null>;
  palette: DioramaPalette;
  isPlaying: boolean;
  speed: number;
  highlightedRole: PassengerRole | null;
  reducedMotion: boolean;
  onStatsTick: () => void;
}

const BODY_HEIGHT = 0.80;
const BODY_CENTER_Y = BODY_HEIGHT / 2 + 0.02;
const HEAD_CENTER_Y = BODY_HEIGHT + 0.21;
const RING_CENTER_Y = BODY_HEIGHT - 0.06;

export function MonumentCrowdMesh({
  engineRef,
  palette,
  isPlaying,
  speed,
  highlightedRole,
  reducedMotion,
  onStatsTick,
}: MonumentCrowdMeshProps) {
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const headMeshRef = useRef<THREE.InstancedMesh>(null);
  const shadowMeshRef = useRef<THREE.InstancedMesh>(null);
  const ringMeshRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const statsAccumRef = useRef(0);

  const geometries = useMemo(() => {
    const body = new THREE.CylinderGeometry(0.085, 0.25, BODY_HEIGHT, 12);
    const head = new THREE.SphereGeometry(0.175, 12, 10);
    const shadow = new THREE.CircleGeometry(0.28, 12);
    shadow.rotateX(-Math.PI / 2);
    const ring = new THREE.TorusGeometry(0.17, 0.032, 8, 16);
    ring.rotateX(Math.PI / 2);
    return { body, head, shadow, ring };
  }, []);

  useEffect(() => {
    return () => {
      geometries.body.dispose();
      geometries.head.dispose();
      geometries.shadow.dispose();
      geometries.ring.dispose();
    };
  }, [geometries]);

  const roleColors = useMemo(() => {
    return {
      boarding: {
        body: new THREE.Color(palette.roles.boarding.body),
        head: new THREE.Color(palette.roles.boarding.head),
      },
      alighting: {
        body: new THREE.Color(palette.roles.alighting.body),
        head: new THREE.Color(palette.roles.alighting.head),
      },
      transfer: {
        body: new THREE.Color(palette.roles.transfer.body),
        head: new THREE.Color(palette.roles.transfer.head),
        ring: new THREE.Color(palette.roles.transfer.ring),
      },
      dimmed: {
        body: new THREE.Color(palette.roles.dimmed.body),
        head: new THREE.Color(palette.roles.dimmed.head),
        ring: new THREE.Color(palette.roles.dimmed.ring),
      },
    };
  }, [palette]);

  useFrame((state, dt) => {
    const engine = engineRef.current;
    const bodyMesh = bodyMeshRef.current;
    const headMesh = headMeshRef.current;
    const shadowMesh = shadowMeshRef.current;
    const ringMesh = ringMeshRef.current;
    if (!engine || !bodyMesh || !headMesh || !shadowMesh || !ringMesh) return;

    const isVisible =
      typeof document === 'undefined' || document.visibilityState === 'visible';
    if (isPlaying && isVisible) {
      engine.step(dt * speed);
    }

    statsAccumRef.current += dt;
    if (statsAccumRef.current >= 0.25) {
      statsAccumRef.current = 0;
      onStatsTick();
    }

    const elapsed = state.clock.elapsedTime;
    let instanceIdx = 0;

    for (let i = 0; i < MAX_AGENTS; i++) {
      const a = engine.agents[i];
      if (!a.active || a.inRideVisual) continue;

      const movingSpeed = Math.hypot(a.vx, a.vz);
      const isMoving = movingSpeed > 0.14 || a.state === 'RIDE_VERTICAL';
      const bob = reducedMotion
        ? 0
        : isMoving
          ? Math.abs(Math.sin(a.walkPhase)) * 0.055
          : Math.sin(elapsed * 2.2 + a.walkPhase) * 0.012;
      const sway = reducedMotion
        ? 0
        : isMoving
          ? Math.sin(a.walkPhase) * 0.05
          : 0;

      const isDimmed = highlightedRole !== null && a.role !== highlightedRole;
      const scaleMult = isDimmed ? 0.86 : 1.0;

      // Body cloak
      dummy.position.set(a.x, a.y + BODY_CENTER_Y + bob, a.z);
      dummy.rotation.set(0, a.yaw, sway);
      dummy.scale.setScalar(scaleMult);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(instanceIdx, dummy.matrix);

      // Floating sphere head with breathing gap
      dummy.position.set(a.x, a.y + HEAD_CENTER_Y + bob * 1.15, a.z);
      dummy.rotation.set(0, a.yaw, sway * 0.6);
      dummy.scale.setScalar(scaleMult);
      dummy.updateMatrix();
      headMesh.setMatrixAt(instanceIdx, dummy.matrix);

      // Ground contact shadow
      dummy.position.set(a.x, a.y + 0.016, a.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(scaleMult);
      dummy.updateMatrix();
      shadowMesh.setMatrixAt(instanceIdx, dummy.matrix);

      // Lightweight shoulder ring marker for transfer passengers (colorblind-safe cue)
      if (a.role === 'transfer') {
        dummy.position.set(a.x, a.y + RING_CENTER_Y + bob, a.z);
        dummy.rotation.set(0, a.yaw, sway);
        dummy.scale.setScalar(scaleMult);
      } else {
        dummy.position.set(a.x, -100, a.z);
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      ringMesh.setMatrixAt(instanceIdx, dummy.matrix);

      const colors = isDimmed ? roleColors.dimmed : roleColors[a.role];
      bodyMesh.setColorAt(instanceIdx, colors.body);
      headMesh.setColorAt(instanceIdx, colors.head);
      ringMesh.setColorAt(
        instanceIdx,
        isDimmed ? roleColors.dimmed.ring : roleColors.transfer.ring,
      );

      instanceIdx++;
    }

    bodyMesh.count = instanceIdx;
    headMesh.count = instanceIdx;
    shadowMesh.count = instanceIdx;
    ringMesh.count = instanceIdx;

    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
  });

  return (
    <group name="monument-crowd">
      <instancedMesh
        ref={bodyMeshRef}
        args={[geometries.body, undefined, MAX_AGENTS]}
        frustumCulled={false}
        castShadow
      >
        <meshStandardMaterial roughness={0.8} metalness={0.04} />
      </instancedMesh>

      <instancedMesh
        ref={headMeshRef}
        args={[geometries.head, undefined, MAX_AGENTS]}
        frustumCulled={false}
        castShadow
      >
        <meshStandardMaterial roughness={0.8} metalness={0.04} />
      </instancedMesh>

      <instancedMesh
        ref={shadowMeshRef}
        args={[geometries.shadow, undefined, MAX_AGENTS]}
        frustumCulled={false}
      >
        <meshBasicMaterial
          color={palette.shadowColor}
          transparent
          opacity={0.22}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh
        ref={ringMeshRef}
        args={[geometries.ring, undefined, MAX_AGENTS]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.65} metalness={0.08} />
      </instancedMesh>
    </group>
  );
}
