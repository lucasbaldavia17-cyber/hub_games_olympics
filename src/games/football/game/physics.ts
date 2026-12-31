import {
  AIR_DRAG,
  BALL_RADIUS,
  DEFENDER_GAP,
  DEFENDER_HEIGHT,
  DEFENDER_JUMP_VEL,
  DEFENDER_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  KICK_PROFILES,
  POST_RADIUS,
  SUBSTEP,
  WALL_DISTANCE,
} from './constants'
import { aimTargetFromNormalized } from './projection'
import type {
  BallState,
  BoxMarker,
  GoalkeeperState,
  KickType,
  SituationType,
  TacticalEvaluation,
  TargetBullseye,
  Teammate,
  Vec3,
  WallDefender,
  Wind,
} from './types'

export interface LaunchParams {
  vel: Vec3
  spinX: number
  spinY: number
  knucklePhase: number
  speedKmh: number
  targetX: number
  targetY: number
  targetZ: number
  flightTime: number
}

export interface PhysicsEvents {
  onGroundBounce?: (pos: Vec3, intensity: number) => void
  onWallHit?: (defender: WallDefender, pos: Vec3, intensity: number) => void
  onPassedUnderWall?: (pos: Vec3) => void
  onPassedOverWall?: (pos: Vec3) => void
  onPostHit?: (pos: Vec3, intensity: number, isCrossbar: boolean) => void
  onKeeperSave?: (pos: Vec3, parried: boolean, intensity: number) => void
  onTeammateFinish?: (teammate: Teammate, finishType: 'header' | 'volley' | 'tap_in', pos: Vec3) => void
  onMarkerClear?: (marker: BoxMarker, pos: Vec3) => void
  onGoalLineCross?: (pos: Vec3, isInsideGoal: boolean) => void
  onTargetHit?: (target: TargetBullseye, pos: Vec3) => void
  onNetHit?: (pos: Vec3, side: 'back' | 'left' | 'right' | 'top', strength: number) => void
}

const NEUTRAL_TACTICAL: TacticalEvaluation = {
  rating: 'neutral',
  synergyScore: 0,
  title: 'Cobrança Equilibrada',
  reason: '',
  precisionBonus: 0,
  keeperDelayMod: 0,
  finishQuality: 0.95,
  bonusPoints: 0,
}

export function createWind(speed: number, angleDeg: number): Wind {
  const rad = (angleDeg * Math.PI) / 180
  const accelBase = speed * 0.44
  return {
    speed,
    angleDeg,
    ax: Math.sin(rad) * accelBase,
    az: -Math.cos(rad) * accelBase * 0.65,
  }
}

export function createWallDefenders(
  ballPos: { x: number; z: number },
  wallCount: number,
  jumpChance: number
): WallDefender[] {
  if (wallCount <= 0) return []

  const nearPostX = ballPos.x >= 0 ? GOAL_HALF_W * 0.58 : -GOAL_HALF_W * 0.58
  const dx = nearPostX - ballPos.x
  const dz = 0 - ballPos.z
  const dist = Math.hypot(dx, dz) || 1
  const wallDist = Math.min(WALL_DISTANCE, dist * 0.52)

  const ux = dx / dist
  const uz = dz / dist
  const cx = ballPos.x + ux * wallDist
  const cz = ballPos.z + uz * wallDist

  const sideBias = ballPos.x >= 0 ? 0.22 : -0.22
  const centerX = cx + sideBias

  const defenders: WallDefender[] = []
  const jerseys = [4, 5, 2, 8, 6]

  // Em cobranças laterais, alinha os zagueiros perpendicularmente ao chute
  const perpX = -uz
  const perpZ = ux

  for (let i = 0; i < wallCount; i++) {
    const offsetIndex = i - (wallCount - 1) / 2
    const x = centerX + perpX * (offsetIndex * DEFENDER_GAP)
    const z = cz + perpZ * (offsetIndex * DEFENDER_GAP) + Math.abs(offsetIndex) * 0.03
    const willJump = Math.random() < jumpChance
    defenders.push({
      x,
      z,
      width: DEFENDER_WIDTH,
      height: DEFENDER_HEIGHT + (i % 2 === 0 ? 0.03 : -0.02),
      jumpY: 0,
      jumpVel: 0,
      willJump,
      jumpDelay: 0.01 + (i % 3) * 0.015,
      hasJumped: false,
      jerseyNumber: jerseys[i % jerseys.length],
      hitFlash: 0,
      lean: 0,
    })
  }

  return defenders
}

