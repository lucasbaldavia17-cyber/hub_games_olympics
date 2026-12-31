/**
 * Física pura e IA tática para Futebol de Botão (estilo Soccer Stars).
 * 8 substeps por frame para colisões elásticas limpas e zero túnel.
 */

export const PITCH_W = 1000
export const PITCH_H = 620
export const GOAL_HALF_H = 102
export const GOAL_DEPTH = 64
export const CAP_RADIUS = 27
export const BALL_RADIUS_2D = 16
export const POST_RADIUS_2D = 9
export const MAX_SHOT_SPEED = 1120
export const MAX_PULL_DIST = 140
export const CAP_MASS = 2.8
export const GIANT_CAP_RADIUS = 42
export const GIANT_CAP_MASS = 6.5
export const TURBO_SPEED_MULT = 1.42
export const MAGNET_DURATION = 0.75
export const MAGNET_ACCEL = 420
export const ORB_RADIUS = 20
export const MAX_POWER_CHARGES = 2

export type ButtonSoccerPower = 'turbo' | 'giant' | 'magnet' | 'freeze'

export type ButtonSoccerPowerCounts = Record<ButtonSoccerPower, number>

export interface ButtonSoccerOrb {
  id: string
  power: ButtonSoccerPower
  x: number
  y: number
  radius: number
}

export interface ButtonSoccerPowerMeta {
  id: ButtonSoccerPower
  label: string
  icon: string
  color: string
  desc: string
}

export const BUTTON_SOCCER_POWERS: ButtonSoccerPowerMeta[] = [
  { id: 'turbo', label: 'Turbo', icon: '💥', color: '#fb923c', desc: 'Chute 1.42× explosivo!' },
  { id: 'giant', label: 'Gigante', icon: '🛡️', color: '#4ade80', desc: 'Botão gigante neste turno' },
  { id: 'magnet', label: 'Imã', icon: '🧲', color: '#22d3ee', desc: 'Curva a bola para o gol' },
  { id: 'freeze', label: 'Gelo', icon: '❄️', color: '#93c5fd', desc: 'Congela 1 rival no próx. turno' },
]

export function createInitialPowerCounts(): ButtonSoccerPowerCounts {
  return { turbo: 1, giant: 1, magnet: 1, freeze: 1 }
}

export interface ActivePowerRuntime {
  power: ButtonSoccerPower | null
  shooterTeam: 'player' | 'ai'
  shooterCapId: string | null
  magnetTimeLeft: number
  turboBoosted: boolean
  frozenTargetCapId: string | null
  orb: ButtonSoccerOrb | null
  collectedOrb: ButtonSoccerOrb | null
}

export function createPowerRuntime(
  power: ButtonSoccerPower | null,
  shooterTeam: 'player' | 'ai',
  shooterCapId: string | null,
  orb: ButtonSoccerOrb | null
): ActivePowerRuntime {
  return {
    power,
    shooterTeam,
    shooterCapId,
    magnetTimeLeft: 0,
    turboBoosted: false,
    frozenTargetCapId: null,
    orb: orb ? { ...orb } : null,
    collectedOrb: null,
  }
}

export function applyShotPower(
  cap: CapPiece,
  vx: number,
  vy: number,
  power: ButtonSoccerPower | null
): { vx: number; vy: number } {
  if (power === 'giant') {
    cap.radius = GIANT_CAP_RADIUS
    cap.mass = GIANT_CAP_MASS
  }
  if (power === 'turbo') {
    return { vx: vx * TURBO_SPEED_MULT, vy: vy * TURBO_SPEED_MULT }
  }
  return { vx, vy }
}

export function restoreCapSizes(caps: CapPiece[]): void {
  for (const c of caps) {
    c.radius = CAP_RADIUS
    c.mass = CAP_MASS
  }
}

export function resolveFrozenCapAfterShot(
  power: ButtonSoccerPower | null,
  shooterTeam: 'player' | 'ai',
  frozenTargetCapId: string | null,
  caps: CapPiece[],
  ball: TableBall
): string | null {
  if (power !== 'freeze') return null
  if (frozenTargetCapId) {
    const exists = caps.some((c) => c.id === frozenTargetCapId && c.team !== shooterTeam)
    if (exists) return frozenTargetCapId
  }
  // Se não atingiu diretamente um rival, congela o rival mais próximo da bola!
  let closest: CapPiece | null = null
  let bestDist = Infinity
  for (const c of caps) {
    if (c.team === shooterTeam) continue
    const d = Math.hypot(c.x - ball.x, c.y - ball.y)
    if (d < bestDist) {
      bestDist = d
      closest = c
    }
  }
  return closest?.id ?? null
}

