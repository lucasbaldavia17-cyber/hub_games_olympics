const PITCH_W = 1000;
const PITCH_H = 620;

const MAX_PARTICLES = 200;
const MAX_CALLOUTS = 14;
const MAX_DT = 0.05;

type ParticleKind = 'spark' | 'shard' | 'confetti' | 'puff' | 'ring';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  age: number;
  delay: number;
  life: number;
  size: number;
  endSize: number;
  lineWidth: number;
  color: string;
  coreColor: string;
  alpha: number;
  rot: number;
  vRot: number;
  aspect: number;
  flutterPhase: number;
  flutterSpeed: number;
  variant: number;
  additive: boolean;
}

interface Callout {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
  drift: number;
  driftDistance: number;
  fontSize: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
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

function easeOutBack(t: number): number {
  const c1 = 2.4;
  const c3 = c1 + 1;
  const inv = t - 1;
  return 1 + c3 * inv * inv * inv + c1 * inv * inv;
}

const WHITE = '#ffffff';
const GOLD_BRIGHT = '#fef08a';
const GOLD = '#facc15';
const AMBER = '#f59e0b';

const SPARK_GOLD_PALETTE = [WHITE, GOLD_BRIGHT, GOLD, '#fde68a'] as const;
const SPARK_TURBO_PALETTE = ['#ffedd5', '#fdba74', '#fb923c', '#f97316', '#ef4444'] as const;
const SPARK_MAGNET_PALETTE = ['#ecfeff', '#a5f3fc', '#67e8f9', '#22d3ee', '#06b6d4'] as const;
const SPARK_GIANT_PALETTE = ['#ecfdf5', '#a7f3d0', '#34d399', '#10b981'] as const;
const SPARK_FREEZE_PALETTE = ['#f0f9ff', '#e0f2fe', '#bae6fd', '#38bdf8', '#7dd3fc'] as const;
const TURF_PUFF_PALETTE = ['#d6f5e3', '#a7f3d0', '#bbf7d0', '#d6d3d1'] as const;
const WALL_SPARK_PALETTE = ['#f8fafc', '#e2e8f0', '#cbd5e1', '#fde68a'] as const;
const POST_SPARK_PALETTE = [WHITE, '#fef9c3', GOLD_BRIGHT, GOLD, AMBER] as const;

export class ButtonSoccerVfxSystem {
  private readonly particles: Particle[] = [];
  private readonly callouts: Callout[] = [];

  clear(): void {
    this.particles.length = 0;
    this.callouts.length = 0;
  }

