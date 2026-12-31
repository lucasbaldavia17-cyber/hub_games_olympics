/**
 * Física pura 2D para Cabeçudinhos 2D (estilo Head Ball 2 / Puppet Soccer).
 * 100% determinística para rodar igual no offline (IA) e no online (30Hz).
 */

export const HB_W = 1000
export const HB_H = 540
export const HB_GROUND_Y = 466
export const HB_GOAL_W = 74
export const HB_GOAL_H = 166
export const HB_BIG_GOAL_H = 240
export const HB_BALL_R = 20
export const HB_HEAD_R = 31
export const HB_PLAYER_GRAVITY = 1680
export const HB_BALL_GRAVITY = 940
export const HB_MOVE_SPEED = 365
export const HB_JUMP_VEL = -675
export const HB_POWER_COOLDOWN_MS = 8000

export type HeadBallPower = 'fire' | 'freeze' | 'big_goal'

export interface HeadBallInput {
  move: -1 | 0 | 1
  jump: boolean
  kick: boolean
  speedScale?: number
}

export interface HeadBallEntity {
  id: string
  team: 'A' | 'B'
  x: number
  y: number
  vx: number
  vy: number
  facing: -1 | 1
  kickTimer: number
  frozenUntil: number
  fireReady: boolean
}

export interface HeadBallBall {
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  isFire: boolean
}

export function getGoalHeightForTeam(
  team: 'A' | 'B',
  bigGoalForTeam: 'A' | 'B' | null,
  bigGoalUntil: number,
  now: number
): number {
  return bigGoalForTeam === team && now < bigGoalUntil ? HB_BIG_GOAL_H : HB_GOAL_H
}

