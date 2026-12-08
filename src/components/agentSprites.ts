import type { AgentProfile } from '../shared/types.ts';

export type SpriteDirection = 'down' | 'up' | 'left' | 'right';

export interface HumanAvatarStyle {
  skin: string;
  skinShadow: string;
  hair: string;
  hairHighlight: string;
  hairStyle: 'parted_short' | 'auburn_bob' | 'wavy_shoulder' | 'long_straight' | 'sculpted_short';
  coat: string;
  coatHighlight: string;
  coatShadow: string;
  shirt: string;
  accent: string;
  pants: string;
  shoes: string;
  hasGlasses?: boolean;
  hasTie?: boolean;
  hasHighCollar?: boolean;
}

/**
 * High-resolution 2x pre-baked VisionQuest human avatar sprite sheet:
 * - 4 rows (directions): 0=down, 1=up, 2=left, 3=right
 * - 6 columns (frames):
 *   0 = Idle / Contact Neutral
 *   1 = Walk Stride A (Left foot forward, right foot tucked/lifted, right arm forward)
 *   2 = Walk Mid-Pass (Feet crossing, torso neutral)
 *   3 = Walk Stride B (Right foot forward, left foot tucked/lifted, left arm forward)
 *   4 = Station Working A (Left hand typing / gesturing)
 *   5 = Station Working B (Right hand typing / gesturing)
 */
const BAKE_SCALE = 2; // 2x internal pixel resolution for crisp Retina rendering even when zoomed in
export const SPRITE_LOGICAL_W = 24;
export const SPRITE_LOGICAL_H = 30;
export const SPRITE_FRAME_W = SPRITE_LOGICAL_W * BAKE_SCALE; // 48
export const SPRITE_FRAME_H = SPRITE_LOGICAL_H * BAKE_SCALE; // 60
export const SPRITE_COLS = 6;
export const SPRITE_ROWS = 4;

const DIR_ROW: Record<SpriteDirection, number> = {
  down: 0,
  up: 1,
  left: 2,
  right: 3
};

export function getVisionQuestStyle(agent: AgentProfile): HumanAvatarStyle {
  if (agent.id === 'jarvis' || agent.isBoss) {
    return {
      skin: '#EBC2A3',
      skinShadow: '#C79878',
      hair: '#4A3425',
      hairHighlight: '#7A5942',
      hairStyle: 'parted_short',
      coat: '#2A2D34',
      coatHighlight: '#3E434E',
      coatShadow: '#181A1F',
      shirt: '#F7F4F0',
      accent: '#C9472B',
      pants: '#202228',
      shoes: '#131110',
      hasTie: true
    };
  }
  if (agent.id === 'friday' || agent.role === 'builder') {
    return {
      skin: '#F0C7A8',
      skinShadow: '#CEA180',
      hair: '#542B21',
      hairHighlight: '#884B3A',
      hairStyle: 'auburn_bob',
      coat: '#1C5B46',
      coatHighlight: '#2B7B60',
      coatShadow: '#11382A',
      shirt: '#2E3436',
      accent: '#5BE05E',
      pants: '#1D2224',
      shoes: '#151212'
    };
  }
  if (agent.id === 'edith' || agent.role === 'librarian') {
    return {
      skin: '#F1CCB1',
      skinShadow: '#CEA387',
      hair: '#241C19',
      hairHighlight: '#4E3B35',
      hairStyle: 'wavy_shoulder',
      coat: '#2E404B',
      coatHighlight: '#425B6B',
      coatShadow: '#1C272E',
      shirt: '#176773',
      accent: '#4AD8FF',
      pants: '#20262C',
      shoes: '#14171B',
      hasGlasses: true
    };
  }
  if (agent.id === 'karen' || agent.role === 'clerk') {
    return {
      skin: '#EFC6A8',
      skinShadow: '#CCA081',
      hair: '#1E1617',
      hairHighlight: '#473439',
      hairStyle: 'long_straight',
      coat: '#4E385C',
      coatHighlight: '#6B4F7D',
      coatShadow: '#2F2138',
      shirt: '#F5F0E8',
      accent: '#B89EFF',
      pants: '#25212C',
      shoes: '#151218'
    };
  }
  if (agent.id === 'jocasta' || agent.role === 'scout') {
    return {
      skin: '#7C4F38',
      skinShadow: '#583422',
      hair: '#171316',
      hairHighlight: '#3B2F39',
      hairStyle: 'sculpted_short',
      coat: '#1F1B2B',
      coatHighlight: '#342E47',
      coatShadow: '#110E18',
      shirt: '#2E253E',
      accent: '#CE4BFF',
      pants: '#16141F',
      shoes: '#100E15',
      hasHighCollar: true
    };
  }
  return {
    skin: agent.skinColor || '#EBC2A3',
    skinShadow: '#C29577',
    hair: agent.hairColor || '#3B2C26',
    hairHighlight: '#644C42',
    hairStyle: 'parted_short',
    coat: agent.shirtColor || '#34495E',
    coatHighlight: '#4B6682',
    coatShadow: '#1F2C38',
    shirt: '#ECEAE4',
    accent: agent.accentColor || '#FF9838',
    pants: '#1E2128',
    shoes: '#141315'
  };
}

