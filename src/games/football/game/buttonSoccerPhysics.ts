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
  onCapHit?: (intensity: number) => void
  onBallHit?: (intensity: number) => void
  onWallHit?: (intensity: number) => void
  onPostHit?: (intensity: number) => void
  onGoal?: (scoredBy: 'player' | 'ai') => void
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
  goalAlreadyScored = false
): { isSettled: boolean; scoredBy: 'player' | 'ai' | null } {
  const substeps = 8
  const h = dt / substeps
  const capDamp = Math.pow(0.24, h)
  const ballDamp = Math.pow(0.38, h)
  const goalTop = PITCH_H * 0.5 - GOAL_HALF_H
  const goalBot = PITCH_H * 0.5 + GOAL_HALF_H

  let scoredBy: 'player' | 'ai' | null = null
  let hitCapMax = 0
  let hitBallMax = 0
  let hitWallMax = 0
  let hitPostMax = 0

  for (let s = 0; s < substeps; s++) {
    // 1. Integra posições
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

    // 2. Colisão botão-botão
    for (let i = 0; i < caps.length; i++) {
      for (let j = i + 1; j < caps.length; j++) {
        const hit = resolveCircleCollision(caps[i], caps[j], 0.86)
        if (hit > hitCapMax) hitCapMax = hit
      }
    }

    // 3. Colisão botão-bola
    for (const c of caps) {
      const hit = resolveCircleCollision(c, ball, 0.92)
      if (hit > hitBallMax) hitBallMax = hit
    }

    // 4. Paredes para botões (não entram na rede!)
    for (const c of caps) {
      if (c.y - c.radius < 0) {
        c.y = c.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(c.vy) / 700)
        c.vy = Math.abs(c.vy) * 0.82
      } else if (c.y + c.radius > PITCH_H) {
        c.y = PITCH_H - c.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(c.vy) / 700)
        c.vy = -Math.abs(c.vy) * 0.82
      }
      if (c.x - c.radius < 0) {
        c.x = c.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(c.vx) / 700)
        c.vx = Math.abs(c.vx) * 0.82
      } else if (c.x + c.radius > PITCH_W) {
        c.x = PITCH_W - c.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(c.vx) / 700)
        c.vx = -Math.abs(c.vx) * 0.82
      }
      for (const p of POSTS) {
        hitPostMax = Math.max(hitPostMax, resolveStaticPost(c, p, 0.78))
      }
    }

    // 5. Paredes + traves + rede para a bola
    if (ball.y - ball.radius < 0) {
      ball.y = ball.radius
      hitWallMax = Math.max(hitWallMax, Math.abs(ball.vy) / 700)
      ball.vy = Math.abs(ball.vy) * 0.86
    } else if (ball.y + ball.radius > PITCH_H) {
      ball.y = PITCH_H - ball.radius
      hitWallMax = Math.max(hitWallMax, Math.abs(ball.vy) / 700)
      ball.vy = -Math.abs(ball.vy) * 0.86
    }

    const inGoalMouthY = ball.y > goalTop + ball.radius * 0.25 && ball.y < goalBot - ball.radius * 0.25

    if (!inGoalMouthY) {
      if (ball.x - ball.radius < 0 && ball.x > -GOAL_DEPTH * 0.4) {
        ball.x = ball.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(ball.vx) / 700)
        ball.vx = Math.abs(ball.vx) * 0.86
      } else if (ball.x + ball.radius > PITCH_W && ball.x < PITCH_W + GOAL_DEPTH * 0.4) {
        ball.x = PITCH_W - ball.radius
        hitWallMax = Math.max(hitWallMax, Math.abs(ball.vx) / 700)
        ball.vx = -Math.abs(ball.vx) * 0.86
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
      hitPostMax = Math.max(hitPostMax, resolveStaticPost(ball, p, 0.9))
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

  if (hitCapMax > 0.08) events.onCapHit?.(hitCapMax)
  if (hitBallMax > 0.08) events.onBallHit?.(hitBallMax)
  if (hitWallMax > 0.12) events.onWallHit?.(hitWallMax)
  if (hitPostMax > 0.12) events.onPostHit?.(hitPostMax)
  if (scoredBy) events.onGoal?.(scoredBy)

  let isSettled = true
  for (const c of caps) {
    const spd = Math.hypot(c.vx, c.vy)
    if (spd < 8) {
      c.vx = 0
      c.vy = 0
    } else {
      isSettled = false
    }
  }
  const bSpd = Math.hypot(ball.vx, ball.vy)
  if (bSpd < 8) {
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
  difficulty = 0.65
): { capId: string; vx: number; vy: number } {
  const aiCaps = caps.filter((c) => c.team === 'ai')
  const goalX = 0
  const goalY = PITCH_H * 0.5 + (Math.random() - 0.5) * 90

  let bestScore = -Infinity
  let best = { capId: aiCaps[0].id, vx: -500, vy: 0 }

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

  for (const cap of aiCaps) {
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
