import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import type { AgentProfile, SystemSectorDefinition, TaskRecord } from '../shared/types.ts';
import { computeAgentMood } from '../shared/agentMood.ts';
import {
  MAP_COLS,
  MAP_ROWS,
  SYSTEM_CHAMBERS,
  SYSTEM_CORRIDORS,
  TILE_SIZE,
  type SystemChamberSpec
} from '../shared/operatingSystemMap.ts';
import {
  AgentSpriteBank,
  getVisionQuestStyle,
  type SpriteDirection
} from './agentSprites.ts';

interface OperatingSystemCanvasProps {
  agents: AgentProfile[];
  sectors: SystemSectorDefinition[];
  tasks: TaskRecord[];
  pendingGateCount: number;
  selectedAgentId: string | null;
  selectedSectorId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  onSelectSector: (sectorId: string | null) => void;
}

interface VisualAgent {
  x: number;
  y: number;
  stepQueue: Array<{ x: number; y: number }>;
  lastServerTileX: number;
  lastServerTileY: number;
  distanceWalked: number;
  facing: SpriteDirection;
  frameIndex: number;
  isMoving: boolean;
  lastStepFrame: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface AmbientMote {
  roomId: string;
  rxNorm: number;
  ryNorm: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  color: string;
}

/**
 * Static-anchored hovering bioluminescent firefly sprite (gentle figure-8 hover in place).
 */
interface HoveringFirefly {
  roomId: string;
  anchorRx: number; // 0..1 inside chamber
  anchorRy: number;
  ampX: number; // px gentle hover radius
  ampY: number;
  freq: number;
  pulseSpeed: number;
  phase: number;
  coreColor: string;
  glowRgba: string;
  size: number;
}

/**
 * Static hardware status LED sprite anchored to chamber consoles / server racks.
 */
interface ConsoleLedSprite {
  roomId: string;
  rxNorm: number;
  ryNorm: number;
  color: string;
  blinkRate: number;
  phase: number;
}

/**
 * Static hovering holographic micro-buoy sprite anchored over tactical points.
 */
interface HoloBuoySprite {
  roomId: string;
  rxNorm: number;
  ryNorm: number;
  color: string;
  phase: number;
}

/**
 * Decorative floating lotus flower & gliding koi sprites anchored to indoor ponds.
 */
interface PondSprite {
  roomId: string;
  rxNorm: number;
  ryNorm: number;
  kind: 'lotus' | 'koi';
  color: string;
  phase: number;
  orbitR: number;
}

const WORLD_W = MAP_COLS * TILE_SIZE; // 1152
const WORLD_H = MAP_ROWS * TILE_SIZE; // 768
const WALK_SEQUENCE = [1, 2, 3, 0] as const;
const PIXELS_PER_WALK_FRAME = 7.2;

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Deterministic static-anchored decorative hovering fireflies across all 4 chambers
const STATIC_HOVERING_FIREFLIES: HoveringFirefly[] = [
  // THE BRIDGE — warm gold & amber fireflies around greenery planters and hologram deck
  { roomId: 'the-bridge', anchorRx: 0.14, anchorRy: 0.24, ampX: 3.4, ampY: 2.2, freq: 1.35, pulseSpeed: 2.8, phase: 0.2, coreColor: '#FFF5B8', glowRgba: 'rgba(255, 198, 88, 0.55)', size: 1.6 },
  { roomId: 'the-bridge', anchorRx: 0.17, anchorRy: 0.54, ampX: 2.8, ampY: 2.5, freq: 1.6, pulseSpeed: 3.2, phase: 1.5, coreColor: '#FFD980', glowRgba: 'rgba(255, 162, 62, 0.5)', size: 1.4 },
  { roomId: 'the-bridge', anchorRx: 0.84, anchorRy: 0.22, ampX: 3.2, ampY: 2.1, freq: 1.4, pulseSpeed: 2.6, phase: 2.4, coreColor: '#FFF6C2', glowRgba: 'rgba(255, 206, 94, 0.55)', size: 1.6 },
  { roomId: 'the-bridge', anchorRx: 0.87, anchorRy: 0.48, ampX: 2.5, ampY: 2.8, freq: 1.5, pulseSpeed: 3.4, phase: 3.8, coreColor: '#FFCB72', glowRgba: 'rgba(255, 154, 58, 0.48)', size: 1.5 },
  { roomId: 'the-bridge', anchorRx: 0.28, anchorRy: 0.83, ampX: 3.1, ampY: 1.9, freq: 1.25, pulseSpeed: 2.9, phase: 4.9, coreColor: '#FFE8A3', glowRgba: 'rgba(255, 190, 82, 0.5)', size: 1.4 },
  { roomId: 'the-bridge', anchorRx: 0.72, anchorRy: 0.84, ampX: 3.0, ampY: 2.0, freq: 1.45, pulseSpeed: 3.1, phase: 5.7, coreColor: '#FFF2B2', glowRgba: 'rgba(255, 195, 88, 0.52)', size: 1.5 },
  { roomId: 'the-bridge', anchorRx: 0.37, anchorRy: 0.27, ampX: 2.4, ampY: 1.8, freq: 1.7, pulseSpeed: 3.5, phase: 0.9, coreColor: '#FFF9D6', glowRgba: 'rgba(255, 214, 118, 0.46)', size: 1.3 },
  { roomId: 'the-bridge', anchorRx: 0.63, anchorRy: 0.26, ampX: 2.6, ampY: 2.1, freq: 1.3, pulseSpeed: 2.7, phase: 2.9, coreColor: '#FFE199', glowRgba: 'rgba(255, 178, 72, 0.48)', size: 1.4 },

  // RECON — dense bioluminescent cyan-aqua & chartreuse fireflies over stream, mossy trees & koi pond
  { roomId: 'research', anchorRx: 0.14, anchorRy: 0.25, ampX: 3.6, ampY: 2.4, freq: 1.45, pulseSpeed: 3.1, phase: 0.4, coreColor: '#D8FFFF', glowRgba: 'rgba(84, 240, 255, 0.62)', size: 1.7 },
  { roomId: 'research', anchorRx: 0.19, anchorRy: 0.46, ampX: 3.0, ampY: 2.8, freq: 1.25, pulseSpeed: 2.6, phase: 1.7, coreColor: '#E8FFB8', glowRgba: 'rgba(176, 255, 128, 0.58)', size: 1.6 },
  { roomId: 'research', anchorRx: 0.16, anchorRy: 0.68, ampX: 3.4, ampY: 2.2, freq: 1.55, pulseSpeed: 3.4, phase: 2.8, coreColor: '#C2F9FF', glowRgba: 'rgba(74, 224, 255, 0.56)', size: 1.5 },
  { roomId: 'research', anchorRx: 0.25, anchorRy: 0.85, ampX: 3.8, ampY: 2.4, freq: 1.35, pulseSpeed: 2.9, phase: 4.1, coreColor: '#F3FFC4', glowRgba: 'rgba(196, 255, 118, 0.6)', size: 1.7 },
  { roomId: 'research', anchorRx: 0.82, anchorRy: 0.77, ampX: 3.5, ampY: 2.3, freq: 1.4, pulseSpeed: 2.7, phase: 5.2, coreColor: '#D4FFFF', glowRgba: 'rgba(92, 246, 255, 0.6)', size: 1.7 },
  { roomId: 'research', anchorRx: 0.88, anchorRy: 0.85, ampX: 2.9, ampY: 2.1, freq: 1.65, pulseSpeed: 3.5, phase: 0.8, coreColor: '#F5FFC8', glowRgba: 'rgba(205, 255, 125, 0.56)', size: 1.5 },
  { roomId: 'research', anchorRx: 0.86, anchorRy: 0.36, ampX: 3.0, ampY: 2.2, freq: 1.3, pulseSpeed: 2.8, phase: 2.1, coreColor: '#C8FAFF', glowRgba: 'rgba(84, 228, 255, 0.5)', size: 1.4 },
  { roomId: 'research', anchorRx: 0.40, anchorRy: 0.16, ampX: 2.7, ampY: 1.8, freq: 1.5, pulseSpeed: 3.0, phase: 3.6, coreColor: '#E4FFBF', glowRgba: 'rgba(150, 255, 148, 0.52)', size: 1.4 },
  { roomId: 'research', anchorRx: 0.34, anchorRy: 0.62, ampX: 2.9, ampY: 2.2, freq: 1.2, pulseSpeed: 2.5, phase: 4.7, coreColor: '#D6FFFF', glowRgba: 'rgba(90, 232, 255, 0.5)', size: 1.3 },

  // WORKSHOP — lush emerald-mint & warm golden-amber fireflies along mossy borders, waterfall & forge
  { roomId: 'workshop', anchorRx: 0.13, anchorRy: 0.38, ampX: 3.2, ampY: 2.4, freq: 1.35, pulseSpeed: 2.9, phase: 0.6, coreColor: '#E2FFD2', glowRgba: 'rgba(120, 255, 118, 0.6)', size: 1.6 },
  { roomId: 'workshop', anchorRx: 0.14, anchorRy: 0.78, ampX: 3.4, ampY: 2.6, freq: 1.5, pulseSpeed: 3.3, phase: 1.9, coreColor: '#C9FFF8', glowRgba: 'rgba(88, 250, 220, 0.56)', size: 1.6 },
  { roomId: 'workshop', anchorRx: 0.87, anchorRy: 0.25, ampX: 3.3, ampY: 2.2, freq: 1.4, pulseSpeed: 2.7, phase: 2.7, coreColor: '#D8FFFF', glowRgba: 'rgba(102, 246, 255, 0.6)', size: 1.7 },
  { roomId: 'workshop', anchorRx: 0.90, anchorRy: 0.38, ampX: 2.8, ampY: 2.5, freq: 1.6, pulseSpeed: 3.2, phase: 3.9, coreColor: '#ECFFBE', glowRgba: 'rgba(170, 255, 110, 0.58)', size: 1.6 },
  { roomId: 'workshop', anchorRx: 0.88, anchorRy: 0.74, ampX: 3.1, ampY: 2.1, freq: 1.3, pulseSpeed: 2.8, phase: 5.0, coreColor: '#D8FFCA', glowRgba: 'rgba(105, 245, 115, 0.54)', size: 1.5 },
  { roomId: 'workshop', anchorRx: 0.45, anchorRy: 0.15, ampX: 2.8, ampY: 1.9, freq: 1.45, pulseSpeed: 3.0, phase: 1.1, coreColor: '#FFF3BA', glowRgba: 'rgba(255, 210, 96, 0.52)', size: 1.4 },
  { roomId: 'workshop', anchorRx: 0.62, anchorRy: 0.87, ampX: 3.0, ampY: 2.0, freq: 1.25, pulseSpeed: 2.6, phase: 3.2, coreColor: '#E5FFCC', glowRgba: 'rgba(130, 255, 128, 0.54)', size: 1.5 },
  { roomId: 'workshop', anchorRx: 0.22, anchorRy: 0.55, ampX: 2.5, ampY: 2.3, freq: 1.55, pulseSpeed: 3.4, phase: 4.4, coreColor: '#FFE59A', glowRgba: 'rgba(255, 178, 72, 0.52)', size: 1.4 },
  { roomId: 'workshop', anchorRx: 0.74, anchorRy: 0.52, ampX: 2.7, ampY: 2.0, freq: 1.35, pulseSpeed: 2.8, phase: 5.9, coreColor: '#DCFFD4', glowRgba: 'rgba(116, 250, 126, 0.5)', size: 1.3 },

  // BROADCAST — ethereal violet-magenta & turquoise waterfall fireflies
  { roomId: 'broadcast', anchorRx: 0.14, anchorRy: 0.82, ampX: 3.5, ampY: 2.3, freq: 1.4, pulseSpeed: 2.9, phase: 0.3, coreColor: '#D6FFFF', glowRgba: 'rgba(84, 240, 255, 0.62)', size: 1.7 },
  { roomId: 'broadcast', anchorRx: 0.28, anchorRy: 0.88, ampX: 3.2, ampY: 2.1, freq: 1.55, pulseSpeed: 3.3, phase: 1.6, coreColor: '#F3FFC8', glowRgba: 'rgba(182, 255, 138, 0.56)', size: 1.6 },
  { roomId: 'broadcast', anchorRx: 0.37, anchorRy: 0.78, ampX: 2.9, ampY: 2.4, freq: 1.3, pulseSpeed: 2.7, phase: 2.9, coreColor: '#F5D4FF', glowRgba: 'rgba(222, 118, 255, 0.58)', size: 1.6 },
  { roomId: 'broadcast', anchorRx: 0.25, anchorRy: 0.29, ampX: 3.1, ampY: 2.5, freq: 1.5, pulseSpeed: 3.4, phase: 4.0, coreColor: '#FFD6FF', glowRgba: 'rgba(232, 112, 255, 0.62)', size: 1.7 },
  { roomId: 'broadcast', anchorRx: 0.66, anchorRy: 0.18, ampX: 2.8, ampY: 1.9, freq: 1.35, pulseSpeed: 2.8, phase: 5.1, coreColor: '#F0CCFF', glowRgba: 'rgba(210, 108, 255, 0.54)', size: 1.5 },
  { roomId: 'broadcast', anchorRx: 0.86, anchorRy: 0.27, ampX: 2.6, ampY: 2.2, freq: 1.6, pulseSpeed: 3.1, phase: 0.9, coreColor: '#FFE0FF', glowRgba: 'rgba(230, 128, 255, 0.56)', size: 1.5 },
  { roomId: 'broadcast', anchorRx: 0.86, anchorRy: 0.76, ampX: 3.0, ampY: 2.0, freq: 1.25, pulseSpeed: 2.6, phase: 2.2, coreColor: '#E9C6FF', glowRgba: 'rgba(202, 102, 255, 0.52)', size: 1.4 },
  { roomId: 'broadcast', anchorRx: 0.52, anchorRy: 0.42, ampX: 2.4, ampY: 2.0, freq: 1.45, pulseSpeed: 3.0, phase: 3.7, coreColor: '#F8DCFF', glowRgba: 'rgba(224, 128, 255, 0.48)', size: 1.3 }
];

// Crisp static blinking console / server-rack indicator LEDs anchored to hardware surfaces
const STATIC_CONSOLE_LEDS: ConsoleLedSprite[] = [
  // THE BRIDGE
  { roomId: 'the-bridge', rxNorm: 0.16, ryNorm: 0.74, color: '#FFB347', blinkRate: 2.6, phase: 0.2 },
  { roomId: 'the-bridge', rxNorm: 0.22, ryNorm: 0.88, color: '#5BE05E', blinkRate: 1.9, phase: 1.4 },
  { roomId: 'the-bridge', rxNorm: 0.34, ryNorm: 0.88, color: '#FF9838', blinkRate: 3.1, phase: 2.6 },
  { roomId: 'the-bridge', rxNorm: 0.66, ryNorm: 0.88, color: '#FF9838', blinkRate: 2.8, phase: 0.9 },
  { roomId: 'the-bridge', rxNorm: 0.78, ryNorm: 0.88, color: '#5BE05E', blinkRate: 2.2, phase: 3.3 },
  { roomId: 'the-bridge', rxNorm: 0.84, ryNorm: 0.74, color: '#FFB347', blinkRate: 3.4, phase: 4.5 },
  // RECON
  { roomId: 'research', rxNorm: 0.66, ryNorm: 0.14, color: '#4AD8FF', blinkRate: 2.4, phase: 0.5 },
  { roomId: 'research', rxNorm: 0.73, ryNorm: 0.14, color: '#7CFF8E', blinkRate: 3.2, phase: 1.8 },
  { roomId: 'research', rxNorm: 0.80, ryNorm: 0.14, color: '#4AD8FF', blinkRate: 2.0, phase: 3.1 },
  { roomId: 'research', rxNorm: 0.87, ryNorm: 0.14, color: '#FFE066', blinkRate: 3.6, phase: 4.4 },
  { roomId: 'research', rxNorm: 0.32, ryNorm: 0.90, color: '#4AD8FF', blinkRate: 2.7, phase: 2.2 },
  { roomId: 'research', rxNorm: 0.41, ryNorm: 0.90, color: '#7CFF8E', blinkRate: 2.1, phase: 5.0 },
  // WORKSHOP
  { roomId: 'workshop', rxNorm: 0.64, ryNorm: 0.30, color: '#5BE05E', blinkRate: 2.9, phase: 0.3 },
  { roomId: 'workshop', rxNorm: 0.70, ryNorm: 0.30, color: '#4AD8FF', blinkRate: 2.2, phase: 1.7 },
  { roomId: 'workshop', rxNorm: 0.76, ryNorm: 0.30, color: '#FFB020', blinkRate: 3.5, phase: 3.0 },
  { roomId: 'workshop', rxNorm: 0.65, ryNorm: 0.13, color: '#5BE05E', blinkRate: 1.8, phase: 4.1 },
  { roomId: 'workshop', rxNorm: 0.72, ryNorm: 0.13, color: '#5BE05E', blinkRate: 2.5, phase: 5.3 },
  { roomId: 'workshop', rxNorm: 0.16, ryNorm: 0.84, color: '#4AD8FF', blinkRate: 2.1, phase: 0.9 },
  // BROADCAST
  { roomId: 'broadcast', rxNorm: 0.64, ryNorm: 0.16, color: '#CE4BFF', blinkRate: 2.5, phase: 0.4 },
  { roomId: 'broadcast', rxNorm: 0.72, ryNorm: 0.16, color: '#7AEBFF', blinkRate: 3.3, phase: 1.6 },
  { roomId: 'broadcast', rxNorm: 0.80, ryNorm: 0.16, color: '#CE4BFF', blinkRate: 2.1, phase: 2.8 },
  { roomId: 'broadcast', rxNorm: 0.88, ryNorm: 0.16, color: '#FF70D8', blinkRate: 3.7, phase: 4.0 },
  { roomId: 'broadcast', rxNorm: 0.71, ryNorm: 0.68, color: '#CE4BFF', blinkRate: 2.8, phase: 1.2 },
  { roomId: 'broadcast', rxNorm: 0.80, ryNorm: 0.68, color: '#7CFF8E', blinkRate: 2.0, phase: 3.5 }
];

// Static hovering holographic micro-buoys gently bobbing over key sector markers
const STATIC_HOLO_BUOYS: HoloBuoySprite[] = [
  { roomId: 'the-bridge', rxNorm: 0.34, ryNorm: 0.44, color: '#FFAD55', phase: 0.0 },
  { roomId: 'the-bridge', rxNorm: 0.66, ryNorm: 0.44, color: '#FFAD55', phase: 3.14 },
  { roomId: 'research', rxNorm: 0.73, ryNorm: 0.34, color: '#64E6FF', phase: 1.1 },
  { roomId: 'research', rxNorm: 0.69, ryNorm: 0.68, color: '#64E6FF', phase: 4.2 },
  { roomId: 'broadcast', rxNorm: 0.38, ryNorm: 0.36, color: '#DF7BFF', phase: 2.1 },
  { roomId: 'broadcast', rxNorm: 0.38, ryNorm: 0.66, color: '#DF7BFF', phase: 5.0 }
];

// Decorative floating lotus flowers & tiny glowing koi sprites inside the indoor ponds
const STATIC_POND_SPRITES: PondSprite[] = [
  // Recon bottom-right koi & lily pond
  { roomId: 'research', rxNorm: 0.80, ryNorm: 0.78, kind: 'lotus', color: '#FFB6D9', phase: 0.3, orbitR: 0 },
  { roomId: 'research', rxNorm: 0.86, ryNorm: 0.84, kind: 'lotus', color: '#FFF0F7', phase: 2.1, orbitR: 0 },
  { roomId: 'research', rxNorm: 0.83, ryNorm: 0.81, kind: 'koi', color: '#FF9852', phase: 0.7, orbitR: 6.5 },
  { roomId: 'research', rxNorm: 0.82, ryNorm: 0.82, kind: 'koi', color: '#8BF7FF', phase: 3.8, orbitR: 5.0 },
  // Broadcast bottom-left turquoise waterfall pool
  { roomId: 'broadcast', rxNorm: 0.22, ryNorm: 0.84, kind: 'lotus', color: '#E9B8FF', phase: 1.2, orbitR: 0 },
  { roomId: 'broadcast', rxNorm: 0.31, ryNorm: 0.85, kind: 'koi', color: '#8CFFFF', phase: 1.9, orbitR: 6.0 }
];

export function OperatingSystemCanvas({
  agents,
  sectors,
  tasks,
  pendingGateCount,
  selectedAgentId,
  selectedSectorId,
  onSelectAgent,
  onSelectSector
}: OperatingSystemCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const agentsRef = useRef<AgentProfile[]>(agents);
  const sectorsRef = useRef<SystemSectorDefinition[]>(sectors);
  const tasksRef = useRef<TaskRecord[]>(tasks);
  const pendingGateRef = useRef<number>(pendingGateCount);
  const selectedAgentRef = useRef<string | null>(selectedAgentId);
  const selectedSectorRef = useRef<string | null>(selectedSectorId);
  const visualAgentsRef = useRef<Map<string, VisualAgent>>(new Map());
  const roomImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const spriteBankRef = useRef<AgentSpriteBank | null>(null);

  const [zoomPct, setZoomPct] = useState(100);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  const cameraRef = useRef({
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    initialized: false
  });

  const dragRef = useRef({
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0
  });

  agentsRef.current = agents;
  sectorsRef.current = sectors;
  tasksRef.current = tasks;
  pendingGateRef.current = pendingGateCount;
  selectedAgentRef.current = selectedAgentId;
  selectedSectorRef.current = selectedSectorId;

  // Queue orthogonal tile waypoints from server updates so sprites NEVER cut diagonally across walls or water
  useEffect(() => {
    const map = visualAgentsRef.current;
    const activeIds = new Set(agents.map((a) => a.id));
    for (const id of map.keys()) {
      if (!activeIds.has(id)) map.delete(id);
    }
    for (const agent of agents) {
      const existing = map.get(agent.id);
      const tx = (agent.position.x + 0.5) * TILE_SIZE;
      const ty = (agent.position.y + 0.5) * TILE_SIZE;
      if (!existing) {
        map.set(agent.id, {
          x: tx,
          y: ty,
          stepQueue: [],
          lastServerTileX: agent.position.x,
          lastServerTileY: agent.position.y,
          distanceWalked: 0,
          facing: agent.facing || 'down',
          frameIndex: 0,
          isMoving: false,
          lastStepFrame: 0
        });
      } else if (
        agent.position.x !== existing.lastServerTileX ||
        agent.position.y !== existing.lastServerTileY
      ) {
        const manhattan =
          Math.abs(agent.position.x - existing.lastServerTileX) +
          Math.abs(agent.position.y - existing.lastServerTileY);

        if (manhattan > 6) {
          existing.x = tx;
          existing.y = ty;
          existing.stepQueue = [];
        } else {
          const lastQueued = existing.stepQueue[existing.stepQueue.length - 1];
          if (!lastQueued || Math.abs(lastQueued.x - tx) > 0.5 || Math.abs(lastQueued.y - ty) > 0.5) {
            existing.stepQueue.push({ x: tx, y: ty });
            if (existing.stepQueue.length > 6) {
              existing.stepQueue = existing.stepQueue.slice(-3);
            }
          }
        }
        existing.lastServerTileX = agent.position.x;
        existing.lastServerTileY = agent.position.y;
      }
    }
  }, [agents]);

  // Preload the 4 1:1 pixel-art chamber maps
  useEffect(() => {
    const cache = roomImagesRef.current;
    for (const room of SYSTEM_CHAMBERS) {
      if (!room.imageUrl || cache.has(room.id)) continue;
      const img = new Image();
      img.src = room.imageUrl;
      cache.set(room.id, img);
    }
  }, []);

  const fitView = () => {
    const container = containerRef.current;
    if (!container) return;
    const cw = container.clientWidth || 800;
    const ch = container.clientHeight || 600;
    const scale = Math.max(0.45, Math.min(cw / WORLD_W, ch / WORLD_H) * 0.96);
    cameraRef.current = {
      scale,
      offsetX: (cw - WORLD_W * scale) / 2,
      offsetY: (ch - WORLD_H * scale) / 2,
      initialized: true
    };
    setZoomPct(Math.round(scale * 100));
  };

  const adjustZoom = (factor: number, pivotX?: number, pivotY?: number) => {
    const container = containerRef.current;
    if (!container) return;
    const cw = container.clientWidth || 800;
    const ch = container.clientHeight || 600;
    const cx = pivotX ?? cw / 2;
    const cy = pivotY ?? ch / 2;

    const cam = cameraRef.current;
    const nextScale = Math.max(0.42, Math.min(3.0, cam.scale * factor));
    const worldX = (cx - cam.offsetX) / cam.scale;
    const worldY = (cy - cam.offsetY) / cam.scale;

    cam.scale = nextScale;
    cam.offsetX = cx - worldX * nextScale;
    cam.offsetY = cy - worldY * nextScale;
    setZoomPct(Math.round(nextScale * 100));
  };

  const focusRoom = (room: SystemChamberSpec) => {
    const container = containerRef.current;
    if (!container) return;
    const cw = container.clientWidth || 800;
    const ch = container.clientHeight || 600;
    const rx = (room.x + room.width / 2) * TILE_SIZE;
    const ry = (room.y + room.height / 2) * TILE_SIZE;
    const targetScale = Math.max(
      1.05,
      Math.min(1.9, Math.min(cw, ch) / (room.width * TILE_SIZE * 1.28))
    );
    cameraRef.current = {
      scale: targetScale,
      offsetX: cw / 2 - rx * targetScale,
      offsetY: ch / 2 - ry * targetScale,
      initialized: true
    };
    setZoomPct(Math.round(targetScale * 100));
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!spriteBankRef.current) {
      spriteBankRef.current = new AgentSpriteBank();
    }
    const spriteBank = spriteBankRef.current;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    // Live particle pools for Workshop Furnace, Footsteps & Biome Floating Motes
    const furnaceSparks: SparkParticle[] = [];
    const furnaceSmoke: SmokeParticle[] = [];
    const footstepDust: DustPuff[] = [];
    let sparkTimer = 0;
    let smokeTimer = 0;

    // Seed rich biome-specific floating ambient motes across the 4 active chambers
    const ambientMotes: AmbientMote[] = [];
    const biomeSeeds: Array<{ roomId: string; color: string; count: number }> = [
      { roomId: 'the-bridge', color: '#FFB86B', count: 10 },
      { roomId: 'research', color: '#7AEBFF', count: 10 },
      { roomId: 'workshop', color: '#8BFF8E', count: 10 },
      { roomId: 'broadcast', color: '#E88CFF', count: 10 }
    ];
    for (const seed of biomeSeeds) {
      for (let i = 0; i < seed.count; i++) {
        ambientMotes.push({
          roomId: seed.roomId,
          rxNorm: 0.1 + Math.random() * 0.8,
          ryNorm: 0.1 + Math.random() * 0.8,
          vx: (Math.random() - 0.5) * 0.014,
          vy: -0.008 - Math.random() * 0.012,
          size: 1.3 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          color: seed.color
        });
      }
    }

    const resize = () => {
      // Up to 3x Retina/HiDPI pixel density for ultra-crisp rendering
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cw = Math.max(1, container.clientWidth);
      const ch = Math.max(1, container.clientHeight);
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!cameraRef.current.initialized) {
        fitView();
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    /**
     * Draws decorative static-anchored ambient sprites inside each chamber:
     * - Hovering bioluminescent fireflies (halo + crisp core + fluttering micro-wings)
     * - Blinking console/server hardware LEDs
     * - Hovering holographic micro-buoys
     * - Floating lotus blossoms & gliding koi inside water basins
     */
    const drawStaticAmbientSprites = (
      room: SystemChamberSpec,
      rx: number,
      ry: number,
      rw: number,
      rh: number
    ) => {
      // 1. Pond Lotus Blossoms & Gliding Koi Sprites
      for (const p of STATIC_POND_SPRITES) {
        if (p.roomId !== room.id) continue;
        const bx = rx + p.rxNorm * rw;
        const by = ry + p.ryNorm * rh;
        if (p.kind === 'lotus') {
          const bob = Math.sin(elapsed * 1.8 + p.phase) * 0.6;
          ctx.save();
          // Lily pad base
          ctx.fillStyle = '#2B7A4B';
          ctx.beginPath();
          ctx.ellipse(bx, by + bob, 4.2, 3.0, 0, 0.25, Math.PI * 1.9);
          ctx.fill();
          // Tiny lotus blossom petals
          ctx.fillStyle = p.color;
          ctx.fillRect(Math.round(bx - 1.5), Math.round(by + bob - 1.8), 3, 2);
          ctx.fillRect(Math.round(bx - 0.8), Math.round(by + bob - 2.6), 1.6, 1.4);
          ctx.restore();
        } else {
          // Tiny gliding koi fish sprite orbiting softly inside pond
          const angle = elapsed * 0.72 + p.phase;
          const kx = bx + Math.cos(angle) * p.orbitR;
          const ky = by + Math.sin(angle) * (p.orbitR * 0.65);
          const heading = angle + Math.PI / 2;
          ctx.save();
          ctx.translate(kx, ky);
          ctx.rotate(heading);
          ctx.globalAlpha = 0.78;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.7, 1.15, 0, 0, Math.PI * 2);
          ctx.fill();
          // Subtle swaying tail fin
          const wag = Math.sin(elapsed * 9 + p.phase) * 0.9;
          ctx.beginPath();
          ctx.moveTo(-2.4, 0);
          ctx.lineTo(-4.4, -1.2 + wag);
          ctx.lineTo(-4.4, 1.2 + wag);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // 2. Static Blinking Console & Server Rack Hardware LEDs
      for (const led of STATIC_CONSOLE_LEDS) {
        if (led.roomId !== room.id) continue;
        const lx = rx + led.rxNorm * rw;
        const ly = ry + led.ryNorm * rh;
        const intensity = 0.35 + (Math.sin(elapsed * led.blinkRate + led.phase) + 1) * 0.325;
        ctx.save();
        ctx.globalAlpha = intensity * 0.5;
        ctx.fillStyle = led.color;
        ctx.beginPath();
        ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.45 + intensity * 0.55;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(Math.round(lx - 0.8), Math.round(ly - 0.8), 1.6, 1.6);
        ctx.restore();
      }

      // 3. Static Hovering Holographic Micro-Buoys
      for (const buoy of STATIC_HOLO_BUOYS) {
        if (buoy.roomId !== room.id) continue;
        const bx = rx + buoy.rxNorm * rw;
        const bob = Math.sin(elapsed * 2.3 + buoy.phase) * 2.2;
        const by = ry + buoy.ryNorm * rh + bob;
        const pulse = 0.55 + Math.sin(elapsed * 3.8 + buoy.phase) * 0.25;
        ctx.save();
        // Faint floor shadow beneath buoy
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.ellipse(bx, ry + buoy.ryNorm * rh + 6, 3.2, 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
        // Diamond holo-drone sprite
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = buoy.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, by - 3.6);
        ctx.lineTo(bx + 3.2, by);
        ctx.lineTo(bx, by + 3.6);
        ctx.lineTo(bx - 3.2, by);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(Math.round(bx - 0.8), Math.round(by - 0.8), 1.6, 1.6);
        ctx.restore();
      }

      // 4. Static-Anchored Hovering Bioluminescent Fireflies (halo + fluttering wings + crisp core)
      for (const ff of STATIC_HOVERING_FIREFLIES) {
        if (ff.roomId !== room.id) continue;
        const t = elapsed * ff.freq + ff.phase;
        const fx = rx + ff.anchorRx * rw + Math.sin(t) * ff.ampX;
        const fy = ry + ff.anchorRy * rh + Math.sin(t * 2) * ff.ampY * 0.72 + Math.cos(t * 0.7) * 0.9;
        const glowPulse = 0.28 + ((Math.sin(elapsed * ff.pulseSpeed + ff.phase) + 1) * 0.5) * 0.72;
        const haloR = (4.8 + glowPulse * 4.2) * (ff.size / 1.5);

        ctx.save();
        // Soft bioluminescent radial halo
        const grad = ctx.createRadialGradient(fx, fy, 0.4, fx, fy, haloR);
        grad.addColorStop(0, ff.glowRgba);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = glowPulse * 0.9;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fx, fy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Subtle fluttering pixel micro-wings
        const wingLift = Math.sin(elapsed * 22 + ff.phase * 3) * 1.1;
        ctx.globalAlpha = 0.35 + glowPulse * 0.35;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.fillRect(fx - 2.3, fy - 1.3 + wingLift * 0.45, 1.4, 0.9);
        ctx.fillRect(fx + 0.9, fy - 1.3 - wingLift * 0.45, 1.4, 0.9);

        // Crisp glowing firefly body core
        ctx.globalAlpha = 0.5 + glowPulse * 0.5;
        ctx.fillStyle = ff.coreColor;
        ctx.beginPath();
        ctx.arc(fx, fy, ff.size * 0.85, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(fx - 0.5, fy - 0.5, 1, 1);
        ctx.restore();
      }
    };

    const drawRoomVfx = (
      room: SystemChamberSpec,
      rx: number,
      ry: number,
      rw: number,
      rh: number,
      dt: number
    ) => {
      // Ambient drifting biome data motes inside each active chamber
      for (const m of ambientMotes) {
        if (m.roomId !== room.id) continue;
        m.rxNorm += m.vx * dt;
        m.ryNorm += m.vy * dt;
        if (m.ryNorm < 0.08) {
          m.ryNorm = 0.92;
          m.rxNorm = 0.1 + Math.random() * 0.8;
        }
        if (m.rxNorm < 0.08) m.rxNorm = 0.92;
        if (m.rxNorm > 0.92) m.rxNorm = 0.08;

        const alpha = 0.2 + (Math.sin(elapsed * 2.4 + m.phase) + 1) * 0.24;
        const mx = rx + m.rxNorm * rw;
        const my = ry + m.ryNorm * rh;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(mx, my, m.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 1. THE BRIDGE: Rotating orange tactical hologram sweep + pulsing concentric orbital rings
      if (room.id === 'the-bridge') {
        const cx = rx + rw * 0.5;
        const cy = ry + rh * 0.44;
        const rad = rw * 0.12;
        ctx.save();
        ctx.translate(cx, cy);
        const angle = elapsed * 0.95;
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, rad * 1.45);
        grad.addColorStop(0, 'rgba(255, 214, 120, 0.36)');
        grad.addColorStop(0.6, 'rgba(255, 142, 42, 0.14)');
        grad.addColorStop(1, 'rgba(255, 132, 36, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad * 1.45, 0, Math.PI * 2);
        ctx.fill();

        const pingPhase = (elapsed * 0.48) % 1;
        ctx.strokeStyle = `rgba(255, 200, 110, ${((1 - pingPhase) * 0.55).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, rad * (0.4 + pingPhase * 0.95), 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 232, 156, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * rad, Math.sin(angle) * rad);
        ctx.stroke();
        ctx.restore();
      }

      // 2. RECON: Rotating cyan radar sweep + flowing stream sparkles + lily pond ripples
      if (room.id === 'research') {
        const holoX = rx + rw * 0.5;
        const holoY = ry + rh * 0.5;
        const rad = rw * 0.14;
        const pulse = 0.16 + Math.sin(elapsed * 2.9) * 0.07;
        const grad = ctx.createRadialGradient(holoX, holoY, 4, holoX, holoY, rw * 0.19);
        grad.addColorStop(0, `rgba(74, 216, 255, ${pulse.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(74, 216, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(holoX, holoY, rw * 0.19, 0, Math.PI * 2);
        ctx.fill();

        const sweepA = elapsed * 1.15;
        ctx.save();
        ctx.translate(holoX, holoY);
        ctx.strokeStyle = 'rgba(130, 245, 255, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(sweepA) * rad * 0.72, Math.sin(sweepA) * rad * 0.58);
        ctx.stroke();
        ctx.restore();

        const streamX = rx + rw * 0.155;
        for (let k = 0; k < 7; k++) {
          const phase = (elapsed * 0.58 + k * 0.143) % 1;
          const sy = ry + rh * (0.19 + phase * 0.54);
          ctx.fillStyle = 'rgba(185, 253, 255, 0.72)';
          ctx.fillRect(Math.round(streamX + Math.sin(elapsed * 2.4 + k) * 2.4), Math.round(sy), 2, 4.5);
        }

        const pondX = rx + rw * 0.825;
        const pondY = ry + rh * 0.805;
        const rip = (elapsed * 0.65) % 1;
        ctx.strokeStyle = `rgba(155, 255, 255, ${((1 - rip) * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(pondX, pondY, 3 + rip * 11, 2 + rip * 7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. WORKSHOP: Forge Furnace smoke + sparks, Fabricator green laser + scan glow, Mid-right waterfall
      if (room.id === 'workshop') {
        const chimneyX = rx + rw * 0.265;
        const chimneyY = ry + rh * 0.59;
        const fireboxX = rx + rw * 0.37;
        const fireboxY = ry + rh * 0.7;

        const hearthGrad = ctx.createRadialGradient(fireboxX, fireboxY, 2, fireboxX, fireboxY, 28);
        const flicker = 0.22 + Math.sin(elapsed * 11) * 0.06;
        hearthGrad.addColorStop(0, `rgba(255, 160, 45, ${flicker.toFixed(3)})`);
        hearthGrad.addColorStop(1, 'rgba(255, 110, 20, 0)');
        ctx.fillStyle = hearthGrad;
        ctx.beginPath();
        ctx.arc(fireboxX, fireboxY, 28, 0, Math.PI * 2);
        ctx.fill();

        smokeTimer += dt;
        if (smokeTimer > 0.13) {
          smokeTimer = 0;
          furnaceSmoke.push({
            x: chimneyX + (Math.random() - 0.5) * 4,
            y: chimneyY,
            vx: (Math.random() - 0.5) * 5,
            vy: -16 - Math.random() * 10,
            life: 0,
            maxLife: 1.55 + Math.random() * 0.7,
            size: 4.5 + Math.random() * 3.5
          });
        }

        sparkTimer += dt;
        if (sparkTimer > 0.065) {
          sparkTimer = 0;
          const angle = -Math.PI * 0.22 + (Math.random() - 0.5) * 1.45;
          const speed = 15 + Math.random() * 24;
          furnaceSparks.push({
            x: fireboxX + (Math.random() - 0.5) * 8,
            y: fireboxY + (Math.random() - 0.5) * 4,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 8,
            life: 0,
            maxLife: 0.42 + Math.random() * 0.42,
            size: 1.8 + Math.random() * 1.5,
            color: Math.random() > 0.35 ? '#FFAE2B' : '#FFF4A8'
          });
        }

        for (let i = furnaceSmoke.length - 1; i >= 0; i--) {
          const p = furnaceSmoke[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            furnaceSmoke.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const t = p.life / p.maxLife;
          const alpha = (1 - t) * 0.36;
          const s = p.size * (1 + t * 1.35);
          ctx.fillStyle = `rgba(225, 232, 240, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, s * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }

        for (let i = furnaceSparks.length - 1; i >= 0; i--) {
          const s = furnaceSparks[i];
          s.life += dt;
          if (s.life >= s.maxLife) {
            furnaceSparks.splice(i, 1);
            continue;
          }
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vy += 26 * dt;
          ctx.globalAlpha = 1 - s.life / s.maxLife;
          ctx.fillStyle = s.color;
          ctx.fillRect(Math.round(s.x), Math.round(s.y), Math.round(s.size), Math.round(s.size));
          ctx.globalAlpha = 1;
        }

        const fabX = rx + rw * 0.275;
        const fabY = ry + rh * 0.34;
        const fabW = rw * 0.085;
        const fabH = rh * 0.075;
        const scanY = fabY + ((Math.sin(elapsed * 2.7) + 1) * 0.5) * fabH;
        ctx.fillStyle = 'rgba(180, 255, 175, 0.85)';
        ctx.fillRect(fabX, scanY, fabW, 2);
        ctx.fillStyle = 'rgba(91, 224, 94, 0.14)';
        ctx.fillRect(fabX, fabY, fabW, fabH);

        const wfX = rx + rw * 0.885;
        const wfTop = ry + rh * 0.21;
        for (let k = 0; k < 5; k++) {
          const dropPhase = (elapsed * 2.4 + k * 0.2) % 1;
          ctx.fillStyle = 'rgba(185, 255, 255, 0.78)';
          ctx.fillRect(Math.round(wfX + (k % 2) * 3), Math.round(wfTop + dropPhase * 28), 2, 4);
        }
        const splashPhase = (elapsed * 1.1) % 1;
        ctx.strokeStyle = `rgba(170, 255, 255, ${((1 - splashPhase) * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(wfX + 1, wfTop + 31, 3 + splashPhase * 8, 2 + splashPhase * 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 4. BROADCAST: Vertical Magenta Laser Spire Beam + Expanding Dish Signal Arcs + Bottom-left Waterfall
      if (room.id === 'broadcast') {
        const bx = rx + rw * 0.19;
        const by = ry + rh * 0.22;
        const beamTop = ry - 24;

        ctx.save();
        const outerGrad = ctx.createLinearGradient(bx - 14, by, bx + 14, by);
        outerGrad.addColorStop(0, 'rgba(206, 75, 255, 0)');
        outerGrad.addColorStop(0.5, `rgba(206, 75, 255, ${(0.56 + Math.sin(elapsed * 5.2) * 0.14).toFixed(3)})`);
        outerGrad.addColorStop(1, 'rgba(206, 75, 255, 0)');
        ctx.fillStyle = outerGrad;
        ctx.fillRect(bx - 14, beamTop, 28, by - beamTop);

        const coreGrad = ctx.createLinearGradient(bx - 3.5, by, bx + 3.5, by);
        coreGrad.addColorStop(0, 'rgba(255, 195, 255, 0)');
        coreGrad.addColorStop(0.5, 'rgba(255, 248, 255, 0.96)');
        coreGrad.addColorStop(1, 'rgba(255, 195, 255, 0)');
        ctx.fillStyle = coreGrad;
        ctx.fillRect(bx - 3.5, beamTop, 7, by - beamTop);

        for (let i = 0; i < 5; i++) {
          const p = (elapsed * 1.55 + i * 0.2) % 1;
          const py = by - p * (by - beamTop);
          ctx.fillStyle = 'rgba(255, 240, 255, 0.88)';
          ctx.fillRect(Math.round(bx - 1.2), Math.round(py), 2.4, 7);
        }
        ctx.restore();

        const dishX = rx + rw * 0.81;
        const dishY = ry + rh * 0.43;
        for (let w = 0; w < 2; w++) {
          const waveP = (elapsed * 0.55 + w * 0.5) % 1;
          ctx.strokeStyle = `rgba(220, 130, 255, ${((1 - waveP) * 0.52).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(dishX, dishY, 5 + waveP * 28, Math.PI * 0.9, Math.PI * 1.65);
          ctx.stroke();
        }

        const poolX = rx + rw * 0.295;
        const poolY = ry + rh * 0.765;
        for (let k = 0; k < 4; k++) {
          const drop = (elapsed * 2.2 + k * 0.25) % 1;
          ctx.fillStyle = 'rgba(190, 255, 255, 0.8)';
          ctx.fillRect(Math.round(poolX - 7 + k * 5), Math.round(poolY + drop * 11), 2, 3);
        }
        const bRip = (elapsed * 0.7) % 1;
        ctx.strokeStyle = `rgba(170, 255, 255, ${((1 - bRip) * 0.42).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(poolX, poolY + 13, 4 + bRip * 12, 2 + bRip * 5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw decorative static ambient sprites (hovering fireflies, console LEDs, holo-buoys, pond life)
      drawStaticAmbientSprites(room, rx, ry, rw, rh);
    };

    const drawAgentEntity = (
      agent: AgentProfile,
      vis: VisualAgent,
      renderX: number,
      renderY: number,
      isSelected: boolean
    ) => {
      const style = getVisionQuestStyle(agent);
      const isWorking = agent.state === 'working' || agent.state === 'reporting';
      const mood = computeAgentMood(agent, tasksRef.current, pendingGateRef.current);

      let spriteFrame = 0;
      if (vis.isMoving) {
        spriteFrame = vis.frameIndex;
      } else if (isWorking) {
        spriteFrame = Math.floor(elapsed * 5.2) % 2 === 0 ? 4 : 5;
      } else {
        spriteFrame = 0;
      }

      if (vis.isMoving && vis.stepQueue.length > 0) {
        const lastStep = vis.stepQueue[vis.stepQueue.length - 1];
        const pulseR = 6 + Math.sin(elapsed * 6) * 1.5;
        ctx.save();
        ctx.strokeStyle = `${style.accent}66`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(lastStep.x, lastStep.y + 5, pulseR, pulseR * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (isSelected || isWorking) {
        ctx.save();
        ctx.shadowColor = isSelected ? '#FF9838' : style.accent;
        ctx.shadowBlur = isSelected ? 12 : 8;
        ctx.strokeStyle = isSelected ? '#FF9838' : style.accent;
        ctx.lineWidth = isSelected ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.ellipse(renderX, renderY + 6.5, 10, 4.7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const lifted = spriteFrame === 1 || spriteFrame === 3;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.beginPath();
      ctx.ellipse(renderX, renderY + 6.5, lifted ? 5.8 : 6.8, lifted ? 2.6 : 3.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      spriteBank.drawAgentSprite(ctx, agent, vis.facing, spriteFrame, renderX, renderY, 1.04);

      if (isWorking && !vis.isMoving) {
        const sparkY = renderY - 6 + Math.sin(elapsed * 7) * 2.2;
        ctx.fillStyle = style.accent;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(Math.round(renderX - 10), Math.round(sparkY), 2, 2);
        ctx.fillRect(Math.round(renderX + 8), Math.round(renderY - 9 - Math.sin(elapsed * 7) * 2.2), 2, 2);
        ctx.globalAlpha = 1;
      }

      const pillText = `${agent.name.toLowerCase()} · ${agent.statusBubble}`;
      const truncated = pillText.length > 30 ? `${pillText.slice(0, 29)}…` : pillText;
      ctx.save();
      ctx.font = '600 8px "JetBrains Mono", monospace';
      const tw = ctx.measureText(truncated).width;
      const pw = tw + 14;
      const ph = 13.5;
      const pxPill = Math.round(renderX - pw / 2);
      const pyPill = Math.round(renderY - 33);

      ctx.fillStyle = isSelected ? 'rgba(36, 20, 14, 0.96)' : 'rgba(13, 10, 10, 0.9)';
      roundRectPath(ctx, pxPill, pyPill, pw, ph, 3);
      ctx.fill();
      ctx.strokeStyle = isSelected
        ? '#FF9838'
        : isWorking
          ? 'rgba(91, 224, 94, 0.72)'
          : 'rgba(160, 148, 142, 0.34)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = isWorking ? '#5BE05E' : vis.isMoving ? '#FFB020' : style.accent;
      ctx.fillRect(pxPill + 3.5, pyPill + 4.8, 3.5, 3.5);

      ctx.fillStyle = '#F5F0EE';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncated, pxPill + 10, pyPill + ph / 2 + 0.5);

      if (isWorking) {
        const barW = pw - 4;
        const fillFrac = 0.25 + ((Math.sin(elapsed * 3.5) + 1) * 0.5) * 0.65;
        ctx.fillStyle = style.accent;
        ctx.fillRect(pxPill + 2, pyPill + ph - 1.5, Math.round(barW * fillFrac), 1.5);
      }

      const moodBob = Math.sin(elapsed * 3.1 + agent.position.x * 0.7) * 1.4;
      const badgeCx = Math.round(renderX);
      const badgeCy = Math.round(pyPill - 11 + moodBob);
      const badgeR = 8.2;

      ctx.save();
      ctx.shadowColor = mood.accentColor;
      ctx.shadowBlur = 7;
      ctx.fillStyle = 'rgba(18, 13, 12, 0.92)';
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = `${mood.accentColor}B8`;
      ctx.lineWidth = 1.15;
      ctx.stroke();

      ctx.font = '10.5px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mood.emoji, badgeCx, badgeCy + 0.7);
      ctx.restore();

      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsed += dt;

      const cw = container.clientWidth || 800;
      const ch = container.clientHeight || 600;
      const cam = cameraRef.current;

      // 1. Rich Warm-Obsidian Void Backdrop (#0E0907)
      ctx.fillStyle = '#0E0907';
      ctx.fillRect(0, 0, cw, ch);

      ctx.save();
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);

      // Subtle architectural micro-dot matrix on the void outside chambers
      ctx.fillStyle = 'rgba(255, 224, 200, 0.045)';
      for (let gx = TILE_SIZE; gx < WORLD_W; gx += TILE_SIZE * 2) {
        for (let gy = TILE_SIZE; gy < WORLD_H; gy += TILE_SIZE * 2) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Soft ambient colored light bleed behind active chambers onto the dark void
      for (const room of SYSTEM_CHAMBERS) {
        if (room.locked) continue;
        const cx = (room.x + room.width / 2) * TILE_SIZE;
        const cy = (room.y + room.height / 2) * TILE_SIZE;
        const rRad = room.width * TILE_SIZE * 0.76;
        const aura = ctx.createRadialGradient(cx, cy, rRad * 0.25, cx, cy, rRad);
        aura.addColorStop(0, room.glowRgba.replace(/0\.\d+\)/, '0.16)'));
        aura.addColorStop(1, 'rgba(14, 9, 7, 0)');
        ctx.fillStyle = aura;
        ctx.fillRect(cx - rRad, cy - rRad, rRad * 2, rRad * 2);
      }

      // 2. Connecting System Bus Corridors + static airlock threshold LEDs
      for (const c of SYSTEM_CORRIDORS) {
        const cx = c.x * TILE_SIZE;
        const cy = c.y * TILE_SIZE;
        const w = c.width * TILE_SIZE;
        const h = c.height * TILE_SIZE;

        if (c.active) {
          ctx.save();
          const grad =
            c.orientation === 'vertical'
              ? ctx.createLinearGradient(cx, cy, cx + w, cy)
              : ctx.createLinearGradient(cx, cy, cx, cy + h);
          grad.addColorStop(0, '#D48053');
          grad.addColorStop(0.5, '#F5AE82');
          grad.addColorStop(1, '#D48053');

          ctx.shadowColor = 'rgba(242, 168, 124, 0.35)';
          ctx.shadowBlur = 12;
          ctx.fillStyle = grad;
          if (c.orientation === 'vertical') {
            ctx.fillRect(cx + 4, cy - 3, w - 8, h + 6);
          } else {
            ctx.fillRect(cx - 3, cy + 4, w + 6, h - 8);
          }
          ctx.shadowBlur = 0;

          // Static threshold airlock micro-LEDs flanking active corridors
          const ledBlink = 0.45 + (Math.sin(elapsed * 3.0 + cx * 0.05) + 1) * 0.275;
          ctx.fillStyle = `rgba(255, 240, 210, ${ledBlink.toFixed(3)})`;
          if (c.orientation === 'vertical') {
            ctx.fillRect(cx + 2, cy + 2, 2, 2);
            ctx.fillRect(cx + w - 4, cy + 2, 2, 2);
            ctx.fillRect(cx + 2, cy + h - 4, 2, 2);
            ctx.fillRect(cx + w - 4, cy + h - 4, 2, 2);
          } else {
            ctx.fillRect(cx + 2, cy + 2, 2, 2);
            ctx.fillRect(cx + 2, cy + h - 4, 2, 2);
            ctx.fillRect(cx + w - 4, cy + 2, 2, 2);
            ctx.fillRect(cx + w - 4, cy + h - 4, 2, 2);
          }

          // Traveling bi-directional energy light packets inside active corridors
          for (let pIdx = 0; pIdx < 2; pIdx++) {
            const p = (elapsed * 0.52 + pIdx * 0.5) % 1;
            const pos = pIdx === 0 ? p : 1 - p;
            ctx.fillStyle = 'rgba(255, 248, 238, 0.75)';
            if (c.orientation === 'vertical') {
              ctx.beginPath();
              ctx.arc(cx + (pIdx === 0 ? w * 0.36 : w * 0.64), cy + pos * h, 2, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.arc(cx + pos * w, cy + (pIdx === 0 ? h * 0.36 : h * 0.64), 2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        } else {
          ctx.fillStyle = '#261D17';
          if (c.orientation === 'vertical') {
            ctx.fillRect(cx + 5, cy - 1, w - 10, h + 2);
          } else {
            ctx.fillRect(cx - 1, cy + 5, w + 2, h - 10);
          }
        }
      }

      // 3. Modular 3x2 Chambers (4 Active Neon Pixel-Art Chambers + 2 Locked Blueprint Slots)
      for (const room of SYSTEM_CHAMBERS) {
        const rx = room.x * TILE_SIZE;
        const ry = room.y * TILE_SIZE;
        const rw = room.width * TILE_SIZE;
        const rh = room.height * TILE_SIZE;

        if (room.locked) {
          ctx.fillStyle = '#150F0C';
          ctx.fillRect(rx, ry, rw, rh);

          const scanPhase = (elapsed * 0.16 + room.col * 0.35) % 1;
          const scanY = ry + scanPhase * rh;
          const scanGrad = ctx.createLinearGradient(rx, scanY - 14, rx, scanY + 14);
          scanGrad.addColorStop(0, 'rgba(255, 168, 110, 0)');
          scanGrad.addColorStop(0.5, 'rgba(255, 168, 110, 0.045)');
          scanGrad.addColorStop(1, 'rgba(255, 168, 110, 0)');
          ctx.fillStyle = scanGrad;
          ctx.fillRect(rx + 1, Math.max(ry + 1, scanY - 14), rw - 2, 28);

          ctx.strokeStyle = '#3B2D24';
          ctx.lineWidth = 1.25;
          ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

          ctx.strokeStyle = '#5E4B3E';
          ctx.lineWidth = 1.5;
          const b = 8;
          ctx.beginPath();
          ctx.moveTo(rx + 1, ry + b); ctx.lineTo(rx + 1, ry + 1); ctx.lineTo(rx + b, ry + 1);
          ctx.moveTo(rx + rw - b, ry + 1); ctx.lineTo(rx + rw - 1, ry + 1); ctx.lineTo(rx + rw - 1, ry + b);
          ctx.moveTo(rx + 1, ry + rh - b); ctx.lineTo(rx + 1, ry + rh - 1); ctx.lineTo(rx + b, ry + rh - 1);
          ctx.moveTo(rx + rw - b, ry + rh - 1); ctx.lineTo(rx + rw - 1, ry + rh - 1); ctx.lineTo(rx + rw - 1, ry + rh - b);
          ctx.stroke();

          ctx.fillStyle = '#99897E';
          ctx.font = '500 13px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(room.label, rx + rw / 2, ry + rh / 2 - 14);

          if (room.unlockCaption) {
            ctx.fillStyle = '#63564D';
            ctx.font = '500 9.5px "JetBrains Mono", monospace';
            ctx.fillText(room.unlockCaption, rx + rw / 2, ry + rh / 2 + 8);
          }
          ctx.textAlign = 'left';
          continue;
        }

        const isSelectedRoom =
          room.sectorId !== undefined && selectedSectorRef.current === room.sectorId;
        const hasWorkingAgent = agentsRef.current.some(
          (a) =>
            a.position.x >= room.x &&
            a.position.x < room.x + room.width &&
            a.position.y >= room.y &&
            a.position.y < room.y + room.height &&
            a.state !== 'idle'
        );

        ctx.save();
        ctx.shadowColor = room.accentHex;
        ctx.shadowBlur = isSelectedRoom ? 30 : hasWorkingAgent ? 22 : 13;
        ctx.strokeStyle = room.accentHex;
        ctx.lineWidth = isSelectedRoom ? 3.5 : 2.5;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();

        const img = roomImagesRef.current.get(room.id);
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, rx, ry, rw, rh);
        } else {
          ctx.fillStyle = '#1C2229';
          ctx.fillRect(rx, ry, rw, rh);
        }

        ctx.strokeStyle = room.accentHex;
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);

        // Live VFX, biome particles & decorative static ambient sprites (hovering fireflies, LEDs, buoys, pond life)
        drawRoomVfx(room, rx, ry, rw, rh, dt);

        ctx.save();
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(11, 8, 7, 0.72)';
        const labelW = ctx.measureText(room.label).width + 10;
        ctx.fillRect(rx + 7, ry + rh - 20, labelW, 13.5);
        ctx.fillStyle = room.accentHex;
        ctx.textBaseline = 'middle';
        ctx.fillText(room.label, rx + 12, ry + rh - 13);
        ctx.restore();
      }

      // 4. Update & draw footstep dust & trail motes
      for (let i = footstepDust.length - 1; i >= 0; i--) {
        const d = footstepDust[i];
        d.life += dt;
        if (d.life >= d.maxLife) {
          footstepDust.splice(i, 1);
          continue;
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        const alpha = (1 - d.life / d.maxLife) * 0.48;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. Advance orthogonal step queues & cycle multi-frame directional walk sprites
      const visualMap = visualAgentsRef.current;
      const baseWalkSpeed = TILE_SIZE / 0.18;

      for (const agent of agentsRef.current) {
        const vis = visualMap.get(agent.id);
        if (!vis) continue;

        if (vis.stepQueue.length > 0) {
          const speedBoost = vis.stepQueue.length > 2 ? 1.3 : vis.stepQueue.length > 1 ? 1.12 : 1.0;
          let budget = baseWalkSpeed * speedBoost * dt;
          let movedAny = false;

          while (budget > 0.01 && vis.stepQueue.length > 0) {
            const nextPt = vis.stepQueue[0];
            const dx = nextPt.x - vis.x;
            const dy = nextPt.y - vis.y;
            const dist = Math.hypot(dx, dy);

            if (dist <= budget) {
              vis.x = nextPt.x;
              vis.y = nextPt.y;
              vis.distanceWalked += dist;
              budget -= dist;
              vis.stepQueue.shift();
              movedAny = true;
              if (Math.abs(dx) >= Math.abs(dy)) {
                vis.facing = dx >= 0 ? 'right' : 'left';
              } else {
                vis.facing = dy >= 0 ? 'down' : 'up';
              }
            } else {
              vis.x += (dx / dist) * budget;
              vis.y += (dy / dist) * budget;
              vis.distanceWalked += budget;
              if (Math.abs(dx) >= Math.abs(dy)) {
                vis.facing = dx >= 0 ? 'right' : 'left';
              } else {
                vis.facing = dy >= 0 ? 'down' : 'up';
              }
              budget = 0;
              movedAny = true;
            }
          }

          if (movedAny) {
            vis.isMoving = true;
            const stepSeqIdx =
              Math.floor(vis.distanceWalked / PIXELS_PER_WALK_FRAME) % WALK_SEQUENCE.length;
            vis.frameIndex = WALK_SEQUENCE[stepSeqIdx];

            const totalSteps = Math.floor(vis.distanceWalked / PIXELS_PER_WALK_FRAME);
            if (totalSteps !== vis.lastStepFrame && (vis.frameIndex === 1 || vis.frameIndex === 3)) {
              vis.lastStepFrame = totalSteps;
              footstepDust.push({
                x: vis.x + (Math.random() - 0.5) * 4,
                y: vis.y + 6.5,
                vx: (Math.random() - 0.5) * 11,
                vy: -4 - Math.random() * 5,
                life: 0,
                maxLife: 0.34,
                size: 2.3,
                color: agent.currentTaskId ? agent.accentColor || '#FFD9BA' : '#FFE3CA'
              });
            }
          }
        } else {
          vis.isMoving = false;
          vis.frameIndex = 0;
          vis.facing = agent.facing || vis.facing || 'down';
        }
      }

      // 6. Soft visual separation safety net so sprites never overlap even mid-step
      const renderPos = new Map<string, { x: number; y: number }>();
      for (const agent of agentsRef.current) {
        const vis = visualMap.get(agent.id);
        if (vis) renderPos.set(agent.id, { x: vis.x, y: vis.y });
      }
      const list = agentsRef.current;
      const MIN_SEP = 16;
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const pA = renderPos.get(list[i].id);
          const pB = renderPos.get(list[j].id);
          if (!pA || !pB) continue;
          const dx = pB.x - pA.x;
          const dy = pB.y - pA.y;
          const dist = Math.hypot(dx, dy);
          if (dist < MIN_SEP && dist > 0.001) {
            const push = (MIN_SEP - dist) * 0.5;
            const nx = dx / dist;
            const ny = dy / dist;
            pA.x -= nx * push;
            pA.y -= ny * push;
            pB.x += nx * push;
            pB.y += ny * push;
          }
        }
      }

      // 7. Y-sorted draw of all VisionQuest human avatars + floating mood badges
      const sortedAgents = agentsRef.current.slice().sort((a, b) => {
        const pa = renderPos.get(a.id);
        const pb = renderPos.get(b.id);
        return (pa?.y ?? a.position.y * TILE_SIZE) - (pb?.y ?? b.position.y * TILE_SIZE);
      });

      for (const agent of sortedAgents) {
        const vis = visualMap.get(agent.id);
        const pos = renderPos.get(agent.id);
        if (!vis || !pos) continue;
        drawAgentEntity(agent, vis, pos.x, pos.y, selectedAgentRef.current === agent.id);
      }

      ctx.restore();

      // Subtle atmospheric viewport edge vignette for polished depth
      const vig = ctx.createRadialGradient(
        cw / 2,
        ch / 2,
        Math.min(cw, ch) * 0.36,
        cw / 2,
        ch / 2,
        Math.max(cw, ch) * 0.72
      );
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, 'rgba(6, 4, 3, 0.42)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, cw, ch);

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      wx: (sx - cam.offsetX) / cam.scale,
      wy: (sy - cam.offsetY) / cam.scale
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: cameraRef.current.offsetX,
      originY: cameraRef.current.offsetY
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.dragging) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 5) {
      drag.moved = true;
    }
    cameraRef.current.offsetX = drag.originX + dx;
    cameraRef.current.offsetY = drag.originY + dy;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    drag.dragging = false;
    if (drag.moved) return;

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);

    // 1. Check agents first (includes sprite + status label + floating mood badge)
    for (const agent of agentsRef.current) {
      const vis = visualAgentsRef.current.get(agent.id);
      const ax = vis ? vis.x : (agent.position.x + 0.5) * TILE_SIZE;
      const ay = vis ? vis.y : (agent.position.y + 0.5) * TILE_SIZE;
      if (Math.abs(wx - ax) <= 22 && wy >= ay - 52 && wy <= ay + 14) {
        setLockedNotice(null);
        onSelectAgent(agent.id);
        return;
      }
    }

    // 2. Check modular OS chambers
    const tx = wx / TILE_SIZE;
    const ty = wy / TILE_SIZE;
    for (const room of SYSTEM_CHAMBERS) {
      if (tx >= room.x && tx <= room.x + room.width && ty >= room.y && ty <= room.y + room.height) {
        if (room.locked) {
          setLockedNotice(
            `${room.label} — ${room.subtitle} (${room.unlockCaption || 'expansion slot'}).`
          );
          onSelectAgent(null);
          onSelectSector(null);
          return;
        }
        setLockedNotice(null);
        if (room.sectorId) {
          onSelectSector(room.sectorId);
          return;
        }
      }
    }

    setLockedNotice(null);
    onSelectAgent(null);
    onSelectSector(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    adjustZoom(factor, e.clientX - rect.left, e.clientY - rect.top);
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-[#0E0907] select-none">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        className="block w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Quick Chamber Jump Strip (Bottom-Left) */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1.5 bg-[#16100E]/90 backdrop-blur-md border border-[#3A2C23] rounded-lg p-1 shadow-xl">
        {SYSTEM_CHAMBERS.filter((r) => !r.locked).map((room) => (
          <button
            key={room.id}
            type="button"
            onClick={() => focusRoom(room)}
            className="px-2.5 py-1 text-[11px] font-mono font-medium rounded-md hover:bg-[#2A201A] text-[#DDD3CF] hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <span
              className="w-2 h-2 rounded-xs shrink-0 shadow-sm"
              style={{ backgroundColor: room.accentHex, boxShadow: `0 0 8px ${room.accentHex}` }}
            />
            <span>{room.label}</span>
          </button>
        ))}
      </div>

      {/* Subtle Locked Expansion Notice */}
      {lockedNotice && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 bg-[#16100E]/95 backdrop-blur-md border border-[#4E3E34] rounded-lg text-xs font-mono text-[#E3D8D3] shadow-xl">
          {lockedNotice}
        </div>
      )}

      {/* Minimal Pan/Zoom Controls (Bottom-Right) */}
      <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1 bg-[#16100E]/90 backdrop-blur-md border border-[#3A2C23] rounded-lg p-1 shadow-xl">
        <button
          type="button"
          onClick={() => adjustZoom(1.18)}
          title="Zoom in"
          aria-label="Zoom in"
          className="p-1.5 text-[#D8CFCC] hover:text-white hover:bg-[#2A201A] rounded-md transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <span className="px-1.5 text-[11px] font-mono text-[#9B918D] tabular-nums min-w-[42px] text-center">
          {zoomPct}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.84)}
          title="Zoom out"
          aria-label="Zoom out"
          className="p-1.5 text-[#D8CFCC] hover:text-white hover:bg-[#2A201A] rounded-md transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitView}
          title="Fit full map"
          aria-label="Fit full map"
          className="p-1.5 text-[#D8CFCC] hover:text-white hover:bg-[#2A201A] rounded-md transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