export function spawnMidfieldOrb(
  caps: CapPiece[],
  ball: TableBall,
  seq: number
): ButtonSoccerOrb {
  const powerList: ButtonSoccerPower[] = ['turbo', 'giant', 'magnet', 'freeze']
  const power = powerList[(seq * 3 + Math.floor(Math.random() * 4)) % powerList.length]
  for (let attempt = 0; attempt < 24; attempt++) {
    const x = PITCH_W * 0.28 + Math.random() * PITCH_W * 0.44
    const y = 78 + Math.random() * (PITCH_H - 156)
    if (Math.hypot(x - ball.x, y - ball.y) < ball.radius + ORB_RADIUS + 46) continue
    const overlaps = caps.some((c) => Math.hypot(x - c.x, y - c.y) < c.radius + ORB_RADIUS + 34)
    if (!overlaps) {
      return { id: `orb-${seq}-${attempt}`, power, x, y, radius: ORB_RADIUS }
    }
  }
  return {
    id: `orb-${seq}-fb`,
    power,
    x: PITCH_W * 0.5,
    y: ball.y > PITCH_H * 0.5 ? PITCH_H * 0.24 : PITCH_H * 0.76,
    radius: ORB_RADIUS,
  }
}

export interface CapPiece {
  id: string
  team: 'player' | 'ai'
  number: number
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  mass: number
}

export interface TableBall {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  mass: number
  rot: number
}

export interface ButtonSoccerEvents {
  onCapHit?: (intensity: number, x: number, y: number) => void
  onBallHit?: (intensity: number, x: number, y: number) => void
  onWallHit?: (intensity: number, x: number, y: number) => void
  onPostHit?: (intensity: number, x: number, y: number) => void
  onGoal?: (scoredBy: 'player' | 'ai') => void
  onOrbCollect?: (orb: ButtonSoccerOrb) => void
}

