import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type {
  ConcourseMode,
  PlatformConfig,
  Rect2D,
  StationLayoutConfig,
  TrackConfig,
} from '../types/station';
import type { DioramaPalette } from '../theme/palette';
import { getTrainTotalLength, rectContains } from '../data/geometry';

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
function buildCutoutSlabGeometry(
  bounds: Rect2D,
  cutouts: Rect2D[],
  topY: number,
  thickness: number,
): {
  slabGeo: THREE.ExtrudeGeometry;
  edgesGeo: THREE.EdgesGeometry;
} {
  const hw = bounds.width / 2;
  const hd = bounds.depth / 2;

  const shape = new THREE.Shape();
  shape.moveTo(bounds.x - hw, -bounds.z - hd);
  shape.lineTo(bounds.x + hw, -bounds.z - hd);
  shape.lineTo(bounds.x + hw, -bounds.z + hd);
  shape.lineTo(bounds.x - hw, -bounds.z + hd);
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
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
  });
  slabGeo.rotateX(-Math.PI / 2);
  slabGeo.translate(0, topY - thickness, 0);

  const edgesGeo = new THREE.EdgesGeometry(slabGeo, 25);
  return { slabGeo, edgesGeo };
}

function getSleeperPositions(minX: number, maxX: number): number[] {
  const xs: number[] = [];
  for (let x = minX + 1.0; x <= maxX - 1.0; x += 1.2) {
    xs.push(Number(x.toFixed(2)));
  }
  return xs;
}

