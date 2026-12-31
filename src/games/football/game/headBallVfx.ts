/**
 * Sistema de VFX, partículas e auras diegéticas para Cabeçudinhos 2D.
 * Renderiza em coordenadas lógicas 1000×540 sem dependências circulares.
 */

import { HB_GOAL_W, HB_GROUND_Y, HB_HEAD_R, HB_W } from './headBallPhysics'

type ParticleKind = 'dust' | 'blade' | 'spark' | 'ember' | 'confetti' | 'shard' | 'frost'

interface VfxParticle {
  kind: ParticleKind
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  maxLife: number
  color: string
  colorAlt: string
  rot: number
  vRot: number
  gravity: number
  drag: number
}

interface ShockwaveRing {
  x: number
  y: number
  r: number
  maxR: number
  life: number
  maxLife: number
  color: string
  coreColor: string
  lineWidth: number
  scaleX: number
  scaleY: number
}

interface BeamPoint {
  x: number
  y: number
}

interface FreezeBeam {
  fromX: number
  fromY: number
  toX: number
  toY: number
  life: number
  maxLife: number
  jitterTimer: number
  mainPts: BeamPoint[]
  branchPts: BeamPoint[]
}

const MAX_PARTICLES = 220
const MAX_RINGS = 24
const MAX_BEAMS = 8

const GRASS_COLORS = ['#4ade80', '#22c55e', '#16a34a', '#86efac']
const DUST_COLORS = ['#f1f5f9', '#e2e8f0', '#cbd5e1', '#d6d3d1']
const FIRE_COLORS = ['#ffffff', '#fef08a', '#fbbf24', '#f97316', '#ea580c']
const POST_SPARK_COLORS = ['#ffffff', '#fef9c3', '#fde047', '#f59e0b']
const ICE_COLORS = ['#ffffff', '#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8']
const TEAM_A_CONFETTI = ['#38bdf8', '#0ea5e9', '#22c55e', '#facc15', '#ffffff']
const TEAM_B_CONFETTI = ['#fb7185', '#ef4444', '#f97316', '#facc15', '#ffffff']

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

function buildJaggedSegment(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  steps: number,
  spread: number
): BeamPoint[] {
  const dx = toX - fromX
  const dy = toY - fromY
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const pts: BeamPoint[] = [{ x: fromX, y: fromY }]
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const envelope = Math.sin(t * Math.PI)
    const offset = (Math.random() * 2 - 1) * spread * envelope
    pts.push({
      x: fromX + dx * t + nx * offset,
      y: fromY + dy * t + ny * offset,
    })
  }
  pts.push({ x: toX, y: toY })
  return pts
}

function drawMiniSnowflake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3
    const cx = Math.cos(a) * r
    const cy = Math.sin(a) * r
    ctx.moveTo(-cx, -cy)
    ctx.lineTo(cx, cy)
  }
  ctx.stroke()
  ctx.restore()
}

export class HeadBallVfxSystem {
  private particles: VfxParticle[] = []
  private rings: ShockwaveRing[] = []
  private beams: FreezeBeam[] = []

  clear(): void {
    this.particles.length = 0
    this.rings.length = 0
    this.beams.length = 0
  }

