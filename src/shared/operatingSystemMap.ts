import type { SystemSectorDefinition, TilePoint } from './types.ts';

export const ROOM_SIZE = 14;
export const CORRIDOR_GAP = 2;

// Exact 3x2 modular OblivionOS architecture matrix matching the reference map:
// Row 0: [ RADAR ] — THE BRIDGE — [ ARCHIVES ]
// Row 1: RECON     — WORKSHOP   — BROADCAST
// X layout: 1 (pad) + 14 + 2 + 14 + 2 + 14 + 1 (pad) = 48 cols
// Y layout: 1 (pad) + 14 + 2 + 14 + 1 (pad) = 32 rows
export const MAP_COLS = 48;
export const MAP_ROWS = 32;
export const TILE_SIZE = 24;

export type TileKind =
  | 'void'
  | 'wall'
  | 'room_floor'
  | 'corridor'
  | 'water'
  | 'obstacle'
  | 'locked_room';

export interface SystemChamberSpec {
  id: string;
  label: string;
  subtitle: string;
  col: number; // 0..2 in 3x2 matrix
  row: number; // 0..1 in 3x2 matrix
  x: number; // grid tile start X
  y: number; // grid tile start Y
  width: number; // 14 tiles
  height: number; // 14 tiles
  locked: boolean;
  unlockCaption?: string;
  accentHex: string;
  glowRgba: string;
  imageUrl?: string;
  sectorId?: string;
}

export const SYSTEM_CHAMBERS: SystemChamberSpec[] = [
  // Row 0
  {
    id: 'radar',
    label: '[ RADAR ]',
    subtitle: 'Market & Signal Scanner',
    col: 0,
    row: 0,
    x: 1,
    y: 1,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: true,
    unlockCaption: 'LOCKED · unlocks at scale',
    accentHex: '#8A7B70',
    glowRgba: 'rgba(138, 123, 112, 0.2)'
  },
  {
    id: 'the-bridge',
    label: 'THE BRIDGE',
    subtitle: 'Lead AI & Human Gate',
    col: 1,
    row: 0,
    x: 17,
    y: 1,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: false,
    accentHex: '#FF9838',
    glowRgba: 'rgba(255, 152, 56, 0.5)',
    imageUrl: '/src/assets/images/map_room_bridge_v2_1795270789155.jpg',
    sectorId: 'bridge-core'
  },
  {
    id: 'archives',
    label: '[ ARCHIVES ]',
    subtitle: 'Deep Cold Memory Vault',
    col: 2,
    row: 0,
    x: 33,
    y: 1,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: true,
    unlockCaption: 'LOCKED · unlocks later',
    accentHex: '#8A7B70',
    glowRgba: 'rgba(138, 123, 112, 0.2)'
  },
  // Row 1
  {
    id: 'research',
    label: 'RECON',
    subtitle: 'Research & Signal Lab',
    col: 0,
    row: 1,
    x: 1,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: false,
    accentHex: '#4AD8FF',
    glowRgba: 'rgba(74, 216, 255, 0.5)',
    imageUrl: '/src/assets/images/map_room_recon_v2_1795270789294.jpg',
    sectorId: 'recon-lab'
  },
  {
    id: 'workshop',
    label: 'WORKSHOP',
    subtitle: 'Fabricator, Furnace & Ops',
    col: 1,
    row: 1,
    x: 17,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: false,
    accentHex: '#5BE05E',
    glowRgba: 'rgba(91, 224, 94, 0.52)',
    imageUrl: '/src/assets/images/map_room_workshop_v2_1795270791246.jpg',
    sectorId: 'workshop-fab'
  },
  {
    id: 'broadcast',
    label: 'BROADCAST',
    subtitle: 'Beacon Relay & Telemetry',
    col: 2,
    row: 1,
    x: 33,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    locked: false,
    accentHex: '#CE4BFF',
    glowRgba: 'rgba(206, 75, 255, 0.52)',
    imageUrl: '/src/assets/images/map_room_broadcast_v2_1795270789605.jpg',
    sectorId: 'broadcast-relay'
  }
];

export interface SystemBusCorridor {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  active: boolean;
  orientation: 'vertical' | 'horizontal';
}