function drawFrameOnSheet(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  dir: SpriteDirection,
  frame: number,
  style: HumanAvatarStyle
) {
  const S = BAKE_SCALE;
  const cx = ox + 12 * S;
  const baseY = oy + 20 * S;

  const isStrideA = frame === 1;
  const isStrideB = frame === 3;
  const isWorkA = frame === 4;
  const isWorkB = frame === 5;
  const bobY = isStrideA || isStrideB ? -1 : 0;

  // Logical pixel rect (2x scale) with torso bob
  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + x * S), Math.round(baseY + (y + bobY) * S), Math.round(w * S), Math.round(h * S));
  };

  // High-res sub-pixel detail rect (0.5 logical px = 1 physical px on baked sheet)
  const hi = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + x * S), Math.round(baseY + (y + bobY) * S), Math.max(1, Math.round(w * S)), Math.max(1, Math.round(h * S)));
  };

  // Floor-anchored logical pixel rect (legs/shoes)
  const pxFloor = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(cx + x * S), Math.round(baseY + y * S), Math.round(w * S), Math.round(h * S));
  };

  const OL = '#0E0A0C';

  if (dir === 'left' || dir === 'right') {
    ctx.save();
    if (dir === 'left') {
      ctx.translate(cx * 2, 0);
      ctx.scale(-1, 1);
    }

    const frontLegX = isStrideA ? 2 : isStrideB ? -3 : 0;
    const frontLegLift = isStrideB ? -1 : 0;
    const backLegX = isStrideA ? -3 : isStrideB ? 2 : -1;
    const backLegLift = isStrideA ? -1 : 0;

    const frontArmX = isStrideA ? -3 : isStrideB ? 3 : isWorkA ? 3 : isWorkB ? 2 : 0;
    const frontArmY = isWorkA ? -1 : 0;
    const backArmX = isStrideA ? 3 : isStrideB ? -2 : isWorkB ? 3 : 0;

    // Back Arm
    px(-1 + backArmX, -5, 2, 6, style.coatShadow);
    px(-1 + backArmX, 1, 2, 2, style.skinShadow);

    // Back Leg + Shoe
    pxFloor(-1 + backLegX, 2 + backLegLift, 3, 4, style.coatShadow);
    pxFloor(-1 + backLegX, 6 + backLegLift, 4, 2, style.shoes);

    // Front Leg + Shoe + Toe highlight
    pxFloor(-1 + frontLegX, 2 + frontLegLift, 3, 4, style.pants);
    pxFloor(-1 + frontLegX, 6 + frontLegLift, 4, 2, style.shoes);
    pxFloor(1.5 + frontLegX, 6 + frontLegLift, 1, 0.5, '#3E3A3C');

    // Torso (slim side silhouette + shoulder rim highlight)
    px(-4, -7, 8, 10, OL);
    px(-3, -6, 6, 8, style.coat);
    hi(-3, -6, 5.5, 1, style.coatHighlight);
    px(1, -6, 2, 5, style.shirt);
    if (style.hasTie) {
      px(2, -5, 1, 4, style.accent);
    } else if (style.hasHighCollar) {
      px(-3, -8, 6, 2, style.coat);
      hi(-2.5, -7.5, 5, 0.7, style.accent);
    }

    // Head (side profile)
    px(-5, -16, 10, 10, OL);
    px(-4, -15, 8, 8, style.skin);
    px(4, -12, 1, 2, style.skin);
    px(-1, -12, 1, 2, style.skinShadow);
    // Eye + catchlight
    px(2, -12, 1, 2, '#141012');
    hi(2, -12, 0.5, 0.5, '#FFFFFF');
    if (style.hasGlasses) {
      px(1, -13, 3, 2.5, '#152026');
      px(2, -12.3, 2, 1.3, '#4AD8FF');
      hi(2.2, -12.2, 0.8, 0.5, '#D6FAFF');
    }

    // Profile Hair + specular sheen
    px(-4, -16, 8, 3, style.hair);
    hi(-3, -15.3, 4.5, 0.8, style.hairHighlight);
    if (style.hairStyle === 'parted_short') {
      px(-5, -14, 3, 4, style.hair);
    } else if (style.hairStyle === 'auburn_bob') {
      px(-5, -14, 4, 8, style.hair);
      hi(-4, -12, 1, 5.5, style.hairHighlight);
    } else if (style.hairStyle === 'wavy_shoulder') {
      px(-5, -14, 4, 9, style.hair);
      px(-6, -10, 2, 4, style.hair);
    } else if (style.hairStyle === 'long_straight') {
      px(-5, -14, 4, 12, style.hair);
      hi(-4, -12, 1, 9, style.hairHighlight);
    } else {
      px(-5, -17, 8, 2, style.hair);
      px(-5, -15, 3, 4, style.hair);
      hi(-3.5, -16.4, 4, 0.7, style.hairHighlight);
    }

    // Front Arm over torso
    px(-1 + frontArmX, -5 + frontArmY, 3, 6, style.coat);
    hi(-1 + frontArmX, -5 + frontArmY, 2.5, 0.8, style.coatHighlight);
    px(-1 + frontArmX, 1 + frontArmY, 2, 2, style.skin);

    ctx.restore();
    return;
  }

  if (dir === 'up') {
    const leftY = isStrideA ? -2 : isStrideB ? 1 : 0;
    const rightY = isStrideB ? -2 : isStrideA ? 1 : 0;
    const leftArmY = isStrideA ? 2 : isStrideB ? -2 : isWorkA ? -2 : 0;
    const rightArmY = isStrideB ? 2 : isStrideA ? -2 : isWorkB ? -2 : 0;

    pxFloor(-4, 2 + leftY, 3, 4, style.pants);
    pxFloor(-4, 6 + leftY, 3, 2, style.shoes);
    if (isStrideA) pxFloor(-3, 6.5 + leftY, 1, 0.8, '#6B6360');

    pxFloor(1, 2 + rightY, 3, 4, style.pants);
    pxFloor(1, 6 + rightY, 3, 2, style.shoes);
    if (isStrideB) pxFloor(2, 6.5 + rightY, 1, 0.8, '#6B6360');

    // Torso back + shoulder highlight
    px(-5, -7, 10, 10, OL);
    px(-4, -6, 8, 8, style.coat);
    hi(-4, -6, 8, 1, style.coatHighlight);
    px(-0.5, -5, 1, 6, style.coatShadow);
    if (style.hasHighCollar) {
      px(-4, -8, 8, 2, style.coat);
      hi(-3.5, -7.2, 7, 0.8, style.accent);
    }

    // Swinging Arms
    px(-7, -5 + leftArmY, 2, 6, style.coatShadow);
    px(-7, 1 + leftArmY, 2, 2, style.skinShadow);
    px(5, -5 + rightArmY, 2, 6, style.coatShadow);
    px(5, 1 + rightArmY, 2, 2, style.skinShadow);

    // Back of Head & Full Hair
    px(-5, -16, 10, 10, OL);
    px(-4, -15, 8, 8, style.hair);
    hi(-3, -14.2, 6, 1.2, style.hairHighlight);
    if (style.hairStyle === 'parted_short') {
      px(-3, -8, 6, 2, style.skinShadow);
    } else if (style.hairStyle === 'auburn_bob') {
      px(-5, -11, 10, 6, style.hair);
      hi(-3.5, -10, 2, 4, style.hairHighlight);
    } else if (style.hairStyle === 'wavy_shoulder') {
      px(-5, -11, 10, 8, style.hair);
    } else if (style.hairStyle === 'long_straight') {
      px(-5, -11, 10, 11, style.hair);
      hi(-2, -10, 2, 8.5, style.hairHighlight);
    } else {
      px(-4, -17, 8, 2, style.hair);
      px(-3, -8, 6, 2, style.skinShadow);
    }
    return;
  }

  // --- FRONT-FACING ('down') ---
  const leftLegY = isStrideA ? 1 : isStrideB ? -2 : 0;
  const rightLegY = isStrideB ? 1 : isStrideA ? -2 : 0;
  const leftArmY = isStrideA ? -2 : isStrideB ? 2 : isWorkA ? -2 : 0;
  const rightArmY = isStrideB ? -2 : isStrideA ? 2 : isWorkB ? -2 : 0;

  pxFloor(-4, 2 + leftLegY, 3, 4, style.pants);
  pxFloor(-4, 6 + leftLegY, 3, 2, style.shoes);
  pxFloor(-3.5, 6 + leftLegY, 1.5, 0.5, '#3E3A3C');
  pxFloor(1, 2 + rightLegY, 3, 4, style.pants);
  pxFloor(1, 6 + rightLegY, 3, 2, style.shoes);
  pxFloor(1.5, 6 + rightLegY, 1.5, 0.5, '#3E3A3C');

  // Back hair layer behind shoulders
  if (style.hairStyle === 'long_straight') {
    px(-6, -11, 12, 11, style.hair);
  } else if (style.hairStyle === 'wavy_shoulder') {
    px(-6, -11, 12, 8, style.hair);
  } else if (style.hairStyle === 'auburn_bob') {
    px(-5, -11, 10, 7, style.hair);
  }

  // Tailored Torso + Lapel Highlights
  px(-5, -7, 10, 10, OL);
  px(-4, -6, 8, 8, style.coat);
  hi(-4, -6, 8, 0.9, style.coatHighlight);
  px(-2, -6, 4, 5, style.shirt);
  if (style.hasTie) {
    px(-0.8, -5.2, 1.6, 4.4, style.accent);
    hi(1.8, -4.2, 1.4, 0.8, style.accent); // pocket square
  } else if (style.hasHighCollar) {
    px(-4, -8, 8, 2, style.coat);
    hi(-3.4, -6, 1, 5.2, style.accent);
    hi(2.4, -6, 1, 5.2, style.accent);
  } else {
    hi(1.8, -4.2, 1.2, 1.2, style.accent);
  }

  // Arms + Hands
  px(-7, -5 + leftArmY, 2, 6, style.coat);
  hi(-7, -5 + leftArmY, 2, 0.8, style.coatHighlight);
  px(-7, 1 + leftArmY, 2, 2, style.skin);
  px(5, -5 + rightArmY, 2, 6, style.coat);
  hi(5, -5 + rightArmY, 2, 0.8, style.coatHighlight);
  px(5, 1 + rightArmY, 2, 2, style.skin);

  // Head & Face
  px(-5, -16, 10, 10, OL);
  px(-4, -15, 8, 8, style.skin);
  hi(-3.5, -8, 7, 0.9, style.skinShadow);

  // Eyes + specular catchlights
  px(-3, -12, 1.8, 1.9, '#141012');
  px(1.2, -12, 1.8, 1.9, '#141012');
  hi(-2.8, -11.9, 0.7, 0.7, '#FFFFFF');
  hi(1.4, -11.9, 0.7, 0.7, '#FFFFFF');

  // Edith's iconic cyan-glinting Stark smart glasses
  if (style.hasGlasses) {
    px(-3.8, -12.4, 3.2, 2.3, '#152026');
    px(0.6, -12.4, 3.2, 2.3, '#152026');
    hi(-0.6, -11.8, 1.2, 0.8, '#152026');
    px(-3.3, -11.9, 2.2, 1.3, '#4AD8FF');
    px(1.1, -11.9, 2.2, 1.3, '#4AD8FF');
    hi(-3.1, -11.8, 0.9, 0.5, '#D8FCFF');
    hi(1.3, -11.8, 0.9, 0.5, '#D8FCFF');
  }

  // Hair Crown + Side Framing + Specular Sheen
  px(-5, -16, 10, 3, style.hair);
  hi(-3.2, -15.2, 5.2, 0.9, style.hairHighlight);
  if (style.hairStyle === 'parted_short') {
    px(-5, -14, 1.2, 3, style.hair);
    px(3.8, -14, 1.2, 3, style.hair);
    px(-2, -14, 3, 1, style.hair);
  } else if (style.hairStyle === 'auburn_bob') {
    px(-5, -14, 2, 6, style.hair);
    px(3, -14, 2, 6, style.hair);
    hi(-4.5, -13, 0.8, 4, style.hairHighlight);
  } else if (style.hairStyle === 'wavy_shoulder') {
    px(-5.2, -14, 2.2, 7, style.hair);
    px(3, -14, 2.2, 7, style.hair);
  } else if (style.hairStyle === 'long_straight') {
    px(-5, -14, 2, 8, style.hair);
    px(3, -14, 2, 8, style.hair);
    hi(3.5, -12.5, 0.7, 5, style.hairHighlight);
  } else {
    px(-5, -17, 10, 2, style.hair);
    hi(-3, -16.2, 5, 0.9, style.hairHighlight);
  }
}