  update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), MAX_DT);
    if (safeDt === 0) return;

    const particles = this.particles;
    let i = 0;
    while (i < particles.length) {
      const p = particles[i];
      if (p.delay > 0) {
        p.delay -= safeDt;
        i += 1;
        continue;
      }

      p.age += safeDt;
      if (p.age >= p.life) {
        const last = particles.pop();
        if (last !== undefined && i < particles.length) {
          particles[i] = last;
        }
        continue;
      }

      if (p.kind !== 'ring') {
        const damping = p.drag > 0 ? Math.exp(-p.drag * safeDt) : 1;
        p.vx *= damping;
        p.vy *= damping;

        if (p.kind === 'confetti') {
          p.flutterPhase += p.flutterSpeed * safeDt;
          const sway = Math.sin(p.flutterPhase) * 34;
          p.x += (p.vx + sway) * safeDt;
          p.y += (p.vy + Math.cos(p.flutterPhase * 0.8) * 18) * safeDt;
        } else {
          p.x += p.vx * safeDt;
          p.y += p.vy * safeDt;
        }

        p.rot += p.vRot * safeDt;
      }

      i += 1;
    }

    const callouts = this.callouts;
    let j = 0;
    while (j < callouts.length) {
      const c = callouts[j];
      c.age += safeDt;
      if (c.age >= c.life) {
        const last = callouts.pop();
        if (last !== undefined && j < callouts.length) {
          callouts[j] = last;
        }
        continue;
      }

      const progress = clamp01(c.age / c.life);
      c.drift = c.driftDistance * easeOutCubic(progress);
      j += 1;
    }
  }

  draw(ctx: CanvasRenderingContext2D, rotated: boolean): void {
    const particles = this.particles;
    const callouts = this.callouts;
    if (particles.length === 0 && callouts.length === 0) return;

    ctx.save();

    // 1. Soft turf / dust puffs underneath sharp effects.
    this.drawByKind(ctx, 'puff', false);

    // 2. Crisp shockwave rings (normal then additive).
    this.drawByKind(ctx, 'ring', false);
    this.drawByKind(ctx, 'ring', true);

    // 3. Tumbling confetti ribbons.
    this.drawByKind(ctx, 'confetti', false);

    // 4. Rotating diamond/star/triangle shards.
    this.drawByKind(ctx, 'shard', false);
    this.drawByKind(ctx, 'shard', true);

    // 5. High-energy velocity streaks (sparks).
    this.drawByKind(ctx, 'spark', false);
    this.drawByKind(ctx, 'spark', true);

    // 6. Floating upright callouts on top.
    if (callouts.length > 0) {
      this.drawCallouts(ctx, rotated);
    }

    ctx.restore();
  }

  emitCapCollision(x: number, y: number, intensity: number): void {
    const t = clamp01(intensity);
    const ringEnd = 30 + t * 34;

    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0,
        life: 0.22 + t * 0.12,
        size: 12,
        endSize: ringEnd,
        lineWidth: 2.2 + t * 2.4,
        color: t > 0.55 ? '#fde68a' : WHITE,
        coreColor: WHITE,
        alpha: 0.72 + t * 0.24,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    if (t > 0.45) {
      this.pushParticle(
        {
          kind: 'ring',
          x,
          y,
          vx: 0,
          vy: 0,
          drag: 0,
          age: 0,
          delay: 0.03,
          life: 0.22,
          size: 8,
          endSize: ringEnd * 0.68,
          lineWidth: 2,
          color: AMBER,
          coreColor: WHITE,
          alpha: 0.8,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    const sparkCount = 5 + Math.round(t * 11);
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(130, 260) * (0.65 + t * 0.65);
      this.pushParticle(
        {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 6.2,
          age: 0,
          delay: 0,
          life: randRange(0.16, 0.30),
          size: randRange(10, 20) * (0.7 + t * 0.4),
          endSize: 2,
          lineWidth: randRange(1.8, 3.0),
          color: i % 3 === 0 ? WHITE : pick([GOLD_BRIGHT, AMBER, '#fde68a']),
          coreColor: WHITE,
          alpha: 0.95,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        false
      );
    }

    if (t > 0.35) {
      const puffCount = t > 0.72 ? 3 : 2;
      for (let i = 0; i < puffCount; i += 1) {
        const angle = randRange(0, Math.PI * 2);
        const speed = randRange(25, 70) * t;
        this.pushParticle(
          {
            kind: 'puff',
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 4.5,
            age: 0,
            delay: 0,
            life: randRange(0.24, 0.38),
            size: randRange(5, 9),
            endSize: randRange(16, 26) * (0.75 + t * 0.35),
            lineWidth: 0,
            color: pick(TURF_PUFF_PALETTE),
            coreColor: WHITE,
            alpha: 0.28 + t * 0.14,
            rot: 0,
            vRot: 0,
            aspect: 1,
            flutterPhase: 0,
            flutterSpeed: 0,
            variant: 0,
            additive: false,
          },
          false
        );
      }
    }
  }

  emitBallStrike(x: number, y: number, intensity: number, power?: string | null): void {
    const t = clamp01(intensity);
    const kind = power ?? '';

    let ringColor = GOLD_BRIGHT;
    let ringSecondary = WHITE;
    let palette: readonly string[] = SPARK_GOLD_PALETTE;
    let shardCount = 2 + Math.round(t * 2);
    let sparkCount = 6 + Math.round(t * 10);
    let shardVariant = 0;

    if (kind === 'turbo') {
      ringColor = '#fb923c';
      ringSecondary = '#ef4444';
      palette = SPARK_TURBO_PALETTE;
      sparkCount += 5;
      shardCount = 3;
      shardVariant = 0;
    } else if (kind === 'magnet') {
      ringColor = '#22d3ee';
      ringSecondary = '#a5f3fc';
      palette = SPARK_MAGNET_PALETTE;
      sparkCount += 3;
      shardCount = 5;
      shardVariant = 1;
    } else if (kind === 'giant') {
      ringColor = '#34d399';
      ringSecondary = '#a7f3d0';
      palette = SPARK_GIANT_PALETTE;
      shardCount = 5;
      shardVariant = 0;
    } else if (kind === 'freeze') {
      ringColor = '#38bdf8';
      ringSecondary = '#e0f2fe';
      palette = SPARK_FREEZE_PALETTE;
      shardCount = 7 + Math.round(t * 3);
      shardVariant = 1;
    }

    // Soft turf dust puffs beneath the strike.
    const puffCount = 3 + Math.round(t * 4);
    for (let i = 0; i < puffCount; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(30, 105) * (0.6 + t * 0.6);
      this.pushParticle(
        {
          kind: 'puff',
          x: x + randRange(-5, 5),
          y: y + randRange(-5, 5),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 4.8,
          age: 0,
          delay: 0,
          life: randRange(0.28, 0.48),
          size: randRange(6, 11),
          endSize: randRange(20, 34) * (0.7 + t * 0.4),
          lineWidth: 0,
          color: kind === 'freeze' ? '#e0f2fe' : pick(TURF_PUFF_PALETTE),
          coreColor: WHITE,
          alpha: 0.34 + t * 0.16,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: false,
        },
        false
      );
    }

    // Main shockwave ring.
    const ringEnd = kind === 'giant' ? 48 + t * 44 : 34 + t * 38;
    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0,
        life: 0.28 + t * 0.14,
        size: 10,
        endSize: ringEnd,
        lineWidth: (kind === 'giant' ? 5.2 : 3.0) + t * 2.4,
        color: ringColor,
        coreColor: WHITE,
        alpha: 0.88,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    // Power-specific secondary ring accent.
    if (kind === 'magnet' || kind === 'giant' || kind === 'turbo' || kind === 'freeze') {
      this.pushParticle(
        {
          kind: 'ring',
          x,
          y,
          vx: 0,
          vy: 0,
          drag: 0,
          age: 0,
          delay: kind === 'magnet' ? 0.05 : 0.025,
          life: kind === 'giant' ? 0.34 : 0.24,
          size: 7,
          endSize: ringEnd * (kind === 'magnet' ? 0.78 : 0.62),
          lineWidth: kind === 'giant' ? 3.5 : 2.2,
          color: ringSecondary,
          coreColor: WHITE,
          alpha: 0.82,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    // Bright radial burst sparks.
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speedBoost = kind === 'turbo' ? 1.25 : 1.0;
      const speed = randRange(140, 340) * (0.55 + t * 0.7) * speedBoost;
      this.pushParticle(
        {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: kind === 'turbo' ? 4.4 : 5.6,
          age: 0,
          delay: 0,
          life: randRange(0.18, 0.36),
          size: randRange(11, kind === 'turbo' ? 28 : 22) * (0.7 + t * 0.45),
          endSize: 2,
          lineWidth: randRange(2.0, 3.6),
          color: pick(palette),
          coreColor: WHITE,
          alpha: 0.96,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        kind !== ''
      );
    }

    // Thematic diamond/star or crystal shards.
    for (let i = 0; i < shardCount; i += 1) {
      const angle = (Math.PI * 2 * i) / shardCount + randRange(-0.28, 0.28);
      const speed = randRange(95, 240) * (0.65 + t * 0.55);
      this.pushParticle(
        {
          kind: 'shard',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: kind === 'freeze' ? 3.8 : 4.6,
          age: 0,
          delay: 0,
          life: randRange(0.28, 0.48),
          size: randRange(6, kind === 'freeze' ? 12 : 10),
          endSize: 1.5,
          lineWidth: 1.2,
          color: pick(palette),
          coreColor: WHITE,
          alpha: 0.95,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-10, 10),
          aspect: shardVariant === 1 ? 0.65 : 1.0,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: shardVariant,
          additive: kind !== 'freeze',
        },
        true
      );
    }
  }

  emitWallBounce(x: number, y: number, intensity: number): void {
    const t = clamp01(intensity);

    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0,
        life: 0.2 + t * 0.1,
        size: 6,
        endSize: 20 + t * 22,
        lineWidth: 1.8 + t * 1.6,
        color: '#e2e8f0',
        coreColor: WHITE,
        alpha: 0.58 + t * 0.28,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: false,
      },
      true
    );

    const sparkCount = 3 + Math.round(t * 6);
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(85, 200) * (0.55 + t * 0.55);
      this.pushParticle(
        {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 7.2,
          age: 0,
          delay: 0,
          life: randRange(0.14, 0.24),
          size: randRange(7, 14),
          endSize: 1.5,
          lineWidth: randRange(1.4, 2.2),
          color: pick(WALL_SPARK_PALETTE),
          coreColor: WHITE,
          alpha: 0.85,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        false
      );
    }

    const puffCount = t > 0.5 ? 2 : 1;
    for (let i = 0; i < puffCount; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(20, 55);
      this.pushParticle(
        {
          kind: 'puff',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 5.2,
          age: 0,
          delay: 0,
          life: 0.26,
          size: 5,
          endSize: 16 + t * 8,
          lineWidth: 0,
          color: '#e2e8f0',
          coreColor: WHITE,
          alpha: 0.24,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: false,
        },
        false
      );
    }
  }

  emitPostClang(x: number, y: number): void {
    // Metallic concentric double ring.
    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0,
        life: 0.38,
        size: 10,
        endSize: 68,
        lineWidth: 4.0,
        color: GOLD,
        coreColor: WHITE,
        alpha: 0.94,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0.045,
        life: 0.3,
        size: 6,
        endSize: 42,
        lineWidth: 2.8,
        color: WHITE,
        coreColor: GOLD_BRIGHT,
        alpha: 0.92,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    // Hot radial streaks.
    const sparkCount = 14;
    for (let i = 0; i < sparkCount; i += 1) {
      const angle = (Math.PI * 2 * i) / sparkCount + randRange(-0.18, 0.18);
      const speed = randRange(190, 390);
      this.pushParticle(
        {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 5.0,
          age: 0,
          delay: 0,
          life: randRange(0.22, 0.42),
          size: randRange(14, 26),
          endSize: 2,
          lineWidth: randRange(2.0, 3.4),
          color: pick(POST_SPARK_PALETTE),
          coreColor: WHITE,
          alpha: 1,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    // Glinting 4-point star shards.
    const starCount = 6;
    for (let i = 0; i < starCount; i += 1) {
      const angle = (Math.PI * 2 * i) / starCount + randRange(-0.25, 0.25);
      const speed = randRange(110, 240);
      this.pushParticle(
        {
          kind: 'shard',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 4.2,
          age: 0,
          delay: 0,
          life: randRange(0.32, 0.54),
          size: randRange(8, 13),
          endSize: 1.5,
          lineWidth: 1,
          color: i % 2 === 0 ? WHITE : GOLD_BRIGHT,
          coreColor: WHITE,
          alpha: 0.98,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-9, 9),
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }
  }

  emitOrbPickup(x: number, y: number, color: string): void {
    // Colored halo + crisp white inner pop ring.
    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0,
        life: 0.42,
        size: 10,
        endSize: 66,
        lineWidth: 4.2,
        color,
        coreColor: WHITE,
        alpha: 0.92,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    this.pushParticle(
      {
        kind: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        drag: 0,
        age: 0,
        delay: 0.03,
        life: 0.28,
        size: 6,
        endSize: 38,
        lineWidth: 2.5,
        color: WHITE,
        coreColor: color,
        alpha: 0.9,
        rot: 0,
        vRot: 0,
        aspect: 1,
        flutterPhase: 0,
        flutterSpeed: 0,
        variant: 0,
        additive: true,
      },
      true
    );

    const palette = [color, WHITE, GOLD_BRIGHT];

    // Spinning confetti burst.
    for (let i = 0; i < 9; i += 1) {
      const angle = (Math.PI * 2 * i) / 9 + randRange(-0.2, 0.2);
      const speed = randRange(120, 260);
      this.pushParticle(
        {
          kind: 'confetti',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 3.2,
          age: 0,
          delay: 0,
          life: randRange(0.45, 0.78),
          size: randRange(7, 11),
          endSize: 4,
          lineWidth: 0,
          color: pick(palette),
          coreColor: WHITE,
          alpha: 0.96,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-11, 11),
          aspect: randRange(0.42, 0.58),
          flutterPhase: randRange(0, Math.PI * 2),
          flutterSpeed: randRange(10, 16),
          variant: 0,
          additive: false,
        },
        true
      );
    }

    // Star glints.
    for (let i = 0; i < 8; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(110, 280);
      this.pushParticle(
        {
          kind: 'shard',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 4.0,
          age: 0,
          delay: 0,
          life: randRange(0.32, 0.56),
          size: randRange(7, 12),
          endSize: 1.5,
          lineWidth: 1,
          color: i % 2 === 0 ? color : WHITE,
          coreColor: WHITE,
          alpha: 0.98,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-10, 10),
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    // Crisp radial sparks.
    for (let i = 0; i < 8; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(150, 320);
      this.pushParticle(
        {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 5.5,
          age: 0,
          delay: 0,
          life: randRange(0.2, 0.34),
          size: randRange(10, 18),
          endSize: 2,
          lineWidth: 2.2,
          color: i % 3 === 0 ? WHITE : color,
          coreColor: WHITE,
          alpha: 0.95,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        false
      );
    }
  }

  emitGoalExplosion(x: number, y: number, teamColor: string): void {
    const cx = clamp(x, 12, PITCH_W - 12);
    const cy = clamp(y, 12, PITCH_H - 12);
    const palette = [teamColor, teamColor, GOLD, GOLD_BRIGHT, WHITE];

    // Triple staggered shockwave rings.
    const rings: ReadonlyArray<{
      delay: number;
      life: number;
      start: number;
      end: number;
      width: number;
      color: string;
    }> = [
      { delay: 0, life: 0.42, start: 12, end: 118, width: 6.5, color: WHITE },
      { delay: 0.05, life: 0.54, start: 14, end: 164, width: 5.5, color: teamColor },
      { delay: 0.11, life: 0.62, start: 16, end: 205, width: 4.0, color: GOLD },
    ];

    for (let i = 0; i < rings.length; i += 1) {
      const r = rings[i];
      this.pushParticle(
        {
          kind: 'ring',
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          drag: 0,
          age: 0,
          delay: r.delay,
          life: r.life,
          size: r.start,
          endSize: r.end,
          lineWidth: r.width,
          color: r.color,
          coreColor: WHITE,
          alpha: 0.95,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    // Ground flash puffs for weight.
    for (let i = 0; i < 6; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(40, 140);
      this.pushParticle(
        {
          kind: 'puff',
          x: cx + randRange(-8, 8),
          y: cy + randRange(-8, 8),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 3.4,
          age: 0,
          delay: 0,
          life: randRange(0.4, 0.72),
          size: randRange(10, 18),
          endSize: randRange(36, 62),
          lineWidth: 0,
          color: i % 2 === 0 ? WHITE : teamColor,
          coreColor: WHITE,
          alpha: 0.34,
          rot: 0,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: false,
        },
        true
      );
    }

    // Dense confetti ribbons in team color, gold, and white.
    for (let i = 0; i < 42; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(140, 460);
      this.pushParticle(
        {
          kind: 'confetti',
          x: cx + randRange(-6, 6),
          y: cy + randRange(-6, 6),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: randRange(2.1, 3.2),
          age: 0,
          delay: randRange(0, 0.08),
          life: randRange(0.75, 1.45),
          size: randRange(9, 15),
          endSize: 6,
          lineWidth: 0,
          color: pick(palette),
          coreColor: WHITE,
          alpha: 1,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-12, 12),
          aspect: randRange(0.38, 0.56),
          flutterPhase: randRange(0, Math.PI * 2),
          flutterSpeed: randRange(9, 17),
          variant: 0,
          additive: false,
        },
        true
      );
    }

    // Bright star bursts.
    for (let i = 0; i < 18; i += 1) {
      const angle = (Math.PI * 2 * i) / 18 + randRange(-0.18, 0.18);
      const speed = randRange(160, 420);
      this.pushParticle(
        {
          kind: 'shard',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 3.1,
          age: 0,
          delay: randRange(0, 0.05),
          life: randRange(0.45, 0.88),
          size: randRange(9, 16),
          endSize: 2,
          lineWidth: 1,
          color: pick([teamColor, GOLD_BRIGHT, WHITE]),
          coreColor: WHITE,
          alpha: 1,
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-9, 9),
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }

    // Energetic outward streaks.
    for (let i = 0; i < 24; i += 1) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(220, 520);
      this.pushParticle(
        {
          kind: 'spark',
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 4.0,
          age: 0,
          delay: randRange(0, 0.04),
          life: randRange(0.28, 0.56),
          size: randRange(16, 34),
          endSize: 3,
          lineWidth: randRange(2.4, 4.2),
          color: pick([WHITE, GOLD_BRIGHT, GOLD, teamColor]),
          coreColor: WHITE,
          alpha: 1,
          rot: angle,
          vRot: 0,
          aspect: 1,
          flutterPhase: 0,
          flutterSpeed: 0,
          variant: 0,
          additive: true,
        },
        true
      );
    }
  }

  spawnCallout(x: number, y: number, text: string, color: string): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;

    if (this.callouts.length >= MAX_CALLOUTS) {
      let oldestIdx = 0;
      let highestRatio = -1;
      for (let i = 0; i < this.callouts.length; i += 1) {
        const ratio = this.callouts[i].age / this.callouts[i].life;
        if (ratio > highestRatio) {
          highestRatio = ratio;
          oldestIdx = i;
        }
      }
      this.callouts.splice(oldestIdx, 1);
    }

    const isBig = trimmed.includes('!') || trimmed.length <= 5;
    this.callouts.push({
      x: clamp(x, 60, PITCH_W - 60),
      y: clamp(y, 50, PITCH_H - 50),
      text: trimmed,
      color,
      age: 0,
      life: isBig ? 1.1 : 0.96,
      drift: 0,
      driftDistance: isBig ? 58 : 48,
      fontSize: isBig ? 34 : 26,
    });
  }

  private pushParticle(particle: Particle, priority: boolean): void {
    const particles = this.particles;
    if (particles.length < MAX_PARTICLES) {
      particles.push(particle);
      return;
    }

    // Evict the lowest-priority particle closest to finishing so active count stays capped.
    let replaceIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < particles.length; i += 1) {
      const existing = particles[i];
      if (priority && existing.kind === 'ring' && particle.kind !== 'ring') {
        continue;
      }
      const progress = existing.delay > 0 ? 0 : existing.age / existing.life;
      const bias =
        existing.kind === 'puff'
          ? 0.45
          : existing.kind === 'spark'
            ? 0.25
            : existing.kind === 'confetti'
              ? 0.1
              : 0;
      const score = progress + bias;
      if (score > bestScore) {
        bestScore = score;
        replaceIdx = i;
      }
    }

    if (replaceIdx >= 0 && (priority || bestScore > 0.65)) {
      particles[replaceIdx] = particle;
    }
  }

  private drawByKind(ctx: CanvasRenderingContext2D, kind: ParticleKind, additive: boolean): void {
    const particles = this.particles;
    let activeMode = false;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (p.kind !== kind || p.additive !== additive || p.delay > 0) continue;

      if (!activeMode) {
        ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
        activeMode = true;
      }

      const progress = clamp01(p.age / p.life);
      if (kind === 'puff') {
        this.drawPuff(ctx, p, progress);
      } else if (kind === 'ring') {
        this.drawRing(ctx, p, progress);
      } else if (kind === 'confetti') {
        this.drawConfetti(ctx, p, progress);
      } else if (kind === 'shard') {
        this.drawShard(ctx, p, progress);
      } else {
        this.drawSpark(ctx, p, progress);
      }
    }
  }

  private drawPuff(ctx: CanvasRenderingContext2D, p: Particle, progress: number): void {
    const eased = easeOutCubic(progress);
    const radius = p.size + (p.endSize - p.size) * eased;
    const fade = (1 - progress) * (1 - progress);
    const alpha = p.alpha * fade;
    if (alpha <= 0.01) return;

    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.45;
    ctx.fillStyle = p.coreColor;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawRing(ctx: CanvasRenderingContext2D, p: Particle, progress: number): void {
    const eased = easeOutCubic(progress);
    const radius = p.size + (p.endSize - p.size) * eased;
    const fade = Math.pow(1 - progress, 1.45);
    const alpha = p.alpha * fade;
    if (alpha <= 0.01 || radius <= 0.5) return;

    const width = Math.max(0.8, p.lineWidth * (1 - progress * 0.65));

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();

    if (width >= 2.0) {
      ctx.globalAlpha = alpha * 0.65;
      ctx.strokeStyle = p.coreColor;
      ctx.lineWidth = Math.max(0.7, width * 0.36);
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawSpark(ctx: CanvasRenderingContext2D, p: Particle, progress: number): void {
    const fade = 1 - progress;
    const alpha = p.alpha * fade;
    if (alpha <= 0.01) return;

    const speed = Math.hypot(p.vx, p.vy);
    const angle = speed > 1 ? Math.atan2(p.vy, p.vx) : p.rot;
    const length = p.size + (p.endSize - p.size) * progress;
    const halfWidth = Math.max(0.6, p.lineWidth * 0.5 * (1 - progress * 0.55));

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tailX = p.x - cos * length;
    const tailY = p.y - sin * length;
    const perpX = -sin * halfWidth;
    const perpY = cos * halfWidth;

    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(p.x + cos * halfWidth * 0.9, p.y + sin * halfWidth * 0.9);
    ctx.lineTo(p.x + perpX, p.y + perpY);
    ctx.lineTo(tailX, tailY);
    ctx.lineTo(p.x - perpX, p.y - perpY);
    ctx.closePath();
    ctx.fill();

    // Bright white-hot core streak.
    ctx.globalAlpha = alpha * 0.8;
    ctx.fillStyle = p.coreColor;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + perpX * 0.45, p.y + perpY * 0.45);
    ctx.lineTo(p.x - cos * length * 0.55, p.y - sin * length * 0.55);
    ctx.lineTo(p.x - perpX * 0.45, p.y - perpY * 0.45);
    ctx.closePath();
    ctx.fill();
  }

  private drawShard(ctx: CanvasRenderingContext2D, p: Particle, progress: number): void {
    const size = p.size + (p.endSize - p.size) * progress;
    const alpha = p.alpha * (1 - progress * progress);
    if (alpha <= 0.01 || size <= 0.5) return;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;

    if (p.variant === 1) {
      // Crisp crystalline triangle shard.
      const w = size * p.aspect;
      ctx.beginPath();
      ctx.moveTo(size, 0);
      ctx.lineTo(-size * 0.55, w * 0.72);
      ctx.lineTo(-size * 0.55, -w * 0.72);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * 0.6;
      ctx.strokeStyle = p.coreColor;
      ctx.lineWidth = Math.max(0.7, p.lineWidth * 0.8);
      ctx.stroke();
    } else {
      // Sparkly 4-point star diamond.
      const inner = size * 0.28;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(inner, -inner);
      ctx.lineTo(size, 0);
      ctx.lineTo(inner, inner);
      ctx.lineTo(0, size);
      ctx.lineTo(-inner, inner);
      ctx.lineTo(-size, 0);
      ctx.lineTo(-inner, -inner);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * 0.75;
      ctx.fillStyle = p.coreColor;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.8, size * 0.22), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawConfetti(ctx: CanvasRenderingContext2D, p: Particle, progress: number): void {
    const fadeStart = 0.62;
    const fade = progress <= fadeStart ? 1 : 1 - (progress - fadeStart) / (1 - fadeStart);
    const alpha = p.alpha * clamp01(fade);
    if (alpha <= 0.01) return;

    const length = p.size + (p.endSize - p.size) * progress;
    const width = length * p.aspect;
    const flip = Math.cos(p.flutterPhase * 1.45);
    const scaleY = 0.22 + Math.abs(flip) * 0.78;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(1, scaleY);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = flip >= 0 ? p.color : p.coreColor;
    ctx.fillRect(-length * 0.5, -width * 0.5, length, width);
    ctx.restore();
  }

  private drawCallouts(ctx: CanvasRenderingContext2D, rotated: boolean): void {
    ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    const callouts = this.callouts;
    for (let i = 0; i < callouts.length; i += 1) {
      const c = callouts[i];
      const progress = clamp01(c.age / c.life);

      // Punchy overshoot pop-in during the first 18% of lifetime.
      let scale = 1;
      if (progress < 0.18) {
        const popT = progress / 0.18;
        scale = Math.max(0.2, easeOutBack(popT));
      } else if (progress > 0.72) {
        const outT = (progress - 0.72) / 0.28;
        scale = 1 + outT * 0.08;
      }

      // Smooth fade-out in the final 35%.
      const alpha = progress < 0.65 ? 1 : Math.pow(1 - (progress - 0.65) / 0.35, 1.3);
      if (alpha <= 0.01) continue;

      // Board is rotated -PI/2 when rotated === true:
      // (+1, 0) in board space maps to (0, -1) on screen (UP).
      const drawX = c.x + (rotated ? c.drift : 0);
      const drawY = c.y + (rotated ? 0 : -c.drift);

      ctx.save();
      ctx.translate(drawX, drawY);
      if (rotated) {
        ctx.rotate(Math.PI * 0.5);
      }
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${c.fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

      // Subtle dark drop shadow offset for crisp broadcast pop.
      ctx.lineWidth = Math.max(5, c.fontSize * 0.22);
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
      ctx.strokeText(c.text, 0, 3);

      // Thick dark outline for maximum legibility over turf and lines.
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(c.text, 0, 0);

      // Vibrant core fill.
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      ctx.restore();
    }
  }
}
