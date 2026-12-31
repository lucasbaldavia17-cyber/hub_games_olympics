import type {
  ButtonSoccerOrb,
  ButtonSoccerPower,
  ButtonSoccerPowerCounts,
  OnlineCapPiece,
  OnlineTableBall,
  TeamId,
} from '../types.js'

export const PITCH_W = 1000
export const PITCH_H = 620
export const GOAL_HALF_H = 102
export const GOAL_DEPTH = 64
export const CAP_RADIUS = 27
export const CAP_MASS = 2.8
export const BALL_RADIUS_2D = 16
export const POST_RADIUS_2D = 9
export const MAX_SHOT_SPEED = 1120
export const GIANT_CAP_RADIUS = 42
export const GIANT_CAP_MASS = 6.5
export const TURBO_SPEED_MULT = 1.42
export const MAGNET_DURATION = 0.75
export const MAGNET_ACCEL = 420
export const ORB_RADIUS = 20
export const MAX_POWER_CHARGES = 2

export const ALL_POWERS: ButtonSoccerPower[] = ['turbo', 'giant', 'magnet', 'freeze']

export function createInitialPowerCounts(): ButtonSoccerPowerCounts {
  return { turbo: 1, giant: 1, magnet: 1, freeze: 1 }
}

export function spawnMidfieldOrb(
  caps: OnlineCapPiece[],
  ball: OnlineTableBall,
  seq: number
): ButtonSoccerOrb {
  const power = ALL_POWERS[(seq * 3 + Math.floor(Math.random() * 4)) % ALL_POWERS.length]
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

export function createKickoffBoard(): { caps: OnlineCapPiece[]; ball: OnlineTableBall } {
  const cy = PITCH_H * 0.5
  const caps: OnlineCapPiece[] = [
    { id: 'A-1', team: 'A', number: 1, x: 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'A-2', team: 'A', number: 4, x: 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'A-3', team: 'A', number: 5, x: 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'A-4', team: 'A', number: 9, x: 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'A-5', team: 'A', number: 10, x: 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },

    { id: 'B-1', team: 'B', number: 1, x: PITCH_W - 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'B-2', team: 'B', number: 4, x: PITCH_W - 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'B-3', team: 'B', number: 5, x: PITCH_W - 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'B-4', team: 'B', number: 9, x: PITCH_W - 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
    { id: 'B-5', team: 'B', number: 10, x: PITCH_W - 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS },
  ]

  const ball: OnlineTableBall = {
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
): boolean {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dist = Math.hypot(dx, dy)
  const minDist = a.radius + b.radius
  if (dist >= minDist || dist === 0) {
    if (dist === 0) b.x += 0.5
    return false
  }

  const nx = dx / dist
  const ny = dy / dist
  const overlap = minDist - dist
  const invA = 1 / a.mass
  const invB = 1 / b.mass
  const invSum = invA + invB

  a.x -= nx * overlap * (invA / invSum)
  a.y -= ny * overlap * (invA / invSum)
  b.x += nx * overlap * (invB / invSum)
  b.y += ny * overlap * (invB / invSum)

  const rvx = b.vx - a.vx
  const rvy = b.vy - a.vy
  const velAlongNormal = rvx * nx + rvy * ny
  if (velAlongNormal > 0) return false

  const j = (-(1 + restitution) * velAlongNormal) / invSum
  const ix = j * nx
  const iy = j * ny

  a.vx -= ix * invA
  a.vy -= iy * invA
  b.vx += ix * invB
  b.vy += iy * invB
  return true
}

function resolveStaticPost(
  body: { x: number; y: number; vx: number; vy: number; radius: number },
  post: { x: number; y: number },
  restitution: number
): void {
  const dx = body.x - post.x
  const dy = body.y - post.y
  const dist = Math.hypot(dx, dy)
  const minDist = body.radius + POST_RADIUS_2D
  if (dist >= minDist || dist === 0) return

  const nx = dx / dist
  const ny = dy / dist
  const overlap = minDist - dist
  body.x += nx * overlap
  body.y += ny * overlap

  const vn = body.vx * nx + body.vy * ny
  if (vn >= 0) return
  body.vx -= (1 + restitution) * vn * nx
  body.vy -= (1 + restitution) * vn * ny
}

interface SimPowerRuntime {
  power: ButtonSoccerPower | null
  shooterTeam: TeamId
  shooterCapId: string
  magnetTimeLeft: number
  turboBoosted: boolean
  frozenTargetCapId: string | null
  orb: ButtonSoccerOrb | null
  collectedOrb: ButtonSoccerOrb | null
}

export function stepButtonSoccerSim(
  dt: number,
  caps: OnlineCapPiece[],
  ball: OnlineTableBall,
  goalAlreadyScored = false,
  powerRuntime?: SimPowerRuntime
): { isSettled: boolean; scoredBy: TeamId | null } {
  const substeps = 8
  const h = dt / substeps
  const capDamp = Math.pow(0.24, h)
  const ballDamp = Math.pow(0.38, h)
  const lowSpdBrake = Math.pow(0.08, h)
  const goalTop = PITCH_H * 0.5 - GOAL_HALF_H
  const goalBot = PITCH_H * 0.5 + GOAL_HALF_H

  let scoredBy: TeamId | null = null

  for (let s = 0; s < substeps; s++) {
    if (powerRuntime && powerRuntime.power === 'magnet' && powerRuntime.magnetTimeLeft > 0) {
      powerRuntime.magnetTimeLeft = Math.max(0, powerRuntime.magnetTimeLeft - h)
      const targetX = powerRuntime.shooterTeam === 'A' ? PITCH_W + 18 : -18
      const targetY = PITCH_H * 0.5
      const dx = targetX - ball.x
      const dy = targetY - ball.y
      const dist = Math.hypot(dx, dy) || 1
      ball.vx += (dx / dist) * MAGNET_ACCEL * h
      ball.vy += (dy / dist) * MAGNET_ACCEL * h
    }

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

    for (let i = 0; i < caps.length; i++) {
      for (let j = i + 1; j < caps.length; j++) {
        const hit = resolveCircleCollision(caps[i], caps[j], 0.86)
        if (hit && powerRuntime && powerRuntime.power === 'freeze' && !powerRuntime.frozenTargetCapId) {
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

    for (const c of caps) {
      const isTurboShooter =
        powerRuntime?.power === 'turbo' &&
        !powerRuntime.turboBoosted &&
        c.id === powerRuntime.shooterCapId
      const rest = isTurboShooter ? 1.15 : 0.92
      const hit = resolveCircleCollision(c, ball, rest)
      if (hit) {
        if (isTurboShooter && powerRuntime) powerRuntime.turboBoosted = true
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

    if (powerRuntime?.orb && !powerRuntime.collectedOrb) {
      const orb = powerRuntime.orb
      let picked = Math.hypot(ball.x - orb.x, ball.y - orb.y) <= ball.radius + orb.radius
      if (!picked) {
        picked = caps.some(
          (c) =>
            c.team === powerRuntime.shooterTeam &&
            Math.hypot(c.x - orb.x, c.y - orb.y) <= c.radius + orb.radius
        )
      }
      if (picked) {
        powerRuntime.collectedOrb = { ...orb }
        powerRuntime.orb = null
      }
    }

    for (const c of caps) {
      if (c.y - c.radius < 0) {
        c.y = c.radius
        c.vy = Math.abs(c.vy) * 0.88
      } else if (c.y + c.radius > PITCH_H) {
        c.y = PITCH_H - c.radius
        c.vy = -Math.abs(c.vy) * 0.88
      }
      if (c.x - c.radius < 0) {
        c.x = c.radius
        c.vx = Math.abs(c.vx) * 0.88
      } else if (c.x + c.radius > PITCH_W) {
        c.x = PITCH_W - c.radius
        c.vx = -Math.abs(c.vx) * 0.88
      }
      for (const p of POSTS) resolveStaticPost(c, p, 0.78)
    }

    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius
      ball.vy = Math.abs(ball.vy) * 0.90
    } else if (ball.y + ball.radius > PITCH_H) {
      ball.y = PITCH_H - ball.radius
      ball.vy = -Math.abs(ball.vy) * 0.90
    }

    const inGoalMouthY = ball.y > goalTop + ball.radius * 0.25 && ball.y < goalBot - ball.radius * 0.25

    if (!inGoalMouthY) {
      if (ball.x - ball.radius < 0 && ball.x > -GOAL_DEPTH * 0.4) {
        ball.x = ball.radius
        ball.vx = Math.abs(ball.vx) * 0.90
      } else if (ball.x + ball.radius > PITCH_W && ball.x < PITCH_W + GOAL_DEPTH * 0.4) {
        ball.x = PITCH_W - ball.radius
        ball.vx = -Math.abs(ball.vx) * 0.90
      }
    }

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

    for (const p of POSTS) resolveStaticPost(ball, p, 0.9)

    if (!goalAlreadyScored && scoredBy === null) {
      if (ball.x < -ball.radius * 0.4) {
        scoredBy = 'B'
      } else if (ball.x > PITCH_W + ball.radius * 0.4) {
        scoredBy = 'A'
      }
    }
  }

  let isSettled = true
  for (const c of caps) {
    if (Math.hypot(c.vx, c.vy) < 16) {
      c.vx = 0
      c.vy = 0
    } else {
      isSettled = false
    }
  }
  if (Math.hypot(ball.vx, ball.vy) < 16) {
    ball.vx = 0
    ball.vy = 0
  } else {
    isSettled = false
  }

  return { isSettled, scoredBy }
}

export function simulateShotToCompletion(
  caps: OnlineCapPiece[],
  ball: OnlineTableBall,
  capId: string,
  vx: number,
  vy: number,
  shooterTeam: TeamId = 'A',
  power: ButtonSoccerPower | null = null,
  orb: ButtonSoccerOrb | null = null
): {
  finalCaps: OnlineCapPiece[]
  finalBall: OnlineTableBall
  scoredBy: TeamId | null
  durationMs: number
  frozenCapId: string | null
  collectedOrb: ButtonSoccerOrb | null
} {
  const simCaps = caps.map((c) => ({ ...c, vx: 0, vy: 0, radius: CAP_RADIUS, mass: CAP_MASS }))
  const simBall: OnlineTableBall = { ...ball, vx: 0, vy: 0 }
  const target = simCaps.find((c) => c.id === capId)
  if (target) {
    if (power === 'giant') {
      target.radius = GIANT_CAP_RADIUS
      target.mass = GIANT_CAP_MASS
    }
    const mult = power === 'turbo' ? TURBO_SPEED_MULT : 1
    target.vx = vx * mult
    target.vy = vy * mult
  }

  const runtime: SimPowerRuntime = {
    power,
    shooterTeam,
    shooterCapId: capId,
    magnetTimeLeft: 0,
    turboBoosted: false,
    frozenTargetCapId: null,
    orb: orb ? { ...orb } : null,
    collectedOrb: null,
  }

  const dt = 1 / 60
  const maxSteps = 420
  let scoredBy: TeamId | null = null
  let steps = 0

  for (let i = 0; i < maxSteps; i++) {
    steps = i + 1
    const res = stepButtonSoccerSim(dt, simCaps, simBall, scoredBy !== null, runtime)
    if (res.scoredBy && scoredBy === null) {
      scoredBy = res.scoredBy
      break
    }
    if (res.isSettled) break
  }

  // Determina botão congelado se usou gelo
  let frozenCapId: string | null = null
  if (power === 'freeze') {
    if (runtime.frozenTargetCapId) {
      frozenCapId = runtime.frozenTargetCapId
    } else {
      let bestDist = Infinity
      for (const c of simCaps) {
        if (c.team === shooterTeam) continue
        const d = Math.hypot(c.x - simBall.x, c.y - simBall.y)
        if (d < bestDist) {
          bestDist = d
          frozenCapId = c.id
        }
      }
    }
  }

  // Restaura tamanho normal e zera velocidades
  for (const c of simCaps) {
    c.vx = 0
    c.vy = 0
    c.radius = CAP_RADIUS
    c.mass = CAP_MASS
  }
  simBall.vx = 0
  simBall.vy = 0

  return {
    finalCaps: simCaps,
    finalBall: simBall,
    scoredBy,
    durationMs: Math.round(steps * dt * 1000),
    frozenCapId,
    collectedOrb: runtime.collectedOrb,
  }
}
