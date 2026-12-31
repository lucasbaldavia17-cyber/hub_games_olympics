import {
  AIR_DRAG,
  BALL_RADIUS,
  DEFENDER_JUMP_VEL,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  KICK_PROFILES,
  POST_RADIUS,
  SUBSTEP,
} from '../game/constants'
import { getLateralCurveFactor } from '../game/physics'
import type { KickType, Vec3, Wind } from '../game/types'
import type { FootballOutcome, FootballShotPayload, OnlineWallDefender } from '../../../multiplayer/types'

export interface GoalRect {
  left: number
  right: number
  top: number
  bottom: number
}

export interface OnlineWallState extends OnlineWallDefender {
  jumpY: number
  jumpVel: number
  hasJumped: boolean
  hitFlash: number
}

export interface OnlineBallState {
  pos: Vec3
  vel: Vec3
  startZ: number
  wallZ?: number
  spinX: number
  spinY: number
  knucklePhase: number
  kickType: KickType
  time: number
  rotAngle: number
  active: boolean
  bounced: boolean
  touchedWall: boolean
  touchedPost: boolean
  touchedKeeper: boolean
  passedUnderWall: boolean
  resolved: boolean
  outcome: FootballOutcome | null
  isTopCorner: boolean
  trail: Array<{ x: number; y: number; z: number }>
}

/**
 * Calcula o enquadramento ideal do gol na visão do goleiro (PC, celular vertical e paisagem curta).
 */
export function computeKeeperGoalRect(w: number, h: number): GoalRect {
  if (w < h) {
    // Celular em pé (portrait): gol largo e alto com área ergonômica para o polegar abaixo da linha
    const gW = Math.min(w * 0.95, 620)
    const gH = Math.min(h * 0.45, Math.max(gW * 0.78, 285))
    const left = (w - gW) * 0.5
    const bottom = h - Math.max(44, h * 0.07)
    return { left, right: left + gW, top: bottom - gH, bottom }
  }
  // Paisagem (PC ou celular deitado)
  const compact = h < 500
  const gW = Math.min(w * (compact ? 0.92 : 0.86), h * 1.38, 960)
  const gH = Math.min(
    h * (compact ? 0.66 : 0.6),
    gW * (GOAL_HEIGHT / (GOAL_HALF_W * 2)) * (compact ? 1.32 : 1.18)
  )
  const left = (w - gW) * 0.5
  const bottom = h - Math.max(compact ? 26 : 46, h * 0.08)
  return { left, right: left + gW, top: bottom - gH, bottom }
}

/**
 * Projeção da perspectiva do GOLEIRO (olhando de z=0 para o campo z>0).
 * Espelhamento canônico de X:
 * - Batedor vê +X à DIREITA e -X à ESQUERDA.
 * - Goleiro (de frente pro campo) vê +X à ESQUERDA e -X à DIREITA!
 */
export function projectFromKeeperWorld(
  wx: number,
  wy: number,
  wz: number,
  gr: GoalRect
): { x: number; y: number; scale: number } {
  const gxCenter = (gr.left + gr.right) * 0.5
  const gWidth = gr.right - gr.left
  const gHeight = gr.bottom - gr.top

  const scaleAtGoalX = gWidth / (GOAL_HALF_W * 2)
  const scaleAtGoalY = gHeight / GOAL_HEIGHT
  const vanishY = gr.top + gHeight * 0.36
  const focal = 6.2
  const persp = focal / (focal + Math.max(-0.5, wz))

  const x = gxCenter - wx * scaleAtGoalX * persp
  const yGoal = gr.bottom - wy * scaleAtGoalY
  const y = vanishY + (yGoal - vanishY) * persp
  return { x, y, scale: Math.sqrt(scaleAtGoalX * scaleAtGoalY) * persp }
}

/**
 * Converte posição do mouse/toque na tela do goleiro para coordenadas canônicas do mundo (wx, wy).
 */
