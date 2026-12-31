import type { HeadBallInputPayload, HeadBallMatchState, TeamId } from '../types.js'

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

export function getGoalHeight(
  team: TeamId,
  bigGoalForTeam: TeamId | null,
  bigGoalUntil: number,
  now: number
): number {
  return bigGoalForTeam === team && now < bigGoalUntil ? HB_BIG_GOAL_H : HB_GOAL_H
}

export function stepHeadBallServer(
  dt: number,
  match: HeadBallMatchState,
  inputs: Record<string, HeadBallInputPayload>,
  now: number
): TeamId | null {
  const substeps = 4
  const h = dt / substeps
  let scoredBy: TeamId | null = null

  const goalHA = getGoalHeight('A', match.bigGoalForTeam, match.bigGoalUntil, now)
  const goalHB = getGoalHeight('B', match.bigGoalForTeam, match.bigGoalUntil, now)
  const crossbarAY = HB_GROUND_Y - goalHA
  const crossbarBY = HB_GROUND_Y - goalHB
  const ball = match.ball

  for (let s = 0; s < substeps; s++) {
    for (const p of match.players) {
      const frozen = now < p.frozenUntil
      const inp = inputs[p.id] ?? { move: 0, jump: false, kick: false }
      if (!frozen) {
        p.vx = inp.move * HB_MOVE_SPEED
        if (inp.move !== 0) p.facing = inp.move > 0 ? 1 : -1
        const onGround = p.y >= HB_GROUND_Y - HB_HEAD_R - 2
        if (inp.jump && onGround) p.vy = HB_JUMP_VEL
        if (inp.kick && p.kickTimer <= 0) {
          p.kickTimer = 0.24
        }
        // Janela ativa de chute (0.13s) — acerta chão, voleio e bolas ligeiramente à frente!
        if (p.kickTimer > 0.11) {
          const footX = p.x + p.facing * 36
          const footY = p.y + 4
          const hitFront =
            Math.hypot((ball.x - footX) * 0.82, (ball.y - footY) * 0.92) <
            HB_HEAD_R + HB_BALL_R + 40
          const hitBody =
            Math.hypot(ball.x - p.x, ball.y - p.y) < HB_HEAD_R + HB_BALL_R + 28
          if (hitFront || hitBody) {
            const fire = p.fireReady
            ball.vx = p.facing * (fire ? 1240 : 860)
            ball.vy = fire
              ? -330
              : ball.y < p.y - 12
              ? -280
              : -475 - (inp.jump ? 140 : 0)
            ball.isFire = fire
            if (fire) p.fireReady = false
            p.kickTimer = 0.11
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

    for (let i = 0; i < match.players.length; i++) {
      for (let j = i + 1; j < match.players.length; j++) {
        const a = match.players[i]
        const b = match.players[j]
        const dx = b.x - a.x
        const dist = Math.hypot(dx, b.y - a.y)
        const minD = HB_HEAD_R * 1.72
        if (dist > 0 && dist < minD) {
          const push = (minD - dist) * 0.5
          const nx = dx / dist
          a.x -= nx * push
          b.x += nx * push
        }
      }
    }

    const prevX = ball.x
    const prevY = ball.y
    ball.vy += HB_BALL_GRAVITY * h
    ball.x += ball.vx * h
    ball.y += ball.vy * h
    ball.vx *= Math.pow(0.92, h)
    ball.rot += ball.vx * h * 0.032

    if (ball.y - HB_BALL_R < 0) {
      ball.y = HB_BALL_R
      ball.vy = Math.abs(ball.vy) * 0.78
    }
    if (ball.y + HB_BALL_R > HB_GROUND_Y) {
      ball.y = HB_GROUND_Y - HB_BALL_R
      if (Math.abs(ball.vy) > 95) {
        ball.vy = -Math.abs(ball.vy) * 0.78
      } else {
        ball.vy = 0
        ball.isFire = false
      }
    }

    for (const p of match.players) {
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
          ball.vx -= 1.92 * vn * nx
          ball.vy -= 1.92 * vn * ny
          ball.vx += p.vx * 0.35
          ball.vy += Math.min(0, p.vy * 0.25) - 65
          const spd = Math.hypot(ball.vx, ball.vy)
          const maxSpd = ball.isFire ? 1320 : 960
          if (spd > maxSpd) {
            ball.vx = (ball.vx / spd) * maxSpd
            ball.vy = (ball.vy / spd) * maxSpd
          }
        }
      }
    }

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
        }
      }
    }
    hitPost(HB_GOAL_W, crossbarAY)
    hitPost(HB_W - HB_GOAL_W, crossbarBY)

    // Teto sólido dos gols (impede bola de entrar por cima!)
    if (ball.x < HB_GOAL_W) {
      if (prevY <= crossbarAY && ball.y + HB_BALL_R > crossbarAY) {
        ball.y = crossbarAY - HB_BALL_R
        ball.vy = -Math.max(160, Math.abs(ball.vy) * 0.78)
        ball.vx = Math.max(ball.vx, 145)
      } else if (prevY > crossbarAY && ball.y - HB_BALL_R < crossbarAY) {
        ball.y = crossbarAY + HB_BALL_R
        ball.vy = Math.abs(ball.vy) * 0.75
      }
    }
    if (ball.x > HB_W - HB_GOAL_W) {
      if (prevY <= crossbarBY && ball.y + HB_BALL_R > crossbarBY) {
        ball.y = crossbarBY - HB_BALL_R
        ball.vy = -Math.max(160, Math.abs(ball.vy) * 0.78)
        ball.vx = Math.min(ball.vx, -145)
      } else if (prevY > crossbarBY && ball.y - HB_BALL_R < crossbarBY) {
        ball.y = crossbarBY + HB_BALL_R
        ball.vy = Math.abs(ball.vy) * 0.75
      }
    }

    if (ball.x - HB_BALL_R < 0 && ball.y <= crossbarAY) {
      ball.x = HB_BALL_R
      ball.vx = Math.abs(ball.vx) * 0.82
    }
    if (ball.x + HB_BALL_R > HB_W && ball.y <= crossbarBY) {
      ball.x = HB_W - HB_BALL_R
      ball.vx = -Math.abs(ball.vx) * 0.82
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