// 2-tile-wide active corridors allow two agents to pass each other without ever overlapping
export const SYSTEM_CORRIDORS: SystemBusCorridor[] = [
  // Active solid peach-terracotta corridors connecting active chambers
  { id: 'bridge-workshop', x: 23, y: 15, width: 2, height: 2, active: true, orientation: 'vertical' },
  { id: 'research-workshop', x: 15, y: 23, width: 2, height: 2, active: true, orientation: 'horizontal' },
  { id: 'workshop-broadcast', x: 31, y: 23, width: 2, height: 2, active: true, orientation: 'horizontal' },
  // Muted corridors to locked expansion slots
  { id: 'radar-bridge', x: 15, y: 7, width: 2, height: 2, active: false, orientation: 'horizontal' },
  { id: 'bridge-archives', x: 31, y: 7, width: 2, height: 2, active: false, orientation: 'horizontal' }
];

/**
 * 5 logical OblivionOS stations mapped onto exact dry floor pads inside the 4 active neon chambers.
 * Every desk & door coordinate is verified dry, walkable, and clear of water/furniture.
 */
export const OS_SECTORS: SystemSectorDefinition[] = [
  {
    id: 'bridge-core',
    name: 'THE BRIDGE',
    subtitle: 'Role 04 · Lead AI & The Gate',
    roleHint: 'boss',
    x: 17,
    y: 1,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    roofColor: '#FF9838',
    roofTrimColor: '#7A3A0B',
    door: { x: 23, y: 13 },
    desk: { x: 23, y: 10 }, // Open deck right below the glowing orange tactical hologram ring
    description:
      'Jarvis commands OblivionOS from the glowing orange tactical ring, holding proposed actions at The Gate for your approval and compiling executive reports.'
  },
  {
    id: 'workshop-fab',
    name: 'WORKSHOP · Production',
    subtitle: 'Role 02 · Builder AI',
    roleHint: 'builder',
    x: 17,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    roofColor: '#5BE05E',
    roofTrimColor: '#1B5E17',
    door: { x: 23, y: 18 },
    desk: { x: 21, y: 23 }, // Glowing green pad right below the 3D Resin Fabricator
    description:
      'Friday operates the neon-green fabricator inside Workshop, turning validated briefs into runnable scripts and code artifacts.'
  },
  {
    id: 'recon-lab',
    name: 'RECON · Research',
    subtitle: 'Role 01 · Optics & Research AI',
    roleHint: 'librarian',
    x: 1,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    roofColor: '#4AD8FF',
    roofTrimColor: '#0A5E66',
    door: { x: 13, y: 23 },
    desk: { x: 7, y: 21 }, // Open dry slate floor directly above the central cyan hologram map table
    description:
      'Edith hunts for evidence inside workspace documents, scans archives, and writes structured Markdown research briefs at the cyan Recon lab.'
  },
  {
    id: 'ops-desk',
    name: 'WORKSHOP · Watchdog & Ops',
    subtitle: 'Role 05 · Watchdog & Ledger AI',
    roleHint: 'clerk',
    x: 17,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    roofColor: '#5BE05E',
    roofTrimColor: '#1B5E17',
    door: { x: 24, y: 18 },
    desk: { x: 26, y: 22 }, // Glowing green pad right below the curved Triple-Monitor Ops Desk
    description:
      'Karen runs The Watchdog heartbeat monitor and manages daily checklists and ledgers from the triple-monitor desk inside Workshop.'
  },
  {
    id: 'broadcast-relay',
    name: 'BROADCAST · Promotion',
    subtitle: 'Role 03 · Promotion & Diagnostics AI',
    roleHint: 'scout',
    x: 33,
    y: 17,
    width: ROOM_SIZE,
    height: ROOM_SIZE,
    roofColor: '#CE4BFF',
    roofTrimColor: '#5B136B',
    door: { x: 34, y: 23 },
    desk: { x: 40, y: 23 }, // Open broadcast deck near the satellite dish & violet floor pads
    description:
      'Jocasta prepares outbound promotion drafts, audits system headroom, and runs sandbox verification checks from the violet Broadcast beacon.'
  }
];

