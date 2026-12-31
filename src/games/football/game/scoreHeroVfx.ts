/**
 * Self-contained VFX particle & floating callout system for Score Hero-style
 * soccer gameplay. Operates strictly in logical field space (540 x 820).
 * Zero external imports and zero shadowBlur for smooth 60fps mobile rendering.
 */

const FIELD_CALLOUT_MIN_X = 76;
const FIELD_CALLOUT_MAX_X = 464;
const FIELD_CALLOUT_MIN_Y = 56;
const FIELD_CALLOUT_MAX_Y = 780;

const MAX_PARTICLES = 220;
const MAX_CALLOUTS = 12;
const MAX_DT = 0.05;
const TAU = Math.PI * 2;

const CALLOUT_FONT_FAMILY = '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif';
const CALLOUT_OUTLINE_COLOR = 'rgba(6, 13, 22, 0.94)';
const CALLOUT_DROP_COLOR = 'rgba(6, 13, 22, 0.55)';

const GOAL_GOLD_PALETTE = ['#fef08a', '#facc15', '#f59e0b', '#fbbf24', '#ffffff'] as const;
const PASS_DUST_PALETTE = ['#ffffff', '#ecfdf5', '#bbf7d0', '#86efac'] as const;
const SHOT_SPARK_PALETTE = ['#ffffff', '#fef08a', '#facc15', '#f59e0b', '#fb923c'] as const;
const CURVE_SHIMMER_PALETTE = ['#ffffff', '#67e8f9', '#22d3ee', '#fde047', '#facc15'] as const;
const INTERCEPT_PALETTE = ['#fecaca', '#f87171', '#ef4444', '#dc2626', '#fb923c'] as const;
const SAVE_PALETTE = ['#ffffff', '#e0f2fe', '#67e8f9', '#22d3ee', '#06b6d4'] as const;

type ParticleKind = 'puff' | 'ring' | 'confetti' | 'shard' | 'spark';

const DRAW_ORDER: readonly ParticleKind[] = ['puff', 'ring', 'confetti', 'shard', 'spark'];

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  delay: number;
  size: number;
  endSize: number;
  lineWidth: number;
  alpha: number;
  color: string;
  secondaryColor: string;
  drag: number;
  gravity: number;
  rotation: number;
  rotSpeed: number;
  wobblePhase: number;
  wobbleFreq: number;
  wobbleAmp: number;
  aspect: number;
  priority: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  age: number;
  life: number;
}

interface ParticleInit {
  kind: ParticleKind;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  life: number;
  delay?: number;
  size: number;
  endSize?: number;
  lineWidth?: number;
  alpha?: number;
  color: string;
  secondaryColor?: string;
  drag?: number;
  gravity?: number;
  rotation?: number;
  rotSpeed?: number;
  wobblePhase?: number;
  wobbleFreq?: number;
  wobbleAmp?: number;
  aspect?: number;
  priority: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeOutElasticPop(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c4 = TAU / 3;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
}

export class ScoreHeroVfxSystem {
  private particles: Particle[] = [];
  private callouts: FloatingCallout[] = [];

  clear(): void {
    this.particles.length = 0;
    this.callouts.length = 0;
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = dt > MAX_DT ? MAX_DT : dt;

    // Update particles with swap-pop removal for expired entries.
    let i = 0;
    while (i < this.particles.length) {
      const p = this.particles[i];
      if (p.delay > 0) {
        p.delay -= step;
        i += 1;
        continue;
      }

      p.age += step;
      if (p.age >= p.life) {
        this.swapPopParticle(i);
        continue;
      }

      if (p.kind !== 'ring') {
        const dragFactor = p.drag > 0 ? Math.max(0, 1 - p.drag * step) : 1;
        p.vx *= dragFactor;
        p.vy = p.vy * dragFactor + p.gravity * step;

        if (p.kind === 'confetti') {
          p.wobblePhase += p.wobbleFreq * step;
          p.x += (p.vx + Math.sin(p.wobblePhase) * p.wobbleAmp) * step;
        } else {
          p.x += p.vx * step;
        }
        p.y += p.vy * step;
        p.rotation += p.rotSpeed * step;
      }

      i += 1;
    }

    // Update floating callouts with swap-pop removal.
    let c = 0;
    while (c < this.callouts.length) {
      const callout = this.callouts[c];
      callout.age += step;
      if (callout.age >= callout.life) {
        this.swapPopCallout(c);
        continue;
      }
      callout.y += callout.vy * step;
      callout.vy *= Math.max(0, 1 - 2.4 * step);
      c += 1;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0 && this.callouts.length === 0) return;

    ctx.save();
    for (let k = 0; k < DRAW_ORDER.length; k += 1) {
      this.drawParticleLayer(ctx, DRAW_ORDER[k]);
    }
    if (this.callouts.length > 0) {
      this.drawCallouts(ctx);
    }
    ctx.restore();
  }