export function createTeammatesAndMarkers(
  situation: SituationType,
  ballStart: { x: number; z: number }
): { teammates: Teammate[]; markers: BoxMarker[] } {
  const side = ballStart.x >= 0 ? 1 : -1

  if (situation === 'cross') {
    const tm1: Teammate = {
      id: 'tm-9',
      jerseyNumber: 9,
      role: 'striker',
      startX: -side * 0.3,
      startZ: 11.4,
      targetX: -side * 0.15,
      targetZ: 5.5,
      x: -side * 0.3,
      y: 0,
      z: 11.4,
      jumpY: 0,
      jumpVel: 0,
      runProgress: 0,
      finishType: null,
      hasFinished: false,
      hitFlash: 0,
    }
    const tm2: Teammate = {
      id: 'tm-11',
      jerseyNumber: 11,
      role: 'winger',
      startX: -side * 2.8,
      startZ: 10.2,
      targetX: -side * 2.35,
      targetZ: 4.3,
      x: -side * 2.8,
      y: 0,
      z: 10.2,
      jumpY: 0,
      jumpVel: 0,
      runProgress: 0,
      finishType: null,
      hasFinished: false,
      hitFlash: 0,
    }
    const m1: BoxMarker = {
      id: 'mk-3',
      startX: -side * 0.9,
      startZ: 10.1,
      targetX: -side * 0.75,
      targetZ: 4.9,
      x: -side * 0.9,
      z: 10.1,
      jumpY: 0,
      jumpVel: 0,
      jerseyNumber: 3,
      hitFlash: 0,
    }
    const m2: BoxMarker = {
      id: 'mk-14',
      startX: -side * 3.3,
      startZ: 9.0,
      targetX: -side * 2.9,
      targetZ: 3.9,
      x: -side * 3.3,
      z: 9.0,
      jumpY: 0,
      jumpVel: 0,
      jerseyNumber: 14,
      hitFlash: 0,
    }
    return { teammates: [tm1, tm2], markers: [m1, m2] }
  }

  if (situation === 'tight_angle') {
    const tm1: Teammate = {
      id: 'tm-9',
      jerseyNumber: 9,
      role: 'striker',
      startX: -side * 0.4,
      startZ: 9.8,
      targetX: -side * 0.5,
      targetZ: 4.4,
      x: -side * 0.4,
      y: 0,
      z: 9.8,
      jumpY: 0,
      jumpVel: 0,
      runProgress: 0,
      finishType: null,
      hasFinished: false,
      hitFlash: 0,
    }
    const m1: BoxMarker = {
      id: 'mk-3',
      startX: -side * 1.15,
      startZ: 8.6,
      targetX: -side * 1.25,
      targetZ: 3.9,
      x: -side * 1.15,
      z: 8.6,
      jumpY: 0,
      jumpVel: 0,
      jerseyNumber: 3,
      hitFlash: 0,
    }
    return { teammates: [tm1], markers: [m1] }
  }

  return { teammates: [], markers: [] }
}

export function createGoalkeeper(
  ballPos: { x: number; z: number },
  skill: number,
  recentShotZones: number[],
  situation: SituationType = 'direct'
): GoalkeeperState {
  const baseSide = ballPos.x >= 0 ? -1 : 1
  const absRatio = Math.min(1, Math.abs(ballPos.x) / 9)
  let baseX = baseSide * (0.45 + absRatio * 1.15)
  if (situation === 'cross') {
    // Em cruzamentos, goleiro se posiciona mais próximo do centro/1º pau
    baseX = -baseSide * 0.55
  }

  let leanBias = 0
  if (recentShotZones.length >= 2 && situation !== 'cross') {
    const lastTwo = recentShotZones.slice(-2)
    if (lastTwo[0] === lastTwo[1] && lastTwo[0] !== 0) {
      leanBias = lastTwo[0] * 0.42
    }
  }

  const startX = Math.max(-2.1, Math.min(2.1, baseX + leanBias))

  return {
    x: startX,
    y: 0,
    z: situation === 'cross' ? 0.55 : 0.28,
    startX,
    targetX: startX,
    targetY: 0.9,
    diveProgress: 0,
    diving: false,
    diveDir: 0,
    diveHeight: 'mid',
    reactionTimer: 0.16 + (1 - skill) * 0.28,
    reacted: false,
    reachX: 0.68 + skill * 0.34,
    reachY: 1.65 + skill * 0.35,
    leanBias,
    gloveFlash: 0,
    predictedX: startX,
    predictedY: 0.9,
    skill,
  }
}

