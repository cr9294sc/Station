import type {
  FloorId,
  PlatformConfig,
  StationLayoutConfig,
  VerticalLinkConfig,
} from '../types/station';
import { isPointInRect } from '../data/geometry';

export interface LinkEndpoints {
  link: VerticalLinkConfig;
  bottomLanding: [number, number];
  topLanding: [number, number];
}

export function getLinkLandings(link: VerticalLinkConfig): LinkEndpoints {
  if (link.kind === 'elevator') {
    const offsetX = link.width / 2 + 0.8;
    return {
      link,
      bottomLanding: [link.bottomPos[0] + offsetX, link.bottomPos[1]],
      topLanding: [link.topPos[0] + offsetX, link.topPos[1]],
    };
  }
  const dirX = Math.sign(link.topPos[0] - link.bottomPos[0]) || 1;
  return {
    link,
    bottomLanding: [link.bottomPos[0] - dirX * 0.65, link.bottomPos[1]],
    topLanding: [link.topPos[0] + dirX * 0.65, link.topPos[1]],
  };
}

export function isLinkUsableInDirection(
  link: VerticalLinkConfig,
  travel: 'up' | 'down',
): boolean {
  return link.direction === 'bidirectional' || link.direction === travel;
}

export function linkTouchesPlatform(
  link: VerticalLinkConfig,
  platform: PlatformConfig,
): boolean {
  if (link.fromFloor !== platform.floorId && link.toFloor !== platform.floorId) {
    return false;
  }
  const pos = link.fromFloor === platform.floorId ? link.bottomPos : link.topPos;
  return isPointInRect(pos[0], pos[1], platform.bounds, -0.2);
}

export class FloorGraph {
  private readonly linksByPair = new Map<string, LinkEndpoints[]>();
  private readonly endpointsById = new Map<string, LinkEndpoints>();

  constructor(private readonly station: StationLayoutConfig) {
    for (const link of station.verticalLinks) {
      const endpoints = getLinkLandings(link);
      this.endpointsById.set(link.id, endpoints);

      const forwardKey = `${link.fromFloor}->${link.toFloor}`;
      const reverseKey = `${link.toFloor}->${link.fromFloor}`;
      const fList = this.linksByPair.get(forwardKey) ?? [];
      fList.push(endpoints);
      this.linksByPair.set(forwardKey, fList);

      const rList = this.linksByPair.get(reverseKey) ?? [];
      rList.push(endpoints);
      this.linksByPair.set(reverseKey, rList);
    }
  }

  getEndpoints(linkId: string): LinkEndpoints | undefined {
    return this.endpointsById.get(linkId);
  }

  /**
   * Finds the next vertical link to move one floor closer from `fromFloor` toward `toFloor`.
   * Supports multi-hop layouts (e.g., B3 -> B2 -> B1) via BFS over floor connectivity.
   */
  findNextHopLink(
    fromFloor: FloorId,
    toFloor: FloorId,
    nearX: number,
    nearZ: number,
    targetPlatform: PlatformConfig | null,
    preferElevator: boolean,
  ): LinkEndpoints | null {
    if (fromFloor === toFloor) return null;

    const nextFloor = this.findNextFloorOnPath(fromFloor, toFloor);
    if (!nextFloor) return null;

    const fromElev = this.getFloorElevation(fromFloor);
    const nextElev = this.getFloorElevation(nextFloor);
    const travel: 'up' | 'down' = nextElev > fromElev ? 'up' : 'down';

    const candidates = (this.linksByPair.get(`${fromFloor}->${nextFloor}`) ?? []).filter(
      (ep) => {
        if (!isLinkUsableInDirection(ep.link, travel)) return false;
        if (targetPlatform && ep.link.fromFloor === targetPlatform.floorId) {
          return linkTouchesPlatform(ep.link, targetPlatform);
        }
        return true;
      },
    );

    if (candidates.length === 0) return null;

    const pool = preferElevator
      ? candidates.filter((ep) => ep.link.kind === 'elevator')
      : candidates.filter((ep) => ep.link.kind !== 'elevator');
    const usable = pool.length > 0 ? pool : candidates;

    let best = usable[0];
    let bestDistSq = Infinity;
    for (const ep of usable) {
      const landing = ep.link.fromFloor === fromFloor ? ep.bottomLanding : ep.topLanding;
      const dx = landing[0] - nearX;
      const dz = landing[1] - nearZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = ep;
      }
    }
    return best;
  }

  private getFloorElevation(floorId: FloorId): number {
    return this.station.floors.find((f) => f.id === floorId)?.elevationY ?? 0;
  }

  private findNextFloorOnPath(start: FloorId, goal: FloorId): FloorId | null {
    const queue: FloorId[] = [start];
    const parent = new Map<FloorId, FloorId | null>([[start, null]]);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur === goal) {
        let step: FloorId = goal;
        while (parent.get(step) !== start && parent.get(step) !== null) {
          step = parent.get(step)!;
        }
        return step;
      }
      const curElev = this.getFloorElevation(cur);
      for (const link of this.station.verticalLinks) {
        const neighbor =
          link.fromFloor === cur
            ? link.toFloor
            : link.toFloor === cur
              ? link.fromFloor
              : null;
        if (!neighbor || parent.has(neighbor)) continue;
        const travel: 'up' | 'down' =
          this.getFloorElevation(neighbor) > curElev ? 'up' : 'down';
        if (!isLinkUsableInDirection(link, travel)) continue;
        parent.set(neighbor, cur);
        queue.push(neighbor);
      }
    }
    return null;
  }
}
