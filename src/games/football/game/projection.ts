import { GOAL_HALF_W, GOAL_HEIGHT } from './constants'
import type { Camera, ProjectedPoint, SituationType, Vec3 } from './types'

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

export function createCamera(
  ballPos: { x: number; z: number },
  width: number,
  height: number,
  options?: {
    followBall?: Vec3
    zoom?: number
    shakeX?: number
    shakeY?: number
    situation?: SituationType
  }
): Camera {
  const follow = options?.followBall
  const zoom = options?.zoom ?? 1
  const situation = options?.situation ?? 'direct'

  const side = ballPos.x >= 0 ? 1 : -1
  const aspect = width / Math.max(1, height)
  const isPortrait = aspect < 0.85
  const isCompactLandscape = aspect >= 0.85 && height < 500

  // Alvo base conforme a situação de jogo
  let lookX = ballPos.x * 0.14
  let lookY = isPortrait ? 0.92 : 1.48
  let lookZ = -0.35

  if (situation === 'cross') {
    lookX = -side * 0.55
    lookY = isPortrait ? 1.12 : 1.52
    lookZ = 3.8
  } else if (situation === 'tight_angle') {
    lookX = 0
    lookY = isPortrait ? 1.12 : 1.48
    lookZ = 1.8
  }

  // Calcula vetor horizontal atrás da bola apontando para fora do alvo
  const rawDx = ballPos.x - lookX
  const rawDz = ballPos.z - lookZ
  const rawLen = Math.hypot(rawDx, rawDz) || 1
  const dirX = rawDx / rawLen
  const dirZ = rawDz / rawLen

  let camX: number
  let camY: number
  let camZ: number

  if (situation === 'cross' || situation === 'tight_angle') {
    // Câmera rotacionada atrás da cobrança lateral para enquadrar toda a área, companheiros e gol
    const backDist = isPortrait
      ? situation === 'cross' ? 5.85 : 5.4
      : situation === 'cross' ? 6.4 : 5.9
    camX = ballPos.x + dirX * backDist + (follow ? (follow.x - ballPos.x) * 0.14 : 0) + (options?.shakeX ?? 0)
    camY = (isPortrait
      ? situation === 'cross' ? 2.3 : 1.92
      : situation === 'cross' ? 2.55 : 2.15) + (follow ? Math.max(0, follow.y - 1.2) * 0.08 : 0) + (options?.shakeY ?? 0)
    camZ = ballPos.z + dirZ * backDist - (follow ? Math.min(3.0, (ballPos.z - follow.z) * 0.1) : 0)
  } else {
    const isLong = situation === 'long_range' || ballPos.z >= 26.5
    const distFactor = Math.max(0.85, Math.min(1.22, ballPos.z / 20))
    const backDist = isPortrait ? 5.35 : 5.75
    camX = ballPos.x * 0.94 + (follow ? (follow.x - ballPos.x) * 0.14 : 0) + (options?.shakeX ?? 0)
    camY = isPortrait
      ? 1.66 + (distFactor - 0.95) * 0.4 + (isLong ? 0.25 : 0) + (follow ? Math.max(0, follow.y - 1.2) * 0.08 : 0) + (options?.shakeY ?? 0)
      : 1.96 + (distFactor - 0.95) * 0.55 + (isLong ? 0.35 : 0) + (follow ? Math.max(0, follow.y - 1.2) * 0.08 : 0) + (options?.shakeY ?? 0)
    camZ = ballPos.z + backDist - (follow ? Math.min(4.8, (ballPos.z - follow.z) * 0.18) : 0)
  }

  const targetX = lookX + (follow ? (follow.x - lookX) * 0.24 : 0)
  const targetY = lookY + (follow ? (follow.y - lookY) * 0.12 : 0)
  const targetZ = lookZ + (follow ? (follow.z - lookZ) * 0.1 : 0)

  const pos: Vec3 = { x: camX, y: camY, z: camZ }
  const target: Vec3 = { x: targetX, y: targetY, z: targetZ }

  const forward = normalize(sub(target, pos))
  const worldUp: Vec3 = { x: 0, y: 1, z: 0 }
  const right = normalize(cross(forward, worldUp))
  const up = normalize(cross(right, forward))

  const longZoom = situation === 'long_range' || ballPos.z >= 26.5 ? (isPortrait ? 1.16 : 1.13) : 1.0
  let focalLength: number
  if (isPortrait) {
    // Em celular em pé, dimensiona pela largura para que o gol ocupe ~70-75% da tela
    const portraitMult = situation === 'cross' ? 0.82 : situation === 'tight_angle' ? 0.9 : 1.0
    const portraitFocal = Math.min(width * 2.45, height * 1.16) * portraitMult
    focalLength = portraitFocal * zoom * longZoom
  } else {
    const baseFov = isCompactLandscape
      ? situation === 'cross' ? 48 : 40
      : situation === 'cross'
      ? aspect < 1.2 ? 56 : 52
      : aspect < 1.2 ? 52 : 46
    const fovRad = (baseFov * Math.PI) / 180
    const baseFocal = (height / 2) / Math.tan(fovRad / 2)
    focalLength = baseFocal * zoom * longZoom
  }

  return { pos, forward, right, up, focalLength }
}