export function computeLaunchParams(
  kickType: KickType,
  aimNorm: number,
  heightNorm: number,
  curveNorm: number,
  tactical: TacticalEvaluation,
  situation: SituationType,
  ballStart: { x: number; z: number }
): LaunchParams {
  const profile = KICK_PROFILES[kickType]
  const rawTarget = aimTargetFromNormalized(aimNorm, heightNorm, situation, ballStart)

  // Imprecisão realística apenas quando a combinação é inadequada (`poor`)
  let jitterX = 0
  let jitterY = 0
  if (tactical.rating === 'poor' && situation !== 'cross') {
    jitterX = (Math.random() - 0.5) * 0.9
    jitterY = (Math.random() - 0.5) * 0.45
  } else if (tactical.rating === 'poor' && situation === 'cross') {
    jitterX = (Math.random() - 0.5) * 1.15
    jitterY = (Math.random() - 0.5) * 0.55
  }

  const targetX = rawTarget.x + jitterX
  const targetZ = rawTarget.z
  const dx = targetX - ballStart.x
  const dz = targetZ - ballStart.z
  const dist = Math.hypot(dx, dz)

  const clampedH = Math.max(0, Math.min(1, heightNorm))
  const [minSpd, maxSpd] = profile.speedRange
  let speedBase = minSpd + (maxSpd - minSpd) * (0.35 + clampedH * 0.65)

  // Bônus sutil de saída limpa em combinações táticas excelentes
  if (tactical.rating === 'masterclass') speedBase *= 1.045
  if (situation === 'long_range' && kickType === 'knuckleball') speedBase *= 1.06
  if (situation === 'long_range' && kickType === 'chip') speedBase *= 0.86

  const distFactor = Math.max(0.88, Math.min(1.06, dist / 22))
  const speed = speedBase * distFactor

  const flightTime = Math.max(0.4, dist / (speed * 0.93))
  const dragComp = 1 + Math.min(0.28, AIR_DRAG * speed * flightTime * 0.42)
  let vx = (dx / flightTime) * dragComp
  let vz = (dz / flightTime) * dragComp

  let targetY = rawTarget.y + jitterY
  let vy = 0
  let spinX = 0
  let spinY = curveNorm * profile.magnusMultiplier * 6.0

  if (kickType === 'low_driven') {
    const lowCap = profile.maxHeightCap ?? 0.34
    targetY = BALL_RADIUS + Math.min(0.12, clampedH * 0.14)
    const tWall = Math.min(flightTime * 0.6, WALL_DISTANCE / Math.max(10, Math.abs(vz)))
    const maxVyAtWall = (lowCap - BALL_RADIUS + 0.5 * GRAVITY * tWall * tWall) / tWall
    const rawVy = (targetY - BALL_RADIUS + 0.5 * GRAVITY * flightTime * flightTime) / flightTime
    vy = Math.max(0.35, Math.min(rawVy, maxVyAtWall * 0.9))
    spinX = -4.0
    spinY = curveNorm * profile.magnusMultiplier * 6.0
  } else if (kickType === 'chip') {
    targetY =
      situation === 'cross'
        ? Math.max(0.85, Math.min(2.65, rawTarget.y + jitterY))
        : Math.max(0.55, Math.min(GOAL_HEIGHT - 0.12, 0.35 + clampedH * (GOAL_HEIGHT - 0.22)))
    const effectiveGravity = GRAVITY + profile.dipStrength * 0.52
    const minApexTime = Math.max(flightTime, (situation === 'cross' ? 0.98 : 1.24) + Math.max(0, dist - 18) * 0.024)
    const chipTime = Math.max(flightTime, minApexTime)
    vx = (dx / chipTime) * dragComp
    vz = (dz / chipTime) * dragComp
    vy =
      ((targetY - BALL_RADIUS + 0.5 * effectiveGravity * chipTime * chipTime) / chipTime) *
      (1 + Math.min(0.09, AIR_DRAG * speed * chipTime * 0.16))
    spinX = -10.5
    spinY = curveNorm * profile.magnusMultiplier * 6.2
    return {
      vel: { x: vx, y: vy, z: vz },
      spinX,
      spinY,
      knucklePhase: 0,
      speedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6),
      targetX,
      targetY,
      targetZ,
      flightTime: chipTime,
    }
  } else if (kickType === 'knuckleball') {
    targetY = Math.max(0.5, Math.min(GOAL_HEIGHT + 0.45, 0.35 + clampedH * (GOAL_HEIGHT + 0.18) + jitterY))
    const avgExtraDip = profile.dipStrength * 0.34
    vy = (targetY - BALL_RADIUS + 0.5 * (GRAVITY + avgExtraDip) * flightTime * flightTime) / flightTime
    spinX = 1.5
    spinY = curveNorm * profile.magnusMultiplier * 5.0
  } else if (kickType === 'trivela') {
    targetY =
      situation === 'cross'
        ? Math.max(0.55, Math.min(2.45, rawTarget.y + jitterY))
        : Math.max(0.35, Math.min(GOAL_HEIGHT + 0.42, rawTarget.y + jitterY))
    const effG = GRAVITY + profile.dipStrength * 0.35
    vy = (targetY - BALL_RADIUS + 0.5 * effG * flightTime * flightTime) / flightTime
    spinX = 6.5
    spinY = curveNorm * profile.magnusMultiplier * 6.2
  } else {
    // Colocado: efeito top-spin realista que sobe sobre a barreira e cai abaixo do travessão!
    targetY =
      situation === 'cross'
        ? Math.max(0.55, Math.min(2.55, rawTarget.y + jitterY))
        : Math.max(0.32, Math.min(GOAL_HEIGHT + 0.48, rawTarget.y + jitterY))
    spinX = profile.dipStrength * (0.38 + 0.72 * clampedH)
    const effG = GRAVITY + spinX * 0.92
    vy =
      ((targetY - BALL_RADIUS + 0.5 * effG * flightTime * flightTime) / flightTime) *
      (1 + Math.min(0.08, AIR_DRAG * speed * flightTime * 0.14))
    spinY = curveNorm * profile.magnusMultiplier * 5.8
  }

  return {
    vel: { x: vx, y: vy, z: vz },
    spinX,
    spinY,
    knucklePhase: Math.random() * Math.PI * 2,
    speedKmh: Math.round(Math.hypot(vx, vy, vz) * 3.6),
    targetX,
    targetY,
    targetZ,
    flightTime,
  }
}

export function estimateWallZ(startZ: number): number {
  return Math.max(2.5, startZ - Math.min(WALL_DISTANCE, startZ * 0.52))
}

/**
 * Fator de efeito lateral (curva Magnus):
 * - Antes da barreira (currentZ >= wallZ): 0 (a bola segue 100% reta por fora ou sobre a barreira)
 * - Após passar da barreira (currentZ < wallZ): rampa C¹ suave nos primeiros 35% do trecho restante
 *   com ganho forte (3.4x) para permitir curvas estilo Roberto Carlos de volta para dentro do gol.
 */