  emitKickBurst(x: number, y: number, isShot: boolean, isCurved: boolean): void {
    // Ground turf puffs for tactile boot-to-ball contact.
    const puffCount = isShot ? 7 : isCurved ? 6 : 5;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = randRange(0, TAU);
      const speed = isShot ? randRange(36, 115) : randRange(24, 82);
      const color = isShot && i % 3 === 0
        ? '#fef3c7'
        : isCurved && i % 2 === 0
          ? '#cffafe'
          : pick(PASS_DUST_PALETTE);
      this.pushParticle({
        kind: 'puff',
        x: x + Math.cos(angle) * randRange(2, 9),
        y: y + Math.sin(angle) * randRange(2, 9),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(6, 20),
        life: isShot ? randRange(0.28, 0.48) : randRange(0.22, 0.38),
        size: isShot ? randRange(5, 9) : randRange(3.5, 7),
        endSize: isShot ? randRange(16, 24) : randRange(10, 16),
        alpha: isShot ? 0.62 : 0.5,
        color,
        drag: 4.5,
        gravity: -14,
        priority: isShot ? 2 : 1,
      });
    }

    // Contact snap ring.
    if (isShot || isCurved) {
      const outerColor = isShot ? '#f59e0b' : '#22d3ee';
      const innerColor = isCurved ? '#fde047' : '#ffffff';
      this.pushParticle({
        kind: 'ring',
        x,
        y,
        life: isShot ? 0.3 : 0.28,
        size: 6,
        endSize: isShot ? 44 : 36,
        lineWidth: isShot ? 5 : 4,
        alpha: 0.9,
        color: outerColor,
        secondaryColor: innerColor,
        priority: 4,
      });
      if (isShot && isCurved) {
        this.pushParticle({
          kind: 'ring',
          x,
          y,
          life: 0.34,
          delay: 0.04,
          size: 8,
          endSize: 52,
          lineWidth: 3.5,
          alpha: 0.85,
          color: '#22d3ee',
          secondaryColor: '#fef08a',
          priority: 4,
        });
      }
    } else {
      this.pushParticle({
        kind: 'ring',
        x,
        y,
        life: 0.22,
        size: 5,
        endSize: 26,
        lineWidth: 2.8,
        alpha: 0.65,
        color: '#ffffff',
        secondaryColor: '#bbf7d0',
        priority: 3,
      });
    }