function getBufferStopX(track: TrackConfig): number | null {
  if (!track.terminalEnd) return null;
  const trainLen = getTrainTotalLength(track.carCount, track.carLength, track.carGap);
  const stopX = track.stopX ?? 0;
  return track.terminalEnd === 'east'
    ? stopX + trainLen / 2 + 0.85
    : stopX - trainLen / 2 - 0.85;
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
  const nonConcourseFloors = useMemo(
    () => station.floors.filter((f) => !f.isConcourse),
    [station],
  );

  const minFloorY = useMemo(
    () => Math.min(...nonConcourseFloors.map((f) => f.elevationY)),
    [nonConcourseFloors],
  );
  const lowestFloor = useMemo(
    () =>
      nonConcourseFloors.find((f) => f.elevationY === minFloorY) ??
      nonConcourseFloors[0] ??
      station.floors[0],
    [nonConcourseFloors, minFloorY, station.floors],
  );

  const concourseGeometries = useMemo(
    () =>
      concourseFloors.map((f) => ({
        floor: f,
        ...buildCutoutSlabGeometry(f.slabBounds, f.cutouts, f.elevationY, SLAB_THICKNESS),
      })),
    [concourseFloors],
  );

  const platformCutoutGeometries = useMemo(() => {
    const out = new Map<
      string,
      { plat: PlatformConfig; slabGeo: THREE.ExtrudeGeometry; edgesGeo: THREE.EdgesGeometry }
    >();
    for (const plat of station.platforms) {
      const floor = station.floors.find((f) => f.id === plat.floorId);
      if (!floor || floor.cutouts.length === 0) continue;
      const holes = floor.cutouts.filter((hole) => rectContains(plat.bounds, hole));
      if (holes.length === 0) continue;
      out.set(plat.id, {
        plat,
        ...buildCutoutSlabGeometry(plat.bounds, holes, floor.elevationY, PLATFORM_THICKNESS),
      });
    }
    return out;
  }, [station]);

  useEffect(() => {
    return () => {
      for (const item of concourseGeometries) {
        item.slabGeo.dispose();
        item.edgesGeo.dispose();
      }
      for (const item of platformCutoutGeometries.values()) {
        item.slabGeo.dispose();
        item.edgesGeo.dispose();
      }
    };
  }, [concourseGeometries, platformCutoutGeometries]);

  const topConcourseY = concourseFloors[0]?.elevationY ?? 3.8;
  const baseBottomY = minFloorY - PLATFORM_THICKNESS;
  const showShellTop = concourseMode !== 'hidden' || !station.shell.showRibsWithConcourse;

  const widestFloor = useMemo(
    () =>
      station.floors.reduce((best, f) =>
        f.slabBounds.width > best.slabBounds.width ? f : best,
      ),
    [station.floors],
  );

  const wallHeight = topConcourseY - baseBottomY;
  const wallCenterY = baseBottomY + wallHeight / 2;
  const wallLength = widestFloor.slabBounds.width + 0.6;
  const wallCenterX = widestFloor.slabBounds.x;
  const wallSpanZ =
    station.shell.outerWallsZ.length >= 2
      ? Math.abs(station.shell.outerWallsZ[1] - station.shell.outerWallsZ[0])
      : widestFloor.slabBounds.depth;
  const ribCenterZ =
    station.shell.outerWallsZ.length >= 2
      ? (station.shell.outerWallsZ[0] + station.shell.outerWallsZ[1]) / 2
      : widestFloor.slabBounds.z;

  return (
    <group name="station-architecture">
      {/* Foundation trackbed slab on the lowest level only */}
      <mesh
        position={[
          lowestFloor.slabBounds.x,
          lowestFloor.elevationY - PLATFORM_THICKNESS - 0.14,
          lowestFloor.slabBounds.z,
        ]}
        receiveShadow
      >
        <boxGeometry
          args={[
            lowestFloor.slabBounds.width + 1.2,
            0.28,
            lowestFloor.slabBounds.depth + 1.2,
          ]}
        />
        <meshStandardMaterial
          color={palette.trackBed}
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>

      {/* Platforms (100% pillar-free waiting areas; cutout-punched when B2 overlays B3) */}
      {station.platforms.map((plat) => {
        const floorY =
          station.floors.find((f) => f.id === plat.floorId)?.elevationY ?? 0;
        const halfD = plat.bounds.depth / 2;
        const cutoutGeo = platformCutoutGeometries.get(plat.id);
        return (
          <group key={plat.id}>
            {cutoutGeo ? (
              <mesh geometry={cutoutGeo.slabGeo} receiveShadow castShadow>
                <meshStandardMaterial
                  color={palette.platformTop}
                  roughness={0.85}
                  metalness={0.03}
                />
              </mesh>
            ) : (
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
            )}
            {/* Amber tactile edge strip along each PSD edge */}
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

      {/* Recessed tracks, upper-level trackbeds, sleepers, rails, and terminal buffer stops */}
      {station.tracks.map((track) => {
        const floorY =
          station.floors.find((f) => f.id === track.floorId)?.elevationY ?? 0;
        const railBaseY = floorY - PLATFORM_THICKNESS + 0.06;
        const floorBounds =
          station.floors.find((f) => f.id === track.floorId)?.slabBounds ??
          lowestFloor.slabBounds;
        const slabMinX = floorBounds.x - floorBounds.width / 2;
        const slabMaxX = floorBounds.x + floorBounds.width / 2;
        const bufferX = getBufferStopX(track);

        const railMinX =
          track.terminalEnd === 'west' && bufferX !== null
            ? bufferX
            : slabMinX - 9;
        const railMaxX =
          track.terminalEnd === 'east' && bufferX !== null
            ? bufferX
            : slabMaxX + 9;
        const trackLen = railMaxX - railMinX;
        const trackCenterX = (railMinX + railMaxX) / 2;
        const sleeperXs = getSleeperPositions(
          Math.max(slabMinX, railMinX),
          Math.min(slabMaxX, railMaxX),
        );

        return (
          <group key={track.id}>
            {/* Dedicated trackbed strip for elevated tracks (e.g., B2 above B3) */}
            {floorY > minFloorY + 0.1 && (
              <mesh
                position={[floorBounds.x, floorY - PLATFORM_THICKNESS - 0.08, track.z]}
                receiveShadow
              >
                <boxGeometry args={[floorBounds.width, 0.2, 3.1]} />
                <meshStandardMaterial color={palette.trackBed} roughness={0.9} />
              </mesh>
            )}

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
                position={[trackCenterX, railBaseY + 0.04, track.z + rz]}
              >
                <boxGeometry args={[trackLen, 0.08, 0.08]} />
                <meshStandardMaterial
                  color={palette.rail}
                  roughness={0.45}
                  metalness={0.6}
                />
              </mesh>
            ))}

            {/* Buffer stop assembly at bay terminal end */}
            {bufferX !== null && (
              <group position={[bufferX, railBaseY, track.z]}>
                {[-0.72, 0.72].map((bz, bi) => (
                  <mesh key={bi} position={[0, 0.44, bz]} castShadow>
                    <boxGeometry args={[0.75, 0.88, 0.16]} />
                    <meshStandardMaterial
                      color={palette.psdFrame}
                      roughness={0.5}
                      metalness={0.4}
                    />
                  </mesh>
                ))}
                <mesh position={[-0.25 * (track.terminalEnd === 'east' ? 1 : -1), 0.72, 0]} castShadow>
                  <boxGeometry args={[0.22, 0.34, 2.1]} />
                  <meshStandardMaterial
                    color={track.lineColor}
                    roughness={0.4}
                    metalness={0.15}
                  />
                </mesh>
              </group>
            )}
          </group>
        );
      })}

      {/* Pillar-free outer retaining walls */}
      {station.shell.outerWallsZ.map((wz, idx) => (
        <mesh
          key={`outer-wall-${idx}`}
          position={[
            wallCenterX,
            showShellTop ? wallCenterY : baseBottomY + 0.68,
            wz,
          ]}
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
            position={[rx, topConcourseY - SLAB_THICKNESS - 0.18, ribCenterZ]}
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