export function projectPoint(world: Vec3, camera: Camera, width: number, height: number): ProjectedPoint {
  const rel = sub(world, camera.pos)
  const depth = dot(rel, camera.forward)
  if (depth <= 0.18) {
    return { x: -9999, y: -9999, scale: 0, depth, visible: false }
  }
  const rx = dot(rel, camera.right)
  const ry = dot(rel, camera.up)
  const scale = camera.focalLength / depth

  return {
    x: width * 0.5 + rx * scale,
    y: height * 0.5 - ry * scale,
    scale,
    depth,
    visible: true,
  }
}

// Converte valores normalizados (aimNorm: -AIM_MAX..+AIM_MAX, heightNorm: 0..1) em coordenadas no plano do gol (z=0)
export function goalTargetFromNormalized(aimNorm: number, heightNorm: number): { x: number; y: number } {
  const x = aimNorm * (GOAL_HALF_W * 1.06)
  const clampedH = Math.max(0, Math.min(1, heightNorm))
  const y = 0.24 + clampedH * (GOAL_HEIGHT * 1.18)
  return { x, y }
}

// Alvo 3D unificado conforme a situação (na falta lateral `cross`, varre o corredor dos companheiros e o gol!)
export function aimTargetFromNormalized(
  aimNorm: number,
  heightNorm: number,
  situation: SituationType,
  ballStart: { x: number; z: number }
): Vec3 {
  const clampedH = Math.max(0, Math.min(1, heightNorm))

  if (situation === 'cross') {
    const side = ballStart.x >= 0 ? 1 : -1
    const baseX = -side * 0.85
    const baseZ = 5.4
    // Direção horizontal da bola até o centro da área
    const fx = baseX - ballStart.x
    const fz = baseZ - ballStart.z
    const fl = Math.hypot(fx, fz) || 1
    // Vetor "direita na tela" perpendicular a forward: forward × (0,1,0) = (-fz, fx)
    const rx = -fz / fl
    const rz = fx / fl

    const clampedAim = Math.max(-1.18, Math.min(1.18, aimNorm))
    const sweep = clampedAim * 4.8
    const tx = baseX + rx * sweep
    const tz = Math.max(0.2, baseZ + rz * sweep)
    const ty = 0.28 + clampedH * 2.5
    return { x: tx, y: ty, z: tz }
  }

  const g = goalTargetFromNormalized(aimNorm, heightNorm)
  return { x: g.x, y: g.y, z: 0 }
}

// Converte posição do mouse/toque em coordenadas no plano z=0
export function unprojectToPlaneZ(
  screenX: number,
  screenY: number,
  planeZ: number,
  camera: Camera,
  width: number,
  height: number
): Vec3 | null {
  const ndcX = (screenX - width * 0.5) / camera.focalLength
  const ndcY = (height * 0.5 - screenY) / camera.focalLength

  const dir: Vec3 = {
    x: camera.forward.x + camera.right.x * ndcX + camera.up.x * ndcY,
    y: camera.forward.y + camera.right.y * ndcX + camera.up.y * ndcY,
    z: camera.forward.z + camera.right.z * ndcX + camera.up.z * ndcY,
  }

  if (Math.abs(dir.z) < 1e-4) return null
  const t = (planeZ - camera.pos.z) / dir.z
  if (t <= 0) return null

  return {
    x: camera.pos.x + dir.x * t,
    y: camera.pos.y + dir.y * t,
    z: planeZ,
  }
}