export class AgentSpriteBank {
  private sheets = new Map<string, HTMLCanvasElement>();

  public getSheet(agent: AgentProfile): HTMLCanvasElement {
    const key = `${agent.id}:${agent.role}:${agent.shirtColor}:${agent.hairColor}:v2`;
    const cached = this.sheets.get(key);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_FRAME_W * SPRITE_COLS;
    canvas.height = SPRITE_FRAME_H * SPRITE_ROWS;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      const style = getVisionQuestStyle(agent);
      const dirs: SpriteDirection[] = ['down', 'up', 'left', 'right'];
      for (const dir of dirs) {
        const row = DIR_ROW[dir];
        for (let frame = 0; frame < SPRITE_COLS; frame++) {
          drawFrameOnSheet(ctx, frame * SPRITE_FRAME_W, row * SPRITE_FRAME_H, dir, frame, style);
        }
      }
    }

    this.sheets.set(key, canvas);
    return canvas;
  }

  public drawAgentSprite(
    ctx: CanvasRenderingContext2D,
    agent: AgentProfile,
    dir: SpriteDirection,
    frame: number,
    worldX: number,
    worldY: number,
    scale = 1.05
  ) {
    const sheet = this.getSheet(agent);
    const sx = (frame % SPRITE_COLS) * SPRITE_FRAME_W;
    const sy = DIR_ROW[dir] * SPRITE_FRAME_H;
    const dw = SPRITE_LOGICAL_W * scale;
    const dh = SPRITE_LOGICAL_H * scale;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sheet,
      sx,
      sy,
      SPRITE_FRAME_W,
      SPRITE_FRAME_H,
      Math.round(worldX - dw / 2),
      Math.round(worldY - dh + 9),
      Math.round(dw),
      Math.round(dh)
    );
    ctx.restore();
  }
}