    // Radial and directional sparks.
    const sparkCount = isShot ? (isCurved ? 15 : 12) : isCurved ? 10 : 5;
    for (let i = 0; i < sparkCount; i += 1) {
      const baseAngle = (i / sparkCount) * TAU + randRange(-0.22, 0.22);
      const speed = isShot ? randRange(130, 290) : isCurved ? randRange(95, 220) : randRange(65, 135);
      let color: string;
      if (isShot && isCurved) {
        color = i % 2 === 0 ? pick(SHOT_SPARK_PALETTE) : pick(CURVE_SHIMMER_PALETTE);
      } else if (isShot) {
        color = pick(SHOT_SPARK_PALETTE);
      } else if (isCurved) {
        color = pick(CURVE_SHIMMER_PALETTE);
      } else {
        color = i % 2 === 0 ? '#ffffff' : '#bbf7d0';
      }

      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed - (isShot ? randRange(15, 45) : 0),
        life: isShot ? randRange(0.22, 0.42) : randRange(0.16, 0.3),
        size: isShot ? randRange(9, 16) : randRange(6, 11),
        lineWidth: isShot ? randRange(2.4, 3.6) : randRange(1.8, 2.8),
        alpha: isShot ? 0.96 : 0.85,
        color,
        drag: 5.2,
        gravity: 95,
        priority: isShot ? 3 : 2,
      });
    }

    // Shimmering star shards on curved kicks or power shots.
    if (isCurved || isShot) {
      const shardCount = isCurved && isShot ? 6 : isCurved ? 4 : 3;
      for (let i = 0; i < shardCount; i += 1) {
        const angle = (i / shardCount) * TAU + randRange(-0.35, 0.35);
        const speed = randRange(70, 165);
        this.pushParticle({
          kind: 'shard',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: randRange(0.32, 0.54),
          size: isCurved ? randRange(5.5, 9) : randRange(4.5, 7.5),
          alpha: 0.95,
          color: isCurved && i % 2 === 0 ? '#67e8f9' : '#fde047',
          secondaryColor: '#ffffff',
          drag: 3.4,
          gravity: 40,
          rotation: randRange(0, TAU),
          rotSpeed: randRange(-10, 10),
          priority: 3,
        });
      }
    }
  }

  emitPassReceive(x: number, y: number): void {
    // Snappy emerald & white reception ring.
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.28,
      size: 7,
      endSize: 34,
      lineWidth: 4,
      alpha: 0.92,
      color: '#10b981',
      secondaryColor: '#ffffff',
      priority: 4,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.22,
      delay: 0.03,
      size: 4,
      endSize: 22,
      lineWidth: 2.2,
      alpha: 0.85,
      color: '#ffffff',
      secondaryColor: '#a7f3d0',
      priority: 3,
    });

    // Light turf dust puffs.
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * TAU + randRange(-0.3, 0.3);
      const speed = randRange(24, 64);
      this.pushParticle({
        kind: 'puff',
        x: x + Math.cos(angle) * 6,
        y: y + Math.sin(angle) * 6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 8,
        life: randRange(0.22, 0.36),
        size: randRange(3.5, 6),
        endSize: randRange(10, 15),
        alpha: 0.48,
        color: i % 2 === 0 ? '#ecfdf5' : '#86efac',
        drag: 5,
        gravity: -10,
        priority: 1,
      });
    }

    // Crisp subtle mint sparks.
    for (let i = 0; i < 4; i += 1) {
      const angle = randRange(0, TAU);
      const speed = randRange(55, 115);
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.16, 0.26),
        size: randRange(6, 9.5),
        lineWidth: 2.2,
        alpha: 0.85,
        color: i % 2 === 0 ? '#ffffff' : '#6ee7b7',
        drag: 6,
        gravity: 40,
        priority: 2,
      });
    }
  }

  emitInterceptBlock(x: number, y: number): void {
    // Crimson impact shockwave.
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.34,
      size: 6,
      endSize: 50,
      lineWidth: 5.5,
      alpha: 0.96,
      color: '#ef4444',
      secondaryColor: '#fecaca',
      priority: 5,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.24,
      delay: 0.03,
      size: 4,
      endSize: 30,
      lineWidth: 2.8,
      alpha: 0.9,
      color: '#ffffff',
      secondaryColor: '#f87171',
      priority: 4,
    });

    // Dark/crimson impact dust puffs.
    for (let i = 0; i < 5; i += 1) {
      const angle = randRange(0, TAU);
      const speed = randRange(38, 96);
      this.pushParticle({
        kind: 'puff',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.24, 0.4),
        size: randRange(4.5, 8),
        endSize: randRange(13, 21),
        alpha: 0.56,
        color: i % 2 === 0 ? '#fca5a5' : '#450a0a',
        drag: 4.8,
        gravity: 0,
        priority: 2,
      });
    }

    // Sharp crimson/orange warning sparks.
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU + randRange(-0.18, 0.18);
      const speed = randRange(125, 275);
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.2, 0.36),
        size: randRange(9, 16),
        lineWidth: randRange(2.4, 3.6),
        alpha: 0.98,
        color: i % 4 === 0 ? '#ffffff' : pick(INTERCEPT_PALETTE),
        drag: 5.5,
        gravity: 65,
        priority: 3,
      });
    }

    // Hard diamond warning shards.
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * TAU + randRange(-0.4, 0.4);
      const speed = randRange(80, 170);
      this.pushParticle({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.28, 0.44),
        size: randRange(5.5, 8.5),
        alpha: 0.94,
        color: i % 2 === 0 ? '#ef4444' : '#fde047',
        secondaryColor: '#ffffff',
        drag: 3.8,
        gravity: 90,
        rotation: randRange(0, TAU),
        rotSpeed: randRange(-12, 12),
        priority: 3,
      });
    }
  }

  emitKeeperSave(x: number, y: number): void {
    // Electric cyan & white double ring.
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.36,
      size: 6,
      endSize: 54,
      lineWidth: 5.2,
      alpha: 0.96,
      color: '#22d3ee',
      secondaryColor: '#ffffff',
      priority: 5,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.32,
      delay: 0.055,
      size: 8,
      endSize: 40,
      lineWidth: 3.4,
      alpha: 0.94,
      color: '#ffffff',
      secondaryColor: '#67e8f9',
      priority: 5,
    });

    // Crisp deflection mist puffs.
    for (let i = 0; i < 5; i += 1) {
      const angle = randRange(0, TAU);
      const speed = randRange(30, 88);
      this.pushParticle({
        kind: 'puff',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 10,
        life: randRange(0.24, 0.4),
        size: randRange(4.5, 8),
        endSize: randRange(14, 22),
        alpha: 0.56,
        color: i % 2 === 0 ? '#e0f2fe' : '#a5f3fc',
        drag: 4.4,
        gravity: -12,
        priority: 2,
      });
    }

    // Glove deflection sparks.
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * TAU + randRange(-0.2, 0.2);
      const speed = randRange(130, 300);
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.22, 0.42),
        size: randRange(10, 17),
        lineWidth: randRange(2.4, 3.6),
        alpha: 0.98,
        color: pick(SAVE_PALETTE),
        drag: 5,
        gravity: 50,
        priority: 3,
      });
    }

    // Electric star shards.
    for (let i = 0; i < 4; i += 1) {
      const angle = (i / 4) * TAU + Math.PI * 0.25 + randRange(-0.25, 0.25);
      const speed = randRange(90, 175);
      this.pushParticle({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.32, 0.5),
        size: randRange(6, 9.5),
        alpha: 0.96,
        color: i % 2 === 0 ? '#22d3ee' : '#ffffff',
        secondaryColor: '#e0f2fe',
        drag: 3.6,
        gravity: 35,
        rotation: randRange(0, TAU),
        rotSpeed: randRange(-10, 10),
        priority: 4,
      });
    }
  }

  emitGoalExplosion(x: number, y: number, teamColor: string, isTopCorner: boolean): void {
    // Dramatic staggered multi-ring shockwave.
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: isTopCorner ? 0.62 : 0.52,
      size: 10,
      endSize: isTopCorner ? 148 : 118,
      lineWidth: isTopCorner ? 8 : 6.5,
      alpha: 0.96,
      color: isTopCorner ? '#facc15' : teamColor,
      secondaryColor: '#ffffff',
      priority: 5,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.48,
      delay: 0.05,
      size: 8,
      endSize: isTopCorner ? 112 : 90,
      lineWidth: 5.5,
      alpha: 0.95,
      color: '#ffffff',
      secondaryColor: isTopCorner ? '#fde047' : teamColor,
      priority: 5,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      life: 0.56,
      delay: 0.11,
      size: 6,
      endSize: isTopCorner ? 132 : 76,
      lineWidth: isTopCorner ? 5 : 4,
      alpha: 0.92,
      color: isTopCorner ? teamColor : '#facc15',
      secondaryColor: '#fef08a',
      priority: 5,
    });
    if (isTopCorner) {
      this.pushParticle({
        kind: 'ring',
        x,
        y,
        life: 0.44,
        delay: 0.17,
        size: 12,
        endSize: 82,
        lineWidth: 4.2,
        alpha: 0.95,
        color: '#fef08a',
        secondaryColor: '#ffffff',
        priority: 5,
      });
    }

    // Celebratory core flash puffs.
    const puffCount = isTopCorner ? 9 : 7;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = (i / puffCount) * TAU + randRange(-0.25, 0.25);
      const speed = randRange(45, 145);
      this.pushParticle({
        kind: 'puff',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        life: randRange(0.35, 0.62),
        size: randRange(7, 13),
        endSize: randRange(24, 38),
        alpha: 0.52,
        color: i % 2 === 0 ? '#ffffff' : isTopCorner ? '#fef08a' : '#e2e8f0',
        drag: 3.4,
        gravity: -20,
        priority: 2,
      });
    }

    // Fluttering confetti ribbons.
    const confettiPalette = isTopCorner
      ? ['#facc15', '#fef08a', '#f59e0b', '#fbbf24', teamColor, '#ffffff']
      : [teamColor, '#ffffff', '#facc15', '#38bdf8', '#fde047'];
    const confettiCount = isTopCorner ? 42 : 28;
    for (let i = 0; i < confettiCount; i += 1) {
      const angle = randRange(0, TAU);
      const speed = isTopCorner ? randRange(95, 310) : randRange(75, 250);
      const biasUp = randRange(35, 130);
      this.pushParticle({
        kind: 'confetti',
        x: x + randRange(-8, 8),
        y: y + randRange(-8, 8),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - biasUp,
        life: isTopCorner ? randRange(1.05, 1.85) : randRange(0.85, 1.5),
        size: randRange(6, 11),
        aspect: randRange(0.42, 0.62),
        alpha: 0.98,
        color: pick(confettiPalette),
        drag: randRange(1.6, 2.5),
        gravity: randRange(110, 175),
        rotation: randRange(0, TAU),
        rotSpeed: randRange(-9, 9),
        wobblePhase: randRange(0, TAU),
        wobbleFreq: randRange(5.5, 10.5),
        wobbleAmp: randRange(18, 42),
        priority: 3,
      });
    }

    // Golden star shards (extra dense and shimmering for top corner goals).
    const shardCount = isTopCorner ? 22 : 12;
    for (let i = 0; i < shardCount; i += 1) {
      const angle = (i / shardCount) * TAU + randRange(-0.22, 0.22);
      const speed = isTopCorner ? randRange(105, 290) : randRange(80, 225);
      this.pushParticle({
        kind: 'shard',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(15, 65),
        life: isTopCorner ? randRange(0.6, 1.15) : randRange(0.45, 0.85),
        size: isTopCorner ? randRange(7, 13.5) : randRange(6, 10.5),
        alpha: 1,
        color: isTopCorner ? pick(GOAL_GOLD_PALETTE) : i % 3 === 0 ? teamColor : '#facc15',
        secondaryColor: '#ffffff',
        drag: randRange(2.1, 3.1),
        gravity: randRange(45, 95),
        rotation: randRange(0, TAU),
        rotSpeed: randRange(-11, 11),
        priority: 4,
      });
    }

    // Radiant celebratory sparks.
    const sparkCount = isTopCorner ? 24 : 16;
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = (i / sparkCount) * TAU + randRange(-0.18, 0.18);
      const speed = isTopCorner ? randRange(175, 390) : randRange(140, 310);
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randRange(10, 50),
        life: isTopCorner ? randRange(0.32, 0.62) : randRange(0.26, 0.48),
        size: isTopCorner ? randRange(11, 20) : randRange(9, 15),
        lineWidth: isTopCorner ? randRange(2.8, 4.2) : randRange(2.2, 3.4),
        alpha: 1,
        color: isTopCorner
          ? pick(GOAL_GOLD_PALETTE)
          : i % 3 === 0
            ? teamColor
            : pick(SHOT_SPARK_PALETTE),
        drag: 4.2,
        gravity: 90,
        priority: 3,
      });
    }
  }

  spawnCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    const trimmed = text.trim();
    if (!trimmed) return;

    const clampedX = clamp(x, FIELD_CALLOUT_MIN_X, FIELD_CALLOUT_MAX_X);
    const clampedY = clamp(y, FIELD_CALLOUT_MIN_Y, FIELD_CALLOUT_MAX_Y);
    const safeScale = Number.isFinite(scale) ? clamp(scale, 0.55, 2.2) : 1;

    if (this.callouts.length >= MAX_CALLOUTS) {
      this.evictOldestCallout();
    }

    this.callouts.push({
      x: clampedX,
      y: clampedY,
      vy: -68 * (0.85 + 0.15 * safeScale),
      text: trimmed,
      color,
      scale: safeScale,
      age: 0,
      life: 1.05 + (safeScale > 1.15 ? 0.25 : 0),
    });
  }

  private pushParticle(init: ParticleInit): void {
    const particle: Particle = {
      kind: init.kind,
      x: init.x,
      y: init.y,
      vx: init.vx ?? 0,
      vy: init.vy ?? 0,
      age: 0,
      life: init.life,
      delay: init.delay ?? 0,
      size: init.size,
      endSize: init.endSize ?? init.size,
      lineWidth: init.lineWidth ?? 2,
      alpha: init.alpha ?? 1,
      color: init.color,
      secondaryColor: init.secondaryColor ?? '#ffffff',
      drag: init.drag ?? 0,
      gravity: init.gravity ?? 0,
      rotation: init.rotation ?? 0,
      rotSpeed: init.rotSpeed ?? 0,
      wobblePhase: init.wobblePhase ?? 0,
      wobbleFreq: init.wobbleFreq ?? 0,
      wobbleAmp: init.wobbleAmp ?? 0,
      aspect: init.aspect ?? 0.5,
      priority: init.priority,
    };

    if (this.particles.length >= MAX_PARTICLES) {
      const victimIndex = this.findEvictionIndex(particle.priority);
      if (victimIndex === -1) return;
      this.swapPopParticle(victimIndex);
    }

    this.particles.push(particle);
  }

  private findEvictionIndex(incomingPriority: number): number {
    let bestIdx = -1;
    let bestPriority = incomingPriority;
    let bestProgress = -1;

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.priority > bestPriority) continue;

      const progress = p.delay > 0 ? 0 : p.age / p.life;
      if (p.priority < bestPriority || progress > bestProgress) {
        bestPriority = p.priority;
        bestProgress = progress;
        bestIdx = i;
      }
    }

    return bestIdx;
  }

  private swapPopParticle(index: number): void {
    const lastIdx = this.particles.length - 1;
    if (index !== lastIdx) {
      this.particles[index] = this.particles[lastIdx];
    }
    this.particles.pop();
  }

  private evictOldestCallout(): void {
    let oldestIdx = 0;
    let maxRatio = -1;
    for (let i = 0; i < this.callouts.length; i += 1) {
      const ratio = this.callouts[i].age / this.callouts[i].life;
      if (ratio > maxRatio) {
        maxRatio = ratio;
        oldestIdx = i;
      }
    }
    this.swapPopCallout(oldestIdx);
  }

  private swapPopCallout(index: number): void {
    const lastIdx = this.callouts.length - 1;
    if (index !== lastIdx) {
      this.callouts[index] = this.callouts[lastIdx];
    }
    this.callouts.pop();
  }

  private drawParticleLayer(ctx: CanvasRenderingContext2D, kind: ParticleKind): void {
    switch (kind) {
      case 'puff':
        this.drawPuffs(ctx);
        break;
      case 'ring':
        this.drawRings(ctx);
        break;
      case 'confetti':
        this.drawConfetti(ctx);
        break;
      case 'shard':
        this.drawShards(ctx);
        break;
      case 'spark':
        this.drawSparks(ctx);
        break;
    }
  }

  private drawPuffs(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.kind !== 'puff' || p.delay > 0) continue;

      const t = p.age / p.life;
      const eased = easeOutCubic(t);
      const radius = p.size + (p.endSize - p.size) * eased;
      const inv = 1 - t;
      const alpha = p.alpha * inv * inv;
      if (alpha <= 0.01 || radius <= 0.2) continue;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, TAU);
      ctx.fill();
    }
  }

  private drawRings(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.kind !== 'ring' || p.delay > 0) continue;

      const t = p.age / p.life;
      const eased = easeOutCubic(t);
      const radius = p.size + (p.endSize - p.size) * eased;
      const alpha = p.alpha * (1 - t);
      const lineW = Math.max(0.8, p.lineWidth * (1 - t * 0.8));
      if (alpha <= 0.01 || radius <= 0.5) continue;

      // Soft outer halo stroke (replaces shadowBlur cleanly on mobile).
      ctx.globalAlpha = alpha * 0.34;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = lineW * 2.1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, TAU);
      ctx.stroke();

      // Primary crisp ring stroke.
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, TAU);
      ctx.stroke();

      // Bright inner highlight rim.
      if (radius > 4) {
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = p.secondaryColor;
        ctx.lineWidth = Math.max(0.7, lineW * 0.4);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius - lineW * 0.42, 0, TAU);
        ctx.stroke();
      }
    }
  }

  private drawConfetti(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.kind !== 'confetti' || p.delay > 0) continue;

      const t = p.age / p.life;
      const alpha = t < 0.72 ? p.alpha : p.alpha * (1 - (t - 0.72) / 0.28);
      if (alpha <= 0.01) continue;

      const flip = Math.cos(p.wobblePhase * 1.45);
      const h = Math.max(1.2, p.size * p.aspect * Math.abs(flip));
      const w = p.size;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);

      // Subtle glossy highlight on one side of the fluttering ribbon.
      if (flip > 0.25) {
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-w * 0.5, -h * 0.5, w * 0.42, h);
      }
      ctx.restore();
    }
  }

  private drawShards(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.kind !== 'shard' || p.delay > 0) continue;

      const t = p.age / p.life;
      const scalePop = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) * 0.42;
      const outerR = p.size * Math.max(0.15, scalePop);
      const innerR = outerR * 0.34;
      const alpha = t < 0.65 ? p.alpha : p.alpha * (1 - (t - 0.65) / 0.35);
      if (alpha <= 0.01 || outerR <= 0.5) continue;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      // 4-point star outer body.
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let v = 0; v < 8; v += 1) {
        const r = v % 2 === 0 ? outerR : innerR;
        const a = (v * Math.PI) / 4;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Bright glint core.
      const coreOuter = outerR * 0.48;
      const coreInner = innerR * 0.5;
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = p.secondaryColor;
      ctx.beginPath();
      for (let v = 0; v < 8; v += 1) {
        const r = v % 2 === 0 ? coreOuter : coreInner;
        const a = (v * Math.PI) / 4;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    ctx.lineCap = 'round';
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (p.kind !== 'spark' || p.delay > 0) continue;

      const t = p.age / p.life;
      const alpha = p.alpha * (1 - t);
      if (alpha <= 0.01) continue;

      const speed = Math.hypot(p.vx, p.vy);
      if (speed < 1) continue;

      const nx = p.vx / speed;
      const ny = p.vy / speed;
      const tailLen = p.size * (0.45 + 0.55 * (1 - t));
      const x1 = p.x;
      const y1 = p.y;
      const x0 = x1 - nx * tailLen;
      const y0 = y1 - ny * tailLen;

      ctx.globalAlpha = alpha * 0.4;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.lineWidth * 1.9;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(0.9, p.lineWidth * (1 - t * 0.35));
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    for (let i = 0; i < this.callouts.length; i += 1) {
      const c = this.callouts[i];
      const t = c.age / c.life;

      // Punchy elastic pop-in during first 28% of lifetime, smooth fade at end.
      const popT = Math.min(1, t / 0.28);
      const scaleAnim = t < 0.28
        ? easeOutElasticPop(popT)
        : t > 0.72
          ? 1 + (t - 0.72) * 0.22
          : 1;
      const alpha = t < 0.68 ? 1 : Math.max(0, 1 - (t - 0.68) / 0.32);
      if (alpha <= 0.01) continue;

      const fontSize = Math.round(22 * c.scale);
      const outlineWidth = Math.max(4.5, Math.round(fontSize * 0.24));

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(scaleAnim, scaleAnim);
      ctx.font = `900 ${fontSize}px ${CALLOUT_FONT_FAMILY}`;

      // Hard offset shadow (zero shadowBlur).
      ctx.globalAlpha = alpha * 0.65;
      ctx.fillStyle = CALLOUT_DROP_COLOR;
      ctx.fillText(c.text, 0, 3);

      // Thick dark outline for maximum contrast on bright green turf.
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = CALLOUT_OUTLINE_COLOR;
      ctx.lineWidth = outlineWidth;
      ctx.strokeText(c.text, 0, 0);

      // Crisp main fill.
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);
      ctx.restore();
    }
  }
}