export function createKickoffBoard(): { caps: CapPiece[]; ball: TableBall } {
  const cy = PITCH_H * 0.5
  const caps: CapPiece[] = [
    // Jogador (lado esquerdo, formação olímpica 1-2-2)
    { id: 'p-1', team: 'player', number: 1, x: 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'p-2', team: 'player', number: 4, x: 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'p-3', team: 'player', number: 5, x: 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'p-4', team: 'player', number: 9, x: 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'p-5', team: 'player', number: 10, x: 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },

    // IA Rival (lado direito, espelhado)
    { id: 'a-1', team: 'ai', number: 1, x: PITCH_W - 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'a-2', team: 'ai', number: 4, x: PITCH_W - 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'a-3', team: 'ai', number: 5, x: PITCH_W - 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'a-4', team: 'ai', number: 9, x: PITCH_W - 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'a-5', team: 'ai', number: 10, x: PITCH_W - 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
  ]

  const ball: TableBall = {
    x: PITCH_W * 0.5,
    y: cy,
    vx: 0,
    vy: 0,
    radius: BALL_RADIUS_2D,
    mass: 1.0,
    rot: 0,
  }

  return { caps, ball }
}

const POSTS = [
  { x: 0, y: PITCH_H * 0.5 - GOAL_HALF_H },
  { x: 0, y: PITCH_H * 0.5 + GOAL_HALF_H },
  { x: PITCH_W, y: PITCH_H * 0.5 - GOAL_HALF_H },
  { x: PITCH_W, y: PITCH_H * 0.5 + GOAL_HALF_H },
]

function resolveCircleCollision(
  a: { x: number; y: number; vx: number; vy: number; radius: number; mass: number },
  b: { x: number; y: number; vx: number; vy: number; radius: number; mass: number },
  restitution: number
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dist = Math.hypot(dx, dy)
  const minDist = a.radius + b.radius
  if (dist >= minDist || dist === 0) {
    if (dist === 0) {
      b.x += 0.5
      return 0
    }
    return 0
  }

  const nx = dx / dist
  const ny = dy / dist
  const overlap = minDist - dist
  const invA = 1 / a.mass
  const invB = 1 / b.mass
  const invSum = invA + invB

  // Separação posicional exata
  a.x -= nx * overlap * (invA / invSum)
  a.y -= ny * overlap * (invA / invSum)
  b.x += nx * overlap * (invB / invSum)
  b.y += ny * overlap * (invB / invSum)

  const rvx = b.vx - a.vx
  const rvy = b.vy - a.vy
  const velAlongNormal = rvx * nx + rvy * ny
  if (velAlongNormal > 0) return 0

  const j = (-(1 + restitution) * velAlongNormal) / invSum
  const ix = j * nx
  const iy = j * ny

  a.vx -= ix * invA
  a.vy -= iy * invA
  b.vx += ix * invB
  b.vy += iy * invB

  return Math.min(1, Math.abs(velAlongNormal) / 700)
}

function resolveStaticPost(
  body: { x: number; y: number; vx: number; vy: number; radius: number },
  post: { x: number; y: number },
  restitution: number
): number {
  const dx = body.x - post.x
  const dy = body.y - post.y
  const dist = Math.hypot(dx, dy)
  const minDist = body.radius + POST_RADIUS_2D
  if (dist >= minDist || dist === 0) return 0

  const nx = dx / dist
  const ny = dy / dist
  const overlap = minDist - dist
  body.x += nx * overlap
  body.y += ny * overlap

  const vn = body.vx * nx + body.vy * ny
  if (vn >= 0) return 0
  body.vx -= (1 + restitution) * vn * nx
  body.vy -= (1 + restitution) * vn * ny
  return Math.min(1, Math.abs(vn) / 650)
}

export function stepButtonSoccer(
  dt: number,
  caps: CapPiece[],
  ball: TableBall,
  events: ButtonSoccerEvents = {},
  goalAlreadyScored = false,
  powerRuntime?: ActivePowerRuntime
): { isSettled: boolean; scoredBy: 'player' | 'ai' | null } {
  const substeps = 8
  const h = dt / substeps
  const capDamp = Math.pow(0.24, h)
  const ballDamp = Math.pow(0.38, h)
  const lowSpdBrake = Math.pow(0.08, h)
  const goalTop = PITCH_H * 0.5 - GOAL_HALF_H
  const goalBot = PITCH_H * 0.5 + GOAL_HALF_H

  let scoredBy: 'player' | 'ai' | null = null
  let hitCapMax = 0
  let hitCapX = 0
  let hitCapY = 0
  let hitBallMax = 0
  let hitBallX = 0
  let hitBallY = 0
  let hitWallMax = 0
  let hitWallX = 0
  let hitWallY = 0
  let hitPostMax = 0
  let hitPostX = 0
  let hitPostY = 0
  let collectedOrbEvent: ButtonSoccerOrb | null = null

  for (let s = 0; s < substeps; s++) {
    // 0. Força magnética determinística curvando a bola rumo ao gol rival
    if (powerRuntime && powerRuntime.power === 'magnet' && powerRuntime.magnetTimeLeft > 0) {
      powerRuntime.magnetTimeLeft = Math.max(0, powerRuntime.magnetTimeLeft - h)
      const targetX = powerRuntime.shooterTeam === 'player' ? PITCH_W + 18 : -18
      const targetY = PITCH_H * 0.5
      const dx = targetX - ball.x
      const dy = targetY - ball.y
      const dist = Math.hypot(dx, dy) || 1
      ball.vx += (dx / dist) * MAGNET_ACCEL * h
      ball.vy += (dy / dist) * MAGNET_ACCEL * h
    }

    // 1. Integra posições
    for (const c of caps) {
      c.x += c.vx * h
      c.y += c.vy * h
      c.vx *= capDamp
      c.vy *= capDamp
      const cSpd = Math.hypot(c.vx, c.vy)
      if (cSpd > 0 && cSpd < 55) {
        c.vx *= lowSpdBrake
        c.vy *= lowSpdBrake
      }
    }
    ball.x += ball.vx * h
    ball.y += ball.vy * h
    ball.vx *= ballDamp
    ball.vy *= ballDamp
    const bSpdNow = Math.hypot(ball.vx, ball.vy)
    if (bSpdNow > 0 && bSpdNow < 55) {
      ball.vx *= lowSpdBrake
      ball.vy *= lowSpdBrake
    }
    ball.rot += bSpdNow * h * 0.055

    // 2. Colisão botão-botão
    for (let i = 0; i < caps.length; i++) {
      for (let j = i + 1; j < caps.length; j++) {
        const hit = resolveCircleCollision(caps[i], caps[j], 0.86)
        if (hit > 0) {
          if (hit > hitCapMax) {
            hitCapMax = hit
            const totalR = caps[i].radius + caps[j].radius || 1
            hitCapX = caps[i].x + ((caps[j].x - caps[i].x) * caps[i].radius) / totalR
            hitCapY = caps[i].y + ((caps[j].y - caps[i].y) * caps[i].radius) / totalR
          }
          if (
            powerRuntime &&
            powerRuntime.power === 'freeze' &&
            !powerRuntime.frozenTargetCapId
          ) {
            const a = caps[i]
            const b = caps[j]
            if (a.id === powerRuntime.shooterCapId && b.team !== powerRuntime.shooterTeam) {
              powerRuntime.frozenTargetCapId = b.id
            } else if (b.id === powerRuntime.shooterCapId && a.team !== powerRuntime.shooterTeam) {
              powerRuntime.frozenTargetCapId = a.id
            }
          }
        }
      }
    }

    // 3. Colisão botão-bola
    for (const c of caps) {
      const isTurboShooter =
        powerRuntime?.power === 'turbo' &&
        !powerRuntime.turboBoosted &&
        c.id === powerRuntime.shooterCapId
      const rest = isTurboShooter ? 1.15 : 0.92
      const hit = resolveCircleCollision(c, ball, rest)
      if (hit > 0) {
        if (hit > hitBallMax) {
          hitBallMax = hit
          const totalR = c.radius + ball.radius || 1
          hitBallX = c.x + ((ball.x - c.x) * c.radius) / totalR
          hitBallY = c.y + ((ball.y - c.y) * c.radius) / totalR
        }
        if (isTurboShooter && powerRuntime) {
          powerRuntime.turboBoosted = true
        }
        if (
          powerRuntime &&
          powerRuntime.power === 'magnet' &&
          powerRuntime.magnetTimeLeft === 0 &&
          c.id === powerRuntime.shooterCapId
        ) {
          powerRuntime.magnetTimeLeft = MAGNET_DURATION
        }
      }
    }

    // 3.5 Coleta de Orbe de Poder
    if (powerRuntime?.orb && !powerRuntime.collectedOrb) {
      const orb = powerRuntime.orb
      let picked = false
      if (Math.hypot(ball.x - orb.x, ball.y - orb.y) <= ball.radius + orb.radius) {
        picked = true
      } else {
        for (const c of caps) {
          if (c.team !== powerRuntime.shooterTeam) continue
          if (Math.hypot(c.x - orb.x, c.y - orb.y) <= c.radius + orb.radius) {
            picked = true
            break
          }
        }
      }
      if (picked) {
        powerRuntime.collectedOrb = { ...orb }
        powerRuntime.orb = null
        collectedOrbEvent = powerRuntime.collectedOrb
      }
    }

    // 4. Paredes para botões (não entram na rede!)
    for (const c of caps) {
      if (c.y - c.radius < 0) {
        c.y = c.radius
        const intens = Math.abs(c.vy) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = c.x
          hitWallY = 0
        }
        c.vy = Math.abs(c.vy) * 0.88
      } else if (c.y + c.radius > PITCH_H) {
        c.y = PITCH_H - c.radius
        const intens = Math.abs(c.vy) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = c.x
          hitWallY = PITCH_H
        }
        c.vy = -Math.abs(c.vy) * 0.88
      }
      if (c.x - c.radius < 0) {
        c.x = c.radius
        const intens = Math.abs(c.vx) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = 0
          hitWallY = c.y
        }
        c.vx = Math.abs(c.vx) * 0.88
      } else if (c.x + c.radius > PITCH_W) {
        c.x = PITCH_W - c.radius
        const intens = Math.abs(c.vx) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = PITCH_W
          hitWallY = c.y
        }
        c.vx = -Math.abs(c.vx) * 0.88
      }
      for (const p of POSTS) {
        const ph = resolveStaticPost(c, p, 0.78)
        if (ph > hitPostMax) {
          hitPostMax = ph
          hitPostX = p.x
          hitPostY = p.y
        }
      }
    }

    // 5. Paredes + traves + rede para a bola
    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius
      const intens = Math.abs(ball.vy) / 700
      if (intens > hitWallMax) {
        hitWallMax = intens
        hitWallX = ball.x
        hitWallY = 0
      }
      ball.vy = Math.abs(ball.vy) * 0.90
    } else if (ball.y + ball.radius > PITCH_H) {
      ball.y = PITCH_H - ball.radius
      const intens = Math.abs(ball.vy) / 700
      if (intens > hitWallMax) {
        hitWallMax = intens
        hitWallX = ball.x
        hitWallY = PITCH_H
      }
      ball.vy = -Math.abs(ball.vy) * 0.90
    }

    const inGoalMouthY = ball.y > goalTop + ball.radius * 0.25 && ball.y < goalBot - ball.radius * 0.25

    if (!inGoalMouthY) {
      if (ball.x - ball.radius < 0 && ball.x > -GOAL_DEPTH * 0.4) {
        ball.x = ball.radius
        const intens = Math.abs(ball.vx) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = 0
          hitWallY = ball.y
        }
        ball.vx = Math.abs(ball.vx) * 0.90
      } else if (ball.x + ball.radius > PITCH_W && ball.x < PITCH_W + GOAL_DEPTH * 0.4) {
        ball.x = PITCH_W - ball.radius
        const intens = Math.abs(ball.vx) / 700
        if (intens > hitWallMax) {
          hitWallMax = intens
          hitWallX = PITCH_W
          hitWallY = ball.y
        }
        ball.vx = -Math.abs(ball.vx) * 0.90
      }
    }

    // Rede traseira / laterais internas do gol
    if (ball.x - ball.radius < -GOAL_DEPTH) {
      ball.x = -GOAL_DEPTH + ball.radius
      ball.vx = Math.abs(ball.vx) * 0.25
      ball.vy *= 0.65
    } else if (ball.x + ball.radius > PITCH_W + GOAL_DEPTH) {
      ball.x = PITCH_W + GOAL_DEPTH - ball.radius
      ball.vx = -Math.abs(ball.vx) * 0.25
      ball.vy *= 0.65
    }
    if (ball.x < 0 || ball.x > PITCH_W) {
      if (ball.y - ball.radius < goalTop) {
        ball.y = goalTop + ball.radius
        ball.vy = Math.abs(ball.vy) * 0.35
      } else if (ball.y + ball.radius > goalBot) {
        ball.y = goalBot - ball.radius
        ball.vy = -Math.abs(ball.vy) * 0.35
      }
    }

    for (const p of POSTS) {
      const ph = resolveStaticPost(ball, p, 0.9)
      if (ph > hitPostMax) {
        hitPostMax = ph
        hitPostX = p.x
        hitPostY = p.y
      }
    }

    // 6. Detecção de gol
    if (!goalAlreadyScored && scoredBy === null) {
      if (ball.x < -ball.radius * 0.4) {
        scoredBy = 'ai'
      } else if (ball.x > PITCH_W + ball.radius * 0.4) {
        scoredBy = 'player'
      }
    }
  }

  if (hitCapMax > 0.08) events.onCapHit?.(hitCapMax, hitCapX, hitCapY)
  if (hitBallMax > 0.08) events.onBallHit?.(hitBallMax, hitBallX, hitBallY)
  if (hitWallMax > 0.12) events.onWallHit?.(hitWallMax, hitWallX, hitWallY)
  if (hitPostMax > 0.12) events.onPostHit?.(hitPostMax, hitPostX, hitPostY)
  if (collectedOrbEvent) events.onOrbCollect?.(collectedOrbEvent)
  if (scoredBy) events.onGoal?.(scoredBy)

  let isSettled = true
  for (const c of caps) {
    const spd = Math.hypot(c.vx, c.vy)
    if (spd < 16) {
      c.vx = 0
      c.vy = 0
    } else {
      isSettled = false
    }
  }
  const bSpd = Math.hypot(ball.vx, ball.vy)
  if (bSpd < 16) {
    ball.vx = 0
    ball.vy = 0
  } else {
    isSettled = false
  }

  return { isSettled, scoredBy }
}