export function pointerToKeeperWorld(
  px: number,
  py: number,
  gr: GoalRect
): { x: number; y: number } {
  const uX = (px - gr.left) / Math.max(1, gr.right - gr.left)
  const uY = (gr.bottom - py) / Math.max(1, gr.bottom - gr.top)
  const worldX = -((uX * 2 - 1) * GOAL_HALF_W)
  return {
    x: Math.max(-GOAL_HALF_W + 0.22, Math.min(GOAL_HALF_W - 0.22, worldX)),
    y: Math.max(0.24, Math.min(GOAL_HEIGHT - 0.14, uY * GOAL_HEIGHT)),
  }
}

export function createOnlineWallState(defs: OnlineWallDefender[]): OnlineWallState[] {
  return defs.map((d) => ({
    ...d,
    jumpY: 0,
    jumpVel: 0,
    hasJumped: false,
    hitFlash: 0,
  }))
}

export function createOnlineBallFromShot(
  ballStart: { x: number; z: number },
  shot: FootballShotPayload,
  wall?: Array<{ z: number }>
): OnlineBallState {
  const wallZ =
    wall && wall.length > 0 ? wall.reduce((sum, d) => sum + d.z, 0) / wall.length : undefined
  return {
    pos: { x: ballStart.x, y: BALL_RADIUS, z: ballStart.z },
    vel: { x: shot.vel.x, y: shot.vel.y, z: shot.vel.z },
    startZ: ballStart.z,
    wallZ,
    spinX: shot.spinX,
    spinY: shot.spinY,
    knucklePhase: shot.knucklePhase,
    kickType: shot.kickType,
    time: 0,
    rotAngle: 0,
    active: true,
    bounced: false,
    touchedWall: false,
    touchedPost: false,
    touchedKeeper: false,
    passedUnderWall: false,
    resolved: false,
    outcome: null,
    isTopCorner: false,
    trail: [{ x: ballStart.x, y: BALL_RADIUS, z: ballStart.z }],
  }
}

export const ONLINE_TIME_SCALE = 1.21

export function checkOnlineGloveSave(
  x: number,
  y: number,
  gloveX: number,
  gloveY: number,
  rx = 0.72,
  ry = 0.52
): 'saved_catch' | 'saved_parry' | null {
  const dx = (x - gloveX) / rx
  const dy = (y - gloveY) / ry
  const d = Math.hypot(dx, dy)
  if (d <= 0.64) return 'saved_catch'
  if (d <= 1.06) return 'saved_parry'
  return null
}

export interface StepOnlineCallbacks {
  onWallHit?: (pos: Vec3, def: OnlineWallState) => void
  onPostHit?: (pos: Vec3) => void
  onGloveSave?: (type: 'saved_catch' | 'saved_parry', pos: Vec3) => void
  onGoalLine?: (isGoal: boolean, isTopCorner: boolean, pos: Vec3) => void
  onResolve?: (outcome: FootballOutcome, isTopCorner: boolean, isUnderWall: boolean) => void
}

export interface StepOnlineOptions {
  checkGloves: boolean
  gloveX: number
  gloveY: number
  holdAtGoalLine?: boolean
  timeScale?: number
}

/**
 * Física determinística compartilhada (ZERO Math.random) para batedor e goleiro.
 */
