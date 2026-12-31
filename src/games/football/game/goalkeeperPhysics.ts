import { AIR_DRAG, BALL_RADIUS, GOAL_HALF_W, GOAL_HEIGHT, GRAVITY, KICK_PROFILES } from './constants'
import { getLateralCurveFactor } from './physics'
import type { KickType, Vec3, Wind } from './types'

export interface IncomingBall {
  pos: Vec3
  vel: Vec3
  startX: number
  startZ: number
  targetX: number
  targetY: number
  kickType: KickType
  spinY: number
  knucklePhase: number
  time: number
  rotAngle: number
  active: boolean
  bounced: boolean
  saved: boolean
  saveType: 'catch' | 'parry' | null
  blockedByWall: boolean
  wallCount: number
  wallX: number
  wallZ: number
  wallJumpY: number
  wallJumpVel: number
  wallWillJump: boolean
  wallHasJumped: boolean
  trail: Array<{ x: number; y: number; z: number }>
  speedKmh: number
  speedScale: number
  flightTime: number
}

export function getGoalkeeperSpeedScale(wave: number): number {
  return Math.min(1.52, +(1.04 + Math.max(0, wave - 1) * 0.06).toFixed(2))
}

export type GloveCheckResult = 'catch' | 'parry' | 'miss'

export function getWallHalfWidth(wallCount: number): number {
  if (wallCount <= 0) return 0
  return ((wallCount - 1) * 0.62) / 2 + 0.3
}

function buildCandidateShot(
  kickType: KickType,
  wave: number,
  wind: Wind,
  startX: number,
  startZ: number,
  wallCount: number,
  wallX: number,
  wallZ: number,
  wallWillJump: boolean,
  targetX: number,
  targetY: number,
  spinY: number
): IncomingBall {
  const profile = KICK_PROFILES[kickType]
  const dx = targetX - startX
  const dz = -startZ
  const dist = Math.hypot(dx, dz)

  const baseSpeed =
    kickType === 'chip'
      ? 14.2 + Math.min(2.6, (wave - 1) * 0.55)
      : kickType === 'low_driven'
      ? 21.8 + Math.min(4.8, (wave - 1) * 1.0)
      : kickType === 'knuckleball'
      ? 22.8 + Math.min(5.0, (wave - 1) * 0.95)
      : 19.4 + Math.min(4.8, (wave - 1) * 1.05)

  const flightTime = Math.max(0.68, dist / (baseSpeed * 0.94))
  const dragComp = 1 + Math.min(0.24, AIR_DRAG * baseSpeed * flightTime * 0.42)

  const avgLatAccel = spinY * baseSpeed * 0.044 * 0.56 + wind.ax * profile.windSensitivity * 0.55
  const vx =
    ((dx - 0.5 * avgLatAccel * flightTime * flightTime) / flightTime) *
    (1 + Math.min(0.18, AIR_DRAG * baseSpeed * flightTime * 0.35))
  const vz = (dz / flightTime) * dragComp

  let extraDip = 0
  if (kickType === 'knuckleball') extraDip = profile.dipStrength * 0.34
  else if (kickType === 'chip') extraDip = profile.dipStrength * 0.52
  else if (kickType === 'trivela') extraDip = profile.dipStrength * 0.35 * 0.65
  else if (kickType === 'placed') extraDip = profile.dipStrength * 0.65

  let vy = (targetY - BALL_RADIUS + 0.5 * (GRAVITY + extraDip) * flightTime * flightTime) / flightTime
  if (kickType === 'placed') {
    vy *= 1 + Math.min(0.08, AIR_DRAG * baseSpeed * flightTime * 0.14)
  }
  if (kickType === 'low_driven') {
    vy = Math.max(0.35, Math.min(vy, 1.55))
  }

  const speedScale = getGoalkeeperSpeedScale(wave)
  return {
    pos: { x: startX, y: BALL_RADIUS, z: startZ },
    vel: { x: vx, y: vy, z: vz },
    startX,
    startZ,
    targetX,
    targetY,
    kickType,
    spinY,
    knucklePhase: Math.random() * Math.PI * 2,
    time: 0,
    rotAngle: 0,
    active: true,
    bounced: false,
    saved: false,
    saveType: null,
    blockedByWall: false,
    wallCount,
    wallX,
    wallZ,
    wallJumpY: 0,
    wallJumpVel: 0,
    wallWillJump,
    wallHasJumped: false,
    trail: [{ x: startX, y: BALL_RADIUS, z: startZ }],
    speedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6 * speedScale),
    speedScale,
    flightTime,
  }
}

function dryRunValidatesShot(candidate: IncomingBall, wind: Wind): boolean {
  const sim: IncomingBall = {
    ...candidate,
    pos: { ...candidate.pos },
    vel: { ...candidate.vel },
    trail: [],
  }
  for (let i = 0; i < 200; i++) {
    stepIncomingBall(1 / 60, sim, wind)
    if (sim.blockedByWall) return false
    if (sim.pos.z <= 0) {
      return (
        Math.abs(sim.pos.x) <= GOAL_HALF_W - 0.16 &&
        sim.pos.y >= BALL_RADIUS * 0.8 &&
        sim.pos.y <= GOAL_HEIGHT - 0.1
      )
    }
  }
  return false
}