function segmentClearOfCaps(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  caps: CapPiece[],
  ignoreId: string
): boolean {
  const vx = bx - ax
  const vy = by - ay
  const lenSq = vx * vx + vy * vy || 1
  for (const c of caps) {
    if (c.id === ignoreId) continue
    const t = Math.max(0, Math.min(1, ((c.x - ax) * vx + (c.y - ay) * vy) / lenSq))
    const px = ax + t * vx
    const py = ay + t * vy
    if (Math.hypot(c.x - px, c.y - py) < c.radius + 12) return false
  }
  return true
}

export function chooseAiMove(
  caps: CapPiece[],
  ball: TableBall,
  difficulty = 0.65,
  frozenCapId?: string | null
): { capId: string; vx: number; vy: number } {
  const aiCaps = caps.filter((c) => c.team === 'ai' && c.id !== frozenCapId)
  const pool = aiCaps.length > 0 ? aiCaps : caps.filter((c) => c.team === 'ai')
  const goalX = 0
  const goalY = PITCH_H * 0.5 + (Math.random() - 0.5) * 90

  let bestScore = -Infinity
  let best = { capId: pool[0].id, vx: -500, vy: 0 }

  const addCandidate = (cap: CapPiece, dirX: number, dirY: number, speed: number, score: number) => {
    if (score > bestScore) {
      bestScore = score
      const jitter = (1 - difficulty) * 0.18 + 0.03
      const ang = Math.atan2(dirY, dirX) + (Math.random() - 0.5) * jitter
      best = {
        capId: cap.id,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
      }
    }
  }

  for (const cap of pool) {
    // 1. Chute direto alinhado (botão -> bola -> gol do jogador)
    const toGoalDx = goalX - ball.x
    const toGoalDy = goalY - ball.y
    const toGoalLen = Math.hypot(toGoalDx, toGoalDy) || 1
    const gx = toGoalDx / toGoalLen
    const gy = toGoalDy / toGoalLen

    // Ponto de impacto ideal atrás da bola
    const hitX = ball.x - gx * (cap.radius + ball.radius - 2)
    const hitY = ball.y - gy * (cap.radius + ball.radius - 2)
    const toHitDx = hitX - cap.x
    const toHitDy = hitY - cap.y
    const dist = Math.hypot(toHitDx, toHitDy) || 1
    const ux = toHitDx / dist
    const uy = toHitDy / dist
    const alignment = ux * gx + uy * gy

    if (alignment > 0.25) {
      const clear = segmentClearOfCaps(cap.x, cap.y, ball.x, ball.y, caps, cap.id)
      let score = alignment * 120 - dist * 0.09 + (clear ? 55 : -35)
      if (cap.x > ball.x + 10) score += 25
      if (cap.number === 1 && ball.x < PITCH_W * 0.65) score -= 45 // mantém goleiro atrás!
      const speed = Math.min(MAX_SHOT_SPEED, 780 + dist * 0.45)
      addCandidate(cap, ux, uy, speed, score)
    }

    // 2. Corte defensivo se a bola está perto do gol da IA
    if (ball.x > PITCH_W * 0.7) {
      const dx = ball.x - cap.x
      const dy = ball.y - cap.y
      const d = Math.hypot(dx, dy) || 1
      if (dx < 20) {
        addCandidate(cap, dx / d, dy / d, Math.min(MAX_SHOT_SPEED, 820), 65 - d * 0.1)
      }
    }

    // 3. Tabela na parede superior/inferior quando bloqueado
    for (const wallY of [0, PITCH_H]) {
      const mirrorGoalY = wallY === 0 ? -goalY : 2 * PITCH_H - goalY
      const bdx = goalX - ball.x
      const bdy = mirrorGoalY - ball.y
      const bl = Math.hypot(bdx, bdy) || 1
      const bgx = bdx / bl
      const bgy = bdy / bl
      const tx = ball.x - bgx * (cap.radius + ball.radius)
      const ty = ball.y - bgy * (cap.radius + ball.radius)
      const cdx = tx - cap.x
      const cdy = ty - cap.y
      const cd = Math.hypot(cdx, cdy) || 1
      const cAlign = (cdx / cd) * bgx + (cdy / cd) * bgy
      if (cAlign > 0.4 && segmentClearOfCaps(cap.x, cap.y, ball.x, ball.y, caps, cap.id)) {
        addCandidate(cap, cdx / cd, cdy / cd, 960, cAlign * 95 - cd * 0.1)
      }
    }
  }

  return best
}
