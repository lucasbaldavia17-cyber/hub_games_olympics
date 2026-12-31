/**
 * Física pura vertical para Drible & Arrancada (estilo Soccer Skills / Mini Rush).
 */

export const DR_W = 640
export const DR_H = 860
export const DR_GOAL_Y = 76
export const DR_GOAL_W = 204
export const DR_GOAL_LEFT = (DR_W - DR_GOAL_W) * 0.5
export const DR_GOAL_RIGHT = DR_GOAL_LEFT + DR_GOAL_W
export const DR_PLAYER_R = 24
export const DR_BALL_R = 14
export const DR_ATTACK_SPEED = 285
export const DR_DEFEND_SPEED = 260
export const DR_DASH_SPEED = 540
export const DR_TACKLE_SPEED = 470
export const DR_KEEPER_SPEED = 185
export const DR_ROUND_CLOCK_MS = 12_000

export type DribbleOutcome = 'goal' | 'tackle' | 'saved' | 'miss' | 'timeout'

export interface DRPlayer {
  id: string
  team: 'A' | 'B'
  role: 'attacker' | 'defender'
  x: number
  y: number
  vx: number
  vy: number
  facingX: number
  facingY: number
  dashTimer: number
  dashCooldown: number
  tackleTimer: number
  tackleCooldown: number
  stunTimer: number
  hasBall: boolean
}

export interface DRBall {
  x: number
  y: number
  vx: number
  vy: number
  z: number
  vz: number
  rot: number
  ownerId: string | null
  shotActive: boolean
}

export interface DRInput {
  dx: number
  dy: number
  dash: boolean
  shoot: boolean
}