export const LEGACY_SECTOR_ID_MAP: Record<string, string> = {
  'town-hall': 'bridge-core',
  'forge-workshop': 'workshop-fab',
  'village-library': 'recon-lab',
  'counting-house': 'ops-desk',
  'watchtower-post': 'broadcast-relay'
};

export function normalizeSectorId(id: string): string {
  return LEGACY_SECTOR_ID_MAP[id] || id;
}

// Guaranteed dry, non-water, non-obstacle meeting/stroll pads across all 4 active chambers
export const SYSTEM_MEETING_SPOTS: TilePoint[] = [
  { x: 23, y: 23 }, // Workshop central intersection
  { x: 24, y: 24 }, // Workshop central hub east
  { x: 21, y: 28 }, // Workshop furnace inspection pad
  { x: 26, y: 27 }, // Workshop assembly pad
  { x: 24, y: 10 }, // Bridge south deck pad
  { x: 11, y: 20 }, // Recon top-right console pad
  { x: 10, y: 24 }, // Recon east radar pad
  { x: 38, y: 21 }, // Broadcast north-west violet ring pad
  { x: 38, y: 26 }, // Broadcast south-west violet ring pad
  { x: 43, y: 21 }  // Broadcast north-east violet ring pad
];

function paintRect(
  grid: TileKind[][],
  room: SystemChamberSpec,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number,
  kind: TileKind
) {
  for (let dy = dy1; dy <= dy2; dy++) {
    for (let dx = dx1; dx <= dx2; dx++) {
      const tx = room.x + dx;
      const ty = room.y + dy;
      if (ty >= 0 && ty < MAP_ROWS && tx >= 0 && tx < MAP_COLS) {
        grid[ty][tx] = kind;
      }
    }
  }
}

