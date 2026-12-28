export type StadiumSkyTheme = 'day' | 'sunset' | 'twilight' | 'night'

export type AthletePose = 'idle' | 'run' | 'throw' | 'vault_bend' | 'vault_clear' | 'hurdle' | 'jump' | 'celebrate'

export interface StageParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  maxLife: number
  gravity: number
  shape: 'circle' | 'rect' | 'spark'
  rot: number
  vRot: number
}

const CROWD_COLORS = ['#f8fafc', '#fde047', '#ef4444', '#38bdf8', '#4ade80', '#f97316', '#e2e8f0', '#a855f7']

// Pontos determinísticos da torcida (gerados uma única vez para 60fps liso)
const CROWD_DOTS: Array<{ u: number; v: number; color: string; phase: number; size: number }> = []
for (let i = 0; i < 320; i++) {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453
  const s3 = Math.sin(i * 419.2 + 371.9) * 43758.5453
  CROWD_DOTS.push({
    u: s1 - Math.floor(s1),
    v: s2 - Math.floor(s2),
    color: CROWD_COLORS[Math.floor((s3 - Math.floor(s3)) * CROWD_COLORS.length)],
    phase: (i * 0.71) % (Math.PI * 2),
    size: 1.9 + (i % 3) * 0.75,
  })
}

const SKY_MAP: Record<
  StadiumSkyTheme,
  { top: string; mid: string; horizon: string; flood: boolean; sun?: string; standBg: string; step: string }
> = {
  day: {
    top: '#1d4ed8',
    mid: '#3b82f6',
    horizon: '#bae6fd',
    flood: false,
    sun: '#fef08a',
    standBg: '#1e293b',
    step: '#334155',
  },
  sunset: {
    top: '#2e1065',
    mid: '#c2415c',
    horizon: '#fdba74',
    flood: true,
    sun: '#fed7aa',
    standBg: '#271731',
    step: '#3b2448',
  },
  twilight: {
    top: '#0b1530',
    mid: '#1e3a5f',
    horizon: '#475569',
    flood: true,
    standBg: '#0f172a',
    step: '#1e293b',
  },
  night: {
    top: '#040712',
    mid: '#0b1630',
    horizon: '#1e293b',
    flood: true,
    standBg: '#070b14',
    step: '#111827',
  },
}