export function stepDribbleRush(
  dt: number,
  players: DRPlayer[],
  ball: DRBall,
  keeper: { x: number; y: number; diveDir: number },
  inputs: Record<string, DRInput>
): DribbleOutcome | null {
  for (const p of players) {
    const inp = inputs[p.id] ?? { dx: 0, dy: 0, dash: false, shoot: false }
    if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt)
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt)
    if (p.tackleTimer > 0) p.tackleTimer = Math.max(0, p.tackleTimer - dt)
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt)
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt)

    let dx = inp.dx
    let dy = inp.dy
    const len = Math.hypot(dx, dy)
    if (len > 1) {
      dx /= len
      dy /= len
    }
    if (len > 0.15) {
      p.facingX = dx / Math.max(0.001, Math.min(1, len))
      p.facingY = dy / Math.max(0.001, Math.min(1, len))
      const fl = Math.hypot(p.facingX, p.facingY) || 1
      p.facingX /= fl
      p.facingY /= fl
    }

    if (p.stunTimer > 0) {
      p.vx = 0
      p.vy = 0
      continue
    }

    if (p.role === 'attacker') {
      if (inp.dash && p.dashCooldown <= 0) {
        p.dashTimer = 0.24
        p.dashCooldown = 1.65
      }
      const speed = p.dashTimer > 0 ? DR_DASH_SPEED : DR_ATTACK_SPEED
      p.vx = p.dashTimer > 0 ? p.facingX * speed : dx * speed
      p.vy = p.dashTimer > 0 ? p.facingY * speed : dy * speed

      if (inp.shoot && ball.ownerId === p.id && !ball.shotActive) {
        ball.ownerId = null
        ball.shotActive = true
        p.hasBall = false
        let sx = p.facingX
        let sy = p.facingY
        // Leve assistência para o gol se o atacante está olhando para cima
        if (sy < -0.2) {
          const targetX = Math.max(DR_GOAL_LEFT + 22, Math.min(DR_GOAL_RIGHT - 22, p.x + sx * 120))
          const adx = targetX - ball.x
          const ady = DR_GOAL_Y - ball.y
          const al = Math.hypot(adx, ady) || 1
          sx = adx / al
          sy = ady / al
        }
        ball.vx = sx * 680
        ball.vy = sy * 680
        ball.vz = 180
      }
    } else {
      if (inp.dash && p.tackleCooldown <= 0) {
        p.tackleTimer = 0.22
        p.tackleCooldown = 1.5
      }
      const speed = p.tackleTimer > 0 ? DR_TACKLE_SPEED : DR_DEFEND_SPEED
      p.vx = p.tackleTimer > 0 ? p.facingX * speed : dx * speed
      p.vy = p.tackleTimer > 0 ? p.facingY * speed : dy * speed
    }

    p.x = Math.max(DR_PLAYER_R + 12, Math.min(DR_W - DR_PLAYER_R - 12, p.x + p.vx * dt))
    p.y = Math.max(DR_GOAL_Y + DR_PLAYER_R + 18, Math.min(DR_H - DR_PLAYER_R - 18, p.y + p.vy * dt))
  }

  // Separação entre jogadores
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i]
      const b = players[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy)
      const minD = DR_PLAYER_R * 1.9
      if (dist > 0 && dist < minD) {
        const push = (minD - dist) * 0.5
        a.x -= (dx / dist) * push
        a.y -= (dy / dist) * push
        b.x += (dx / dist) * push
        b.y += (dy / dist) * push
      }
    }
  }

  // Atualiza bola conduzida ou em voo
  const owner = ball.ownerId ? players.find((p) => p.id === ball.ownerId) : null
  if (owner) {
    ball.x = owner.x + owner.facingX * 28
    ball.y = owner.y + owner.facingY * 28
    ball.z = 0
    ball.rot += Math.hypot(owner.vx, owner.vy) * dt * 0.05
    owner.hasBall = true
  } else {
    ball.x += ball.vx * dt
    ball.y += ball.vy * dt
    ball.z = Math.max(0, ball.z + ball.vz * dt)
    if (ball.z > 0) ball.vz -= 520 * dt
    else ball.vz = 0
    ball.rot += Math.hypot(ball.vx, ball.vy) * dt * 0.06
  }

  // Verifica desarme do defensor no portador da bola
  if (owner) {
    const dodging = owner.dashTimer > 0.06
    if (!dodging) {
      for (const d of players) {
        if (d.role !== 'defender') continue
        const reach = d.tackleTimer > 0 ? DR_PLAYER_R * 2.25 : DR_PLAYER_R * 1.92
        if (Math.hypot(d.x - owner.x, d.y - owner.y) <= reach || Math.hypot(d.x - ball.x, d.y - ball.y) <= reach * 0.72) {
          return 'tackle'
        }
      }
    }
  }

  // Goleiro acompanha a bola com velocidade justa
  const desiredKX = Math.max(DR_GOAL_LEFT + 22, Math.min(DR_GOAL_RIGHT - 22, ball.x))
  const diffK = desiredKX - keeper.x
  const maxStep = DR_KEEPER_SPEED * dt
  keeper.x += Math.max(-maxStep, Math.min(maxStep, diffK))
  keeper.diveDir = ball.shotActive && Math.abs(diffK) > 10 ? (diffK > 0 ? 1 : -1) : 0

  // Verifica linha do gol / defesa / fora
  if (ball.y <= DR_GOAL_Y + DR_BALL_R) {
    if (ball.x >= DR_GOAL_LEFT + 6 && ball.x <= DR_GOAL_RIGHT - 6) {
      const saveReach = keeper.diveDir !== 0 ? 40 : 30
      if (Math.abs(ball.x - keeper.x) <= saveReach) return 'saved'
      return 'goal'
    }
    return 'miss'
  }
  if (ball.shotActive && (ball.x < 0 || ball.x > DR_W || ball.y > DR_H)) {
    return 'miss'
  }

  // Se atacante driblar até o goleiro na pequena área, é chute/gol ou defesa
  if (owner && owner.y < DR_GOAL_Y + 54 && Math.abs(owner.x - keeper.x) < 34) {
    return 'saved'
  }

  return null
}

export function chooseDefenderAiInput(def: DRPlayer, target: { x: number; y: number }): DRInput {
  const dx = target.x - def.x
  const dy = target.y - def.y
  const dist = Math.hypot(dx, dy) || 1
  return {
    dx: dx / dist,
    dy: dy / dist,
    dash: dist < 118 && def.tackleCooldown <= 0,
    shoot: false,
  }
}