export function buildOperatingSystemGrid(): TileKind[][] {
  const grid: TileKind[][] = Array.from({ length: MAP_ROWS }, () =>
    Array.from({ length: MAP_COLS }, () => 'void')
  );

  for (const room of SYSTEM_CHAMBERS) {
    for (let dy = 0; dy < room.height; dy++) {
      for (let dx = 0; dx < room.width; dx++) {
        const tx = room.x + dx;
        const ty = room.y + dy;
        if (ty >= 0 && ty < MAP_ROWS && tx >= 0 && tx < MAP_COLS) {
          if (room.locked) {
            grid[ty][tx] = 'locked_room';
          } else {
            // 1-tile perimeter wall around every active chamber
            const isInner = dx >= 1 && dx <= room.width - 2 && dy >= 1 && dy <= room.height - 2;
            grid[ty][tx] = isInner ? 'room_floor' : 'wall';
          }
        }
      }
    }

    if (room.locked) continue;

    // Paint exact 1:1 furniture obstacles & strictly impassable WATER zones per chamber
    if (room.id === 'the-bridge') {
      // Central circular glowing orange hologram ring
      paintRect(grid, room, 5, 4, 8, 7, 'obstacle');
      // Corner planters & side consoles
      paintRect(grid, room, 1, 1, 3, 2, 'obstacle');
      paintRect(grid, room, 1, 3, 2, 5, 'obstacle');
      paintRect(grid, room, 1, 7, 2, 8, 'obstacle');
      paintRect(grid, room, 10, 1, 12, 2, 'obstacle');
      paintRect(grid, room, 11, 3, 12, 5, 'obstacle');
      paintRect(grid, room, 10, 6, 12, 8, 'obstacle');
      // Bottom-left and bottom-right curved consoles (leaving center aisle dx=6..7 open)
      paintRect(grid, room, 1, 9, 2, 12, 'obstacle');
      paintRect(grid, room, 3, 11, 5, 12, 'obstacle');
      paintRect(grid, room, 11, 9, 12, 12, 'obstacle');
      paintRect(grid, room, 8, 11, 10, 12, 'obstacle');
    } else if (room.id === 'research') {
      // WATER: Entire left interior flowing stream + top-left waterfall splash basin
      paintRect(grid, room, 1, 2, 2, 10, 'water');
      paintRect(grid, room, 3, 2, 3, 3, 'water');
      // WATER: Bottom-right mossy koi & lily-pad pond + waterfall intake
      paintRect(grid, room, 10, 9, 12, 12, 'water');

      // OBSTACLES: Central glowing cyan radar hologram table
      paintRect(grid, room, 5, 5, 8, 8, 'obstacle');
      // Top-left waterfall pump & plants
      paintRect(grid, room, 1, 1, 5, 1, 'obstacle');
      // Top-right cyan console desk bank
      paintRect(grid, room, 8, 1, 12, 2, 'obstacle');
      // Mid-right bonsai planter (keeps east doorway dy=6..7 open!)
      paintRect(grid, room, 11, 4, 12, 5, 'obstacle');
      // Bottom-left overgrown trees & consoles
      paintRect(grid, room, 1, 11, 5, 12, 'obstacle');
      paintRect(grid, room, 8, 12, 9, 12, 'obstacle');
    } else if (room.id === 'workshop') {
      // WATER: Mid-right indoor waterfall & turquoise pool
      paintRect(grid, room, 11, 3, 12, 5, 'water');

      // OBSTACLES: Top supply spools & tanks
      paintRect(grid, room, 1, 1, 5, 2, 'obstacle');
      paintRect(grid, room, 1, 3, 1, 5, 'obstacle');
      paintRect(grid, room, 8, 1, 12, 2, 'obstacle');
      // 4 Major Workshop Equipment Islands (leaving glowing pads & central cross-aisles open!)
      paintRect(grid, room, 3, 3, 5, 5, 'obstacle'); // 3D Resin Fabricator (pad at dx=4,dy=6)
      paintRect(grid, room, 8, 3, 10, 4, 'obstacle'); // Triple-Monitor Ops Desk (pad at dx=9,dy=5)
      paintRect(grid, room, 3, 8, 5, 10, 'obstacle'); // Industrial Forge Furnace (pad at dx=4,dy=11)
      paintRect(grid, room, 8, 8, 10, 9, 'obstacle'); // Heavy Assembly Workbench (pad at dx=9,dy=10)
      // Bottom-left pipes & glowing cyan tank
      paintRect(grid, room, 1, 8, 2, 12, 'obstacle');
      // Bottom-right coiled cables & shelves
      paintRect(grid, room, 11, 8, 12, 12, 'obstacle');
    } else if (room.id === 'broadcast') {
      // WATER: Bottom-left glowing turquoise waterfall pool + lush ferns
      paintRect(grid, room, 1, 10, 5, 12, 'water');

      // OBSTACLES: Top-left vertical laser beacon spire
      paintRect(grid, room, 1, 1, 3, 5, 'obstacle');
      // Top-right purple server banks & glowing plasma cylinders
      paintRect(grid, room, 8, 1, 12, 3, 'obstacle');
      // Mid-left twin cryo pods (keeps west doorway dy=6..7 open!)
      paintRect(grid, room, 1, 8, 3, 9, 'obstacle');
      // Mid-right metallic satellite dish platform
      paintRect(grid, room, 10, 5, 12, 7, 'obstacle');
      // Lower-right curved broadcast control console
      paintRect(grid, room, 9, 8, 12, 9, 'obstacle');
      paintRect(grid, room, 8, 11, 12, 12, 'obstacle');
    }
  }

  // Open exact 2-tile-wide airlock doorways & active corridors between chambers
  for (const c of SYSTEM_CORRIDORS) {
    if (!c.active) continue;
    for (let dy = 0; dy < c.height; dy++) {
      for (let dx = 0; dx < c.width; dx++) {
        grid[c.y + dy][c.x + dx] = 'corridor';
      }
    }
    // Pierce the 1-tile chamber walls cleanly on both ends of the active corridor
    if (c.orientation === 'vertical') {
      for (let dx = 0; dx < c.width; dx++) {
        grid[c.y - 1][c.x + dx] = 'corridor';
        grid[c.y + c.height][c.x + dx] = 'corridor';
      }
    } else {
      for (let dy = 0; dy < c.height; dy++) {
        grid[c.y + dy][c.x - 1] = 'corridor';
        grid[c.y + dy][c.x + c.width] = 'corridor';
      }
    }
  }

  return grid;
}

const CACHED_GRID = buildOperatingSystemGrid();

export function getOperatingSystemGrid(): TileKind[][] {
  return CACHED_GRID;
}

export function getTileKind(x: number, y: number): TileKind {
  if (x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) return 'void';
  return CACHED_GRID[y][x];
}