export function getLateralCurveFactor(startZ: number, currentZ: number, wallZ?: number): number {
  const wz = wallZ !== undefined && wallZ > 0.5 ? wallZ : estimateWallZ(startZ)
  if (currentZ >= wz) return 0
  const postDist = Math.max(2.5, wz)
  const u = Math.max(0, Math.min(1, (wz - currentZ) / postDist))
  // Rampa C¹ gradual nos primeiros 35% do trecho pós-barreira: zero tranco e curva forte de volta pro gol
  const r = Math.min(1, u / 0.35)
  const smooth = r * r * (3 - 2 * r)
  return smooth * 3.4
}

function getMagnusAccel(ball: BallState): Vec3 {
  const profile = KICK_PROFILES[ball.kickType]
  const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z)
  if (speed < 1.0) return { x: 0, y: 0, z: 0 }

  const curveFactor = getLateralCurveFactor(ball.startZ ?? 20, ball.pos.z, ball.wallZ)
  const lateralAccel = ball.spinY * speed * 0.044 * curveFactor

  let dipAccel = 0
  if (ball.kickType === 'knuckleball') {
    if (ball.time > 0.25) {
      const ramp = Math.min(1, (ball.time - 0.25) / 0.22)
      dipAccel = -profile.dipStrength * ramp
    }
  } else if (ball.kickType === 'chip') {
    dipAccel = -profile.dipStrength * 0.52
  } else if (ball.kickType === 'trivela') {
    dipAccel = -profile.dipStrength * 0.35 * Math.min(1, ball.time / 0.3)
  } else if (ball.kickType === 'placed') {
    const topSpin = ball.spinX > 0 ? ball.spinX : profile.dipStrength * 0.72
    dipAccel = -topSpin * Math.min(1, ball.time / 0.14)
  }

  let wobbleX = 0
  let wobbleY = 0
  if (
    ball.kickType === 'knuckleball' &&
    !ball.bounced &&
    !ball.touchedPost &&
    !ball.touchedWall &&
    !ball.touchedTeammate
  ) {
    const wobbleEnv = Math.min(1, ball.time / 0.2) * Math.max(0.25, speed / 30)
    wobbleX = Math.sin(ball.time * 16.5 + ball.knucklePhase) * profile.knuckleWobble * wobbleEnv
    wobbleY = Math.cos(ball.time * 12.2 + ball.knucklePhase * 1.4) * (profile.knuckleWobble * 0.38) * wobbleEnv
  }

  return { x: lateralAccel + wobbleX, y: dipAccel + wobbleY, z: 0 }
}

function predictBallAtZ(ball: BallState, targetZ: number, wind: Wind): { x: number; y: number } {
  const sim: BallState = {
    ...ball,
    pos: { ...ball.pos },
    vel: { ...ball.vel },
    trail: [],
  }
  const profile = KICK_PROFILES[sim.kickType]
  const step = 0.025
  for (let i = 0; i < 65; i++) {
    if (sim.pos.z <= targetZ) break
    const spd = Math.hypot(sim.vel.x, sim.vel.y, sim.vel.z)
    const drag = AIR_DRAG * spd
    const heightWind = Math.min(1.3, Math.max(0.35, sim.pos.y / 2.2))
    const mag = sim.touchedTeammate ? { x: 0, y: 0, z: 0 } : getMagnusAccel(sim)
    const ax = -drag * sim.vel.x + wind.ax * profile.windSensitivity * heightWind + mag.x
    const ay = -drag * sim.vel.y - GRAVITY + mag.y
    const az = -drag * sim.vel.z + wind.az * profile.windSensitivity * heightWind
    sim.vel.x += ax * step
    sim.vel.y += ay * step
    sim.vel.z += az * step
    sim.pos.x += sim.vel.x * step
    sim.pos.y = Math.max(BALL_RADIUS, sim.pos.y + sim.vel.y * step)
    sim.pos.z += sim.vel.z * step
    sim.time += step
  }
  return { x: sim.pos.x, y: sim.pos.y }
}

