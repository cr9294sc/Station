import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type {
  ConcourseMode,
  FloorConfig,
  Rect2D,
  StationLayoutConfig,
} from '../types/station';
import type { DioramaPalette } from '../theme/palette';

interface ArchitectureMeshProps {
  station: StationLayoutConfig;
  concourseMode: ConcourseMode;
  palette: DioramaPalette;
}

const SLAB_THICKNESS = 0.28;
const PLATFORM_THICKNESS = 0.72;

/**
 * Builds an extruded slab with rectangular holes.
 * Because rotating (-Math.PI / 2) around X maps shape +Y to world -Z,
 * hole Z coordinates are negated so holes land at exact world (x, z).
 */
function buildConcourseGeometry(floor: FloorConfig): {
  slabGeo: THREE.ExtrudeGeometry;
  edgesGeo: THREE.EdgesGeometry;
} {
  const { slabBounds, cutouts } = floor;
  const hw = slabBounds.width / 2;
  const hd = slabBounds.depth / 2;

  const shape = new THREE.Shape();
  shape.moveTo(slabBounds.x - hw, -slabBounds.z - hd);
  shape.lineTo(slabBounds.x + hw, -slabBounds.z - hd);
  shape.lineTo(slabBounds.x + hw, -slabBounds.z + hd);
  shape.lineTo(slabBounds.x - hw, -slabBounds.z + hd);
  shape.closePath();

  for (const hole of cutouts) {
    const hhw = hole.width / 2;
    const hhd = hole.depth / 2;
    const path = new THREE.Path();
    path.moveTo(hole.x - hhw, -hole.z - hhd);
    path.lineTo(hole.x - hhw, -hole.z + hhd);
    path.lineTo(hole.x + hhw, -hole.z + hhd);
    path.lineTo(hole.x + hhw, -hole.z - hhd);
    path.closePath();
    shape.holes.push(path);
  }

  const slabGeo = new THREE.ExtrudeGeometry(shape, {
    depth: SLAB_THICKNESS,
    bevelEnabled: false,
    curveSegments: 1,
  });
  slabGeo.rotateX(-Math.PI / 2);
  // Shift down so top surface sits exactly at floor.elevationY
  slabGeo.translate(0, floor.elevationY - SLAB_THICKNESS, 0);

  const edgesGeo = new THREE.EdgesGeometry(slabGeo, 25);
  return { slabGeo, edgesGeo };
}

function getSleeperPositions(bounds: Rect2D): number[] {
  const xs: number[] = [];
  const start = bounds.x - bounds.width / 2 + 1.0;
  const end = bounds.x + bounds.width / 2 - 1.0;
  for (let x = start; x <= end; x += 1.2) {
    xs.push(Number(x.toFixed(2)));
  }
  return xs;
}