export function createIncomingShot(wave: number, wind: Wind): IncomingBall {
  let pool: KickType[] = ['placed', 'chip']
  if (wave >= 2) pool = ['placed', 'trivela', 'low_driven', 'chip']
  if (wave >= 3) pool = ['placed', 'trivela', 'low_driven', 'chip', 'knuckleball']

  const kickType = pool[Math.floor(Math.random() * pool.length)]
  const startZ = kickType === 'knuckleball' ? 23 + Math.random() * 4 : 18 + Math.random() * 5
  const startX = (Math.random() * 2 - 1) * (wave >= 2 ? 6.5 : 3.8)
  const wallCount = wave === 1 ? 3 : wave === 2 ? 4 : Math.random() > 0.45 ? 5 : 4

  // Barreira sempre posicionada realisticamente a 9.15m da bola rumo à trave mais próxima
  const nearPostX = startX >= 0 ? 1.85 : -1.85
  const wdx = nearPostX - startX
  const wdz = -startZ
  const wDist = Math.hypot(wdx, wdz) || 1
  const wallDist = Math.min(9.15, wDist * 0.52)
  const wallX = startX + (wdx / wDist) * wallDist
  const wallZ = Math.max(4.5, startZ + (wdz / wDist) * wallDist)
  const openSide = startX >= 0 ? -1 : 1
  const wallWillJump = kickType === 'low_driven' ? true : Math.random() < 0.45

  // Testa até 28 trajetórias candidatas para garantir que a bola contorne, passe por cima ou por baixo — NUNCA por dentro!
  for (let attempt = 0; attempt < 28; attempt++) {
    let targetX: number
    let targetY: number
    let spinY = 0

    if (kickType === 'chip') {
      // Por cima da barreira (caindo no gol!)
      targetX = (Math.random() * 2 - 1) * (GOAL_HALF_W - 0.55)
      targetY = 0.85 + Math.random() * 1.15
    } else if (kickType === 'low_driven') {
      // Rasteira por baixo dos pés da barreira que salta
      targetX =
        attempt < 14
          ? wallX + (Math.random() - 0.5) * 2.2
          : openSide * (1.2 + Math.random() * 2.0)
      targetX = Math.max(-GOAL_HALF_W + 0.4, Math.min(GOAL_HALF_W - 0.4, targetX))
      targetY = 0.24 + Math.random() * 0.14
    } else if (kickType === 'trivela') {
      targetX = openSide * (0.4 + Math.random() * (GOAL_HALF_W - 0.85))
      targetY = 0.6 + Math.random() * (GOAL_HEIGHT - 0.82)
      spinY = openSide * (4.4 + Math.min(2.2, wave * 0.4))
    } else if (kickType === 'knuckleball') {
      targetX = openSide * (0.3 + Math.random() * (GOAL_HALF_W - 0.8))
      targetY = 0.75 + Math.random() * (GOAL_HEIGHT - 1.0)
    } else {
      // Colocado: alterna chutes por cima da barreira com chutes contornando o lado aberto
      if (attempt < 10) {
        targetX = (Math.random() * 2 - 1) * (GOAL_HALF_W - 0.75)
        targetY = 1.2 + Math.random() * (GOAL_HEIGHT - 1.48)
        spinY = openSide * (1.8 + Math.random() * 1.4)
      } else {
        targetX = openSide * (0.5 + Math.random() * (GOAL_HALF_W - 0.9))
        targetY = 0.55 + Math.random() * (GOAL_HEIGHT - 0.82)
        spinY = openSide * (2.6 + Math.random() * 1.6)
      }
    }

    const cand = buildCandidateShot(
      kickType,
      wave,
      wind,
      startX,
      startZ,
      wallCount,
      wallX,
      wallZ,
      wallWillJump,
      targetX,
      targetY,
      spinY
    )
    if (dryRunValidatesShot(cand, wind)) {
      return cand
    }
  }

  // Fallback determinístico pelo lado aberto do gol (sempre passa livre da barreira!)
  const fallback = buildCandidateShot(
    'placed',
    wave,
    wind,
    startX,
    startZ,
    wallCount,
    wallX,
    wallZ,
    false,
    openSide * (GOAL_HALF_W - 1.05),
    1.25,
    openSide * 2.2
  )
  return fallback
}