export function stepHeadBallPhysics(
  dt: number,
  players: HeadBallEntity[],
  ball: HeadBallBall,
  inputs: Record<string, HeadBallInput>,
  bigGoalForTeam: 'A' | 'B' | null,
  bigGoalUntil: number,
  now: number,
  events?: {
    onKick?: (isFire: boolean) => void
    onBounce?: (intensity: number) => void
    onPost?: () => void
  }
): 'A' | 'B' | null {
  const substeps = 4
  const h = dt / substeps
  let scoredBy: 'A' | 'B' | null = null

  const goalHA = getGoalHeightForTeam('A', bigGoalForTeam, bigGoalUntil, now)
  const goalHB = getGoalHeightForTeam('B', bigGoalForTeam, bigGoalUntil, now)
  const crossbarAY = HB_GROUND_Y - goalHA
  const crossbarBY = HB_GROUND_Y - goalHB

  for (let s = 0; s < substeps; s++) {
    // 1. Move jogadores
    for (const p of players) {
      const frozen = now < p.frozenUntil
      const inp = inputs[p.id] ?? { move: 0, jump: false, kick: false }
      if (!frozen) {
        const spdScale = inp.speedScale ?? 1
        p.vx = inp.move * HB_MOVE_SPEED * spdScale
        if (inp.move !== 0) p.facing = inp.move > 0 ? 1 : -1
        const onGround = p.y >= HB_GROUND_Y - HB_HEAD_R - 2
        if (inp.jump && onGround) {
          p.vy = HB_JUMP_VEL
        }
        if (inp.kick && p.kickTimer <= 0) {
          p.kickTimer = 0.24
        }
        // Janela ativa de chute calibrada (0.11s) — alcance justo alinhado à chuteira!
        if (p.kickTimer > 0.13) {
          const footX = p.x + p.facing * 30
          const footY = p.y + 10
          const hitFront =
            Math.hypot((ball.x - footX) * 0.94, ball.y - footY) <
            HB_HEAD_R + HB_BALL_R + 22
          const hitBody =
            Math.hypot(ball.x - p.x, ball.y - p.y) < HB_HEAD_R + HB_BALL_R + 12
          if (hitFront || hitBody) {
            const fire = p.fireReady
            ball.vx = p.facing * (fire ? 1240 : 860 + Math.random() * 45)
            ball.vy = fire
              ? -330
              : ball.y < p.y - 12
              ? -280
              : -475 - (inp.jump ? 140 : 0)
            ball.isFire = fire
            if (fire) p.fireReady = false
            p.kickTimer = 0.13
            events?.onKick?.(fire)
          }
        }
      } else {
        p.vx = 0
      }

      if (p.kickTimer > 0) p.kickTimer = Math.max(0, p.kickTimer - h)

      p.vy += HB_PLAYER_GRAVITY * h
      p.x += p.vx * h
      p.y += p.vy * h

      if (p.y > HB_GROUND_Y - HB_HEAD_R) {
        p.y = HB_GROUND_Y - HB_HEAD_R
        p.vy = 0
      }
      if (p.x < HB_GOAL_W + HB_HEAD_R * 0.5) p.x = HB_GOAL_W + HB_HEAD_R * 0.5
      if (p.x > HB_W - HB_GOAL_W - HB_HEAD_R * 0.5) p.x = HB_W - HB_GOAL_W - HB_HEAD_R * 0.5
    }

    // Empurrão suave entre bonecos para nunca sobreporem
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]
        const b = players[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy)
        const minD = HB_HEAD_R * 1.72
        if (dist > 0 && dist < minD) {
          const push = (minD - dist) * 0.5
          const nx = dx / dist
          a.x -= nx * push
          b.x += nx * push
        }
      }
    }

    // 2. Física da bola
    const prevX = ball.x
    const prevY = ball.y
    ball.vy += HB_BALL_GRAVITY * h
    ball.x += ball.vx * h
    ball.y += ball.vy * h
    ball.vx *= Math.pow(0.92, h)
    ball.rot += ball.vx * h * 0.032

    // Limites superior e chão
    if (ball.y - HB_BALL_R < 0) {
      ball.y = HB_BALL_R
      ball.vy = Math.abs(ball.vy) * 0.78
      events?.onBounce?.(0.4)
    }
    if (ball.y + HB_BALL_R > HB_GROUND_Y) {
      ball.y = HB_GROUND_Y - HB_BALL_R
      if (Math.abs(ball.vy) > 95) {
        events?.onBounce?.(Math.min(1, Math.abs(ball.vy) / 550))
        ball.vy = -Math.abs(ball.vy) * 0.78
      } else {
        ball.vy = 0
        ball.isFire = false
      }
    }

    // Colisão cabeça↔bola
    for (const p of players) {
      const dx = ball.x - p.x
      const dy = ball.y - (p.y - 6)
      const dist = Math.hypot(dx, dy)
      const minD = HB_HEAD_R + HB_BALL_R
      if (dist > 0 && dist < minD) {
        const nx = dx / dist
        const ny = dy / dist
        ball.x = p.x + nx * minD
        ball.y = p.y - 6 + ny * minD
        const relVx = ball.vx - p.vx * 0.85
        const relVy = ball.vy - p.vy * 0.85
        const vn = relVx * nx + relVy * ny
        if (vn < 0) {
          const bounce = 0.92
          ball.vx -= (1 + bounce) * vn * nx
          ball.vy -= (1 + bounce) * vn * ny
          ball.vx += p.vx * 0.35
          ball.vy += Math.min(0, p.vy * 0.25) - 65
          // Limita velocidade máxima
          const spd = Math.hypot(ball.vx, ball.vy)
          const maxSpd = ball.isFire ? 1320 : 960
          if (spd > maxSpd) {
            ball.vx = (ball.vx / spd) * maxSpd
            ball.vy = (ball.vy / spd) * maxSpd
          }
          events?.onBounce?.(0.65)
        }
      }
    }

    // Travessões (cantos frontais esquerdo e direito)
    const hitPost = (px: number, py: number) => {
      const dx = ball.x - px
      const dy = ball.y - py
      const dist = Math.hypot(dx, dy)
      const minD = HB_BALL_R + 8
      if (dist > 0 && dist < minD) {
        const nx = dx / dist
        const ny = dy / dist
        ball.x = px + nx * minD
        ball.y = py + ny * minD
        const vn = ball.vx * nx + ball.vy * ny
        if (vn < 0) {
          ball.vx -= 1.82 * vn * nx
          ball.vy -= 1.82 * vn * ny
          events?.onPost?.()
        }
      }
    }
    hitPost(HB_GOAL_W, crossbarAY)
    hitPost(HB_W - HB_GOAL_W, crossbarBY)

    // Teto sólido do gol esquerdo (impede bola de entrar por cima!)
    if (ball.x < HB_GOAL_W) {
      if (prevY <= crossbarAY && ball.y + HB_BALL_R > crossbarAY) {
        ball.y = crossbarAY - HB_BALL_R
        ball.vy = -Math.max(160, Math.abs(ball.vy) * 0.78)
        ball.vx = Math.max(ball.vx, 145)
        events?.onPost?.()
      } else if (prevY > crossbarAY && ball.y - HB_BALL_R < crossbarAY) {
        ball.y = crossbarAY + HB_BALL_R
        ball.vy = Math.abs(ball.vy) * 0.75
        events?.onPost?.()
      }
    }

    // Teto sólido do gol direito (impede bola de entrar por cima!)
    if (ball.x > HB_W - HB_GOAL_W) {
      if (prevY <= crossbarBY && ball.y + HB_BALL_R > crossbarBY) {
        ball.y = crossbarBY - HB_BALL_R
        ball.vy = -Math.max(160, Math.abs(ball.vy) * 0.78)
        ball.vx = Math.min(ball.vx, -145)
        events?.onPost?.()
      } else if (prevY > crossbarBY && ball.y - HB_BALL_R < crossbarBY) {
        ball.y = crossbarBY + HB_BALL_R
        ball.vy = Math.abs(ball.vy) * 0.75
        events?.onPost?.()
      }
    }

    // Paredes laterais acima dos travessões
    if (ball.x - HB_BALL_R < 0 && ball.y <= crossbarAY) {
      ball.x = HB_BALL_R
      ball.vx = Math.abs(ball.vx) * 0.82
      events?.onBounce?.(0.5)
    }
    if (ball.x + HB_BALL_R > HB_W && ball.y <= crossbarBY) {
      ball.x = HB_W - HB_BALL_R
      ball.vx = -Math.abs(ball.vx) * 0.82
      events?.onBounce?.(0.5)
    }

    // Detecção de gol somente pela boca frontal abaixo do travessão
    if (!scoredBy) {
      if (
        ball.x < HB_GOAL_W - HB_BALL_R * 0.35 &&
        prevX >= HB_GOAL_W - HB_BALL_R * 0.85 &&
        prevY > crossbarAY &&
        ball.y > crossbarAY + HB_BALL_R * 0.45
      ) {
        scoredBy = 'B'
      } else if (
        ball.x > HB_W - HB_GOAL_W + HB_BALL_R * 0.35 &&
        prevX <= HB_W - HB_GOAL_W + HB_BALL_R * 0.85 &&
        prevY > crossbarBY &&
        ball.y > crossbarBY + HB_BALL_R * 0.45
      ) {
        scoredBy = 'A'
      }
    }
  }

  return scoredBy
}

export function chooseHeadBallAiInput(
  ai: HeadBallEntity,
  ball: HeadBallBall,
  difficulty = 0.72
): HeadBallInput {
  const d = Math.max(0.4, Math.min(1.0, difficulty))
  const defendBias = 140 - d * 35
  const targetX = ball.x > HB_W * (0.38 - d * 0.16) ? ball.x + (26 - d * 12) : HB_W - defendBias
  const dx = targetX - ai.x
  const deadZone = 26 - d * 14
  let move: -1 | 0 | 1 = 0
  if (dx < -deadZone) move = -1
  else if (dx > deadZone) move = 1

  const closeToBall = Math.abs(ball.x - ai.x) < 62 + d * 18
  const ballAbove = ball.y < ai.y - 40 && ball.y > 125
  const jump = closeToBall && ballAbove && ball.vy > -180 && (d > 0.65 || ball.x > HB_W * 0.5)
  const kickRange = 54 + d * 24
  const kick = Math.hypot(ball.x - (ai.x - 30), ball.y - (ai.y + 10)) < kickRange
  const speedScale = 0.64 + d * 0.42
  return { move, jump, kick, speedScale }
}