export function stepPhysics(
  dt: number,
  ball: BallState,
  wall: WallDefender[],
  keeper: GoalkeeperState,
  wind: Wind,
  targets: TargetBullseye[],
  goalAlreadyScored: boolean,
  events: PhysicsEvents,
  teammates: Teammate[] = [],
  markers: BoxMarker[] = [],
  tactical: TacticalEvaluation = NEUTRAL_TACTICAL
): { crossedGoalLine: boolean; isGoalNow: boolean } {
  let crossedGoalLine = false
  let isGoalNow = false

  for (const def of wall) {
    if (def.hitFlash > 0) def.hitFlash = Math.max(0, def.hitFlash - dt * 3.5)
  }
  for (const tm of teammates) {
    if (tm.hitFlash > 0) tm.hitFlash = Math.max(0, tm.hitFlash - dt * 3.0)
  }
  for (const mk of markers) {
    if (mk.hitFlash > 0) mk.hitFlash = Math.max(0, mk.hitFlash - dt * 3.0)
  }
  if (keeper.gloveFlash > 0) keeper.gloveFlash = Math.max(0, keeper.gloveFlash - dt * 3.5)

  const profile = KICK_PROFILES[ball.kickType]
  let remaining = dt

  while (remaining > 0) {
    const h = Math.min(SUBSTEP, remaining)
    remaining -= h

    // 1. Pulo da barreira
    for (const def of wall) {
      if (ball.active && def.willJump && !def.hasJumped && ball.time >= def.jumpDelay) {
        def.hasJumped = true
        def.jumpVel = DEFENDER_JUMP_VEL + (Math.random() - 0.5) * 0.25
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

    // 2. Corrida e salto dos companheiros e marcadores na área
    if (ball.active) {
      for (const tm of teammates) {
        if (!tm.hasFinished && tm.runProgress < 1) {
          tm.runProgress = Math.min(1, tm.runProgress + h * 1.38)
          const ease = 1 - Math.pow(1 - tm.runProgress, 1.6)
          tm.x = tm.startX + (tm.targetX - tm.startX) * ease
          tm.z = tm.startZ + (tm.targetZ - tm.startZ) * ease
        }
        if (tm.jumpY > 0 || tm.jumpVel !== 0) {
          tm.jumpVel -= GRAVITY * 1.1 * h
          tm.jumpY += tm.jumpVel * h
          if (tm.jumpY <= 0) {
            tm.jumpY = 0
            tm.jumpVel = 0
          }
        }
      }
      for (const mk of markers) {
        const refProgress = teammates[0]?.runProgress ?? 0
        if (!ball.touchedMarker && refProgress > 0) {
          const ease = 1 - Math.pow(1 - refProgress, 1.7)
          mk.x = mk.startX + (mk.targetX - mk.startX) * ease
          mk.z = mk.startZ + (mk.targetZ - mk.startZ) * ease
        }
        if (mk.jumpY > 0 || mk.jumpVel !== 0) {
          mk.jumpVel -= GRAVITY * 1.1 * h
          mk.jumpY += mk.jumpVel * h
          if (mk.jumpY <= 0) {
            mk.jumpY = 0
            mk.jumpVel = 0
          }
        }
      }
    }

    if (!ball.active) continue

    const prevX = ball.pos.x
    const prevY = ball.pos.y
    const prevZ = ball.pos.z
    const speed = Math.hypot(ball.vel.x, ball.vel.y, ball.vel.z)
    const dragFactor = AIR_DRAG * speed

    const windHeightFactor = Math.min(1.35, Math.max(0.3, (ball.pos.y - BALL_RADIUS) / 1.8 + 0.3))
    const windSens = profile.windSensitivity

    const magnus = getMagnusAccel(ball)
    const skipMagnus = ball.bounced || ball.touchedWall || ball.touchedTeammate || ball.touchedMarker

    const ax =
      -dragFactor * ball.vel.x +
      wind.ax * windSens * windHeightFactor +
      (skipMagnus ? 0 : magnus.x)
    const ay = -dragFactor * ball.vel.y - GRAVITY + (skipMagnus ? 0 : magnus.y)
    const az = -dragFactor * ball.vel.z + wind.az * windSens * windHeightFactor

    ball.vel.x += ax * h
    ball.vel.y += ay * h
    ball.vel.z += az * h

    ball.pos.x += ball.vel.x * h
    ball.pos.y += ball.vel.y * h
    ball.pos.z += ball.vel.z * h
    ball.time += h
    ball.rotAngle += (speed * 2.4 + Math.abs(ball.spinY) * 0.9) * h
    if (ball.pos.y > ball.peakY) ball.peakY = ball.pos.y

    // 3. Conexão de companheiro de time (cruzamento / passe na área!)
    if (
      teammates.length > 0 &&
      !ball.touchedTeammate &&
      !ball.touchedMarker &&
      !ball.touchedWall &&
      !ball.touchedKeeper &&
      !goalAlreadyScored
    ) {
      for (const tm of teammates) {
        if (tm.runProgress < 0.22) continue
        const dXZ = Math.hypot(ball.pos.x - tm.x, ball.pos.z - tm.z)
        if (dXZ < 1.85 && ball.pos.y <= 3.15 && ball.pos.y >= 0.1) {
          // Se a combinação tática foi ruim, marcador próximo pode cortar a bola
          if (tactical.rating === 'poor') {
            const closeMarker = markers.find(
              (mk) => Math.hypot(ball.pos.x - mk.x, ball.pos.z - mk.z) < 1.45
            )
            if (closeMarker) {
              ball.touchedMarker = true
              closeMarker.hitFlash = 1.0
              closeMarker.jumpVel = 3.2
              ball.vel.x = (ball.pos.x >= 0 ? 1 : -1) * (6.5 + Math.random() * 4.5)
              ball.vel.y = 4.2 + Math.random() * 2.0
              ball.vel.z = 8.5 + Math.random() * 3.0
              events.onMarkerClear?.(closeMarker, { ...ball.pos })
              break
            }
          }

          // Finalização do companheiro!
          const finishType: 'header' | 'volley' | 'tap_in' =
            ball.pos.y >= 1.38 ? 'header' : ball.pos.y >= 0.68 ? 'volley' : 'tap_in'

          const openSide = keeper.x >= 0 ? -1 : 1
          const q = tactical.finishQuality // 0.62 .. 1.15
          const targetGoalX =
            q >= 1.05
              ? openSide * (2.35 + Math.random() * 0.8)
              : q >= 0.9
              ? openSide * (1.7 + Math.random() * 1.15)
              : openSide * (0.9 + Math.random() * 1.1)
          const targetGoalY =
            finishType === 'header'
              ? Math.max(0.45, Math.min(GOAL_HEIGHT - 0.35, 0.55 + Math.random() * 1.35 * Math.min(1.1, q)))
              : finishType === 'volley'
              ? Math.max(0.4, Math.min(GOAL_HEIGHT - 0.45, 0.5 + Math.random() * 1.2))
              : Math.max(0.28, Math.min(0.95, 0.3 + Math.random() * 0.45))

          const fx = targetGoalX - ball.pos.x
          const fz = 0 - ball.pos.z
          const fDist = Math.hypot(fx, fz) || 1
          const finishSpeed = (finishType === 'header' ? 20.5 : finishType === 'volley' ? 24.5 : 22.0) * Math.max(0.76, q)
          const fTime = Math.max(0.18, fDist / finishSpeed)

          ball.vel.x = fx / fTime
          ball.vel.z = fz / fTime
          ball.vel.y = (targetGoalY - ball.pos.y + 0.5 * GRAVITY * fTime * fTime) / fTime
          ball.spinY = 0
          ball.spinX = finishType === 'header' ? 6.0 : 2.0
          ball.touchedTeammate = true
          ball.teammateFinishType = finishType
          ball.bounced = false
          ball.time = Math.max(ball.time, 0.01)

          tm.hasFinished = true
          tm.finishType = finishType
          tm.hitFlash = 1.0
          if (finishType === 'header') {
            tm.jumpVel = 3.85
          } else if (finishType === 'volley') {
            tm.jumpVel = 2.0
          }

          // Força o goleiro a reagir de novo à cabeçada / voleio redirecionado!
          keeper.reacted = false
          keeper.diving = false
          keeper.diveProgress = 0
          keeper.startX = keeper.x
          keeper.reactionTimer = ball.time + 0.11 + Math.max(0, tactical.keeperDelayMod * 0.85)

          events.onTeammateFinish?.(tm, finishType, { ...ball.pos })
          break
        }
      }
    }

    // 4. Reação e mergulho do goleiro (com impacto real da combinação tática!)
    if (!ball.touchedKeeper && !ball.touchedMarker && !goalAlreadyScored) {
      const delayTotal = Math.max(0.05, keeper.reactionTimer + profile.keeperDelayBonus + tactical.keeperDelayMod)
      if (!keeper.reacted && ball.time >= delayTotal && ball.vel.z < -2) {
        keeper.reacted = true
        const pred = predictBallAtZ(ball, keeper.z, wind)
        const synergyErrMult = 1 + Math.max(-0.4, tactical.synergyScore * 0.58)
        const errBase = (1 - keeper.skill) * 1.15 * synergyErrMult
        const extraErr = ball.kickType === 'knuckleball' && !ball.touchedTeammate ? 0.85 : ball.kickType === 'trivela' ? 0.45 : 0.0
        const errX = (Math.random() - 0.5) * 2 * (errBase + extraErr)
        const errY = (Math.random() - 0.5) * 2 * (errBase * 0.65)
        keeper.predictedX = pred.x + errX
        keeper.predictedY = Math.max(0.35, Math.min(GOAL_HEIGHT + 0.15, pred.y + errY))

        const maxDiveRange = 1.08 + keeper.skill * 1.54
        const dxTarget = keeper.predictedX - keeper.startX
        const clampedDx = Math.max(-maxDiveRange, Math.min(maxDiveRange, dxTarget))
        keeper.targetX = Math.max(-GOAL_HALF_W + 0.35, Math.min(GOAL_HALF_W - 0.35, keeper.startX + clampedDx))
        keeper.targetY = keeper.predictedY
        keeper.diveDir = Math.abs(clampedDx) < 0.3 ? 0 : clampedDx > 0 ? 1 : -1
        keeper.diveHeight = keeper.targetY < 0.85 ? 'low' : keeper.targetY < 1.6 ? 'mid' : 'high'
        keeper.diving = true
      }

      if (keeper.diving) {
        const diveSpeed = 1.18 + keeper.skill * 1.42
        keeper.diveProgress = Math.min(1, keeper.diveProgress + h * diveSpeed)
        const ease = 1 - Math.pow(1 - keeper.diveProgress, 2.2)
        keeper.x = keeper.startX + (keeper.targetX - keeper.startX) * ease
        keeper.y = Math.sin(ease * Math.PI * 0.82) * Math.max(0, keeper.targetY - 0.9) * 0.58
      }
    }

    // 5. Colisão com o gramado
    if (ball.pos.y <= BALL_RADIUS) {
      ball.pos.y = BALL_RADIUS
      if (ball.vel.y < -1.2) {
        const impact = Math.abs(ball.vel.y)
        ball.vel.y = -ball.vel.y * (ball.kickType === 'low_driven' ? 0.42 : 0.56)
        ball.vel.x *= ball.kickType === 'low_driven' ? 0.84 : 0.88
        ball.vel.z *= ball.kickType === 'low_driven' ? 0.84 : 0.88
        ball.bounced = true
        events.onGroundBounce?.({ ...ball.pos }, Math.min(1, impact / 12))
      } else {
        ball.vel.y = 0
        ball.vel.x *= 1 - 1.9 * h
        ball.vel.z *= 1 - 1.9 * h
      }
    }

    // 6. Colisão com a barreira
    if (!ball.touchedWall && !ball.touchedTeammate && !goalAlreadyScored && wall.length > 0 && ball.vel.z < 0) {
      for (const def of wall) {
        const dz = ball.pos.z - def.z
        if (Math.abs(dz) < BALL_RADIUS + 0.22) {
          const dx = Math.abs(ball.pos.x - def.x)
          if (dx < def.width * 0.5 + BALL_RADIUS * 0.85) {
            const bottomY = def.jumpY + 0.02
            const topY = def.jumpY + def.height + 0.06
            if (ball.pos.y + BALL_RADIUS * 0.72 < bottomY && def.jumpY > 0.24) {
              if (!ball.passedUnderWall) {
                ball.passedUnderWall = true
                events.onPassedUnderWall?.({ ...ball.pos })
              }
            } else if (ball.pos.y - BALL_RADIUS * 0.65 > topY) {
              if (!ball.passedOverWall) {
                ball.passedOverWall = true
                events.onPassedOverWall?.({ ...ball.pos })
              }
            } else if (ball.pos.y + BALL_RADIUS * 0.7 >= bottomY && ball.pos.y - BALL_RADIUS * 0.7 <= topY) {
              ball.touchedWall = true
              def.hitFlash = 1.0
              const normalX = (ball.pos.x - def.x) * 0.8
              const len = Math.hypot(normalX, 1) || 1
              const nx = normalX / len
              const nz = 1 / len
              const dot = ball.vel.x * nx + ball.vel.z * nz
              ball.vel.x = (ball.vel.x - 1.55 * dot * nx) * 0.52 + (Math.random() - 0.5) * 3.0
              ball.vel.z = Math.abs(ball.vel.z) * 0.42
              ball.vel.y = Math.max(1.8, ball.vel.y * 0.55 + 1.8)
              ball.pos.z = def.z + BALL_RADIUS + 0.24
              events.onWallHit?.(def, { ...ball.pos }, Math.min(1, speed / 28))
              break
            }
          }
        }
      }
    }

    // 7. Colisão varrida com o goleiro (1:1 com o corpo e mergulho rotacionados do render)
    if (
      !ball.touchedKeeper &&
      !ball.touchedMarker &&
      !goalAlreadyScored &&
      ball.vel.z < 0 &&
      ((prevZ > keeper.z && ball.pos.z <= keeper.z) || Math.abs(ball.pos.z - keeper.z) < BALL_RADIUS + 0.24)
    ) {
      const t =
        prevZ > keeper.z && ball.pos.z <= keeper.z
          ? Math.max(0, Math.min(1, (prevZ - keeper.z) / Math.max(1e-5, prevZ - ball.pos.z)))
          : 1
      const xAtK = prevX + (ball.pos.x - prevX) * t
      const yAtK = prevY + (ball.pos.y - prevY) * t

      const pivotY = keeper.y + 0.9024 // 0.48 * 1.88
      const diveAngle = keeper.diving
        ? keeper.diveDir * keeper.diveProgress * (keeper.diveHeight === 'low' ? 1.28 : 1.06)
        : 0
      const dx = xAtK - keeper.x
      const dy = yAtK - pivotY
      const cosA = Math.cos(diveAngle)
      const sinA = Math.sin(diveAngle)
      // Transforma para o frame rotacionado do goleiro (eixo X = lateral, eixo Y = pés -> cabeça/luvas)
      const lx = dx * cosA - dy * sinA
      const ly = dx * sinA + dy * cosA

      const hitBody =
        Math.abs(lx) <= 0.3 + BALL_RADIUS * 0.85 &&
        ly >= -0.92 - BALL_RADIUS * 0.5 &&
        ly <= 1.02 + BALL_RADIUS * 0.82
      const hitGloves =
        keeper.diving && keeper.diveDir !== 0
          ? lx >= -0.46 - BALL_RADIUS * 0.75 &&
            lx <= 0.58 + BALL_RADIUS * 0.85 &&
            ly >= 0.25 &&
            ly <= 1.28 + BALL_RADIUS * 0.85
          : Math.abs(lx) <= 0.54 + BALL_RADIUS * 0.82 &&
            ly >= 0.08 &&
            ly <= 0.78 + BALL_RADIUS * 0.75

      if ((hitBody || hitGloves) && yAtK > 0.02 && yAtK < GOAL_HEIGHT + 0.35) {
        ball.touchedKeeper = true
        keeper.gloveFlash = 1.0
        const parried = speed > 22 || !hitBody || Math.abs(lx) > 0.24 || ly > 0.92
        if (parried) {
          const deflectX = xAtK >= keeper.x ? 1 : -1
          ball.vel.x = deflectX * (5.5 + Math.random() * 5.0) + ball.vel.x * 0.15
          ball.vel.y = Math.max(2.6, Math.abs(ball.vel.y) * 0.45 + 2.5)
          ball.vel.z = Math.abs(ball.vel.z) * 0.34
        } else {
          ball.vel.x *= 0.12
          ball.vel.y = 1.2
          ball.vel.z = Math.abs(ball.vel.z) * 0.12
        }
        ball.pos.z = keeper.z + BALL_RADIUS + 0.3
        events.onKeeperSave?.({ ...ball.pos }, parried, Math.min(1, speed / 28))
      }
    }

    // 8. Colisão com traves e travessão
    if (!goalAlreadyScored) {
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
            events.onPostHit?.({ ...ball.pos }, Math.min(1, Math.abs(vn) / 22), false)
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
          events.onPostHit?.({ ...ball.pos }, Math.min(1, Math.abs(vn) / 22), true)
        }
      }
    }

    // 9. Cruzamento da linha do gol
    if (!goalAlreadyScored && prevZ > 0 && ball.pos.z <= 0) {
      crossedGoalLine = true
      const insideX = Math.abs(ball.pos.x) < GOAL_HALF_W - BALL_RADIUS * 0.25
      const insideY = ball.pos.y < GOAL_HEIGHT - BALL_RADIUS * 0.2
      if (insideX && insideY) {
        isGoalNow = true
        goalAlreadyScored = true
        for (const t of targets) {
          if (!t.hit) {
            const d = Math.hypot(ball.pos.x - t.x, ball.pos.y - t.y)
            if (d <= t.radius + BALL_RADIUS * 0.9) {
              t.hit = true
              t.hitTimer = 1.0
              events.onTargetHit?.(t, { ...ball.pos })
            }
          }
        }
      }
      events.onGoalLineCross?.({ ...ball.pos }, insideX && insideY)
    }

    // 10. Contenção da rede
    if (goalAlreadyScored && ball.pos.z < 0) {
      if (ball.pos.z <= -GOAL_DEPTH + BALL_RADIUS) {
        ball.pos.z = -GOAL_DEPTH + BALL_RADIUS
        if (ball.vel.z < -0.5) {
          events.onNetHit?.({ ...ball.pos }, 'back', Math.min(1, Math.abs(ball.vel.z) / 22))
        }
        ball.vel.z = -ball.vel.z * 0.16
        ball.vel.x *= 0.62
        ball.vel.y *= 0.65
      }
      if (ball.pos.x <= -GOAL_HALF_W + BALL_RADIUS) {
        ball.pos.x = -GOAL_HALF_W + BALL_RADIUS
        if (ball.vel.x < -0.5) {
          events.onNetHit?.({ ...ball.pos }, 'left', Math.min(1, Math.abs(ball.vel.x) / 16))
        }
        ball.vel.x = -ball.vel.x * 0.2
        ball.vel.z *= 0.72
      } else if (ball.pos.x >= GOAL_HALF_W - BALL_RADIUS) {
        ball.pos.x = GOAL_HALF_W - BALL_RADIUS
        if (ball.vel.x > 0.5) {
          events.onNetHit?.({ ...ball.pos }, 'right', Math.min(1, Math.abs(ball.vel.x) / 16))
        }
        ball.vel.x = -ball.vel.x * 0.2
        ball.vel.z *= 0.72
      }
      if (ball.pos.y >= GOAL_HEIGHT - BALL_RADIUS) {
        ball.pos.y = GOAL_HEIGHT - BALL_RADIUS
        if (ball.vel.y > 0.5) {
          events.onNetHit?.({ ...ball.pos }, 'top', Math.min(1, Math.abs(ball.vel.y) / 12))
        }
        ball.vel.y = -ball.vel.y * 0.2
        ball.vel.z *= 0.75
      }
    }
  }

  return { crossedGoalLine, isGoalNow }
}