export function stepIncomingBall(dt: number, ball: IncomingBall, wind: Wind): void {
  if (!ball.active) return
  const profile = KICK_PROFILES[ball.kickType]
  const scaledDt = dt * (ball.speedScale || 1)
  const sub = Math.max(4, Math.ceil(scaledDt / (1 / 240)))
  const h = scaledDt / sub

  for (let i = 0; i < sub; i++) {
    // Salto da barreira começa cedo para permitir bolas rasteiras passarem de fato por baixo!
    if (ball.wallWillJump && !ball.wallHasJumped && ball.time >= 0.01) {
      ball.wallHasJumped = true
      ball.wallJumpVel = 3.95
    }
    if (ball.wallHasJumped || ball.wallJumpY > 0 || ball.wallJumpVel !== 0) {
      ball.wallJumpVel -= GRAVITY * 1.05 * h
      ball.wallJumpY += ball.wallJumpVel * h
      if (ball.wallJumpY <= 0) {
        ball.wallJumpY = 0
        ball.wallJumpVel = 0
      }
    }

    if (!ball.active) break
    const prevX = ball.pos.x
    const prevY = ball.pos.y
    const prevZ = ball.pos.z

    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z)
    const drag = AIR_DRAG * speed
    const wh = Math.min(1.3, Math.max(0.35, (ball.pos.y - BALL_RADIUS) / 1.8 + 0.35))

    let latAccel = 0
    let dipAccel = 0
    if (!ball.bounced && !ball.saved && !ball.blockedByWall) {
      latAccel = ball.spinY * speed * 0.044 * getLateralCurveFactor(ball.startZ, ball.pos.z, ball.wallZ)
      if (ball.kickType === 'knuckleball') {
        if (ball.time > 0.25) {
          dipAccel = -profile.dipStrength * Math.min(1, (ball.time - 0.25) / 0.22)
        }
        const env = Math.min(1, ball.time / 0.2) * Math.max(0.25, speed / 30)
        latAccel += Math.sin(ball.time * 15.5 + ball.knucklePhase) * (profile.knuckleWobble * 0.65) * env
      } else if (ball.kickType === 'chip') {
        dipAccel = -profile.dipStrength * 0.52
      } else if (ball.kickType === 'trivela') {
        dipAccel = -profile.dipStrength * 0.35 * Math.min(1, ball.time / 0.3)
      } else if (ball.kickType === 'placed') {
        dipAccel = -profile.dipStrength * 0.68 * Math.min(1, ball.time / 0.14)
      }
    }

    const ax = -drag * ball.vel.x + wind.ax * profile.windSensitivity * wh + latAccel
    const ay = -drag * ball.vel.y - GRAVITY + dipAccel
    const az = -drag * ball.vel.z + wind.az * profile.windSensitivity * wh

    ball.vel.x += ax * h
    ball.vel.y += ay * h
    ball.vel.z += az * h
    ball.pos.x += ball.vel.x * h
    ball.pos.y += ball.vel.y * h
    ball.pos.z += ball.vel.z * h
    ball.time += h
    ball.rotAngle += speed * 2.3 * h

    // Colisão real com a barreira (nenhuma bola atravessa os zagueiros!)
    if (
      !ball.blockedByWall &&
      !ball.saved &&
      ball.wallCount > 0 &&
      prevZ > ball.wallZ &&
      ball.pos.z <= ball.wallZ
    ) {
      const tCross = (prevZ - ball.wallZ) / Math.max(1e-4, prevZ - ball.pos.z)
      const xAtWall = prevX + (ball.pos.x - prevX) * tCross
      const yAtWall = prevY + (ball.pos.y - prevY) * tCross
      const halfW = getWallHalfWidth(ball.wallCount)
      const insideX = Math.abs(xAtWall - ball.wallX) <= halfW + BALL_RADIUS * 0.65
      const bottomY = ball.wallJumpY + 0.04
      const topY = ball.wallJumpY + 1.84
      const insideY = yAtWall + BALL_RADIUS * 0.72 >= bottomY && yAtWall - BALL_RADIUS * 0.72 <= topY
      if (insideX && insideY) {
        ball.blockedByWall = true
        ball.pos.z = ball.wallZ + BALL_RADIUS + 0.1
        ball.vel.x = (xAtWall >= ball.wallX ? 1 : -1) * (3.5 + Math.random() * 2.5)
        ball.vel.y = Math.max(2.2, Math.abs(ball.vel.y) * 0.4 + 2.0)
        ball.vel.z = Math.abs(ball.vel.z) * 0.42
      }
    }

    if (ball.pos.y <= BALL_RADIUS) {
      ball.pos.y = BALL_RADIUS
      if (ball.vel.y < -0.9) {
        ball.vel.y = -ball.vel.y * 0.52
        ball.bounced = true
      } else {
        ball.vel.y = 0
      }
    }
  }

  const last = ball.trail[ball.trail.length - 1]
  if (!last || Math.hypot(ball.pos.x - last.x, ball.pos.y - last.y, ball.pos.z - last.z) > 0.24) {
    ball.trail.push({ x: ball.pos.x, y: ball.pos.y, z: ball.pos.z })
    if (ball.trail.length > 24) ball.trail.shift()
  }
}

export function checkGloveSave(
  ballPos: Vec3,
  gloveX: number,
  gloveY: number,
  rx = 0.62,
  ry = 0.44
): GloveCheckResult {
  const dx = (ballPos.x - gloveX) / rx
  const dy = (ballPos.y - gloveY) / ry
  const d = Math.hypot(dx, dy)
  if (d <= 0.62) return 'catch'
  if (d <= 1.05) return 'parry'
  return 'miss'
}