export function ArchitectureMesh({
  station,
  concourseMode,
  palette,
}: ArchitectureMeshProps) {
  const concourseFloors = useMemo(
    () => station.floors.filter((f) => f.isConcourse),
    [station],
  );
  const baseFloors = useMemo(
    () => station.floors.filter((f) => !f.isConcourse),
    [station],
  );

  const concourseGeometries = useMemo(
    () => concourseFloors.map((f) => ({ floor: f, ...buildConcourseGeometry(f) })),
    [concourseFloors],
  );

  useEffect(() => {
    return () => {
      for (const item of concourseGeometries) {
        item.slabGeo.dispose();
        item.edgesGeo.dispose();
      }
    };
  }, [concourseGeometries]);

  const topConcourseY = concourseFloors[0]?.elevationY ?? 3.8;
  const baseFloor = baseFloors[0] ?? station.floors[0];
  const baseBottomY = baseFloor.elevationY - PLATFORM_THICKNESS;
  const showShellTop = concourseMode !== 'hidden' || !station.shell.showRibsWithConcourse;
  const sleeperXs = useMemo(
    () => getSleeperPositions(baseFloor.slabBounds),
    [baseFloor],
  );

  const wallHeight = topConcourseY - baseBottomY;
  const wallCenterY = baseBottomY + wallHeight / 2;
  const wallLength = baseFloor.slabBounds.width + 0.6;
  const wallSpanZ =
    station.shell.outerWallsZ.length >= 2
      ? Math.abs(station.shell.outerWallsZ[1] - station.shell.outerWallsZ[0])
      : baseFloor.slabBounds.depth;

  return (
    <group name="station-architecture">
      {/* Sub-base trackbed slab */}
      {baseFloors.map((floor) => (
        <mesh
          key={`base-${floor.id}`}
          position={[floor.slabBounds.x, floor.elevationY - PLATFORM_THICKNESS - 0.14, floor.slabBounds.z]}
          receiveShadow
        >
          <boxGeometry
            args={[floor.slabBounds.width + 1.2, 0.28, floor.slabBounds.depth + 1.2]}
          />
          <meshStandardMaterial
            color={palette.trackBed}
            roughness={0.92}
            metalness={0.02}
          />
        </mesh>
      ))}

      {/* Platforms (100% pillar-free waiting areas) */}
      {station.platforms.map((plat) => {
        const floorY =
          station.floors.find((f) => f.id === plat.floorId)?.elevationY ?? 0;
        const halfD = plat.bounds.depth / 2;
        return (
          <group key={plat.id}>
            <mesh
              position={[
                plat.bounds.x,
                floorY - PLATFORM_THICKNESS / 2,
                plat.bounds.z,
              ]}
              receiveShadow
              castShadow
            >
              <boxGeometry
                args={[plat.bounds.width, PLATFORM_THICKNESS, plat.bounds.depth]}
              />
              <meshStandardMaterial
                color={palette.platformTop}
                roughness={0.85}
                metalness={0.03}
              />
            </mesh>
            {/* Yellow/Amber tactile edge strip along each PSD edge */}
            {plat.psdEdges.map((edge) => {
              const stripZ =
                plat.bounds.z + (edge.side === 'north' ? -halfD + 0.28 : halfD - 0.28);
              return (
                <mesh
                  key={`${plat.id}-strip-${edge.side}`}
                  position={[plat.bounds.x, floorY + 0.008, stripZ]}
                  receiveShadow
                >
                  <boxGeometry args={[plat.bounds.width - 1.5, 0.016, 0.14]} />
                  <meshStandardMaterial
                    color={palette.tactileStrip}
                    roughness={0.75}
                    metalness={0.05}
                  />
                </mesh>
              );
            })}
          </group>
        );
      })}

      {/* Recessed tracks: sleepers + twin steel rails + subtle line accent */}
      {station.tracks.map((track) => {
        const floorY =
          station.floors.find((f) => f.id === track.floorId)?.elevationY ?? 0;
        const railBaseY = floorY - PLATFORM_THICKNESS + 0.06;
        const trackLen = baseFloor.slabBounds.width + 18;
        return (
          <group key={track.id}>
            {sleeperXs.map((sx) => (
              <mesh
                key={`${track.id}-slp-${sx}`}
                position={[sx, railBaseY - 0.02, track.z]}
                receiveShadow
              >
                <boxGeometry args={[0.24, 0.06, 2.05]} />
                <meshStandardMaterial
                  color={palette.sleeper}
                  roughness={0.9}
                  metalness={0.05}
                />
              </mesh>
            ))}
            {[-0.72, 0.72].map((rz) => (
              <mesh
                key={`${track.id}-rail-${rz}`}
                position={[0, railBaseY + 0.04, track.z + rz]}
              >
                <boxGeometry args={[trackLen, 0.08, 0.08]} />
                <meshStandardMaterial
                  color={palette.rail}
                  roughness={0.45}
                  metalness={0.6}
                />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Pillar-free outer retaining walls */}
      {station.shell.outerWallsZ.map((wz, idx) => (
        <mesh
          key={`outer-wall-${idx}`}
          position={[0, wallCenterY, wz]}
          castShadow
          receiveShadow
        >
          <boxGeometry
            args={[wallLength, showShellTop ? wallHeight : 1.35, 0.36]}
          />
          <meshStandardMaterial
            color={palette.retainingWall}
            transparent
            opacity={concourseMode === 'solid' ? 0.88 : 0.42}
            roughness={0.82}
            metalness={0.05}
          />
        </mesh>
      ))}

      {/* Portal ribs spanning across tracks above platform to support B1 concourse */}
      {showShellTop &&
        station.shell.portalRibXPositions.map((rx) => (
          <mesh
            key={`rib-${rx}`}
            position={[rx, topConcourseY - SLAB_THICKNESS - 0.18, 0]}
          >
            <boxGeometry args={[0.32, 0.36, wallSpanZ + 0.2]} />
            <meshStandardMaterial
              color={palette.portalRib}
              transparent
              opacity={concourseMode === 'solid' ? 0.92 : 0.45}
              roughness={0.75}
              metalness={0.08}
            />
          </mesh>
        ))}

      {/* B1 Concourse with exact rectangular cutouts */}
      {concourseMode !== 'hidden' &&
        concourseGeometries.map(({ floor, slabGeo, edgesGeo }) => (
          <group key={`concourse-${floor.id}`}>
            <mesh geometry={slabGeo} receiveShadow>
              <meshStandardMaterial
                color={palette.concourseSlab}
                transparent={concourseMode === 'translucent'}
                opacity={concourseMode === 'translucent' ? 0.28 : 0.96}
                depthWrite={concourseMode === 'solid'}
                roughness={0.78}
                metalness={0.04}
              />
            </mesh>
            <lineSegments geometry={edgesGeo}>
              <lineBasicMaterial
                color={palette.concourseEdge}
                transparent
                opacity={concourseMode === 'translucent' ? 0.48 : 0.72}
              />
            </lineSegments>

            {/* Fare gate arrays on B1 */}
            {(floor.gates ?? []).map((gate) => {
              const gateColor =
                gate.role === 'entry' ? palette.entryGate : palette.exitGate;
              return (
                <group
                  key={gate.id}
                  position={[gate.position[0], floor.elevationY + 0.45, gate.position[1]]}
                >
                  {[-0.9, 0, 0.9].map((dz, gi) => (
                    <mesh key={gi} position={[0, 0, dz]} castShadow>
                      <boxGeometry args={[1.1, 0.9, 0.16]} />
                      <meshStandardMaterial
                        color={palette.psdFrame}
                        roughness={0.55}
                        metalness={0.25}
                      />
                    </mesh>
                  ))}
                  <mesh position={[0, 0.48, 0]}>
                    <boxGeometry args={[1.12, 0.08, 2.0]} />
                    <meshStandardMaterial
                      color={gateColor}
                      roughness={0.4}
                      metalness={0.1}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        ))}
    </group>
  );
}