export function stepOnlineBall(
  dt: number,
  ball: OnlineBallState,
  wall: OnlineWallState[],
  wind: Wind,
  opts: StepOnlineOptions,
  cb: StepOnlineCallbacks
): void {
  const profile = KICK_PROFILES[ball.kickType]
  let remaining = dt * (opts.timeScale ?? ONLINE_TIME_SCALE)

  for (const def of wall) {
    if (def.hitFlash > 0) def.hitFlash = Math.max(0, def.hitFlash - dt * 3.5)
  }

  while (remaining > 0) {
    const h = Math.min(SUBSTEP, remaining)
    remaining -= h

    // 1. Salto determinístico da barreira
    for (const def of wall) {
      if (ball.active && def.willJump && !def.hasJumped && ball.time >= def.jumpDelay) {
        def.hasJumped = true
        def.jumpVel = DEFENDER_JUMP_VEL
      }
      if (def.hasJumped || def.jumpY > 0 || def.jumpVel !== 0) {
        def.jumpVel -= GRAVITY * 1.05 * h
        def.jumpY += def.jumpVel * h
        if (def.jumpY <= 0) {
          def.jumpY = 0
          def.jumpVel = 0
        }
      }
    }

    if (!ball.active) continue

    const prevX = ball.pos.x
    const prevY = ball.pos.y
    const prevZ = ball.pos.z

    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z)
    const drag = AIR_DRAG * speed
    const windHeightFactor = Math.min(1.35, Math.max(0.3, (ball.pos.y - BALL_RADIUS) / 1.8 + 0.3))
    const skipMagnus = ball.bounced || ball.touchedWall || ball.touchedPost || ball.touchedKeeper

    let latAccel = 0
    let dipAccel = 0
    let wobbleX = 0
    let wobbleY = 0

    if (!skipMagnus && speed >= 1.0) {
      latAccel = ball.spinY * speed * 0.044 * getLateralCurveFactor(ball.startZ, ball.pos.z, ball.wallZ)
      if (ball.kickType === 'knuckleball') {
        if (ball.time > 0.25) {
          dipAccel = -profile.dipStrength * Math.min(1, (ball.time - 0.25) / 0.22)
        }
        const env = Math.min(1, ball.time / 0.2) * Math.max(0.25, speed / 30)
        wobbleX = Math.sin(ball.time * 16.5 + ball.knucklePhase) * profile.knuckleWobble * env
        wobbleY = Math.cos(ball.time * 12.2 + ball.knucklePhase * 1.4) * (profile.knuckleWobble * 0.38) * env
      } else if (ball.kickType === 'chip') {
        dipAccel = -profile.dipStrength * 0.52
      } else if (ball.kickType === 'trivela') {
        dipAccel = -profile.dipStrength * 0.35 * Math.min(1, ball.time / 0.3)
      } else if (ball.kickType === 'placed') {
        const topSpin = ball.spinX > 0 ? ball.spinX : profile.dipStrength * 0.72
        dipAccel = -topSpin * Math.min(1, ball.time / 0.14)
      }
    }

    const ax = -drag * ball.vel.x + wind.ax * profile.windSensitivity * windHeightFactor + latAccel + wobbleX
    const ay = -drag * ball.vel.y - GRAVITY + dipAccel + wobbleY
    const az = -drag * ball.vel.z + wind.az * profile.windSensitivity * windHeightFactor

    ball.vel.x += ax * h
    ball.vel.y += ay * h
    ball.vel.z += az * h
    ball.pos.x += ball.vel.x * h
    ball.pos.y += ball.vel.y * h
    ball.pos.z += ball.vel.z * h
    ball.time += h
    ball.rotAngle += (speed * 2.4 + Math.abs(ball.spinY) * 0.9) * h

    // 2. Colisão com o gramado
    if (ball.pos.y <= BALL_RADIUS) {
      ball.pos.y = BALL_RADIUS
      if (ball.vel.y < -1.1) {
        ball.vel.y = -ball.vel.y * (ball.kickType === 'low_driven' ? 0.42 : 0.54)
        ball.vel.x *= 0.86
        ball.vel.z *= 0.86
        ball.bounced = true
      } else {
        ball.vel.y = 0
        ball.vel.x *= 1 - 2.0 * h
        ball.vel.z *= 1 - 2.0 * h
      }
    }

    // 3. Colisão varrida com a barreira (zero bola fantasma!)
    if (!ball.touchedWall && !ball.touchedKeeper && !ball.resolved && wall.length > 0 && ball.vel.z < 0) {
      for (const def of wall) {
        const crossed = prevZ > def.z + 0.08 && ball.pos.z <= def.z + 0.08
        const near = Math.abs(ball.pos.z - def.z) < BALL_RADIUS + 0.16
        if (!crossed && !near) continue

        const denom = Math.max(1e-4, prevZ - ball.pos.z)
        const t = crossed ? Math.max(0, Math.min(1, (prevZ - def.z) / denom)) : 1
        const xAt = prevX + (ball.pos.x - prevX) * t
        const yAt = prevY + (ball.pos.y - prevY) * t

        if (Math.abs(xAt - def.x) < def.width * 0.5 + BALL_RADIUS * 0.78) {
          const bottomY = def.jumpY + 0.03
          const topY = def.jumpY + def.height + 0.05
          if (yAt + BALL_RADIUS * 0.7 < bottomY && def.jumpY > 0.24) {
            ball.passedUnderWall = true
          } else if (yAt + BALL_RADIUS * 0.7 >= bottomY && yAt - BALL_RADIUS * 0.7 <= topY) {
            ball.touchedWall = true
            def.hitFlash = 1
            ball.pos.z = def.z + BALL_RADIUS + 0.14
            const pushSide = xAt >= def.x ? 1 : -1
            ball.vel.x = pushSide * (3.6 + Math.min(3.5, Math.abs(ball.vel.x) * 0.35))
            ball.vel.y = Math.max(2.2, Math.abs(ball.vel.y) * 0.4 + 2.0)
            ball.vel.z = Math.abs(ball.vel.z) * 0.42
            ball.resolved = true
            ball.outcome = 'wall'
            cb.onWallHit?.({ ...ball.pos }, def)
            cb.onResolve?.('wall', false, false)
            break
          }
        }
      }
    }

    // 4. Colisão varrida com as luvas do goleiro (nos planos z=0.20 e z=0.0 onde as luvas são desenhadas!)
    if (
      opts.checkGloves &&
      !ball.touchedKeeper &&
      !ball.touchedWall &&
      !ball.resolved &&
      ball.vel.z < 0 &&
      prevZ >= -0.05 &&
      ball.pos.z <= 0.68
    ) {
      const denom = Math.max(1e-4, prevZ - ball.pos.z)
      let save: 'saved_catch' | 'saved_parry' | null = null
      let xAtSave = ball.pos.x
      for (const saveZ of [0.2, 0.0]) {
        const crossedPlane = prevZ > saveZ && ball.pos.z <= saveZ
        const nearPlane = Math.abs(ball.pos.z - saveZ) <= 0.28
        if (!crossedPlane && !nearPlane) continue
        const t = crossedPlane ? Math.max(0, Math.min(1, (prevZ - saveZ) / denom)) : 1
        const sx = prevX + (ball.pos.x - prevX) * t
        const sy = prevY + (ball.pos.y - prevY) * t
        const res = checkOnlineGloveSave(sx, sy, opts.gloveX, opts.gloveY)
        if (res === 'saved_catch') {
          save = 'saved_catch'
          xAtSave = sx
          break
        }
        if (res === 'saved_parry') {
          save = 'saved_parry'
          xAtSave = sx
        }
      }
      if (save) {
        ball.touchedKeeper = true
        ball.resolved = true
        ball.outcome = save
        if (save === 'saved_catch') {
          ball.active = false
          ball.pos.x = opts.gloveX
          ball.pos.y = opts.gloveY
          ball.pos.z = 0.22
        } else {
          const side = xAtSave >= opts.gloveX ? 1 : -1
          ball.vel.x = side * 7.5
          ball.vel.y = 4.4
          ball.vel.z = 8.2
        }
        cb.onGloveSave?.(save, { ...ball.pos })
        cb.onResolve?.(save, false, false)
        break
      }
    }

    // 5. Colisão 3D exata com traves e travessão (idêntica ao modo offline)
    if (!ball.touchedWall && !ball.touchedKeeper && ball.outcome !== 'goal') {
      const hitDist = POST_RADIUS + BALL_RADIUS
      for (const postX of [-GOAL_HALF_W, GOAL_HALF_W]) {
        const clampedY = Math.max(0, Math.min(GOAL_HEIGHT, ball.pos.y))
        const dx = ball.pos.x - postX
        const dy = ball.pos.y - clampedY
        const dz = ball.pos.z
        const dist = Math.hypot(dx, dy, dz)
        if (dist < hitDist && dist > 1e-4) {
          const nx = dx / dist
          const ny = dy / dist
          const nz = dz / dist
          const vn = ball.vel.x * nx + ball.vel.y * ny + ball.vel.z * nz
          if (vn < 0) {
            const rest = 0.72
            ball.vel.x -= (1 + rest) * vn * nx
            ball.vel.y -= (1 + rest) * vn * ny
            ball.vel.z -= (1 + rest) * vn * nz
            ball.pos.x = postX + nx * (hitDist + 0.01)
            ball.pos.y = clampedY + ny * (hitDist + 0.01)
            ball.pos.z = nz * (hitDist + 0.01)
            ball.touchedPost = true
            cb.onPostHit?.({ ...ball.pos })
          }
        }
      }
      const clampedX = Math.max(-GOAL_HALF_W, Math.min(GOAL_HALF_W, ball.pos.x))
      const dxC = ball.pos.x - clampedX
      const dyC = ball.pos.y - GOAL_HEIGHT
      const dzC = ball.pos.z
      const distC = Math.hypot(dxC, dyC, dzC)
      if (distC < hitDist && distC > 1e-4) {
        const nx = dxC / distC
        const ny = dyC / distC
        const nz = dzC / distC
        const vn = ball.vel.x * nx + ball.vel.y * ny + ball.vel.z * nz
        if (vn < 0) {
          const rest = 0.72
          ball.vel.x -= (1 + rest) * vn * nx
          ball.vel.y -= (1 + rest) * vn * ny
          ball.vel.z -= (1 + rest) * vn * nz
          ball.pos.x = clampedX + nx * (hitDist + 0.01)
          ball.pos.y = GOAL_HEIGHT + ny * (hitDist + 0.01)
          ball.pos.z = nz * (hitDist + 0.01)
          ball.touchedPost = true
          cb.onPostHit?.({ ...ball.pos })
        }
      }
    }

    // 6. Cruzamento da linha do gol (z = 0) — sem zona morta!
    // No cliente do batedor (holdAtGoalLine), segura bolas no alvo em z=0.22 até o resultado oficial do goleiro chegar!
    if (
      opts.holdAtGoalLine &&
      !ball.resolved &&
      ball.vel.z < 0 &&
      prevZ > 0.22 &&
      ball.pos.z <= 0.22
    ) {
      const tTo0 = (prevZ - 0) / Math.max(1e-5, prevZ - ball.pos.z)
      const projX = prevX + (ball.pos.x - prevX) * tTo0
      const projY = prevY + (ball.pos.y - prevY) * tTo0
      const insideX = Math.abs(projX) <= GOAL_HALF_W - BALL_RADIUS * 0.22
      const insideY = projY >= 0 && projY <= GOAL_HEIGHT - BALL_RADIUS * 0.18
      if (insideX && insideY) {
        const isTopCorner = projY >= 1.72 && Math.abs(projX) >= 2.25
        const tHold = (prevZ - 0.22) / Math.max(1e-5, prevZ - ball.pos.z)
        ball.pos.x = prevX + (ball.pos.x - prevX) * tHold
        ball.pos.y = prevY + (ball.pos.y - prevY) * tHold
        ball.pos.z = 0.22
        ball.active = false
        ball.resolved = true
        ball.outcome = 'goal'
        ball.isTopCorner = isTopCorner
        cb.onResolve?.('goal', isTopCorner, ball.passedUnderWall)
        break
      }
    }

    if (!ball.resolved && prevZ > 0 && ball.pos.z <= 0) {
      const denom = Math.max(1e-5, prevZ - ball.pos.z)
      const t = Math.max(0, Math.min(1, prevZ / denom))
      const xAt0 = prevX + (ball.pos.x - prevX) * t
      const yAt0 = prevY + (ball.pos.y - prevY) * t

      const insideX = Math.abs(xAt0) <= GOAL_HALF_W - BALL_RADIUS * 0.22
      const insideY = yAt0 >= 0 && yAt0 <= GOAL_HEIGHT - BALL_RADIUS * 0.18

      if (insideX && insideY) {
        const isTopCorner = yAt0 >= 1.72 && Math.abs(xAt0) >= 2.25
        if (opts.holdAtGoalLine) {
          ball.pos.x = xAt0
          ball.pos.y = yAt0
          ball.pos.z = 0.22
          ball.active = false
          ball.resolved = true
          ball.outcome = 'goal'
          ball.isTopCorner = isTopCorner
          cb.onResolve?.('goal', isTopCorner, ball.passedUnderWall)
          break
        }
        ball.resolved = true
        ball.outcome = 'goal'
        ball.isTopCorner = isTopCorner
        cb.onGoalLine?.(true, isTopCorner, { x: xAt0, y: yAt0, z: 0 })
        cb.onResolve?.('goal', isTopCorner, ball.passedUnderWall)
      } else {
        ball.resolved = true
        ball.outcome = ball.touchedPost ? 'post' : 'miss'
        cb.onGoalLine?.(false, false, { x: xAt0, y: yAt0, z: 0 })
        cb.onResolve?.(ball.outcome, false, false)
      }
    }

    // 7. Contenção da rede para gols marcados
    if (ball.outcome === 'goal' && ball.pos.z < 0) {
      if (ball.pos.z <= -GOAL_DEPTH + BALL_RADIUS) {
        ball.pos.z = -GOAL_DEPTH + BALL_RADIUS
        ball.vel.z = -ball.vel.z * 0.16
        ball.vel.x *= 0.62
        ball.vel.y *= 0.65
      }
      if (ball.pos.x <= -GOAL_HALF_W + BALL_RADIUS) {
        ball.pos.x = -GOAL_HALF_W + BALL_RADIUS
        ball.vel.x = -ball.vel.x * 0.2
        ball.vel.z *= 0.72
      } else if (ball.pos.x >= GOAL_HALF_W - BALL_RADIUS) {
        ball.pos.x = GOAL_HALF_W - BALL_RADIUS
        ball.vel.x = -ball.vel.x * 0.2
        ball.vel.z *= 0.72
      }
      if (ball.pos.y >= GOAL_HEIGHT - BALL_RADIUS) {
        ball.pos.y = GOAL_HEIGHT - BALL_RADIUS
        ball.vel.y = -ball.vel.y * 0.2
        ball.vel.z *= 0.75
      }
    }

    // 8. Fallback se a bola desviou na trave e parou fora do gol
    if (!ball.resolved && ball.touchedPost && (ball.time > 2.2 || (ball.vel.z > 0.5 && ball.pos.z > 1.2))) {
      ball.resolved = true
      ball.outcome = 'post'
      cb.onResolve?.('post', false, false)
    }

    // 9. Timeout físico (chute extremamente fraco)
    if (!ball.resolved && (ball.time > 4.2 || (ball.time > 1.2 && speed < 1.2))) {
      ball.resolved = true
      ball.outcome = ball.touchedPost ? 'post' : 'miss'
      cb.onResolve?.(ball.outcome, false, false)
    }
  }

  const last = ball.trail[ball.trail.length - 1]
  if (!last || Math.hypot(ball.pos.x - last.x, ball.pos.y - last.y, ball.pos.z - last.z) > 0.24) {
    ball.trail.push({ x: ball.pos.x, y: ball.pos.y, z: ball.pos.z })
    if (ball.trail.length > 26) ball.trail.shift()
  }
}