// Gera prévia sutil da trajetória passando pela barreira e iniciando a curva logo após ela
export function simulatePreviewCurve(
  kickType: KickType,
  aimNorm: number,
  heightNorm: number,
  curveNorm: number,
  situation: SituationType,
  ballStart: { x: number; z: number },
  wallZ?: number
): Vec3[] {
  const wz = wallZ !== undefined && wallZ > 0.5 ? wallZ : estimateWallZ(ballStart.z)
  const launch = computeLaunchParams(kickType, aimNorm, heightNorm, curveNorm, NEUTRAL_TACTICAL, situation, ballStart)
  const sim: BallState = {
    pos: { x: ballStart.x, y: BALL_RADIUS, z: ballStart.z },
    vel: { ...launch.vel },
    startZ: ballStart.z,
    wallZ: wz,
    spinX: launch.spinX,
    spinY: launch.spinY,
    rotAngle: 0,
    rotAxis: 0,
    kickType,
    active: true,
    time: 0,
    knucklePhase: 0,
    touchedPost: false,
    touchedKeeper: false,
    touchedWall: false,
    touchedTeammate: false,
    teammateFinishType: null,
    touchedMarker: false,
    bounced: false,
    passedUnderWall: false,
    passedOverWall: false,
    peakY: BALL_RADIUS,
    trail: [],
  }

  const pts: Vec3[] = [{ ...sim.pos }]
  const maxTravelZ = Math.min(ballStart.z - 2.8, Math.max(5.5, (ballStart.z - wz) + 4.4))
  const step = 0.015
  const maxSteps = 52
  for (let i = 0; i < maxSteps; i++) {
    if (sim.pos.z <= 2.5 || ballStart.z - sim.pos.z >= maxTravelZ) break
    const spd = Math.hypot(sim.vel.x, sim.vel.y, sim.vel.z)
    const drag = AIR_DRAG * spd
    const mag = getMagnusAccel(sim)
    sim.vel.x += (-drag * sim.vel.x + mag.x) * step
    sim.vel.y += (-drag * sim.vel.y - GRAVITY + mag.y) * step
    sim.vel.z += -drag * sim.vel.z * step
    sim.pos.x += sim.vel.x * step
    sim.pos.y = Math.max(BALL_RADIUS, sim.pos.y + sim.vel.y * step)
    sim.pos.z += sim.vel.z * step
    sim.time += step
    pts.push({ ...sim.pos })
  }
  return pts
}
