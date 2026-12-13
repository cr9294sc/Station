import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PsdEdgeConfig, StationLayoutConfig } from '../types/station';
import type { DioramaPalette } from '../theme/palette';
import type { CrowdEngine } from '../simulation/CrowdEngine';
import { getCarCenterX } from '../data/geometry';

interface TrainsAndPSDsProps {
  station: StationLayoutConfig;
  engineRef: React.RefObject<CrowdEngine | null>;
  palette: DioramaPalette;
}

const CAR_HEIGHT = 2.75;
const CAR_WIDTH = 2.55;
const DOOR_LEAF_W = 0.68;
const DOOR_SLIDE_OFFSET = 0.68;

interface PsdDoorRefs {
  left: THREE.Mesh | null;
  right: THREE.Mesh | null;
}

interface TrainDoorRefs {
  northLeft: THREE.Mesh | null;
  northRight: THREE.Mesh | null;
  southLeft: THREE.Mesh | null;
  southRight: THREE.Mesh | null;
}

export function TrainsAndPSDs({
  station,
  engineRef,
  palette,
}: TrainsAndPSDsProps) {
  const trainGroupRefs = useRef<Map<string, THREE.Group>>(new Map());
  const trainDoorRefs = useRef<Map<string, TrainDoorRefs[]>>(new Map());
  const psdDoorRefs = useRef<Map<string, PsdDoorRefs[]>>(new Map());

  const floorElev = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of station.floors) map.set(f.id, f.elevationY);
    return map;
  }, [station]);

  const psdEdgesWithMeta = useMemo(() => {
    const items: Array<{
      key: string;
      edge: PsdEdgeConfig;
      psdZ: number;
      floorY: number;
      platformWidth: number;
      platformX: number;
    }> = [];
    for (const plat of station.platforms) {
      const floorY = floorElev.get(plat.floorId) ?? 0;
      const halfD = plat.bounds.depth / 2;
      for (const edge of plat.psdEdges) {
        const psdZ =
          plat.bounds.z + (edge.side === 'north' ? -halfD + 0.08 : halfD - 0.08);
        items.push({
          key: `${station.id}:${plat.id}:${edge.side}`,
          edge,
          psdZ,
          floorY,
          platformWidth: plat.bounds.width,
          platformX: plat.bounds.x,
        });
      }
    }
    return items;
  }, [station, floorElev]);

  useFrame(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const modeSig = station.tracks
      .map((t) => `${t.id}:${t.serviceType}:${t.lineColor}`)
      .join('|');
    // 1. Update trains and train doors
    for (const tr of engine.trains.trains) {
      const trainKey = `${station.id}:${modeSig}:${tr.track.id}`;
      const grp = trainGroupRefs.current.get(trainKey);
      if (grp) {
        grp.position.x = tr.x;
      }

      const policy = tr.track.doorPolicy;
      const northOpen =
        policy.alightSide === 'north' || policy.alightSide === 'both'
          ? policy.boardSide === 'north' || policy.boardSide === 'both'
            ? Math.max(tr.alightDoorOpen, tr.boardDoorOpen)
            : tr.alightDoorOpen
          : policy.boardSide === 'north' || policy.boardSide === 'both'
            ? tr.boardDoorOpen
            : 0;
      const southOpen =
        policy.alightSide === 'south' || policy.alightSide === 'both'
          ? policy.boardSide === 'south' || policy.boardSide === 'both'
            ? Math.max(tr.alightDoorOpen, tr.boardDoorOpen)
            : tr.alightDoorOpen
          : policy.boardSide === 'south' || policy.boardSide === 'both'
            ? tr.boardDoorOpen
            : 0;

      const doors = trainDoorRefs.current.get(trainKey);
      if (doors) {
        for (let i = 0; i < doors.length; i++) {
          const refPair = doors[i];
          const baseOffset = tr.doorLocalWorldOffsets[i] ?? 0;
          if (refPair.northLeft) {
            refPair.northLeft.position.x =
              baseOffset - DOOR_LEAF_W / 2 - northOpen * DOOR_SLIDE_OFFSET;
          }
          if (refPair.northRight) {
            refPair.northRight.position.x =
              baseOffset + DOOR_LEAF_W / 2 + northOpen * DOOR_SLIDE_OFFSET;
          }
          if (refPair.southLeft) {
            refPair.southLeft.position.x =
              baseOffset - DOOR_LEAF_W / 2 - southOpen * DOOR_SLIDE_OFFSET;
          }
          if (refPair.southRight) {
            refPair.southRight.position.x =
              baseOffset + DOOR_LEAF_W / 2 + southOpen * DOOR_SLIDE_OFFSET;
          }
        }
      }
    }

    // 2. Update platform screen doors
    for (const item of psdEdgesWithMeta) {
      const tr = engine.trains.getTrain(item.edge.trackId);
      if (!tr) continue;
      const open =
        item.edge.allowedFlow === 'alight'
          ? tr.alightDoorOpen
          : item.edge.allowedFlow === 'board'
            ? tr.boardDoorOpen
            : Math.max(tr.alightDoorOpen, tr.boardDoorOpen);

      const refs = psdDoorRefs.current.get(item.key);
      if (!refs) continue;
      for (let i = 0; i < refs.length; i++) {
        const dx = item.edge.doorXPositions[i];
        const pair = refs[i];
        if (pair.left) {
          pair.left.position.x = dx - DOOR_LEAF_W / 2 - open * DOOR_SLIDE_OFFSET;
        }
        if (pair.right) {
          pair.right.position.x = dx + DOOR_LEAF_W / 2 + open * DOOR_SLIDE_OFFSET;
        }
      }
    }
  });

  return (
    <group name="trains-and-psds">
      {/* Platform Screen Doors */}
      {psdEdgesWithMeta.map((item) => {
        const { key, edge, psdZ, floorY } = item;
        const halfDoorGap = DOOR_LEAF_W;
        const startX = item.platformX - item.platformWidth / 2;
        const endX = item.platformX + item.platformWidth / 2;
        const fixedPanels: Array<{ x: number; w: number }> = [];
        let cursor = startX;
        for (const dx of edge.doorXPositions) {
          const leftEdge = dx - halfDoorGap;
          if (leftEdge - cursor > 0.15) {
            fixedPanels.push({ x: (cursor + leftEdge) / 2, w: leftEdge - cursor });
          }
          cursor = dx + halfDoorGap;
        }
        if (endX - cursor > 0.15) {
          fixedPanels.push({ x: (cursor + endX) / 2, w: endX - cursor });
        }

        if (!psdDoorRefs.current.has(key)) {
          psdDoorRefs.current.set(
            key,
            edge.doorXPositions.map(() => ({ left: null, right: null })),
          );
        }

        const headerColor =
          edge.allowedFlow === 'board'
            ? palette.entryGate
            : edge.allowedFlow === 'alight'
              ? palette.exitGate
              : palette.psdFrame;

        return (
          <group key={key}>
            {/* Top lintel beam across full PSD */}
            <mesh position={[item.platformX, floorY + 2.02, psdZ]}>
              <boxGeometry args={[item.platformWidth - 0.4, 0.16, 0.12]} />
              <meshStandardMaterial color={headerColor} roughness={0.5} metalness={0.2} />
            </mesh>
            {/* Fixed glass partitions */}
            {fixedPanels.map((panel, pi) => (
              <mesh
                key={pi}
                position={[panel.x, floorY + 0.98, psdZ]}
              >
                <boxGeometry args={[panel.w, 1.9, 0.06]} />
                <meshStandardMaterial
                  color={palette.psdGlass}
                  transparent
                  opacity={0.32}
                  roughness={0.15}
                />
              </mesh>
            ))}
            {/* Sliding PSD door leaves */}
            {edge.doorXPositions.map((dx, di) => {
              const pairArr = psdDoorRefs.current.get(key)!;
              return (
                <group key={di}>
                  <mesh
                    ref={(node) => {
                      pairArr[di].left = node;
                    }}
                    position={[dx - DOOR_LEAF_W / 2, floorY + 0.96, psdZ + 0.04]}
                  >
                    <boxGeometry args={[DOOR_LEAF_W, 1.88, 0.05]} />
                    <meshStandardMaterial
                      color={palette.psdGlass}
                      transparent
                      opacity={0.55}
                      roughness={0.15}
                    />
                  </mesh>
                  <mesh
                    ref={(node) => {
                      pairArr[di].right = node;
                    }}
                    position={[dx + DOOR_LEAF_W / 2, floorY + 0.96, psdZ + 0.04]}
                  >
                    <boxGeometry args={[DOOR_LEAF_W, 1.88, 0.05]} />
                    <meshStandardMaterial
                      color={palette.psdGlass}
                      transparent
                      opacity={0.55}
                      roughness={0.15}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        );
      })}

      {/* Articulated Procedural Trains */}
      {station.tracks.map((track) => {
        const floorY = floorElev.get(track.floorId) ?? 0;
        const trainBaseY = floorY - 0.56 + CAR_HEIGHT / 2;

        const doorLocalOffsets: number[] = [];
        for (let c = 0; c < track.carCount; c++) {
          const cx = getCarCenterX(c, track.carCount, track.carLength, track.carGap, 0);
          for (const d of track.doorLocalOffsets) {
            doorLocalOffsets.push(cx + d);
          }
        }
        doorLocalOffsets.sort((a, b) => a - b);

        const modeSig = station.tracks
          .map((t) => `${t.id}:${t.serviceType}:${t.lineColor}`)
          .join('|');
        const trainKey = `${station.id}:${modeSig}:${track.id}`;
        if (!trainDoorRefs.current.has(trainKey)) {
          trainDoorRefs.current.set(
            trainKey,
            doorLocalOffsets.map(() => ({
              northLeft: null,
              northRight: null,
              southLeft: null,
              southRight: null,
            })),
          );
        }
        const doorPairs = trainDoorRefs.current.get(trainKey)!;

        return (
          <group
            key={trainKey}
            ref={(node) => {
              if (node) trainGroupRefs.current.set(trainKey, node);
              else trainGroupRefs.current.delete(trainKey);
            }}
            position={[track.stopX ?? 0, trainBaseY, track.z]}
          >
            {/* Cars */}
            {Array.from({ length: track.carCount }, (_, c) => {
              const cx = getCarCenterX(
                c,
                track.carCount,
                track.carLength,
                track.carGap,
                0,
              );
              const isFrontNose =
                (track.direction === 1 && c === track.carCount - 1) ||
                (track.direction === -1 && c === 0);
              const isRearNose =
                (track.direction === 1 && c === 0) ||
                (track.direction === -1 && c === track.carCount - 1);

              return (
                <group key={c} position={[cx, 0, 0]}>
                  {/* Main white architectural car body */}
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[track.carLength, CAR_HEIGHT, CAR_WIDTH]} />
                    <meshStandardMaterial
                      color={palette.trainBody}
                      roughness={0.55}
                      metalness={0.08}
                    />
                  </mesh>
                  {/* Roof line-color stripe */}
                  <mesh position={[0, CAR_HEIGHT / 2 + 0.03, 0]}>
                    <boxGeometry args={[track.carLength - 0.1, 0.1, CAR_WIDTH - 0.35]} />
                    <meshStandardMaterial
                      color={track.lineColor}
                      roughness={0.45}
                      metalness={0.12}
                    />
                  </mesh>
                  {/* Side belt stripe */}
                  <mesh position={[0, -0.35, 0]}>
                    <boxGeometry args={[track.carLength + 0.01, 0.16, CAR_WIDTH + 0.02]} />
                    <meshStandardMaterial color={track.lineColor} roughness={0.5} />
                  </mesh>
                  {/* Dark window ribbon */}
                  <mesh position={[0, 0.32, 0]}>
                    <boxGeometry args={[track.carLength - 0.45, 0.72, CAR_WIDTH + 0.015]} />
                    <meshStandardMaterial
                      color={palette.trainWindow}
                      roughness={0.25}
                      metalness={0.2}
                    />
                  </mesh>
                  {/* Nose cab accent (and express speed bar when express) */}
                  {(isFrontNose || isRearNose) && (
                    <mesh
                      position={[
                        isFrontNose
                          ? track.direction * (track.carLength / 2 + 0.02)
                          : -track.direction * (track.carLength / 2 + 0.02),
                        0.2,
                        0,
                      ]}
                    >
                      <boxGeometry args={[0.08, 1.15, CAR_WIDTH - 0.4]} />
                      <meshStandardMaterial
                        color={
                          track.serviceType === 'express'
                            ? track.lineColor
                            : palette.trainWindow
                        }
                        emissive={
                          track.serviceType === 'express' ? track.lineColor : '#000000'
                        }
                        emissiveIntensity={track.serviceType === 'express' ? 0.55 : 0}
                        roughness={0.3}
                      />
                    </mesh>
                  )}
                  {/* Inter-car gangway bellows */}
                  {c < track.carCount - 1 && (
                    <mesh position={[track.carLength / 2 + track.carGap / 2, -0.05, 0]}>
                      <boxGeometry args={[track.carGap + 0.08, CAR_HEIGHT - 0.35, CAR_WIDTH - 0.55]} />
                      <meshStandardMaterial color={palette.psdFrame} roughness={0.8} />
                    </mesh>
                  )}
                </group>
              );
            })}

            {/* Sliding train doors on both sides */}
            {doorLocalOffsets.map((dx, di) => (
              <group key={di}>
                <mesh
                  ref={(n) => {
                    doorPairs[di].northLeft = n;
                  }}
                  position={[dx - DOOR_LEAF_W / 2, -0.1, -CAR_WIDTH / 2 - 0.02]}
                >
                  <boxGeometry args={[DOOR_LEAF_W, 1.86, 0.04]} />
                  <meshStandardMaterial color={palette.psdFrame} roughness={0.45} />
                </mesh>
                <mesh
                  ref={(n) => {
                    doorPairs[di].northRight = n;
                  }}
                  position={[dx + DOOR_LEAF_W / 2, -0.1, -CAR_WIDTH / 2 - 0.02]}
                >
                  <boxGeometry args={[DOOR_LEAF_W, 1.86, 0.04]} />
                  <meshStandardMaterial color={palette.psdFrame} roughness={0.45} />
                </mesh>
                <mesh
                  ref={(n) => {
                    doorPairs[di].southLeft = n;
                  }}
                  position={[dx - DOOR_LEAF_W / 2, -0.1, CAR_WIDTH / 2 + 0.02]}
                >
                  <boxGeometry args={[DOOR_LEAF_W, 1.86, 0.04]} />
                  <meshStandardMaterial color={palette.psdFrame} roughness={0.45} />
                </mesh>
                <mesh
                  ref={(n) => {
                    doorPairs[di].southRight = n;
                  }}
                  position={[dx + DOOR_LEAF_W / 2, -0.1, CAR_WIDTH / 2 + 0.02]}
                >
                  <boxGeometry args={[DOOR_LEAF_W, 1.86, 0.04]} />
                  <meshStandardMaterial color={palette.psdFrame} roughness={0.45} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}