export function isWaterTile(x: number, y: number): boolean {
  return getTileKind(x, y) === 'water';
}

/**
 * Strict terrain walkability check:
 * ONLY dry 'room_floor' and active 'corridor' tiles are walkable.
 * Water, walls, furniture obstacles, locked rooms, and void are strictly impassable.
 */
export function isTileWalkable(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= MAP_COLS || y >= MAP_ROWS) return false;
  const tile = CACHED_GRID[y][x];
  return tile === 'room_floor' || tile === 'corridor';
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Finds the nearest guaranteed dry, walkable floor tile not in `blocked`.
 */
export function findNearestWalkableTile(origin: TilePoint, blocked?: Set<string>): TilePoint {
  const ox = Math.max(0, Math.min(MAP_COLS - 1, Math.round(origin.x)));
  const oy = Math.max(0, Math.min(MAP_ROWS - 1, Math.round(origin.y)));

  if (isTileWalkable(ox, oy) && !blocked?.has(tileKey(ox, oy))) {
    return { x: ox, y: oy };
  }

  const visited = new Set<string>([tileKey(ox, oy)]);
  const queue: TilePoint[] = [{ x: ox, y: oy }];
  const dirs: TilePoint[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (nx < 0 || ny < 0 || nx >= MAP_COLS || ny >= MAP_ROWS) continue;
      const k = tileKey(nx, ny);
      if (visited.has(k)) continue;
      visited.add(k);
      if (isTileWalkable(nx, ny) && !blocked?.has(k)) {
        return { x: nx, y: ny };
      }
      queue.push({ x: nx, y: ny });
    }
  }

  // Fallback to Workshop central intersection
  return { x: 23, y: 23 };
}

/**
 * Collision-safe 4-directional orthogonal A* pathfinder.
 * - Strictly avoids walls, furniture obstacles, locked rooms, void, and ALL water tiles.
 * - Respects dynamic `blocked` tiles (other agents) to route around teammates.
 * - NEVER returns a straight-line fallback through walls or water; returns [] if unreachable.
 */
export function findOperatingSystemPath(
  start: TilePoint,
  goal: TilePoint,
  blocked?: Set<string>
): TilePoint[] {
  const sx = Math.round(start.x);
  const sy = Math.round(start.y);
  let gx = Math.round(goal.x);
  let gy = Math.round(goal.y);

  // Snap goal to nearest dry walkable unblocked tile if goal is on water/obstacle/occupied
  if (!isTileWalkable(gx, gy) || blocked?.has(tileKey(gx, gy))) {
    const safeGoal = findNearestWalkableTile({ x: gx, y: gy }, blocked);
    gx = safeGoal.x;
    gy = safeGoal.y;
  }

  if (sx === gx && sy === gy) return [];

  const open: Array<{ x: number; y: number; g: number; f: number }> = [
    { x: sx, y: sy, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy) }
  ];
  const cameFrom = new Map<string, TilePoint>();
  const gScore = new Map<string, number>([[tileKey(sx, sy), 0]]);
  const closed = new Set<string>();

  const dirs: TilePoint[] = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 }
  ];

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift()!;
    const cKey = tileKey(current.x, current.y);
    if (closed.has(cKey)) continue;
    closed.add(cKey);

    if (current.x === gx && current.y === gy) {
      const result: TilePoint[] = [];
      let trace: TilePoint | undefined = { x: gx, y: gy };
      while (trace && !(trace.x === sx && trace.y === sy)) {
        result.push(trace);
        trace = cameFrom.get(tileKey(trace.x, trace.y));
      }
      result.reverse();
      return result;
    }

    for (const d of dirs) {
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (!isTileWalkable(nx, ny)) continue;
      const nKey = tileKey(nx, ny);
      if (closed.has(nKey)) continue;
      if (blocked?.has(nKey) && !(nx === gx && ny === gy)) continue;

      const tentativeG = current.g + 1;
      const prevG = gScore.get(nKey);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nKey, { x: current.x, y: current.y });
        gScore.set(nKey, tentativeG);
        const h = Math.abs(gx - nx) + Math.abs(gy - ny);
        open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h });
      }
    }
  }

  // Strictly refuse to walk through walls/water when no valid dry path exists
  return [];
}
