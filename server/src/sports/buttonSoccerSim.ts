import type { OnlineCapPiece, OnlineTableBall, TeamId } from '../types.js'

export const PITCH_W = 1000
export const PITCH_H = 620
export const GOAL_HALF_H = 102
export const GOAL_DEPTH = 64
export const CAP_RADIUS = 27
export const BALL_RADIUS_2D = 16
export const POST_RADIUS_2D = 9
export const MAX_SHOT_SPEED = 1120

export function createKickoffBoard(): { caps: OnlineCapPiece[]; ball: OnlineTableBall } {
  const cy = PITCH_H * 0.5
  const caps: OnlineCapPiece[] = [
    // Time A (lado esquerdo, formação olímpica 1-2-2)
    { id: 'A-1', team: 'A', number: 1, x: 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'A-2', team: 'A', number: 4, x: 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'A-3', team: 'A', number: 5, x: 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'A-4', team: 'A', number: 9, x: 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'A-5', team: 'A', number: 10, x: 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },

    // Time B (lado direito, espelhado)
    { id: 'B-1', team: 'B', number: 1, x: PITCH_W - 96, y: cy, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'B-2', team: 'B', number: 4, x: PITCH_W - 245, y: cy - 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'B-3', team: 'B', number: 5, x: PITCH_W - 245, y: cy + 125, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'B-4', team: 'B', number: 9, x: PITCH_W - 392, y: cy - 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
    { id: 'B-5', team: 'B', number: 10, x: PITCH_W - 392, y: cy + 72, vx: 0, vy: 0, radius: CAP_RADIUS, mass: 2.8 },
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
): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dist = Math.hypot(dx, dy)
  const minDist = a.radius + b.radius
  if (dist >= minDist || dist === 0) {
    if (dist === 0) b.x += 0.5
    return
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
  if (velAlongNormal > 0) return

  const j = (-(1 + restitution) * velAlongNormal) / invSum
  const ix = j * nx
  const iy = j * ny

  a.vx -= ix * invA
  a.vy -= iy * invA
  b.vx += ix * invB
  b.vy += iy * invB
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

export function stepButtonSoccerSim(
  dt: number,
  caps: OnlineCapPiece[],
  ball: OnlineTableBall,
  goalAlreadyScored = false
): { isSettled: boolean; scoredBy: TeamId | null } {
  const substeps = 8
  const h = dt / substeps
  const capDamp = Math.pow(0.24, h)
  const ballDamp = Math.pow(0.38, h)
  const goalTop = PITCH_H * 0.5 - GOAL_HALF_H
  const goalBot = PITCH_H * 0.5 + GOAL_HALF_H

  let scoredBy: TeamId | null = null

  for (let s = 0; s < substeps; s++) {
    for (const c of caps) {
      c.x += c.vx * h
      c.y += c.vy * h
      c.vx *= capDamp
      c.vy *= capDamp
    }
    ball.x += ball.vx * h
    ball.y += ball.vy * h
    ball.vx *= ballDamp
    ball.vy *= ballDamp
    ball.rot += Math.hypot(ball.vx, ball.vy) * h * 0.055

    for (let i = 0; i < caps.length; i++) {
      for (let j = i + 1; j < caps.length; j++) {
        resolveCircleCollision(caps[i], caps[j], 0.86)
      }
    }

    for (const c of caps) {
      resolveCircleCollision(c, ball, 0.92)
    }

    for (const c of caps) {
      if (c.y - c.radius < 0) {
        c.y = c.radius
        c.vy = Math.abs(c.vy) * 0.82
      } else if (c.y + c.radius > PITCH_H) {
        c.y = PITCH_H - c.radius
        c.vy = -Math.abs(c.vy) * 0.82
      }
      if (c.x - c.radius < 0) {
        c.x = c.radius
        c.vx = Math.abs(c.vx) * 0.82
      } else if (c.x + c.radius > PITCH_W) {
        c.x = PITCH_W - c.radius
        c.vx = -Math.abs(c.vx) * 0.82
      }
      for (const p of POSTS) resolveStaticPost(c, p, 0.78)
    }

    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius
      ball.vy = Math.abs(ball.vy) * 0.86
    } else if (ball.y + ball.radius > PITCH_H) {
      ball.y = PITCH_H - ball.radius
      ball.vy = -Math.abs(ball.vy) * 0.86
    }

    const inGoalMouthY = ball.y > goalTop + ball.radius * 0.25 && ball.y < goalBot - ball.radius * 0.25

    if (!inGoalMouthY) {
      if (ball.x - ball.radius < 0 && ball.x > -GOAL_DEPTH * 0.4) {
        ball.x = ball.radius
        ball.vx = Math.abs(ball.vx) * 0.86
      } else if (ball.x + ball.radius > PITCH_W && ball.x < PITCH_W + GOAL_DEPTH * 0.4) {
        ball.x = PITCH_W - ball.radius
        ball.vx = -Math.abs(ball.vx) * 0.86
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
    if (Math.hypot(c.vx, c.vy) < 8) {
      c.vx = 0
      c.vy = 0
    } else {
      isSettled = false
    }
  }
  if (Math.hypot(ball.vx, ball.vy) < 8) {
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
  vy: number
): {
  finalCaps: OnlineCapPiece[]
  finalBall: OnlineTableBall
  scoredBy: TeamId | null
  durationMs: number
} {
  const simCaps = caps.map((c) => ({ ...c, vx: 0, vy: 0 }))
  const simBall: OnlineTableBall = { ...ball, vx: 0, vy: 0 }
  const target = simCaps.find((c) => c.id === capId)
  if (target) {
    target.vx = vx
    target.vy = vy
  }

  const dt = 1 / 60
  const maxSteps = 420
  let scoredBy: TeamId | null = null
  let steps = 0

  for (let i = 0; i < maxSteps; i++) {
    steps = i + 1
    const res = stepButtonSoccerSim(dt, simCaps, simBall, scoredBy !== null)
    if (res.scoredBy && scoredBy === null) {
      scoredBy = res.scoredBy
      // Dá mais ~250ms de desaceleração visual na rede
      break
    }
    if (res.isSettled) break
  }

  // Zera velocidades residuais ao estabilizar
  for (const c of simCaps) {
    c.vx = 0
    c.vy = 0
  }
  simBall.vx = 0
  simBall.vy = 0

  return {
    finalCaps: simCaps,
    finalBall: simBall,
    scoredBy,
    durationMs: Math.round(steps * dt * 1000),
  }
}