  private pushParticle(p: VfxParticle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      // Descarta primeiro poeira ou brasa antiga para preservar explosões/confete
      const dropIdx = this.particles.findIndex(
        (item) => item.kind === 'dust' || item.kind === 'ember'
      )
      if (dropIdx >= 0) {
        this.particles.splice(dropIdx, 1)
      } else {
        this.particles.shift()
      }
    }
    this.particles.push(p)
  }

  private pushRing(r: ShockwaveRing): void {
    if (this.rings.length >= MAX_RINGS) {
      this.rings.shift()
    }
    this.rings.push(r)
  }

  private pushBeam(b: FreezeBeam): void {
    if (this.beams.length >= MAX_BEAMS) {
      this.beams.shift()
    }
    this.beams.push(b)
  }

  update(dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05)
    if (clampedDt <= 0) return

    // Partículas (compactação in-place para zero GC extra)
    let writeIdx = 0
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      p.life -= clampedDt
      if (p.life <= 0) continue

      const damp = Math.pow(p.drag, clampedDt)
      p.vx *= damp
      p.vy *= damp
      p.vy += p.gravity * clampedDt

      if (p.kind === 'confetti') {
        p.vx += Math.sin(p.rot * 2.1) * 42 * clampedDt
      } else if (p.kind === 'dust') {
        p.size += 18 * clampedDt
      }

      p.x += p.vx * clampedDt
      p.y += p.vy * clampedDt
      p.rot += p.vRot * clampedDt

      // Quique suave no gramado para faíscas, cacos de gelo e folhas de grama
      if (p.y > HB_GROUND_Y - 1) {
        if (p.kind === 'spark') {
          p.y = HB_GROUND_Y - 1
          p.vy = -Math.abs(p.vy) * 0.48
          p.vx *= 0.72
        } else if (p.kind === 'shard') {
          p.y = HB_GROUND_Y - 1
          p.vy = -Math.abs(p.vy) * 0.42
          p.vx *= 0.68
          p.vRot *= 0.65
        } else if (p.kind === 'blade') {
          p.y = HB_GROUND_Y - 1
          p.vy = -Math.abs(p.vy) * 0.25
          p.vx *= 0.55
          p.vRot *= 0.4
        }
      }

      this.particles[writeIdx++] = p
    }
    this.particles.length = writeIdx

    // Anéis de onda de choque
    let rWrite = 0
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]
      ring.life -= clampedDt
      if (ring.life <= 0) continue
      const progress = 1 - ring.life / ring.maxLife
      const eased = 1 - Math.pow(1 - progress, 3)
      ring.r = ring.maxR * eased
      this.rings[rWrite++] = ring
    }
    this.rings.length = rWrite

    // Raios congelantes
    let bWrite = 0
    for (let i = 0; i < this.beams.length; i++) {
      const beam = this.beams[i]
      beam.life -= clampedDt
      if (beam.life <= 0) continue
      beam.jitterTimer -= clampedDt
      if (beam.jitterTimer <= 0) {
        beam.jitterTimer = 0.035
        beam.mainPts = buildJaggedSegment(
          beam.fromX,
          beam.fromY,
          beam.toX,
          beam.toY,
          9,
          24
        )
        const forkIdx = Math.min(
          beam.mainPts.length - 2,
          Math.max(2, Math.floor(beam.mainPts.length * 0.45))
        )
        const forkStart = beam.mainPts[forkIdx]
        const dx = beam.toX - beam.fromX
        const dy = beam.toY - beam.fromY
        const side = Math.random() < 0.5 ? -1 : 1
        const len = Math.hypot(dx, dy) || 1
        const nx = (-dy / len) * side
        const ny = (dx / len) * side
        beam.branchPts = buildJaggedSegment(
          forkStart.x,
          forkStart.y,
          forkStart.x + dx * 0.24 + nx * rand(28, 56),
          forkStart.y + dy * 0.24 + ny * rand(28, 56),
          4,
          12
        )
      }
      this.beams[bWrite++] = beam
    }
    this.beams.length = bWrite
  }

  emitJumpDust(x: number, y: number): void {
    const baseY = Math.min(y, HB_GROUND_Y)
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1
      this.pushParticle({
        kind: 'dust',
        x: x + rand(-14, 14),
        y: baseY - rand(1, 6),
        vx: side * rand(38, 125),
        vy: -rand(16, 62),
        size: rand(5, 9),
        life: rand(0.26, 0.42),
        maxLife: 0.42,
        color: pick(DUST_COLORS),
        colorAlt: '#94a3b8',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-2, 2),
        gravity: -12,
        drag: 0.14,
      })
    }
    for (let i = 0; i < 5; i++) {
      const side = i % 2 === 0 ? -1 : 1
      this.pushParticle({
        kind: 'blade',
        x: x + rand(-16, 16),
        y: baseY - 2,
        vx: side * rand(45, 130),
        vy: -rand(75, 165),
        size: rand(5, 8),
        life: rand(0.32, 0.52),
        maxLife: 0.52,
        color: pick(GRASS_COLORS),
        colorAlt: '#15803d',
        rot: rand(0, Math.PI * 2),
        vRot: side * rand(6, 14),
        gravity: 520,
        drag: 0.42,
      })
    }
  }

  emitLandDust(x: number, y: number): void {
    const baseY = Math.min(y, HB_GROUND_Y)
    this.pushRing({
      x,
      y: baseY - 1,
      r: 4,
      maxR: 46,
      life: 0.24,
      maxLife: 0.24,
      color: 'rgba(226, 232, 240, 0.72)',
      coreColor: 'rgba(255, 255, 255, 0.85)',
      lineWidth: 2.5,
      scaleX: 1.35,
      scaleY: 0.28,
    })

    for (let i = 0; i < 11; i++) {
      const side = i % 2 === 0 ? -1 : 1
      this.pushParticle({
        kind: 'dust',
        x: x + rand(-20, 20),
        y: baseY - rand(1, 5),
        vx: side * rand(60, 175),
        vy: -rand(14, 58),
        size: rand(6, 11),
        life: rand(0.3, 0.48),
        maxLife: 0.48,
        color: pick(DUST_COLORS),
        colorAlt: '#a8a29e',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-2.5, 2.5),
        gravity: -8,
        drag: 0.12,
      })
    }

    for (let i = 0; i < 7; i++) {
      const side = i % 2 === 0 ? -1 : 1
      this.pushParticle({
        kind: 'blade',
        x: x + rand(-20, 20),
        y: baseY - 2,
        vx: side * rand(55, 165),
        vy: -rand(95, 210),
        size: rand(5.5, 9),
        life: rand(0.36, 0.6),
        maxLife: 0.6,
        color: pick(GRASS_COLORS),
        colorAlt: '#15803d',
        rot: rand(0, Math.PI * 2),
        vRot: side * rand(7, 16),
        gravity: 560,
        drag: 0.38,
      })
    }
  }

  emitKickImpact(x: number, y: number, dir: -1 | 1, isFire: boolean): void {
    if (isFire) {
      this.pushRing({
        x,
        y,
        r: 8,
        maxR: 92,
        life: 0.36,
        maxLife: 0.36,
        color: '#f97316',
        coreColor: '#fef08a',
        lineWidth: 6.5,
        scaleX: 0.78,
        scaleY: 1.18,
      })
      this.pushRing({
        x: x + dir * 6,
        y,
        r: 4,
        maxR: 60,
        life: 0.22,
        maxLife: 0.22,
        color: '#fbbf24',
        coreColor: '#ffffff',
        lineWidth: 4,
        scaleX: 1,
        scaleY: 1,
      })

      for (let i = 0; i < 26; i++) {
        const angle = (dir > 0 ? 0 : Math.PI) + rand(-1.35, 1.35)
        const speed = rand(120, 440)
        const life = rand(0.28, 0.56)
        this.pushParticle({
          kind: 'ember',
          x: x + rand(-8, 8),
          y: y + rand(-8, 8),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(10, 60),
          size: rand(5, 12),
          life,
          maxLife: life,
          color: pick(FIRE_COLORS),
          colorAlt: '#dc2626',
          rot: rand(0, Math.PI * 2),
          vRot: rand(-4, 4),
          gravity: -110,
          drag: 0.22,
        })
      }

      for (let i = 0; i < 16; i++) {
        const angle = (dir > 0 ? 0 : Math.PI) + rand(-0.95, 0.95)
        const speed = rand(260, 560)
        const life = rand(0.22, 0.44)
        this.pushParticle({
          kind: 'spark',
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(15, 70),
          size: rand(2.2, 3.8),
          life,
          maxLife: life,
          color: pick(FIRE_COLORS),
          colorAlt: '#ffffff',
          rot: angle,
          vRot: 0,
          gravity: 340,
          drag: 0.35,
        })
      }
      return
    }

    // Chute normal: onda de impacto nítida + faíscas direcionais
    this.pushRing({
      x,
      y,
      r: 5,
      maxR: 48,
      life: 0.22,
      maxLife: 0.22,
      color: 'rgba(253, 224, 71, 0.9)',
      coreColor: '#ffffff',
      lineWidth: 4,
      scaleX: 0.72,
      scaleY: 1.15,
    })

    for (let i = 0; i < 11; i++) {
      const angle = (dir > 0 ? 0 : Math.PI) + rand(-0.95, 0.95)
      const speed = rand(165, 360)
      const life = rand(0.18, 0.34)
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(10, 45),
        size: rand(1.8, 3.1),
        life,
        maxLife: life,
        color: i % 3 === 0 ? '#ffffff' : '#fde047',
        colorAlt: '#fb923c',
        rot: angle,
        vRot: 0,
        gravity: 380,
        drag: 0.32,
      })
    }

    for (let i = 0; i < 3; i++) {
      const life = rand(0.22, 0.34)
      this.pushParticle({
        kind: 'dust',
        x: x - dir * rand(2, 10),
        y: y + rand(-4, 8),
        vx: -dir * rand(30, 80),
        vy: -rand(10, 35),
        size: rand(4, 7),
        life,
        maxLife: life,
        color: '#f1f5f9',
        colorAlt: '#cbd5e1',
        rot: 0,
        vRot: 0,
        gravity: -15,
        drag: 0.16,
      })
    }
  }

  emitPostSparks(x: number, y: number): void {
    this.pushRing({
      x,
      y,
      r: 3,
      maxR: 34,
      life: 0.2,
      maxLife: 0.2,
      color: '#facc15',
      coreColor: '#ffffff',
      lineWidth: 3.5,
      scaleX: 1,
      scaleY: 1,
    })

    for (let i = 0; i < 16; i++) {
      const angle = rand(0.18 * Math.PI, 0.82 * Math.PI) + (i % 4 === 0 ? -0.55 : 0)
      const speed = rand(140, 360)
      const life = rand(0.28, 0.52)
      this.pushParticle({
        kind: 'spark',
        x: x + rand(-4, 4),
        y: y + rand(-3, 3),
        vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? -1 : 1),
        vy: Math.abs(Math.sin(angle)) * speed * 0.85 - rand(25, 95),
        size: rand(1.9, 3.3),
        life,
        maxLife: life,
        color: pick(POST_SPARK_COLORS),
        colorAlt: '#f97316',
        rot: angle,
        vRot: 0,
        gravity: 780,
        drag: 0.55,
      })
    }
  }

  emitGoalCelebration(x: number, y: number, scorerTeam: 'A' | 'B'): void {
    const palette = scorerTeam === 'A' ? TEAM_A_CONFETTI : TEAM_B_CONFETTI
    const primary = scorerTeam === 'A' ? '#38bdf8' : '#fb7185'

    this.pushRing({
      x,
      y,
      r: 10,
      maxR: 155,
      life: 0.62,
      maxLife: 0.62,
      color: primary,
      coreColor: '#ffffff',
      lineWidth: 7,
      scaleX: 1,
      scaleY: 1,
    })
    this.pushRing({
      x,
      y,
      r: 6,
      maxR: 112,
      life: 0.48,
      maxLife: 0.48,
      color: '#facc15',
      coreColor: '#fef9c3',
      lineWidth: 5,
      scaleX: 1,
      scaleY: 1,
    })

    // Faíscas douradas rápidas do núcleo do gol
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2 + rand(-0.15, 0.15)
      const speed = rand(180, 380)
      const life = rand(0.32, 0.58)
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: rand(2.2, 3.6),
        life,
        maxLife: life,
        color: i % 2 === 0 ? '#facc15' : '#ffffff',
        colorAlt: primary,
        rot: angle,
        vRot: 0,
        gravity: 340,
        drag: 0.36,
      })
    }

    // Explosão de confete festivo
    const dirBias = scorerTeam === 'A' ? -0.45 : 0.45
    for (let i = 0; i < 48; i++) {
      const angle = -Math.PI / 2 + dirBias + rand(-1.15, 1.15)
      const speed = rand(160, 520)
      const life = rand(1.15, 2.05)
      const color = pick(palette)
      this.pushParticle({
        kind: 'confetti',
        x: x + rand(-14, 14),
        y: y + rand(-18, 18),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(40, 120),
        size: rand(6, 10.5),
        life,
        maxLife: life,
        color,
        colorAlt: '#ffffff',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-10, 10),
        gravity: 245,
        drag: 0.24,
      })
    }
  }

  emitFireTrail(x: number, y: number, vx: number, vy: number): void {
    const speed = Math.hypot(vx, vy)
    const dirX = speed > 1 ? -vx / speed : 0
    const dirY = speed > 1 ? -vy / speed : -1
    const count = 3
    for (let i = 0; i < count; i++) {
      const life = rand(0.16, 0.32)
      this.pushParticle({
        kind: 'ember',
        x: x + rand(-7, 7) + dirX * rand(0, 8),
        y: y + rand(-7, 7) + dirY * rand(0, 8),
        vx: dirX * rand(25, 95) + rand(-34, 34),
        vy: dirY * rand(25, 75) - rand(22, 68),
        size: rand(3.5, 8.2),
        life,
        maxLife: life,
        color: pick(FIRE_COLORS),
        colorAlt: '#dc2626',
        rot: 0,
        vRot: 0,
        gravity: -125,
        drag: 0.2,
      })
    }
  }

  emitFreezeCast(fromX: number, fromY: number, toX: number, toY: number): void {
    const mainPts = buildJaggedSegment(fromX, fromY, toX, toY, 9, 24)
    const forkIdx = Math.min(mainPts.length - 2, Math.max(2, Math.floor(mainPts.length * 0.45)))
    const forkStart = mainPts[forkIdx]
    const dx = toX - fromX
    const dy = toY - fromY
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const branchPts = buildJaggedSegment(
      forkStart.x,
      forkStart.y,
      forkStart.x + dx * 0.25 + nx * rand(26, 54) * (Math.random() < 0.5 ? -1 : 1),
      forkStart.y + dy * 0.25 + ny * rand(26, 54) * (Math.random() < 0.5 ? -1 : 1),
      4,
      12
    )

    this.pushBeam({
      fromX,
      fromY,
      toX,
      toY,
      life: 0.34,
      maxLife: 0.34,
      jitterTimer: 0.035,
      mainPts,
      branchPts,
    })

    // Flashes no conjurador e no alvo
    this.pushRing({
      x: fromX,
      y: fromY,
      r: 4,
      maxR: 34,
      life: 0.2,
      maxLife: 0.2,
      color: '#38bdf8',
      coreColor: '#ffffff',
      lineWidth: 3.5,
      scaleX: 1,
      scaleY: 1,
    })
    this.pushRing({
      x: toX,
      y: toY,
      r: 8,
      maxR: 78,
      life: 0.36,
      maxLife: 0.36,
      color: '#38bdf8',
      coreColor: '#e0f2fe',
      lineWidth: 6,
      scaleX: 1,
      scaleY: 1,
    })

    // Estalo gelado no alvo
    for (let i = 0; i < 16; i++) {
      const angle = rand(0, Math.PI * 2)
      const spd = rand(80, 260)
      const life = rand(0.26, 0.52)
      this.pushParticle({
        kind: i % 3 === 0 ? 'shard' : 'frost',
        x: toX + rand(-10, 10),
        y: toY + rand(-10, 10),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 35,
        size: i % 3 === 0 ? rand(5, 8.5) : rand(2.5, 4.5),
        life,
        maxLife: life,
        color: pick(ICE_COLORS),
        colorAlt: '#0284c7',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-9, 9),
        gravity: i % 3 === 0 ? 440 : 45,
        drag: i % 3 === 0 ? 0.45 : 0.16,
      })
    }
  }

  emitIceShatter(x: number, y: number): void {
    this.pushRing({
      x,
      y,
      r: 8,
      maxR: 68,
      life: 0.3,
      maxLife: 0.3,
      color: '#7dd3fc',
      coreColor: '#ffffff',
      lineWidth: 4.5,
      scaleX: 1,
      scaleY: 1,
    })

    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2 + rand(-0.2, 0.2)
      const spd = rand(140, 380)
      const life = rand(0.38, 0.72)
      this.pushParticle({
        kind: 'shard',
        x: x + rand(-12, 12),
        y: y + rand(-14, 14),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - rand(60, 140),
        size: rand(6, 12),
        life,
        maxLife: life,
        color: pick(ICE_COLORS),
        colorAlt: '#0369a1',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-14, 14),
        gravity: 680,
        drag: 0.56,
      })
    }

    for (let i = 0; i < 10; i++) {
      const angle = rand(0, Math.PI * 2)
      const spd = rand(40, 145)
      const life = rand(0.28, 0.5)
      this.pushParticle({
        kind: 'frost',
        x: x + rand(-14, 14),
        y: y + rand(-14, 14),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 30,
        size: rand(2.5, 5),
        life,
        maxLife: life,
        color: '#e0f2fe',
        colorAlt: '#38bdf8',
        rot: rand(0, Math.PI * 2),
        vRot: rand(-4, 4),
        gravity: -20,
        drag: 0.14,
      })
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.particles.length === 0 && this.rings.length === 0 && this.beams.length === 0) {
      return
    }

    ctx.save()

    // 1. Poeira e folhas de grama
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (p.kind !== 'dust' && p.kind !== 'blade') continue
      const alpha = clamp01(p.life / p.maxLife)
      if (p.kind === 'dust') {
        ctx.globalAlpha = alpha * 0.52
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.save()
        ctx.globalAlpha = alpha * 0.92
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.ellipse(0, 0, p.size, p.size * 0.28, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
    }

    // 2. Anéis de onda de choque
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i]
      const alpha = clamp01(ring.life / ring.maxLife)
      ctx.save()
      ctx.translate(ring.x, ring.y)
      ctx.scale(ring.scaleX, ring.scaleY)
      ctx.globalAlpha = alpha * 0.85
      ctx.strokeStyle = ring.color
      ctx.lineWidth = Math.max(1, ring.lineWidth * alpha)
      ctx.beginPath()
      ctx.arc(0, 0, ring.r, 0, Math.PI * 2)
      ctx.stroke()

      ctx.globalAlpha = alpha * 0.95
      ctx.strokeStyle = ring.coreColor
      ctx.lineWidth = Math.max(0.75, ring.lineWidth * 0.42 * alpha)
      ctx.beginPath()
      ctx.arc(0, 0, ring.r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    // 3. Confete e cacos de gelo
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (p.kind !== 'confetti' && p.kind !== 'shard') continue
      const alpha = clamp01(p.life / p.maxLife)
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      if (p.kind === 'confetti') {
        const flip = Math.cos(p.rot * 1.45)
        ctx.globalAlpha = Math.min(1, alpha * 1.5)
        ctx.fillStyle = flip >= 0 ? p.color : p.colorAlt
        ctx.fillRect(-p.size * 0.5, -p.size * 0.24, p.size, Math.max(1.5, Math.abs(flip) * p.size * 0.52))
      } else {
        ctx.globalAlpha = alpha * 0.92
        ctx.fillStyle = p.color
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(0, -p.size * 0.72)
        ctx.lineTo(p.size * 0.42, -p.size * 0.05)
        ctx.lineTo(p.size * 0.14, p.size * 0.68)
        ctx.lineTo(-p.size * 0.36, p.size * 0.12)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }

    // 4. Brasas, cintilações geladas e faíscas (aditivo luminoso)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      if (p.kind !== 'ember' && p.kind !== 'frost' && p.kind !== 'spark') continue
      const alpha = clamp01(p.life / p.maxLife)

      if (p.kind === 'ember') {
        const r = Math.max(1, p.size * (0.35 + alpha * 0.65))
        ctx.globalAlpha = alpha * 0.55
        ctx.fillStyle = p.colorAlt
        ctx.beginPath()
        ctx.arc(p.x, p.y, r * 1.45, 0, Math.PI * 2)
        ctx.fill()

        ctx.globalAlpha = alpha * 0.95
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, r * 0.78, 0, Math.PI * 2)
        ctx.fill()
      } else if (p.kind === 'frost') {
        ctx.globalAlpha = alpha * 0.92
        ctx.strokeStyle = p.color
        ctx.lineWidth = 1.4
        drawMiniSnowflake(ctx, p.x, p.y, p.size, p.rot)
      } else {
        const spd = Math.hypot(p.vx, p.vy)
        const streak = Math.min(20, Math.max(5, spd * 0.042))
        const ux = spd > 1 ? p.vx / spd : Math.cos(p.rot)
        const uy = spd > 1 ? p.vy / spd : Math.sin(p.rot)
        ctx.globalAlpha = alpha
        ctx.strokeStyle = p.color
        ctx.lineWidth = p.size
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(p.x - ux * streak, p.y - uy * streak)
        ctx.lineTo(p.x + ux * 2, p.y + uy * 2)
        ctx.stroke()

        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = Math.max(0.8, p.size * 0.45)
        ctx.beginPath()
        ctx.moveTo(p.x - ux * streak * 0.55, p.y - uy * streak * 0.55)
        ctx.lineTo(p.x + ux * 2, p.y + uy * 2)
        ctx.stroke()
      }
    }

    // 5. Raios congelantes
    for (let i = 0; i < this.beams.length; i++) {
      const beam = this.beams[i]
      const alpha = clamp01(beam.life / beam.maxLife)
      const strokePoly = (pts: BeamPoint[], width: number, color: string, a: number) => {
        if (pts.length < 2) return
        ctx.globalAlpha = a
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(pts[0].x, pts[0].y)
        for (let k = 1; k < pts.length; k++) {
          ctx.lineTo(pts[k].x, pts[k].y)
        }
        ctx.stroke()
      }

      strokePoly(beam.mainPts, 14 * alpha + 3, 'rgba(14, 165, 233, 0.55)', alpha * 0.72)
      strokePoly(beam.mainPts, 6 * alpha + 1.5, '#7dd3fc', alpha * 0.92)
      strokePoly(beam.mainPts, 2.5, '#ffffff', alpha)

      strokePoly(beam.branchPts, 5.5 * alpha + 1, '#38bdf8', alpha * 0.75)
      strokePoly(beam.branchPts, 1.8, '#e0f2fe', alpha * 0.9)
    }

    ctx.restore()
    ctx.restore()
  }

  drawFireAura(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
    const cy = y - 4
    const baseR = HB_HEAD_R + 7
    const pulse = 0.5 + 0.5 * Math.sin(time * 13)

    ctx.save()
    ctx.translate(x, cy)
    ctx.globalCompositeOperation = 'lighter'

    // Brilho radial quente de fundo
    const glow = ctx.createRadialGradient(0, 4, baseR * 0.25, 0, -2, baseR * 1.65)
    glow.addColorStop(0, `rgba(254, 240, 138, ${0.42 + pulse * 0.14})`)
    glow.addColorStop(0.5, `rgba(249, 115, 22, ${0.32 + pulse * 0.12})`)
    glow.addColorStop(1, 'rgba(220, 38, 38, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, baseR * 1.65, 0, Math.PI * 2)
    ctx.fill()

    // Camada externa de línguas de fogo laranja/vermelho
    const drawFlameLayer = (
      lobes: number,
      radius: number,
      amp: number,
      speed: number,
      phase: number,
      fill: string,
      alpha: number
    ) => {
      ctx.globalAlpha = alpha
      ctx.fillStyle = fill
      ctx.beginPath()
      const total = lobes * 3
      for (let i = 0; i <= total; i++) {
        const a = (i / total) * Math.PI * 2
        const upwardBias = Math.max(0, -Math.sin(a))
        const wave =
          Math.sin(a * lobes + time * speed + phase) * 0.55 +
          Math.cos(a * (lobes - 2) - time * speed * 1.25) * 0.45
        const rr = radius + wave * amp * (0.65 + upwardBias * 0.85) + upwardBias * 8
        const px = Math.cos(a) * rr
        const py = Math.sin(a) * rr - upwardBias * 4
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
    }

    drawFlameLayer(9, baseR + 4, 7.5, 11.5, 0, '#ea580c', 0.46)
    drawFlameLayer(7, baseR, 5.8, -14.2, 1.3, '#f97316', 0.52)
    drawFlameLayer(6, baseR - 4, 3.8, 17.5, 2.7, '#fde047', 0.36)

    // Anel quente nítido abraçando o personagem
    ctx.globalAlpha = 0.72 + pulse * 0.22
    ctx.strokeStyle = '#fef08a'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(0, 0, baseR + pulse * 2.2, 0, Math.PI * 2)
    ctx.stroke()

    // Pequenas brasas orbitando e subindo
    for (let i = 0; i < 6; i++) {
      const cycle = (time * (1.25 + (i % 3) * 0.28) + i * 0.19) % 1
      const angle = time * 2.6 * (i % 2 === 0 ? 1 : -1) + (i * Math.PI) / 3
      const ex = Math.cos(angle) * (baseR + 5 + Math.sin(time * 7 + i) * 3)
      const ey = baseR * 0.45 - cycle * (baseR * 2.1)
      const er = (1 - cycle) * 3.8 + 1
      ctx.globalAlpha = (1 - cycle) * 0.9
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#fbbf24'
      ctx.beginPath()
      ctx.arc(ex, ey, er, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  drawIceCrystalPrison(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    remainRatio: number,
    time: number
  ): void {
    const ratio = clamp01(remainRatio)
    const cracking = ratio < 0.35
    const crackIntensity = cracking ? 1 - ratio / 0.35 : 0
    const shakeX = cracking ? Math.sin(time * 58) * (1.2 + crackIntensity * 2.4) : 0
    const cx = x + shakeX
    const cy = y - 3
    const rw = radius * 1.18
    const rh = radius * 1.28

    // Vértices do prisma facetado 3D
    const top = { x: 0, y: -rh - 6 }
    const topLeft = { x: -rw * 0.72, y: -rh * 0.62 }
    const midLeft = { x: -rw, y: rh * 0.18 }
    const botLeft = { x: -rw * 0.66, y: rh * 0.88 }
    const botRight = { x: rw * 0.66, y: rh * 0.88 }
    const midRight = { x: rw, y: rh * 0.18 }
    const topRight = { x: rw * 0.72, y: -rh * 0.62 }
    const frontTop = { x: -rw * 0.12, y: -rh * 0.44 }
    const frontBot = { x: rw * 0.1, y: rh * 0.56 }

    ctx.save()
    ctx.translate(cx, cy)

    // Halô gelado externo
    const halo = ctx.createRadialGradient(0, 0, radius * 0.5, 0, 0, rw * 1.45)
    halo.addColorStop(0, 'rgba(186, 230, 253, 0.08)')
    halo.addColorStop(0.65, 'rgba(56, 189, 248, 0.24)')
    halo.addColorStop(1, 'rgba(14, 165, 233, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(0, 0, rw * 1.45, 0, Math.PI * 2)
    ctx.fill()

    // Corpo translúcido principal do cristal
    const bodyGrad = ctx.createLinearGradient(-rw, -rh, rw, rh)
    bodyGrad.addColorStop(0, 'rgba(224, 242, 254, 0.52)')
    bodyGrad.addColorStop(0.45, 'rgba(125, 211, 252, 0.34)')
    bodyGrad.addColorStop(1, 'rgba(2, 132, 199, 0.56)')

    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(topRight.x, topRight.y)
    ctx.lineTo(midRight.x, midRight.y)
    ctx.lineTo(botRight.x, botRight.y)
    ctx.lineTo(botLeft.x, botLeft.y)
    ctx.lineTo(midLeft.x, midLeft.y)
    ctx.lineTo(topLeft.x, topLeft.y)
    ctx.closePath()
    ctx.fillStyle = bodyGrad
    ctx.fill()

    // Facetas 3D sombreadas/iluminadas
    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(topLeft.x, topLeft.y)
    ctx.lineTo(midLeft.x, midLeft.y)
    ctx.lineTo(frontTop.x, frontTop.y)
    ctx.closePath()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)'
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(topRight.x, topRight.y)
    ctx.lineTo(midRight.x, midRight.y)
    ctx.lineTo(botRight.x, botRight.y)
    ctx.lineTo(frontBot.x, frontBot.y)
    ctx.lineTo(frontTop.x, frontTop.y)
    ctx.closePath()
    ctx.fillStyle = 'rgba(3, 105, 161, 0.28)'
    ctx.fill()

    // Reflexos especulares diagonais
    ctx.save()
    ctx.clip()
    const shimmerOffset = Math.sin(time * 2.2) * 10
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)'
    ctx.beginPath()
    ctx.moveTo(-rw * 0.78 + shimmerOffset, -rh * 1.1)
    ctx.lineTo(-rw * 0.36 + shimmerOffset, -rh * 1.1)
    ctx.lineTo(-rw * 0.92 + shimmerOffset, rh * 1.1)
    ctx.lineTo(-rw * 1.24 + shimmerOffset, rh * 1.1)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
    ctx.beginPath()
    ctx.moveTo(rw * 0.1 + shimmerOffset * 0.6, -rh * 1.1)
    ctx.lineTo(rw * 0.26 + shimmerOffset * 0.6, -rh * 1.1)
    ctx.lineTo(-rw * 0.38 + shimmerOffset * 0.6, rh * 1.1)
    ctx.lineTo(-rw * 0.54 + shimmerOffset * 0.6, rh * 1.1)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Arestas facetadas internas + contorno brilhante
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(frontTop.x, frontTop.y)
    ctx.lineTo(topLeft.x, topLeft.y)
    ctx.moveTo(frontTop.x, frontTop.y)
    ctx.lineTo(topRight.x, topRight.y)
    ctx.moveTo(frontTop.x, frontTop.y)
    ctx.lineTo(frontBot.x, frontBot.y)
    ctx.lineTo(midLeft.x, midLeft.y)
    ctx.moveTo(frontBot.x, frontBot.y)
    ctx.lineTo(midRight.x, midRight.y)
    ctx.moveTo(frontBot.x, frontBot.y)
    ctx.lineTo(botLeft.x, botLeft.y)
    ctx.moveTo(frontBot.x, frontBot.y)
    ctx.lineTo(botRight.x, botRight.y)
    ctx.stroke()

    ctx.strokeStyle = '#7dd3fc'
    ctx.lineWidth = 2.6
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(top.x, top.y)
    ctx.lineTo(topRight.x, topRight.y)
    ctx.lineTo(midRight.x, midRight.y)
    ctx.lineTo(botRight.x, botRight.y)
    ctx.lineTo(botLeft.x, botLeft.y)
    ctx.lineTo(midLeft.x, midLeft.y)
    ctx.lineTo(topLeft.x, topLeft.y)
    ctx.closePath()
    ctx.stroke()

    // Rachaduras progressivas quando prestes a descongelar
    if (cracking) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.55 + crackIntensity * 0.45})`
      ctx.lineWidth = 1.8 + crackIntensity * 1.1
      ctx.beginPath()
      ctx.moveTo(-rw * 0.14, -rh * 0.25)
      ctx.lineTo(rw * 0.04, -rh * 0.02)
      ctx.lineTo(-rw * 0.26, rh * 0.26)
      ctx.moveTo(rw * 0.04, -rh * 0.02)
      ctx.lineTo(rw * 0.34, rh * 0.14)
      ctx.lineTo(rw * 0.52, rh * 0.42)
      if (crackIntensity > 0.35) {
        ctx.moveTo(-rw * 0.04, -rh * 0.55)
        ctx.lineTo(-rw * 0.14, -rh * 0.25)
        ctx.lineTo(-rw * 0.48, -rh * 0.16)
        ctx.moveTo(rw * 0.04, -rh * 0.02)
        ctx.lineTo(rw * 0.38, -rh * 0.36)
      }
      if (crackIntensity > 0.65) {
        ctx.moveTo(rw * 0.34, rh * 0.14)
        ctx.lineTo(rw * 0.18, rh * 0.66)
        ctx.moveTo(-rw * 0.26, rh * 0.26)
        ctx.lineTo(-rw * 0.58, rh * 0.48)
      }
      ctx.stroke()
    }

    // Flocos de neve orbitando o prisma
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.92)'
    ctx.lineWidth = 1.4
    for (let i = 0; i < 4; i++) {
      const angle = time * 1.8 + (i * Math.PI) / 2
      const sx = Math.cos(angle) * (rw + 9)
      const sy = Math.sin(angle) * (rh * 0.46) - 6 + Math.sin(time * 3.1 + i) * 4
      drawMiniSnowflake(ctx, sx, sy, 4.4 + (i % 2) * 1.4, time * 1.5 + i)
    }

    // Barra compacta de degelo sob o prisma
    const barW = radius * 1.9
    const barH = 6
    const barY = rh * 0.88 + 9
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'
    ctx.beginPath()
    ctx.roundRect(-barW / 2 - 1, barY - 1, barW + 2, barH + 2, 4)
    ctx.fill()

    const barGrad = ctx.createLinearGradient(-barW / 2, barY, barW / 2, barY)
    barGrad.addColorStop(0, cracking ? '#e0f2fe' : '#38bdf8')
    barGrad.addColorStop(1, '#bae6fd')
    ctx.fillStyle = barGrad
    ctx.beginPath()
    ctx.roundRect(-barW / 2, barY, Math.max(0, barW * ratio), barH, 3)
    ctx.fill()

    ctx.restore()
  }

  drawBigGoalAura(
    ctx: CanvasRenderingContext2D,
    side: 'A' | 'B',
    goalHeight: number,
    remainRatio: number,
    time: number
  ): void {
    const ratio = clamp01(remainRatio)
    const isLeft = side === 'A'
    const goalLeft = isLeft ? 0 : HB_W - HB_GOAL_W
    const postX = isLeft ? HB_GOAL_W : HB_W - HB_GOAL_W
    const backX = isLeft ? 4 : HB_W - 4
    const crossbarY = HB_GROUND_Y - goalHeight
    const pulse = 0.5 + 0.5 * Math.sin(time * 7.5)
    const urgent = ratio < 0.25
    const urgentPulse = urgent ? 0.5 + 0.5 * Math.sin(time * 18) : 1

    ctx.save()

    // Véu holográfico dourado dentro da boca do gol ampliado
    const wash = ctx.createLinearGradient(0, crossbarY, 0, HB_GROUND_Y)
    wash.addColorStop(0, `rgba(250, 204, 21, ${0.26 + pulse * 0.1})`)
    wash.addColorStop(0.55, `rgba(245, 158, 11, ${0.12 + pulse * 0.06})`)
    wash.addColorStop(1, 'rgba(250, 204, 21, 0.04)')
    ctx.fillStyle = wash
    ctx.fillRect(goalLeft, crossbarY, HB_GOAL_W, goalHeight)

    // Chevrons luminosos ▲ subindo continuamente
    ctx.save()
    ctx.beginPath()
    ctx.rect(goalLeft + 3, crossbarY + 4, HB_GOAL_W - 6, goalHeight - 6)
    ctx.clip()

    const chevronCount = 5
    const centerX = goalLeft + HB_GOAL_W * 0.5
    const halfSpan = Math.min(20, HB_GOAL_W * 0.28)
    for (let i = 0; i < chevronCount; i++) {
      const cycle = (time * 0.72 + i / chevronCount) % 1
      const cy = HB_GROUND_Y - cycle * (goalHeight + 24) + 10
      const cAlpha = Math.sin(cycle * Math.PI) * (0.48 + pulse * 0.28)
      ctx.strokeStyle = `rgba(254, 240, 138, ${cAlpha})`
      ctx.lineWidth = 3.2
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(centerX - halfSpan, cy + 9)
      ctx.lineTo(centerX, cy - 5)
      ctx.lineTo(centerX + halfSpan, cy + 9)
      ctx.stroke()
    }
    ctx.restore()

    // Pilares de energia dourados flanqueando o gol
    const drawPillar = (px: number, width: number) => {
      const pg = ctx.createLinearGradient(px - width, 0, px + width, 0)
      pg.addColorStop(0, 'rgba(250, 204, 21, 0)')
      pg.addColorStop(0.5, `rgba(254, 240, 138, ${0.58 + pulse * 0.26})`)
      pg.addColorStop(1, 'rgba(250, 204, 21, 0)')
      ctx.fillStyle = pg
      ctx.fillRect(px - width, crossbarY - 6, width * 2, goalHeight + 8)

      ctx.strokeStyle = '#fde047'
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.moveTo(px, crossbarY)
      ctx.lineTo(px, HB_GROUND_Y)
      ctx.stroke()
    }

    drawPillar(backX, 9)
    drawPillar(postX, 13)

    // Travessão dourado pulsante
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.3})`
    ctx.lineWidth = 14 + pulse * 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(goalLeft, crossbarY)
    ctx.lineTo(goalLeft + HB_GOAL_W, crossbarY)
    ctx.stroke()

    ctx.strokeStyle = '#fef9c3'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(goalLeft, crossbarY)
    ctx.lineTo(goalLeft + HB_GOAL_W, crossbarY)
    ctx.stroke()

    // Estrela/flare no canto frontal da trave
    const flareR = 13 + pulse * 5
    const flare = ctx.createRadialGradient(postX, crossbarY, 1, postX, crossbarY, flareR)
    flare.addColorStop(0, '#ffffff')
    flare.addColorStop(0.45, 'rgba(250, 204, 21, 0.85)')
    flare.addColorStop(1, 'rgba(250, 204, 21, 0)')
    ctx.fillStyle = flare
    ctx.beginPath()
    ctx.arc(postX, crossbarY, flareR, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    // Barra nítida de tempo restante flutuando acima do travessão
    const barW = HB_GOAL_W - 8
    const barH = 8
    const barX = goalLeft + 4
    const barY = Math.max(8, crossbarY - 22)

    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'
    ctx.strokeStyle = urgent ? `rgba(251, 146, 60, ${0.55 + urgentPulse * 0.45})` : 'rgba(250, 204, 21, 0.85)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.roundRect(barX - 1, barY - 1, barW + 2, barH + 2, 5)
    ctx.fill()
    ctx.stroke()

    if (ratio > 0) {
      const fillGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY)
      fillGrad.addColorStop(0, urgent ? '#f97316' : '#f59e0b')
      fillGrad.addColorStop(1, '#fef08a')
      ctx.fillStyle = fillGrad
      ctx.beginPath()
      ctx.roundRect(barX, barY, Math.max(2, barW * ratio), barH, 4)
      ctx.fill()
    }

    ctx.restore()
  }
}
