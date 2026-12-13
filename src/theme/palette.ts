export interface DioramaPalette {
  canvasBg: string;
  floorBase: string;
  platformTop: string;
  concourseSlab: string;
  concourseEdge: string;
  retainingWall: string;
  portalRib: string;
  trackBed: string;
  rail: string;
  sleeper: string;
  trainBody: string;
  trainWindow: string;
  psdFrame: string;
  psdGlass: string;
  tactileStrip: string;
  escalatorStep: string;
  escalatorRail: string;
  elevatorGlass: string;
  elevatorCab: string;
  entryGate: string;
  exitGate: string;
  shadowColor: string;
  ambientSky: string;
  ambientGround: string;
  keyLight: string;
  fillLight: string;
  roles: {
    boarding: { body: string; head: string };
    alighting: { body: string; head: string };
    transfer: { body: string; head: string; ring: string };
    dimmed: { body: string; head: string; ring: string };
  };
}

export const LIGHT_PALETTE: DioramaPalette = Object.freeze({
  canvasBg: '#F4F3EF',
  floorBase: '#E8E6E0',
  platformTop: '#F7F6F2',
  concourseSlab: '#DCE2EA',
  concourseEdge: '#64748B',
  retainingWall: '#CBD2DC',
  portalRib: '#94A3B8',
  trackBed: '#D5D8DE',
  rail: '#64748B',
  sleeper: '#B9C0CB',
  trainBody: '#F8FAFC',
  trainWindow: '#1E293B',
  psdFrame: '#94A3B8',
  psdGlass: '#BAE6FD',
  tactileStrip: '#D97706',
  escalatorStep: '#CBD5E1',
  escalatorRail: '#64748B',
  elevatorGlass: '#93C5FD',
  elevatorCab: '#38BDF8',
  entryGate: '#2563EB',
  exitGate: '#EA580C',
  shadowColor: '#1E293B',
  ambientSky: '#FFFFFF',
  ambientGround: '#D6D3CD',
  keyLight: '#FFFDF8',
  fillLight: '#E0EAFF',
  roles: {
    boarding: { body: '#2563EB', head: '#BFDBFE' },
    alighting: { body: '#EA580C', head: '#FED7AA' },
    transfer: { body: '#7C3AED', head: '#DDD6FE', ring: '#C4B5FD' },
    dimmed: { body: '#CBD5E1', head: '#E2E8F0', ring: '#CBD5E1' },
  },
});

export const DARK_PALETTE: DioramaPalette = Object.freeze({
  canvasBg: '#141820',
  floorBase: '#1B212C',
  platformTop: '#242C3A',
  concourseSlab: '#2A3548',
  concourseEdge: '#64748B',
  retainingWall: '#334155',
  portalRib: '#475569',
  trackBed: '#0F131A',
  rail: '#64748B',
  sleeper: '#1E293B',
  trainBody: '#E2E8F0',
  trainWindow: '#0F172A',
  psdFrame: '#64748B',
  psdGlass: '#38BDF8',
  tactileStrip: '#F59E0B',
  escalatorStep: '#475569',
  escalatorRail: '#94A3B8',
  elevatorGlass: '#60A5FA',
  elevatorCab: '#38BDF8',
  entryGate: '#3B82F6',
  exitGate: '#F97316',
  shadowColor: '#020617',
  ambientSky: '#C7D2FE',
  ambientGround: '#0F172A',
  keyLight: '#F8FAFC',
  fillLight: '#60A5FA',
  roles: {
    boarding: { body: '#3B82F6', head: '#DBEAFE' },
    alighting: { body: '#F97316', head: '#FFEDD5' },
    transfer: { body: '#A78BFA', head: '#EDE9FE', ring: '#DDD6FE' },
    dimmed: { body: '#334155', head: '#475569', ring: '#334155' },
  },
});

export function getThemePalette(isDark: boolean): DioramaPalette {
  return isDark ? DARK_PALETTE : LIGHT_PALETTE;
}