export function drawOlympicSky(
  ctx: CanvasRenderingContext2D,
  w: number,
  horizonY: number,
  theme: StadiumSkyTheme,
  time: number
): void {
  const pal = SKY_MAP[theme]
  const g = ctx.createLinearGradient(0, 0, 0, horizonY)
  g.addColorStop(0, pal.top)
  g.addColorStop(0.6, pal.mid)
  g.addColorStop(1, pal.horizon)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, horizonY + 4)

  if (theme === 'night' || theme === 'twilight') {
    const a = theme === 'night' ? 0.8 : 0.4
    ctx.fillStyle = '#f8fafc'
    for (let i = 0; i < 42; i++) {
      const sx = (((Math.sin(i * 93.7) * 43758.5) % 1) + 1) % 1
      const sy = (((Math.cos(i * 41.3) * 19341.2) % 1) + 1) % 1
      ctx.globalAlpha = a * (0.45 + 0.55 * Math.sin(time * 2.2 + i))
      ctx.beginPath()
      ctx.arc(sx * w, sy * horizonY * 0.65, i % 5 === 0 ? 1.7 : 1.0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  if (pal.sun) {
    const sx = theme === 'day' ? w * 0.78 : w * 0.24
    const sy = theme === 'day' ? horizonY * 0.3 : horizonY * 0.74
    const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 210)
    glow.addColorStop(0, pal.sun)
    glow.addColorStop(0.22, theme === 'day' ? 'rgba(254,240,138,0.42)' : 'rgba(251,146,60,0.45)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(sx - 220, sy - 220, 440, 440)
  }

  // Nuvens suaves
  ctx.fillStyle =
    theme === 'night' ? 'rgba(30,41,59,0.28)' : theme === 'sunset' ? 'rgba(255,215,170,0.2)' : 'rgba(255,255,255,0.28)'
  for (let i = 0; i < 4; i++) {
    const bx = (((i * 0.27 + time * 0.005) % 1.28) - 0.14) * w
    const cy = horizonY * (0.2 + (i % 2) * 0.2)
    const cw = 135 + (i % 3) * 50
    ctx.beginPath()
    ctx.ellipse(bx, cy, cw * 0.55, 19, 0, 0, Math.PI * 2)
    ctx.ellipse(bx - cw * 0.25, cy + 4, cw * 0.32, 14, 0, 0, Math.PI * 2)
    ctx.ellipse(bx + cw * 0.28, cy + 3, cw * 0.34, 15, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function drawOlympicStands(
  ctx: CanvasRenderingContext2D,
  w: number,
  horizonY: number,
  theme: StadiumSkyTheme,
  time: number,
  excitement: number,
  ledLabels: string[],
  scrollX = 0
): void {
  const pal = SKY_MAP[theme]
  const standH = Math.min(126, Math.max(76, horizonY * 0.38))
  const standTop = horizonY - standH
  const boardH = 22

  // Torres de refletores com cones de luz
  if (pal.flood) {
    const towers = [0.1, 0.32, 0.68, 0.9]
    for (const u of towers) {
      const tx = u * w
      const ty = standTop - 32
      ctx.strokeStyle = 'rgba(148,163,184,0.35)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(tx, standTop + 12)
      ctx.lineTo(tx, ty)
      ctx.stroke()

      const beam = ctx.createRadialGradient(tx, ty, 6, tx, ty, 240)
      beam.addColorStop(0, 'rgba(255,252,230,0.44)')
      beam.addColorStop(0.28, 'rgba(226,232,240,0.1)')
      beam.addColorStop(1, 'rgba(226,232,240,0)')
      ctx.fillStyle = beam
      ctx.beginPath()
      ctx.arc(tx, ty, 240, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#fef9c3'
      ctx.fillRect(tx - 16, ty - 6, 32, 10)
    }
  }

  // Corpo das arquibancadas
  ctx.fillStyle = pal.standBg
  ctx.beginPath()
  ctx.moveTo(0, horizonY)
  ctx.lineTo(0, standTop + 20)
  ctx.quadraticCurveTo(w * 0.5, standTop - 16, w, standTop + 20)
  ctx.lineTo(w, horizonY)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = pal.step
  for (let r = 0; r < 4; r++) {
    const ry = standTop + 20 + r * ((standH - boardH - 22) / 4)
    ctx.fillRect(0, ry, w, 2.5)
  }

  // Torcida animada
  const jumpAmp = 1.4 + excitement * 7.0
  const jumpSpd = 2.8 + excitement * 9.5
  for (const d of CROWD_DOTS) {
    const x = (((d.u * w - scrollX * 0.14) % w) + w) % w
    const arch = Math.sin((x / w) * Math.PI) * 20
    const yBase = standTop + 28 - arch * 0.6 + d.v * (standH - boardH - 32)
    const bounce = Math.abs(Math.sin(time * jumpSpd + d.phase)) * jumpAmp
    ctx.globalAlpha = 0.78
    ctx.fillStyle = d.color
    ctx.beginPath()
    ctx.arc(x, yBase - bounce, d.size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Cobertura superior
  ctx.strokeStyle = 'rgba(226,232,240,0.22)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, standTop + 18)
  ctx.quadraticCurveTo(w * 0.5, standTop - 18, w, standTop + 18)
  ctx.stroke()

  // Placas LED olímpicas
  const ledY = horizonY - boardH
  const ledGrad = ctx.createLinearGradient(0, ledY, w, ledY)
  ledGrad.addColorStop(0, '#0f172a')
  ledGrad.addColorStop(0.25, '#1e3a8a')
  ledGrad.addColorStop(0.5, '#0369a1')
  ledGrad.addColorStop(0.75, '#047857')
  ledGrad.addColorStop(1, '#0f172a')
  ctx.fillStyle = ledGrad
  ctx.fillRect(0, ledY, w, boardH)
  ctx.fillStyle = excitement > 0.25 ? '#fde047' : '#38bdf8'
  ctx.fillRect(0, ledY, w, 2.5)

  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  ctx.font = '700 11px "Chakra Petch", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const count = ledLabels.length
  if (count > 0) {
    const span = w / count
    for (let i = 0; i < count; i++) {
      ctx.fillText(ledLabels[i], span * (i + 0.5), ledY + boardH * 0.56)
    }
  }
}

export function drawWindStreaks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  windMs: number,
  time: number
): void {
  const absW = Math.abs(windMs)
  if (absW < 0.4) return
  const dir = Math.sign(windMs)
  const count = Math.min(12, Math.floor(3 + absW * 1.6))
  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 1.6
  for (let i = 0; i < count; i++) {
    const spd = 160 + absW * 55 + (i % 3) * 45
    const x = (((time * spd * dir + i * 211) % (w + 180)) + (w + 180)) % (w + 180) - 90
    const y = h * 0.14 + ((i * 73) % (h * 0.52))
    const len = 28 + absW * 10
    ctx.globalAlpha = 0.14 + Math.min(0.28, absW * 0.04)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + dir * len, y)
    ctx.stroke()
  }
  ctx.restore()
}

export interface DrawAthleteOpts {
  x: number
  y: number // base dos pés (ou quadril se em voo)
  groundY?: number // para sombra no chão
  scale: number
  primary: string
  secondary: string
  accent?: string
  skin?: string
  number?: string
  pose: AthletePose
  time: number
  lean?: number
  highlight?: boolean
}

export function drawArticulatedAthlete(ctx: CanvasRenderingContext2D, o: DrawAthleteOpts): void {
  const s = o.scale
  const skin = o.skin ?? '#d8a47c'
  const groundY = o.groundY ?? o.y
  const heightAbove = Math.max(0, groundY - o.y)

  // Sombra elíptica suave no chão
  const shScale = Math.max(0.4, 1 - heightAbove / (220 * s))
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.14, 0.36 * shScale)})`
  ctx.beginPath()
  ctx.ellipse(o.x, groundY, 16 * s * shScale, 5.2 * s * shScale, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.translate(o.x, o.y)

  const stride =
    o.pose === 'run'
      ? Math.sin(o.time * 16)
      : o.pose === 'hurdle'
      ? 1.15
      : o.pose === 'jump'
      ? 0.85
      : o.pose === 'celebrate'
      ? 0
      : 0.15

  const lean =
    o.lean ??
    (o.pose === 'run'
      ? 0.18
      : o.pose === 'throw'
      ? -0.18
      : o.pose === 'hurdle'
      ? 0.42
      : o.pose === 'vault_bend'
      ? -0.55
      : o.pose === 'vault_clear'
      ? 1.15
      : 0)

  const bob = o.pose === 'run' ? Math.abs(Math.cos(o.time * 16)) * 5 * s : o.pose === 'celebrate' ? Math.abs(Math.sin(o.time * 9)) * 7 * s : 0
  ctx.translate(0, -bob)

  // Perna traseira
  ctx.lineCap = 'round'
  ctx.strokeStyle = skin
  ctx.lineWidth = 6 * s
  const hipY = -28 * s
  const backFootX = o.pose === 'hurdle' ? -20 * s : -stride * 18 * s
  const backFootY = o.pose === 'hurdle' ? -10 * s : o.pose === 'jump' ? -8 * s : -Math.max(0, -stride) * 7 * s
  ctx.beginPath()
  ctx.moveTo(0, hipY)
  ctx.lineTo(backFootX * 0.5, hipY + 13 * s)
  ctx.lineTo(backFootX, backFootY)
  ctx.stroke()

  // Tênis traseiro
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.ellipse(backFootX + 3 * s, backFootY, 5.5 * s, 2.8 * s, 0, 0, Math.PI * 2)
  ctx.fill()

  // Perna dianteira
  const frontFootX = o.pose === 'hurdle' ? 23 * s : stride * 18 * s
  const frontFootY = o.pose === 'hurdle' ? -18 * s : o.pose === 'jump' ? -10 * s : -Math.max(0, stride) * 7 * s
  ctx.strokeStyle = skin
  ctx.lineWidth = 6 * s
  ctx.beginPath()
  ctx.moveTo(0, hipY)
  ctx.lineTo(frontFootX * 0.55 + 2 * s, hipY + (o.pose === 'hurdle' ? 4 * s : 12 * s))
  ctx.lineTo(frontFootX, frontFootY)
  ctx.stroke()

  ctx.fillStyle = o.accent ?? '#f8fafc'
  ctx.beginPath()
  ctx.ellipse(frontFootX + 3 * s, frontFootY, 5.5 * s, 2.8 * s, 0, 0, Math.PI * 2)
  ctx.fill()

  // Tronco rotacionado
  ctx.save()
  ctx.translate(0, hipY)
  ctx.rotate(lean)

  // Calção
  ctx.fillStyle = o.secondary
  ctx.beginPath()
  ctx.roundRect(-8 * s, -4 * s, 16 * s, 11 * s, 3 * s)
  ctx.fill()

  // Camisa / regata do país
  ctx.fillStyle = o.primary
  ctx.beginPath()
  ctx.roundRect(-9 * s, -28 * s, 18 * s, 26 * s, 5 * s)
  ctx.fill()

  // Faixa lateral estilizada
  ctx.fillStyle = o.secondary
  ctx.fillRect(-2 * s, -26 * s, 4 * s, 22 * s)

  if (o.number) {
    ctx.fillStyle = '#0f172a'
    ctx.font = `900 ${Math.max(7, Math.round(9 * s))}px "Chakra Petch", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(o.number, 0, -14 * s)
  }

  // Braços
  ctx.strokeStyle = skin
  ctx.lineWidth = 5 * s
  const armSwing = o.pose === 'run' ? stride * 14 * s : o.pose === 'celebrate' ? -18 * s : 0
  ctx.beginPath()
  // Braço atrás
  ctx.moveTo(-4 * s, -24 * s)
  ctx.lineTo(o.pose === 'celebrate' ? -15 * s : -10 * s - armSwing * 0.6, o.pose === 'celebrate' ? -40 * s : -10 * s)
  // Braço frente
  ctx.moveTo(4 * s, -24 * s)
  ctx.lineTo(
    o.pose === 'throw' ? -14 * s : o.pose === 'celebrate' ? 15 * s : 12 * s + armSwing * 0.7,
    o.pose === 'throw' ? -30 * s : o.pose === 'celebrate' ? -40 * s : -12 * s
  )
  ctx.stroke()

  // Cabeça & cabelo
  ctx.fillStyle = skin
  ctx.beginPath()
  ctx.arc(0, -35 * s, 8.2 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#1c1917'
  ctx.beginPath()
  ctx.arc(0, -37.5 * s, 7.8 * s, Math.PI, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  // Indicador dourado sutil acima do jogador
  if (o.highlight) {
    ctx.fillStyle = '#fde047'
    ctx.beginPath()
    ctx.moveTo(0, -76 * s - bob)
    ctx.lineTo(-5 * s, -84 * s - bob)
    ctx.lineTo(5 * s, -84 * s - bob)
    ctx.closePath()
    ctx.fill()
  }

  ctx.restore()
}

export function spawnBurst(
  list: StageParticle[],
  x: number,
  y: number,
  count: number,
  color: string,
  opts?: { speed?: number; upBias?: number; size?: number; gravity?: number; shape?: 'circle' | 'spark' | 'rect' }
): void {
  const spd = opts?.speed ?? 140
  const up = opts?.upBias ?? 90
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2
    const m = spd * (0.35 + Math.random() * 0.8)
    list.push({
      x,
      y,
      vx: Math.cos(a) * m,
      vy: Math.sin(a) * m - up,
      size: (opts?.size ?? 4.5) * (0.7 + Math.random() * 0.6),
      color,
      life: 0.45 + Math.random() * 0.4,
      maxLife: 0.85,
      gravity: opts?.gravity ?? 420,
      shape: opts?.shape ?? 'circle',
      rot: Math.random() * Math.PI,
      vRot: (Math.random() - 0.5) * 10,
    })
  }
}

export function spawnConfetti2D(list: StageParticle[], w: number, y: number, count = 42): void {
  const colors = ['#fde047', '#38bdf8', '#f43f5e', '#4ade80', '#ffffff', '#a855f7']
  for (let i = 0; i < count; i++) {
    list.push({
      x: w * (0.15 + Math.random() * 0.7),
      y: y + (Math.random() - 0.5) * 60,
      vx: (Math.random() - 0.5) * 180,
      vy: -120 - Math.random() * 190,
      size: 6 + Math.random() * 5,
      color: colors[i % colors.length],
      life: 1.8 + Math.random() * 1.1,
      maxLife: 2.9,
      gravity: 170,
      shape: 'rect',
      rot: Math.random() * Math.PI,
      vRot: (Math.random() - 0.5) * 12,
    })
  }
}

export function updateParticles(list: StageParticle[], dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]
    p.life -= dt
    if (p.life <= 0) {
      list.splice(i, 1)
      continue
    }
    p.vy += p.gravity * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.rot += p.vRot * dt
  }
}

export function drawParticles2D(ctx: CanvasRenderingContext2D, list: StageParticle[]): void {
  ctx.save()
  for (const p of list) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
    ctx.fillStyle = p.color
    if (p.shape === 'rect') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rot)
      ctx.fillRect(-p.size * 0.6, -p.size * 0.3, p.size * 1.2, p.size * 0.6)
      ctx.restore()
    } else {
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}
