import {
  BALL_RADIUS,
  BOX_DEPTH,
  BOX_WIDTH,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  KICK_PROFILES,
  PENALTY_SPOT_Z,
  SIX_YARD_DEPTH,
  SIX_YARD_WIDTH,
} from './constants'
import { aimTargetFromNormalized, projectPoint } from './projection'
import { simulatePreviewCurve } from './physics'
import type {
  BallState,
  BoxMarker,
  Camera,
  ClassicState,
  ControlMode,
  GameMode,
  GamePhase,
  GoalkeeperState,
  KickType,
  NetRipple,
  Particle,
  SituationType,
  SkyTheme,
  SwipePreviewState,
  TargetBullseye,
  Teammate,
  Vec3,
  WallDefender,
  Wind,
} from './types'

export interface RenderContextState {
  width: number
  height: number
  time: number
  camera: Camera
  skyTheme: SkyTheme
  phase: GamePhase
  gameMode: GameMode
  controlMode: ControlMode
  kickType: KickType
  situation: SituationType
  ballStart: { x: number; z: number }
  ball: BallState
  wall: WallDefender[]
  teammates: Teammate[]
  markers: BoxMarker[]
  keeper: GoalkeeperState
  wind: Wind
  targets: TargetBullseye[]
  ripples: NetRipple[]
  particles: Particle[]
  classic: ClassicState
  swipe: SwipePreviewState
  runupProgress: number // 0..1
  strikerFollowThrough: number // 0..1
  crowdExcitement: number // 0..1
  hasUsedSwipe: boolean
  slowMoActive: boolean
  classicBarMaxBottom?: number
}

const SKY_PALETTES: Record<
  SkyTheme,
  {
    skyTop: string
    skyMid: string
    skyHorizon: string
    grassA: string
    grassB: string
    grassFar: string
    crowdBg: string
    standTint: string
    floodlight: boolean
    sunColor?: string
  }
> = {
  day: {
    skyTop: '#1d4ed8',
    skyMid: '#3b82f6',
    skyHorizon: '#bae6fd',
    grassA: '#1e7e34',
    grassB: '#238e3c',
    grassFar: '#166534',
    crowdBg: '#1e293b',
    standTint: '#334155',
    floodlight: false,
    sunColor: '#fef08a',
  },
  sunset: {
    skyTop: '#311b4d',
    skyMid: '#be4f62',
    skyHorizon: '#fdba74',
    grassA: '#1c6d31',
    grassB: '#227e39',
    grassFar: '#155225',
    crowdBg: '#271a33',
    standTint: '#3b2848',
    floodlight: true,
    sunColor: '#fed7aa',
  },
  twilight: {
    skyTop: '#0f172a',
    skyMid: '#1e3a5f',
    skyHorizon: '#475569',
    grassA: '#155e2c',
    grassB: '#1a6e34',
    grassFar: '#0f4722',
    crowdBg: '#0f172a',
    standTint: '#1e293b',
    floodlight: true,
  },
  night: {
    skyTop: '#050814',
    skyMid: '#0b1630',
    skyHorizon: '#1e293b',
    grassA: '#145a2a',
    grassB: '#186b32',
    grassFar: '#0d3f1d',
    crowdBg: '#070b14',
    standTint: '#111827',
    floodlight: true,
  },
}

// Pré-gera pontos determinísticos da torcida para ficar ultra rápido (60fps)
const CROWD_DOTS: Array<{ u: number; v: number; color: string; phase: number; size: number }> = []
const CROWD_COLORS = ['#f8fafc', '#e2e8f0', '#ef4444', '#3b82f6', '#fbbf24', '#10b981', '#f97316', '#38bdf8']
for (let i = 0; i < 420; i++) {
  const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453
  const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453
  const s3 = Math.sin(i * 419.2 + 371.9) * 43758.5453
  const u = s1 - Math.floor(s1)
  const v = s2 - Math.floor(s2)
  const cIdx = Math.floor((s3 - Math.floor(s3)) * CROWD_COLORS.length)
  CROWD_DOTS.push({
    u,
    v,
    color: CROWD_COLORS[cIdx],
    phase: (i * 0.73) % (Math.PI * 2),
    size: 1.8 + (i % 3) * 0.75,
  })
}

export function renderFrame(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { width, height, camera, skyTheme, time } = state
  const palette = SKY_PALETTES[skyTheme]

  ctx.save()

  // Calcula linha do horizonte projetando um ponto bem distante em z=-250, y=0
  const horizonP = projectPoint({ x: 0, y: 0, z: -260 }, camera, width, height)
  const horizonY = Math.max(height * 0.24, Math.min(height * 0.46, horizonP.y))

  // 1. Céu
  drawSky(ctx, width, height, horizonY, palette, skyTheme, time)

  // 2. Arquibancadas, refletores, torcida e placas de publicidade
  drawStadiumBackdrop(ctx, state, palette, horizonY)

  // 3. Gramado em perspectiva com faixas cortadas e linhas oficiais
  drawPitch(ctx, state, palette, horizonY)

  // 4. Bandeira de vento no canto direito atrás do gol
  drawWindFlag(ctx, state)

  // 5. Rede e traves (atrás das entidades)
  drawGoalNet(ctx, state)
  if (state.gameMode === 'targets') {
    drawTargets(ctx, state)
  }
  drawGoalPosts(ctx, state)

  // 5b. Áreas de chegada dos companheiros para cruzamento (anel pulsante no gramado)
  if (state.teammates.length > 0 && state.phase === 'aiming') {
    drawTeammateLandingZones(ctx, state)
  }

  // 6. Alvo no gol / área (modo clássico 3 barras)
  if (state.phase === 'aiming' && state.controlMode === 'classic') {
    drawGoalAimMarker(ctx, state)
  }

  // 7. Entidades ordenadas por profundidade (trás para frente)
  const drawList: Array<{ depth: number; draw: () => void }> = []

  // Goleiro
  const keeperP = projectPoint({ x: state.keeper.x, y: 0, z: state.keeper.z }, camera, width, height)
  drawList.push({
    depth: keeperP.depth,
    draw: () => drawGoalkeeper(ctx, state),
  })

  // Companheiros de ataque (#9, #11)
  for (const tm of state.teammates) {
    const tp = projectPoint({ x: tm.x, y: 0, z: tm.z }, camera, width, height)
    drawList.push({
      depth: tp.depth,
      draw: () => drawTeammate(ctx, state, tm),
    })
  }

  // Marcadores da zaga na área
  for (const mk of state.markers) {
    const mp = projectPoint({ x: mk.x, y: 0, z: mk.z }, camera, width, height)
    drawList.push({
      depth: mp.depth,
      draw: () => drawBoxMarker(ctx, state, mk),
    })
  }

  // Defensores da barreira
  for (const def of state.wall) {
    const dp = projectPoint({ x: def.x, y: 0, z: def.z }, camera, width, height)
    drawList.push({
      depth: dp.depth,
      draw: () => drawDefender(ctx, state, def),
    })
  }

  // Trilha da bola
  if (state.ball.trail.length > 1) {
    const midTrail = state.ball.trail[Math.floor(state.ball.trail.length / 2)]
    const tp = projectPoint(midTrail, camera, width, height)
    drawList.push({
      depth: Math.max(tp.depth, keeperP.depth + 0.01) - 0.5,
      draw: () => drawBallTrail(ctx, state),
    })
  }

  // Bola
  const ballP = projectPoint(state.ball.pos, camera, width, height)
  drawList.push({
    depth: ballP.depth,
    draw: () => drawBall(ctx, state),
  })

  // Batedor (#10)
  const strikerDepth = projectPoint({ x: state.ballStart.x, y: 0, z: state.ballStart.z + 1.0 }, camera, width, height).depth
  drawList.push({
    depth: strikerDepth,
    draw: () => drawStriker(ctx, state),
  })

  drawList.sort((a, b) => b.depth - a.depth)
  for (const item of drawList) {
    item.draw()
  }

  // 8. Partículas (grama, faíscas na trave, confete)
  drawParticles(ctx, state)

  // 9. Linhas de vento sutis atravessando a tela
  if (state.wind.speed > 0.8) {
    drawWindStreaks(ctx, state)
  }

  // 10. Guias interativos de chute (Clássico ou Arrastar)
  if (state.phase === 'aiming') {
    if (state.controlMode === 'classic') {
      drawClassicOverlays(ctx, state)
    } else {
      drawSwipeOverlays(ctx, state)
    }
  }

  // 11. Vinheta cinematográfica em câmera lenta (bola no ângulo!)
  if (state.slowMoActive) {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.25,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    )
    vig.addColorStop(0, 'rgba(0,0,0,0)')
    vig.addColorStop(1, 'rgba(15,23,42,0.52)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, width, height)
  }

  ctx.restore()
}

function drawSky(
  ctx: CanvasRenderingContext2D,
  width: number,
  _height: number,
  horizonY: number,
  palette: (typeof SKY_PALETTES)[SkyTheme],
  theme: SkyTheme,
  time: number
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY)
  grad.addColorStop(0, palette.skyTop)
  grad.addColorStop(0.58, palette.skyMid)
  grad.addColorStop(1, palette.skyHorizon)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, horizonY + 8)

  // Estrelas à noite / entardecer
  if (theme === 'night' || theme === 'twilight') {
    const starAlpha = theme === 'night' ? 0.75 : 0.35
    ctx.fillStyle = '#f8fafc'
    for (let i = 0; i < 42; i++) {
      const sx = ((Math.sin(i * 93.7) * 43758.5) % 1 + 1) % 1
      const sy = ((Math.cos(i * 41.3) * 19341.2) % 1 + 1) % 1
      const twinkle = 0.45 + 0.55 * Math.sin(time * 2.1 + i)
      ctx.globalAlpha = starAlpha * twinkle
      ctx.beginPath()
      ctx.arc(sx * width, sy * horizonY * 0.65, i % 5 === 0 ? 1.6 : 1.0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // Sol / brilho no horizonte
  if (palette.sunColor) {
    const sunX = theme === 'day' ? width * 0.78 : width * 0.24
    const sunY = theme === 'day' ? horizonY * 0.32 : horizonY * 0.76
    const glow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 190)
    glow.addColorStop(0, palette.sunColor)
    glow.addColorStop(0.2, theme === 'day' ? 'rgba(254,240,138,0.45)' : 'rgba(251,146,60,0.45)')
    glow.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400)
  }

  // Nuvens estilizadas suaves
  ctx.fillStyle = theme === 'night' ? 'rgba(30,41,59,0.28)' : theme === 'sunset' ? 'rgba(255,215,170,0.22)' : 'rgba(255,255,255,0.28)'
  for (let i = 0; i < 4; i++) {
    const base = (((i * 0.28 + time * 0.004) % 1.25) - 0.12) * width
    const cy = horizonY * (0.22 + (i % 2) * 0.18)
    const w = 130 + (i % 3) * 55
    ctx.beginPath()
    ctx.ellipse(base, cy, w * 0.55, 20, 0, 0, Math.PI * 2)
    ctx.ellipse(base - w * 0.26, cy + 5, w * 0.32, 15, 0, 0, Math.PI * 2)
    ctx.ellipse(base + w * 0.28, cy + 4, w * 0.34, 16, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawStadiumBackdrop(
  ctx: CanvasRenderingContext2D,
  state: RenderContextState,
  palette: (typeof SKY_PALETTES)[SkyTheme],
  horizonY: number
): void {
  const { width, time, crowdExcitement } = state
  const standTop = horizonY - Math.min(130, Math.max(76, width * 0.09))
  const standBottom = horizonY + 12

  // Torres de refletores
  if (palette.floodlight) {
    const towers = [width * 0.12, width * 0.32, width * 0.68, width * 0.88]
    for (const tx of towers) {
      const ty = standTop - 36
      // Poste
      ctx.strokeStyle = 'rgba(148,163,184,0.38)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(tx, standTop + 10)
      ctx.lineTo(tx, ty)
      ctx.stroke()

      // Cone de luz volumétrico suave
      const beam = ctx.createRadialGradient(tx, ty, 6, tx, ty, 240)
      beam.addColorStop(0, 'rgba(255,252,235,0.45)')
      beam.addColorStop(0.25, 'rgba(226,232,240,0.10)')
      beam.addColorStop(1, 'rgba(226,232,240,0)')
      ctx.fillStyle = beam
      ctx.beginPath()
      ctx.arc(tx, ty, 240, 0, Math.PI * 2)
      ctx.fill()

      // Cabeça do refletor
      ctx.fillStyle = '#fef9c3'
      ctx.fillRect(tx - 18, ty - 7, 36, 12)
      ctx.strokeStyle = '#334155'
      ctx.lineWidth = 1.5
      ctx.strokeRect(tx - 18, ty - 7, 36, 12)
    }
  }

  // Estrutura curvada da arquibancada
  ctx.fillStyle = palette.crowdBg
  ctx.beginPath()
  ctx.moveTo(0, standBottom)
  ctx.lineTo(0, standTop + 26)
  ctx.quadraticCurveTo(width * 0.5, standTop - 16, width, standTop + 26)
  ctx.lineTo(width, standBottom)
  ctx.closePath()
  ctx.fill()

  // Faixas de degraus
  ctx.fillStyle = palette.standTint
  for (let row = 0; row < 4; row++) {
    const ry = standTop + 22 + row * ((standBottom - standTop - 28) / 4)
    ctx.fillRect(0, ry, width, 3)
  }

  // Torcida animada
  const jumpAmp = 1.5 + crowdExcitement * 7.5
  const jumpSpeed = 2.6 + crowdExcitement * 9.0
  for (const dot of CROWD_DOTS) {
    const x = dot.u * width
    const archCurve = Math.sin(dot.u * Math.PI) * 28
    const yBase = standTop + 30 - archCurve * 0.65 + dot.v * (standBottom - standTop - 36)
    const bounce = Math.abs(Math.sin(time * jumpSpeed + dot.phase)) * jumpAmp
    ctx.fillStyle = dot.color
    ctx.globalAlpha = 0.72
    ctx.beginPath()
    ctx.arc(x, yBase - bounce, dot.size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Cobertura superior do estádio
  ctx.strokeStyle = 'rgba(226,232,240,0.22)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(0, standTop + 24)
  ctx.quadraticCurveTo(width * 0.5, standTop - 18, width, standTop + 24)
  ctx.stroke()

  // Placas de publicidade LED atrás da linha de fundo
  const adLeft = projectPoint({ x: -24, y: 0, z: -5.5 }, state.camera, width, state.height)
  const adRight = projectPoint({ x: 24, y: 0, z: -5.5 }, state.camera, width, state.height)
  const adTop = projectPoint({ x: 0, y: 1.05, z: -5.5 }, state.camera, width, state.height)
  const adBot = projectPoint({ x: 0, y: 0, z: -5.5 }, state.camera, width, state.height)
  const boardY = Math.min(horizonY + 8, adTop.y)
  const boardH = Math.max(16, adBot.y - boardY)
  const x0 = Math.min(0, adLeft.x)
  const x1 = Math.max(width, adRight.x)

  const ledGrad = ctx.createLinearGradient(x0, boardY, x1, boardY)
  ledGrad.addColorStop(0, '#0f172a')
  ledGrad.addColorStop(0.25, '#1e3a8a')
  ledGrad.addColorStop(0.5, '#0369a1')
  ledGrad.addColorStop(0.75, '#047857')
  ledGrad.addColorStop(1, '#0f172a')
  ctx.fillStyle = ledGrad
  ctx.fillRect(x0, boardY, x1 - x0, boardH)

  // Linha de brilho LED animada
  ctx.fillStyle = state.crowdExcitement > 0.25 ? '#fbbf24' : '#38bdf8'
  ctx.fillRect(x0, boardY, x1 - x0, 2.5)
  ctx.fillStyle = 'rgba(255,255,255,0.68)'
  ctx.font = `700 ${Math.max(10, Math.min(14, boardH * 0.52))}px "Chakra Petch", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const bannerLabels = ['MAGICAL KICKS', 'RELOADED', 'TRIVELA', 'FOLHA SECA', 'GOLAÇO!']
  const span = width / bannerLabels.length
  for (let i = 0; i < bannerLabels.length; i++) {
    ctx.fillText(bannerLabels[i], span * (i + 0.5), boardY + boardH * 0.56)
  }
}

function drawPitch(
  ctx: CanvasRenderingContext2D,
  state: RenderContextState,
  palette: (typeof SKY_PALETTES)[SkyTheme],
  horizonY: number
): void {
  const { width, height, camera } = state

  // Base do gramado
  const turfGrad = ctx.createLinearGradient(0, horizonY, 0, height)
  turfGrad.addColorStop(0, palette.grassFar)
  turfGrad.addColorStop(0.35, palette.grassA)
  turfGrad.addColorStop(1, palette.grassB)
  ctx.fillStyle = turfGrad
  ctx.fillRect(0, horizonY - 2, width, height - horizonY + 4)

  // Faixas cortadas em perspectiva (horizontais)
  const stripeDepth = 3.2
  for (let i = -2; i < 16; i++) {
    if (i % 2 === 0) continue
    const zNear = i * stripeDepth
    const zFar = (i + 1) * stripeDepth
    drawGroundQuad(
      ctx,
      camera,
      width,
      height,
      { x: -34, y: 0, z: zFar },
      { x: 34, y: 0, z: zFar },
      { x: 34, y: 0, z: zNear },
      { x: -34, y: 0, z: zNear },
      'rgba(255,255,255,0.055)'
    )
  }

  // Faixas sutis verticais no centro para dar noção extra de profundidade
  for (let x = -20; x <= 20; x += 8) {
    drawGroundQuad(
      ctx,
      camera,
      width,
      height,
      { x: x - 2, y: 0, z: -4 },
      { x: x + 2, y: 0, z: -4 },
      { x: x + 2, y: 0, z: 42 },
      { x: x - 2, y: 0, z: 42 },
      'rgba(0,0,0,0.035)'
    )
  }

  // Linhas de cal do campo
  ctx.strokeStyle = 'rgba(255,255,255,0.88)'
  ctx.lineWidth = Math.max(2, width * 0.0024)
  ctx.lineJoin = 'round'

  // Linha de fundo / gol
  drawGroundLine(ctx, camera, width, height, { x: -34, y: 0, z: 0 }, { x: 34, y: 0, z: 0 })

  // Pequena área (5.5m)
  drawGroundLine(ctx, camera, width, height, { x: -SIX_YARD_WIDTH / 2, y: 0, z: 0 }, { x: -SIX_YARD_WIDTH / 2, y: 0, z: SIX_YARD_DEPTH })
  drawGroundLine(ctx, camera, width, height, { x: SIX_YARD_WIDTH / 2, y: 0, z: 0 }, { x: SIX_YARD_WIDTH / 2, y: 0, z: SIX_YARD_DEPTH })
  drawGroundLine(
    ctx,
    camera,
    width,
    height,
    { x: -SIX_YARD_WIDTH / 2, y: 0, z: SIX_YARD_DEPTH },
    { x: SIX_YARD_WIDTH / 2, y: 0, z: SIX_YARD_DEPTH }
  )

  // Grande área (16.5m)
  drawGroundLine(ctx, camera, width, height, { x: -BOX_WIDTH / 2, y: 0, z: 0 }, { x: -BOX_WIDTH / 2, y: 0, z: BOX_DEPTH })
  drawGroundLine(ctx, camera, width, height, { x: BOX_WIDTH / 2, y: 0, z: 0 }, { x: BOX_WIDTH / 2, y: 0, z: BOX_DEPTH })
  drawGroundLine(ctx, camera, width, height, { x: -BOX_WIDTH / 2, y: 0, z: BOX_DEPTH }, { x: BOX_WIDTH / 2, y: 0, z: BOX_DEPTH })

  // Marca do pênalti
  const penP = projectPoint({ x: 0, y: 0, z: PENALTY_SPOT_Z }, camera, width, height)
  if (penP.visible) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.beginPath()
    ctx.ellipse(penP.x, penP.y, Math.max(3, 0.16 * penP.scale), Math.max(1.5, 0.06 * penP.scale), 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Meia-lua da grande área (arco fora de z=16.5 com raio 9.15m centrado no pênalti)
  ctx.beginPath()
  let started = false
  for (let i = 0; i <= 32; i++) {
    const angle = -0.92 + (i / 32) * 1.84
    const wx = Math.sin(angle) * 9.15
    const wz = PENALTY_SPOT_Z + Math.cos(angle) * 9.15
    if (wz < BOX_DEPTH) continue
    const p = projectPoint({ x: wx, y: 0, z: wz }, camera, width, height)
    if (!p.visible) continue
    if (!started) {
      ctx.moveTo(p.x, p.y)
      started = true
    } else {
      ctx.lineTo(p.x, p.y)
    }
  }
  ctx.stroke()

  // Círculo sutil de marca da falta (spray branco)
  const fP = projectPoint({ x: state.ballStart.x, y: 0, z: state.ballStart.z }, camera, width, height)
  if (fP.visible) {
    ctx.fillStyle = 'rgba(255,255,255,0.34)'
    ctx.beginPath()
    ctx.ellipse(fP.x, fP.y, 0.28 * fP.scale, 0.1 * fP.scale, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Spray branco dos árbitros sob a barreira
  if (state.wall.length > 0) {
    const first = state.wall[0]
    const last = state.wall[state.wall.length - 1]
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = Math.max(2, 0.08 * projectPoint({ x: first.x, y: 0, z: first.z }, camera, width, height).scale)
    ctx.setLineDash([8, 6])
    drawGroundLine(
      ctx,
      camera,
      width,
      height,
      { x: first.x - 0.35, y: 0, z: first.z + 0.15 },
      { x: last.x + 0.35, y: 0, z: last.z + 0.15 }
    )
    ctx.restore()
  }
}

function drawGroundLine(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  width: number,
  height: number,
  a: Vec3,
  b: Vec3
): void {
  const pa = projectPoint(a, camera, width, height)
  const pb = projectPoint(b, camera, width, height)
  if (!pa.visible || !pb.visible) return
  ctx.beginPath()
  ctx.moveTo(pa.x, pa.y)
  ctx.lineTo(pb.x, pb.y)
  ctx.stroke()
}

function drawGroundQuad(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  width: number,
  height: number,
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
  color: string
): void {
  const pa = projectPoint(a, camera, width, height)
  const pb = projectPoint(b, camera, width, height)
  const pc = projectPoint(c, camera, width, height)
  const pd = projectPoint(d, camera, width, height)
  if (!pa.visible || !pb.visible || !pc.visible || !pd.visible) return
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(pa.x, pa.y)
  ctx.lineTo(pb.x, pb.y)
  ctx.lineTo(pc.x, pc.y)
  ctx.lineTo(pd.x, pd.y)
  ctx.closePath()
  ctx.fill()
}

function drawWindFlag(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, wind, time } = state
  const basePos = { x: GOAL_HALF_W + 4.8, y: 0, z: -0.2 }
  const topPos = { x: basePos.x, y: 3.1, z: basePos.z }
  const pb = projectPoint(basePos, camera, width, height)
  const pt = projectPoint(topPos, camera, width, height)
  if (!pb.visible || !pt.visible) return

  // Mastro
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = Math.max(2, 0.06 * pt.scale)
  ctx.beginPath()
  ctx.moveTo(pb.x, pb.y)
  ctx.lineTo(pt.x, pt.y)
  ctx.stroke()

  // Bandeira tremulando conforme direção e intensidade do vento
  const dirX = Math.sin((wind.angleDeg * Math.PI) / 180)
  const dirSign = Math.abs(dirX) < 0.08 ? 1 : Math.sign(dirX)
  const strength = Math.min(1, wind.speed / 10)
  const flagLen = (0.35 + strength * 0.95) * pt.scale * dirSign
  const wave = Math.sin(time * (4 + strength * 10)) * (0.08 + strength * 0.14) * pt.scale
  const flagH = 0.42 * pt.scale

  ctx.fillStyle = wind.speed > 6.5 ? '#ef4444' : wind.speed > 3 ? '#f59e0b' : '#38bdf8'
  ctx.beginPath()
  ctx.moveTo(pt.x, pt.y)
  ctx.quadraticCurveTo(pt.x + flagLen * 0.5, pt.y + wave, pt.x + flagLen, pt.y + flagH * 0.28 - wave * 0.7)
  ctx.lineTo(pt.x + flagLen * 0.85, pt.y + flagH - wave * 0.5)
  ctx.quadraticCurveTo(pt.x + flagLen * 0.45, pt.y + flagH * 0.85 + wave * 0.5, pt.x, pt.y + flagH)
  ctx.closePath()
  ctx.fill()
}

function displaceByRipples(p: Vec3, ripples: NetRipple[]): Vec3 {
  let dx = 0
  let dy = 0
  let dz = 0
  for (const r of ripples) {
    const dist = Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z)
    if (dist > 2.4) continue
    const decay = Math.max(0, 1 - r.age / 1.3)
    const wave = Math.sin(dist * 5.2 - r.age * 19) * Math.exp(-dist * 1.15) * decay * r.strength * 0.36
    if (r.side === 'back') dz -= wave
    else if (r.side === 'left') dx -= wave
    else if (r.side === 'right') dx += wave
    else dy += wave
  }
  return { x: p.x + dx, y: p.y + dy, z: p.z + dz }
}

function drawGoalNet(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, ripples } = state

  // Fundo sutil atrás da rede para melhor contraste da bola
  const bl = projectPoint({ x: -GOAL_HALF_W, y: 0, z: -GOAL_DEPTH }, camera, width, height)
  const br = projectPoint({ x: GOAL_HALF_W, y: 0, z: -GOAL_DEPTH }, camera, width, height)
  const tl = projectPoint({ x: -GOAL_HALF_W, y: GOAL_HEIGHT, z: -GOAL_DEPTH }, camera, width, height)
  const tr = projectPoint({ x: GOAL_HALF_W, y: GOAL_HEIGHT, z: -GOAL_DEPTH }, camera, width, height)
  if (bl.visible && br.visible && tl.visible && tr.visible) {
    ctx.fillStyle = 'rgba(15,23,42,0.16)'
    ctx.beginPath()
    ctx.moveTo(bl.x, bl.y)
    ctx.lineTo(br.x, br.y)
    ctx.lineTo(tr.x, tr.y)
    ctx.lineTo(tl.x, tl.y)
    ctx.closePath()
    ctx.fill()
  }

  ctx.strokeStyle = 'rgba(241,245,249,0.42)'
  ctx.lineWidth = 1

  const projDisplaced = (x: number, y: number, z: number) =>
    projectPoint(displaceByRipples({ x, y, z }, ripples), camera, width, height)

  // Malha da rede traseira (z = -GOAL_DEPTH)
  const cols = 18
  const rows = 8
  for (let i = 0; i <= cols; i++) {
    const x = -GOAL_HALF_W + (i / cols) * (GOAL_HALF_W * 2)
    ctx.beginPath()
    for (let j = 0; j <= rows; j++) {
      const y = (j / rows) * GOAL_HEIGHT
      const p = projDisplaced(x, y, -GOAL_DEPTH)
      if (!p.visible) continue
      if (j === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }
  for (let j = 0; j <= rows; j++) {
    const y = (j / rows) * GOAL_HEIGHT
    ctx.beginPath()
    for (let i = 0; i <= cols; i++) {
      const x = -GOAL_HALF_W + (i / cols) * (GOAL_HALF_W * 2)
      const p = projDisplaced(x, y, -GOAL_DEPTH)
      if (!p.visible) continue
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }

  // Malhas laterais
  const zSteps = 6
  for (const sideX of [-GOAL_HALF_W, GOAL_HALF_W]) {
    for (let k = 0; k <= zSteps; k++) {
      const z = -(k / zSteps) * GOAL_DEPTH
      ctx.beginPath()
      for (let j = 0; j <= rows; j++) {
        const y = (j / rows) * GOAL_HEIGHT
        const p = projDisplaced(sideX, y, z)
        if (!p.visible) continue
        if (j === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      ctx.stroke()
    }
    for (let j = 0; j <= rows; j++) {
      const y = (j / rows) * GOAL_HEIGHT
      ctx.beginPath()
      for (let k = 0; k <= zSteps; k++) {
        const z = -(k / zSteps) * GOAL_DEPTH
        const p = projDisplaced(sideX, y, z)
        if (!p.visible) continue
        if (k === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      }
      ctx.stroke()
    }
  }

  // Rede superior
  for (let i = 0; i <= cols; i += 2) {
    const x = -GOAL_HALF_W + (i / cols) * (GOAL_HALF_W * 2)
    const p1 = projDisplaced(x, GOAL_HEIGHT, 0)
    const p2 = projDisplaced(x, GOAL_HEIGHT, -GOAL_DEPTH)
    if (p1.visible && p2.visible) {
      ctx.beginPath()
      ctx.moveTo(p1.x, p1.y)
      ctx.lineTo(p2.x, p2.y)
      ctx.stroke()
    }
  }

  // Suportes traseiros metálicos
  ctx.strokeStyle = 'rgba(203,213,225,0.65)'
  ctx.lineWidth = Math.max(2, width * 0.0022)
  for (const sx of [-GOAL_HALF_W, GOAL_HALF_W]) {
    const pTopFront = projectPoint({ x: sx, y: GOAL_HEIGHT, z: 0 }, camera, width, height)
    const pTopBack = projectPoint({ x: sx, y: GOAL_HEIGHT, z: -GOAL_DEPTH }, camera, width, height)
    const pBotBack = projectPoint({ x: sx, y: 0, z: -GOAL_DEPTH }, camera, width, height)
    const pBotFront = projectPoint({ x: sx, y: 0, z: 0 }, camera, width, height)
    if (pTopFront.visible && pTopBack.visible && pBotBack.visible && pBotFront.visible) {
      ctx.beginPath()
      ctx.moveTo(pTopFront.x, pTopFront.y)
      ctx.lineTo(pTopBack.x, pTopBack.y)
      ctx.lineTo(pBotBack.x, pBotBack.y)
      ctx.lineTo(pBotFront.x, pBotFront.y)
      ctx.stroke()
    }
  }
}

function drawTargets(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, targets, time } = state
  for (const t of targets) {
    if (t.hit && t.hitTimer <= 0) continue
    const p = projectPoint({ x: t.x, y: t.y, z: -0.05 }, camera, width, height)
    if (!p.visible) continue
    const r = t.radius * p.scale
    const pulse = 1 + Math.sin(time * 5 + t.pulse) * 0.06
    const alpha = t.hit ? Math.max(0, t.hitTimer) : 0.94

    ctx.save()
    ctx.globalAlpha = alpha
    const drawR = t.hit ? r * (1.2 + (1 - t.hitTimer) * 0.6) : r * pulse

    // Anel externo
    ctx.fillStyle = t.hit ? '#fde047' : '#ef4444'
    ctx.beginPath()
    ctx.arc(p.x, p.y, drawR, 0, Math.PI * 2)
    ctx.fill()

    // Anel branco
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(p.x, p.y, drawR * 0.68, 0, Math.PI * 2)
    ctx.fill()

    // Centro dourado/vermelho
    ctx.fillStyle = t.hit ? '#10b981' : '#ef4444'
    ctx.beginPath()
    ctx.arc(p.x, p.y, drawR * 0.36, 0, Math.PI * 2)
    ctx.fill()

    // Pontos
    ctx.fillStyle = '#0f172a'
    ctx.font = `800 ${Math.max(9, Math.round(drawR * 0.42))}px "Chakra Petch", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`+${t.points}`, p.x, p.y + drawR + 10)
    ctx.restore()
  }
}

function drawGoalPosts(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height } = state
  const bl = projectPoint({ x: -GOAL_HALF_W, y: 0, z: 0 }, camera, width, height)
  const tl = projectPoint({ x: -GOAL_HALF_W, y: GOAL_HEIGHT, z: 0 }, camera, width, height)
  const tr = projectPoint({ x: GOAL_HALF_W, y: GOAL_HEIGHT, z: 0 }, camera, width, height)
  const br = projectPoint({ x: GOAL_HALF_W, y: 0, z: 0 }, camera, width, height)
  if (!bl.visible || !tl.visible || !tr.visible || !br.visible) return

  const postW = Math.max(5.5, 0.145 * tl.scale)

  // Sombra sutil das traves
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(0,0,0,0.32)'
  ctx.lineWidth = postW + 3
  ctx.beginPath()
  ctx.moveTo(bl.x + 2, bl.y + 1)
  ctx.lineTo(tl.x + 2, tl.y + 1)
  ctx.lineTo(tr.x + 2, tr.y + 1)
  ctx.lineTo(br.x + 2, br.y + 1)
  ctx.stroke()

  // Corpo principal branco
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = postW
  ctx.beginPath()
  ctx.moveTo(bl.x, bl.y)
  ctx.lineTo(tl.x, tl.y)
  ctx.lineTo(tr.x, tr.y)
  ctx.lineTo(br.x, br.y)
  ctx.stroke()

  // Brilho metálico fino
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'
  ctx.lineWidth = postW * 0.35
  ctx.beginPath()
  ctx.moveTo(bl.x - postW * 0.18, bl.y)
  ctx.lineTo(tl.x - postW * 0.18, tl.y - postW * 0.12)
  ctx.lineTo(tr.x, tr.y - postW * 0.12)
  ctx.lineTo(br.x - postW * 0.18, br.y)
  ctx.stroke()
  ctx.restore()
}

function drawDefender(ctx: CanvasRenderingContext2D, state: RenderContextState, def: WallDefender): void {
  const { camera, width, height } = state
  const baseGround = projectPoint({ x: def.x, y: 0, z: def.z }, camera, width, height)
  const feetP = projectPoint({ x: def.x, y: def.jumpY, z: def.z }, camera, width, height)
  if (!baseGround.visible || !feetP.visible) return

  const s = feetP.scale
  // Sombra no gramado (diminui quando pula para deixar a fresta bem evidente!)
  const shadowScale = Math.max(0.55, 1 - def.jumpY * 0.45)
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.18, 0.38 - def.jumpY * 0.25)})`
  ctx.beginPath()
  ctx.ellipse(baseGround.x, baseGround.y, 0.31 * s * shadowScale, 0.095 * s * shadowScale, 0, 0, Math.PI * 2)
  ctx.fill()

  const fx = feetP.x
  const fy = feetP.y
  const h = def.height * s
  const w = 0.46 * s
  const airborne = def.jumpY > 0.12
  const kneeTuck = airborne ? 0.08 * h : 0

  ctx.save()
  // Chuteiras & pernas
  ctx.fillStyle = '#0f172a'
  const legW = w * 0.3
  const footY = fy - kneeTuck * 0.35
  // Esquerda
  ctx.fillRect(fx - w * 0.34, fy - h * 0.44, legW, h * 0.42 - kneeTuck * 0.35)
  // Direita
  ctx.fillRect(fx + w * 0.05, fy - h * 0.44, legW, h * 0.42 - kneeTuck * 0.35)

  // Meiões brancos
  ctx.fillStyle = '#f8fafc'
  ctx.fillRect(fx - w * 0.34, fy - h * 0.24, legW, h * 0.18 - kneeTuck * 0.2)
  ctx.fillRect(fx + w * 0.05, fy - h * 0.24, legW, h * 0.18 - kneeTuck * 0.2)

  // Chuteiras
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.ellipse(fx - w * 0.19, footY, legW * 0.72, h * 0.032, 0, 0, Math.PI * 2)
  ctx.ellipse(fx + w * 0.2, footY, legW * 0.72, h * 0.032, 0, 0, Math.PI * 2)
  ctx.fill()

  // Calção
  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.roundRect(fx - w * 0.44, fy - h * 0.56, w * 0.88, h * 0.18, s * 0.04)
  ctx.fill()

  // Camisa da barreira (vermelho vibrante com flash se acertar)
  const jerseyColor = def.hitFlash > 0.1 ? '#fef08a' : '#dc2626'
  ctx.fillStyle = jerseyColor
  ctx.beginPath()
  ctx.roundRect(fx - w * 0.52, fy - h * 0.84, w * 1.04, h * 0.34, s * 0.07)
  ctx.fill()

  // Detalhe branco no ombro
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(fx - w * 0.5, fy - h * 0.82, w * 0.18, h * 0.12)
  ctx.fillRect(fx + w * 0.32, fy - h * 0.82, w * 0.18, h * 0.12)

  // Braços protegendo o corpo (clássico da barreira)
  ctx.strokeStyle = '#d6a47e'
  ctx.lineWidth = Math.max(2, w * 0.19)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(fx - w * 0.44, fy - h * 0.77)
  ctx.lineTo(fx - w * 0.1, fy - h * 0.56)
  ctx.moveTo(fx + w * 0.44, fy - h * 0.77)
  ctx.lineTo(fx + w * 0.1, fy - h * 0.56)
  ctx.stroke()

  // Número discreto
  ctx.fillStyle = '#ffffff'
  ctx.font = `800 ${Math.max(8, Math.round(h * 0.11))}px "Chakra Petch", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(def.jerseyNumber), fx, fy - h * 0.69)

  // Cabeça e cabelo
  ctx.fillStyle = '#d6a47e'
  ctx.beginPath()
  ctx.arc(fx, fy - h * 0.92, h * 0.088, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#1e1b18'
  ctx.beginPath()
  ctx.arc(fx, fy - h * 0.945, h * 0.084, Math.PI, Math.PI * 2)
  ctx.fill()

  // Indicador visual sutil de "fresta" quando a barreira está no ar
  if (airborne && def.jumpY > 0.32) {
    ctx.strokeStyle = 'rgba(244,63,94,0.65)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(fx - w * 0.45, baseGround.y)
    ctx.lineTo(fx + w * 0.45, baseGround.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  ctx.restore()
}

function drawGoalkeeper(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, keeper, time } = state
  const groundP = projectPoint({ x: keeper.x, y: 0, z: keeper.z }, camera, width, height)
  const bodyP = projectPoint({ x: keeper.x, y: keeper.y, z: keeper.z }, camera, width, height)
  if (!groundP.visible || !bodyP.visible) return

  const s = bodyP.scale
  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.36)'
  ctx.beginPath()
  const shadowW = keeper.diving && keeper.diveDir !== 0 ? 0.72 * s : 0.42 * s
  ctx.ellipse(groundP.x, groundP.y, shadowW, 0.1 * s, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.translate(bodyP.x, bodyP.y)

  const h = 1.88 * s
  const w = 0.52 * s
  const diveAngle = keeper.diving ? keeper.diveDir * keeper.diveProgress * (keeper.diveHeight === 'low' ? 1.28 : 1.06) : 0
  const crouch = keeper.diving ? 0 : Math.sin(time * 4.5) * (0.02 * h)

  ctx.translate(0, -h * 0.48 + crouch)
  ctx.rotate(diveAngle)

  const jerseyColor = keeper.gloveFlash > 0.1 ? '#fef08a' : '#84cc16'

  // Pernas
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(-w * 0.36, h * 0.06, w * 0.28, h * 0.42)
  ctx.fillRect(w * 0.08, h * 0.06, w * 0.28, h * 0.42)

  // Meiões
  ctx.fillStyle = '#a3e635'
  ctx.fillRect(-w * 0.36, h * 0.24, w * 0.28, h * 0.22)
  ctx.fillRect(w * 0.08, h * 0.24, w * 0.28, h * 0.22)

  // Calção
  ctx.fillStyle = '#111827'
  ctx.beginPath()
  ctx.roundRect(-w * 0.46, -h * 0.04, w * 0.92, h * 0.18, s * 0.04)
  ctx.fill()

  // Camisa do goleiro (verde-limão vibrante)
  ctx.fillStyle = jerseyColor
  ctx.beginPath()
  ctx.roundRect(-w * 0.54, -h * 0.34, w * 1.08, h * 0.34, s * 0.07)
  ctx.fill()

  // Listras nos braços e luvas esticadas
  const reachX = keeper.diving && keeper.diveDir !== 0 ? w * 1.05 : w * 0.92
  const reachY = keeper.diving && keeper.diveDir !== 0 ? -h * 0.62 : -h * 0.18

  ctx.strokeStyle = jerseyColor
  ctx.lineWidth = Math.max(3, w * 0.2)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-w * 0.42, -h * 0.26)
  ctx.lineTo(keeper.diving && keeper.diveDir !== 0 ? -reachX * 0.3 : -reachX, reachY)
  ctx.moveTo(w * 0.42, -h * 0.26)
  ctx.lineTo(keeper.diving && keeper.diveDir !== 0 ? reachX * 0.92 : reachX, reachY)
  ctx.stroke()

  // Luvas brancas/ciano
  ctx.fillStyle = keeper.gloveFlash > 0.1 ? '#38bdf8' : '#f8fafc'
  const gloveR = Math.max(3.5, w * 0.18)
  ctx.beginPath()
  ctx.arc(keeper.diving && keeper.diveDir !== 0 ? -reachX * 0.3 : -reachX, reachY, gloveR, 0, Math.PI * 2)
  ctx.arc(keeper.diving && keeper.diveDir !== 0 ? reachX * 0.92 : reachX, reachY, gloveR, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.2
  ctx.stroke()

  // Cabeça
  ctx.fillStyle = '#e0b08a'
  ctx.beginPath()
  ctx.arc(0, -h * 0.44, h * 0.09, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#292524'
  ctx.beginPath()
  ctx.arc(0, -h * 0.465, h * 0.085, Math.PI, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function drawStriker(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, ballStart, runupProgress, strikerFollowThrough, phase } = state
  // Posição inicial atrás e levemente à esquerda da bola (clássico destro)
  const startX = ballStart.x - 1.15
  const startZ = ballStart.z + 2.35
  const kickX = ballStart.x - 0.58
  const kickZ = ballStart.z + 0.52

  const t = phase === 'runup' ? runupProgress : phase === 'flying' || phase === 'result' ? 1 : 0
  const ease = 1 - Math.pow(1 - t, 2)
  const wx = startX + (kickX - startX) * ease
  const wz = startZ + (kickZ - startZ) * ease

  const p = projectPoint({ x: wx, y: 0, z: wz }, camera, width, height)
  if (!p.visible) return

  const s = p.scale
  const h = 1.82 * s
  const w = 0.48 * s

  // Sombra
  ctx.fillStyle = 'rgba(0,0,0,0.34)'
  ctx.beginPath()
  ctx.ellipse(p.x, p.y, 0.34 * s, 0.1 * s, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.translate(p.x, p.y)

  const swing = phase === 'runup' ? Math.sin(runupProgress * Math.PI * 2.5) * 0.18 : 0
  const followKick = strikerFollowThrough * 0.52

  // Perna de apoio
  ctx.fillStyle = '#e0b08a'
  ctx.fillRect(-w * 0.32, -h * 0.42, w * 0.22, h * 0.38)
  ctx.fillStyle = '#1e3a8a'
  ctx.fillRect(-w * 0.32, -h * 0.23, w * 0.22, h * 0.19)
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.ellipse(-w * 0.21, -h * 0.02, w * 0.17, h * 0.032, 0, 0, Math.PI * 2)
  ctx.fill()

  // Perna do chute (anima no run-up / follow-through)
  ctx.save()
  ctx.translate(w * 0.18, -h * 0.42)
  ctx.rotate(-followKick - swing)
  ctx.fillStyle = '#e0b08a'
  ctx.fillRect(-w * 0.11, 0, w * 0.22, h * 0.38)
  ctx.fillStyle = '#1e3a8a'
  ctx.fillRect(-w * 0.11, h * 0.19, w * 0.22, h * 0.19)
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.ellipse(0.02 * w, h * 0.4, w * 0.17, h * 0.034, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Inclinação leve do tronco ao bater na bola
  ctx.rotate(-followKick * 0.22 + (phase === 'runup' ? 0.06 : 0))

  // Calção branco
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.roundRect(-w * 0.45, -h * 0.56, w * 0.9, h * 0.19, s * 0.04)
  ctx.fill()

  // Camisa azul clássica (#10 — homenagem sutil ao Baggio!)
  ctx.fillStyle = '#1d4ed8'
  ctx.beginPath()
  ctx.roundRect(-w * 0.53, -h * 0.85, w * 1.06, h * 0.34, s * 0.07)
  ctx.fill()

  // Braços abertos para equilíbrio
  ctx.strokeStyle = '#e0b08a'
  ctx.lineWidth = Math.max(2.5, w * 0.18)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-w * 0.48, -h * 0.78)
  ctx.lineTo(-w * 0.92, -h * 0.58 - followKick * h * 0.22)
  ctx.moveTo(w * 0.48, -h * 0.78)
  ctx.lineTo(w * 0.88, -h * 0.62 + followKick * h * 0.15)
  ctx.stroke()

  // Número 10 nas costas
  ctx.fillStyle = '#f8fafc'
  ctx.font = `900 ${Math.max(9, Math.round(h * 0.135))}px "Chakra Petch", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('10', 0, -h * 0.68)

  // Cabeça + rabo de cavalo nostálgico
  ctx.fillStyle = '#1c1917'
  ctx.beginPath()
  ctx.arc(0, -h * 0.93, h * 0.09, 0, Math.PI * 2)
  ctx.fill()
  // Rabo de cavalo
  ctx.strokeStyle = '#1c1917'
  ctx.lineWidth = Math.max(2.5, w * 0.12)
  ctx.beginPath()
  ctx.moveTo(0, -h * 0.9)
  ctx.quadraticCurveTo(w * 0.14, -h * 0.82, w * 0.06, -h * 0.76)
  ctx.stroke()

  ctx.restore()
}

function drawBallTrail(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { ball, camera, width, height } = state
  if (ball.trail.length < 2) return
  const profile = KICK_PROFILES[ball.kickType]

  ctx.save()
  ctx.lineCap = 'round'
  for (let i = 1; i < ball.trail.length; i++) {
    const p0 = projectPoint(ball.trail[i - 1], camera, width, height)
    const p1 = projectPoint(ball.trail[i], camera, width, height)
    if (!p0.visible || !p1.visible) continue
    const ratio = i / ball.trail.length
    const alpha = Math.min(0.82, ball.trail[i].alpha * ratio)
    const lineW = Math.max(1.5, BALL_RADIUS * 1.45 * p1.scale * ratio)

    ctx.strokeStyle = profile.color
    ctx.globalAlpha = alpha
    ctx.lineWidth = lineW
    ctx.beginPath()
    ctx.moveTo(p0.x, p0.y)
    ctx.lineTo(p1.x, p1.y)
    ctx.stroke()

    // Núcleo luminoso branco
    ctx.strokeStyle = '#ffffff'
    ctx.globalAlpha = alpha * 0.55
    ctx.lineWidth = lineW * 0.36
    ctx.beginPath()
    ctx.moveTo(p0.x, p0.y)
    ctx.lineTo(p1.x, p1.y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawBall(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { ball, camera, width, height } = state
  const groundP = projectPoint({ x: ball.pos.x, y: 0, z: ball.pos.z }, camera, width, height)
  const p = projectPoint(ball.pos, camera, width, height)
  if (!p.visible) return

  const heightAbove = Math.max(0, ball.pos.y - BALL_RADIUS)
  if (groundP.visible) {
    const shadowFade = Math.max(0.14, 0.48 - heightAbove * 0.08)
    const shadowShrink = Math.max(0.42, 1 - heightAbove * 0.14)
    ctx.fillStyle = `rgba(0,0,0,${shadowFade})`
    ctx.beginPath()
    ctx.ellipse(
      groundP.x,
      groundP.y,
      BALL_RADIUS * 1.15 * groundP.scale * shadowShrink,
      BALL_RADIUS * 0.38 * groundP.scale * shadowShrink,
      0,
      0,
      Math.PI * 2
    )
    ctx.fill()
  }

  const r = Math.max(4.5, BALL_RADIUS * p.scale)
  ctx.save()
  ctx.translate(p.x, p.y)

  // Halo sutil colorido em tipos especiais em voo
  if (ball.active) {
    const profile = KICK_PROFILES[ball.kickType]
    const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.9)
    glow.addColorStop(0, `${profile.color}66`)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2)
    ctx.fill()
  }

  // Esfera 3D da bola
  const ballGrad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.12, 0, 0, r)
  ballGrad.addColorStop(0, '#ffffff')
  ballGrad.addColorStop(0.68, '#e2e8f0')
  ballGrad.addColorStop(1, '#64748b')
  ctx.fillStyle = ballGrad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  // Gomos pretos rotacionados
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.clip()
  ctx.rotate(ball.rotAngle)
  ctx.fillStyle = '#0f172a'
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65, r * 0.25, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.27, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  // Contorno suave
  ctx.strokeStyle = 'rgba(15,23,42,0.55)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.stroke()

  ctx.restore()
}

function drawParticles(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { particles, camera, width, height } = state
  ctx.save()
  for (const pt of particles) {
    const p = projectPoint({ x: pt.x, y: pt.y, z: pt.z }, camera, width, height)
    if (!p.visible) continue
    const alpha = Math.max(0, pt.life / pt.maxLife)
    ctx.globalAlpha = alpha
    ctx.fillStyle = pt.color
    const sz = Math.max(2, pt.size * p.scale)
    if (pt.shape === 'confetti') {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(pt.rot)
      ctx.fillRect(-sz * 0.7, -sz * 0.35, sz * 1.4, sz * 0.7)
      ctx.restore()
    } else if (pt.shape === 'spark') {
      ctx.beginPath()
      ctx.arc(p.x, p.y, sz * 0.6, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.arc(p.x, p.y, sz * 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawWindStreaks(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { width, height, wind, time } = state
  const intensity = Math.min(1, wind.speed / 11)
  const dirX = Math.sin((wind.angleDeg * Math.PI) / 180)
  if (Math.abs(dirX) < 0.08) return

  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 1.4
  const count = Math.floor(4 + intensity * 10)
  for (let i = 0; i < count; i++) {
    const speed = 140 + intensity * 380 + (i % 3) * 60
    const rawX = (time * speed * Math.sign(dirX) + i * 213.7) % (width + 200)
    const x = rawX < -100 ? rawX + width + 200 : rawX - 100
    const y = (height * 0.16) + ((i * 97.3) % (height * 0.58))
    const len = 36 + intensity * 58
    ctx.globalAlpha = 0.12 + intensity * 0.24
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + len * Math.sign(dirX), y + Math.sin(time * 2 + i) * 3)
    ctx.stroke()
  }
  ctx.restore()
}

function drawTeammateLandingZones(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { camera, width, height, teammates, time } = state
  ctx.save()
  for (const tm of teammates) {
    const startP = projectPoint({ x: tm.startX, y: 0.04, z: tm.startZ }, camera, width, height)
    const targetP = projectPoint({ x: tm.targetX, y: 0.04, z: tm.targetZ }, camera, width, height)
    if (!targetP.visible) continue

    // Seta tracejada indicando a corrida do companheiro
    if (startP.visible) {
      ctx.strokeStyle = 'rgba(56,189,248,0.68)'
      ctx.lineWidth = 2.5
      ctx.setLineDash([7, 7])
      ctx.beginPath()
      ctx.moveTo(startP.x, startP.y)
      ctx.lineTo(targetP.x, targetP.y)
      ctx.stroke()
      ctx.setLineDash([])
    }

    // Anel pulsante na área alvo
    const pulse = 1 + Math.sin(time * 4.5 + tm.jerseyNumber) * 0.1
    const r = Math.max(16, 1.05 * targetP.scale * pulse)
    ctx.strokeStyle = tm.jerseyNumber === 9 ? '#fde047' : '#38bdf8'
    ctx.fillStyle = tm.jerseyNumber === 9 ? 'rgba(253,224,71,0.16)' : 'rgba(56,189,248,0.16)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.ellipse(targetP.x, targetP.y, r, r * 0.34, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    ctx.font = '800 11px "Chakra Petch", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = tm.jerseyNumber === 9 ? '#fef08a' : '#bae6fd'
    ctx.fillText(`CRUZAR #${tm.jerseyNumber}`, targetP.x, targetP.y - r * 0.45 - 6)
  }
  ctx.restore()
}

function drawTeammate(ctx: CanvasRenderingContext2D, state: RenderContextState, tm: Teammate): void {
  const { camera, width, height, time } = state
  const groundP = projectPoint({ x: tm.x, y: 0, z: tm.z }, camera, width, height)
  const feetP = projectPoint({ x: tm.x, y: tm.jumpY, z: tm.z }, camera, width, height)
  if (!groundP.visible || !feetP.visible) return

  const s = feetP.scale
  const shadowScale = Math.max(0.55, 1 - tm.jumpY * 0.42)
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.18, 0.38 - tm.jumpY * 0.22)})`
  ctx.beginPath()
  ctx.ellipse(groundP.x, groundP.y, 0.32 * s * shadowScale, 0.095 * s * shadowScale, 0, 0, Math.PI * 2)
  ctx.fill()

  const fx = feetP.x
  const fy = feetP.y
  const h = 1.85 * s
  const w = 0.48 * s
  const running = tm.runProgress > 0 && tm.runProgress < 1 && !tm.hasFinished
  const stride = running ? Math.sin(time * 18 + tm.jerseyNumber) * 0.1 * h : 0
  const tilt = tm.finishType === 'volley' ? 0.28 : tm.finishType === 'header' ? -0.14 : 0

  ctx.save()
  ctx.translate(fx, fy)
  ctx.rotate(tilt)

  // Pernas
  ctx.fillStyle = '#e0b08a'
  ctx.fillRect(-w * 0.32, -h * 0.44 + stride * 0.4, w * 0.25, h * 0.4)
  ctx.fillRect(w * 0.07, -h * 0.44 - stride * 0.4, w * 0.25, h * 0.4)

  // Meiões
  ctx.fillStyle = '#1e3a8a'
  ctx.fillRect(-w * 0.32, -h * 0.23 + stride * 0.4, w * 0.25, h * 0.19)
  ctx.fillRect(w * 0.07, -h * 0.23 - stride * 0.4, w * 0.25, h * 0.19)

  // Calção branco
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.roundRect(-w * 0.45, -h * 0.56, w * 0.9, h * 0.18, s * 0.04)
  ctx.fill()

  // Camisa azul royal do companheiro
  ctx.fillStyle = tm.hitFlash > 0.1 ? '#fef08a' : '#2563eb'
  ctx.beginPath()
  ctx.roundRect(-w * 0.52, -h * 0.85, w * 1.04, h * 0.34, s * 0.07)
  ctx.fill()

  // Número
  ctx.fillStyle = '#ffffff'
  ctx.font = `900 ${Math.max(8, Math.round(h * 0.12))}px "Chakra Petch", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(tm.jerseyNumber), 0, -h * 0.69)

  // Braços
  ctx.strokeStyle = '#e0b08a'
  ctx.lineWidth = Math.max(2, w * 0.18)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-w * 0.46, -h * 0.77)
  ctx.lineTo(-w * 0.82, -h * 0.58 - (tm.finishType === 'header' ? h * 0.16 : 0))
  ctx.moveTo(w * 0.46, -h * 0.77)
  ctx.lineTo(w * 0.82, -h * 0.58 - (tm.finishType === 'header' ? h * 0.16 : 0))
  ctx.stroke()

  // Cabeça
  ctx.fillStyle = '#e0b08a'
  ctx.beginPath()
  ctx.arc(0, -h * 0.92, h * 0.088, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = tm.jerseyNumber === 9 ? '#1c1917' : '#78350f'
  ctx.beginPath()
  ctx.arc(0, -h * 0.945, h * 0.085, Math.PI, Math.PI * 2)
  ctx.fill()

  // Marcador discreto acima da cabeça quando aguardando cruzamento
  if (state.phase === 'aiming') {
    ctx.fillStyle = tm.jerseyNumber === 9 ? '#fde047' : '#38bdf8'
    ctx.beginPath()
    ctx.moveTo(0, -h * 1.12)
    ctx.lineTo(-5, -h * 1.24)
    ctx.lineTo(5, -h * 1.24)
    ctx.closePath()
    ctx.fill()
  }

  ctx.restore()
}

function drawBoxMarker(ctx: CanvasRenderingContext2D, state: RenderContextState, mk: BoxMarker): void {
  const { camera, width, height } = state
  const groundP = projectPoint({ x: mk.x, y: 0, z: mk.z }, camera, width, height)
  const feetP = projectPoint({ x: mk.x, y: mk.jumpY, z: mk.z }, camera, width, height)
  if (!groundP.visible || !feetP.visible) return

  const s = feetP.scale
  ctx.fillStyle = 'rgba(0,0,0,0.3)'
  ctx.beginPath()
  ctx.ellipse(groundP.x, groundP.y, 0.3 * s, 0.09 * s, 0, 0, Math.PI * 2)
  ctx.fill()

  const fx = feetP.x
  const fy = feetP.y
  const h = 1.82 * s
  const w = 0.45 * s

  ctx.save()
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(fx - w * 0.32, fy - h * 0.43, w * 0.25, h * 0.41)
  ctx.fillRect(fx + w * 0.07, fy - h * 0.43, w * 0.25, h * 0.41)

  ctx.fillStyle = '#1e293b'
  ctx.beginPath()
  ctx.roundRect(fx - w * 0.43, fy - h * 0.56, w * 0.86, h * 0.17, s * 0.04)
  ctx.fill()

  ctx.fillStyle = mk.hitFlash > 0.1 ? '#fef08a' : '#b91c1c'
  ctx.beginPath()
  ctx.roundRect(fx - w * 0.5, fy - h * 0.84, w, h * 0.33, s * 0.07)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.font = `800 ${Math.max(8, Math.round(h * 0.11))}px "Chakra Petch", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(mk.jerseyNumber), fx, fy - h * 0.68)

  ctx.fillStyle = '#d6a47e'
  ctx.beginPath()
  ctx.arc(fx, fy - h * 0.92, h * 0.085, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawGoalAimMarker(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { classic, camera, width, height, kickType, time, situation, ballStart } = state
  const profile = KICK_PROFILES[kickType]
  const hNorm = classic.step >= 1 ? classic.powerValue : 0.45
  const target = aimTargetFromNormalized(classic.aimValue, hNorm, situation, ballStart)
  const p = projectPoint(target, camera, width, height)
  if (!p.visible) return

  const pulse = 1 + Math.sin(time * 8) * 0.12
  const r = Math.max(12, 18 * pulse)

  ctx.save()
  // Linha guia no chão da bola até a direção escolhida
  const bp = projectPoint({ x: ballStart.x, y: 0, z: ballStart.z }, camera, width, height)
  const gp = projectPoint({ x: target.x, y: 0, z: target.z }, camera, width, height)
  if (bp.visible && gp.visible) {
    ctx.strokeStyle = classic.step === 2 ? `${profile.color}33` : `${profile.color}88`
    ctx.lineWidth = 2.5
    ctx.setLineDash([8, 8])
    ctx.beginPath()
    ctx.moveTo(bp.x, bp.y)
    ctx.lineTo(gp.x, gp.y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Mira no plano do gol / área
  ctx.strokeStyle = classic.lockedAim ? '#fde047' : profile.color
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(p.x - r - 6, p.y)
  ctx.lineTo(p.x - r + 4, p.y)
  ctx.moveTo(p.x + r - 4, p.y)
  ctx.lineTo(p.x + r + 6, p.y)
  ctx.moveTo(p.x, p.y - r - 6)
  ctx.lineTo(p.x, p.y - r + 4)
  ctx.moveTo(p.x, p.y + r - 4)
  ctx.lineTo(p.x, p.y + r + 6)
  ctx.stroke()

  // Seta superior
  ctx.fillStyle = classic.lockedAim ? '#fde047' : profile.color
  ctx.beginPath()
  ctx.moveTo(p.x, p.y - r - 8)
  ctx.lineTo(p.x - 6, p.y - r - 17)
  ctx.lineTo(p.x + 6, p.y - r - 17)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawClassicOverlays(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { classic, width, height, kickType, camera, ballStart, situation, time } = state
  const profile = KICK_PROFILES[kickType]

  ctx.save()

  // 1. Barra principal sempre acima da área inferior (zero sobreposição no celular!)
  const compact = width < 480
  const barW = Math.min(340, width * 0.84)
  const barH = 16
  const barX = (width - barW) * 0.5
  const defaultBarY = height - (height < 480 ? 96 : width < 640 ? 156 : 154)
  const barY =
    typeof state.classicBarMaxBottom === 'number' && Number.isFinite(state.classicBarMaxBottom)
      ? Math.max(height * 0.45, Math.min(height - 48, state.classicBarMaxBottom - 36))
      : defaultBarY

  if (classic.step === 0) {
    drawGaugeLabel(
      ctx,
      width * 0.5,
      barY - 14,
      situation === 'cross'
        ? compact
          ? '1. ALVO DO CRUZAMENTO'
          : '1. ALVO DO CRUZAMENTO  •  TOQUE OU CLIQUE'
        : compact
        ? '1. DIREÇÃO • TOQUE'
        : '1. DIREÇÃO  •  TOQUE OU CLIQUE',
      '#38bdf8'
    )
  } else if (classic.step === 1) {
    drawGaugeLabel(
      ctx,
      width * 0.5,
      barY - 14,
      situation === 'cross'
        ? compact
          ? '2. ALTURA DA BOLA'
          : '2. ALTURA DA BOLA  •  RASTEIRA ◄───► ALTA'
        : compact
        ? '2. ALTURA / FORÇA'
        : '2. ALTURA / FORÇA  •  BAIXO ◄───► ALTO',
      '#e2e8f0'
    )
  } else {
    drawGaugeLabel(
      ctx,
      width * 0.5,
      barY - 14,
      kickType === 'knuckleball'
        ? compact
          ? '3. FOLHA SECA • CENTRO'
          : '3. FOLHA SECA  •  MIRA NO CENTRO PARA MÁXIMO EFEITO'
        : compact
        ? '3. CURVA • TOQUE P/ CHUTAR!'
        : '3. CURVA / EFEITO  •  TOQUE PARA CHUTAR!',
      profile.color
    )
  }

  // Fundo da barra principal
  ctx.fillStyle = 'rgba(15,23,42,0.82)'
  ctx.beginPath()
  ctx.roundRect(barX, barY, barW, barH, 999)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  if (classic.step === 0) {
    const norm = (classic.aimValue + 1.18) / 2.36
    const markerX = barX + 6 + norm * (barW - 12)
    if (situation !== 'cross') {
      const leftPostN = (-0.96 + 1.18) / 2.36
      const rightPostN = (0.96 + 1.18) / 2.36
      ctx.fillStyle = 'rgba(56,189,248,0.28)'
      ctx.fillRect(barX + leftPostN * barW, barY + 2, (rightPostN - leftPostN) * barW, barH - 4)
    } else {
      ctx.fillStyle = 'rgba(16,185,129,0.28)'
      ctx.fillRect(barX + 0.14 * barW, barY + 2, 0.72 * barW, barH - 4)
    }
    drawBarCursor(ctx, markerX, barY + barH * 0.5, '#38bdf8')
  } else if (classic.step === 1) {
    // Gradiente limpo de altura (SEM zona dourada artificial!)
    const hGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0)
    hGrad.addColorStop(0, 'rgba(56,189,248,0.65)')
    hGrad.addColorStop(0.5, 'rgba(16,185,129,0.75)')
    hGrad.addColorStop(1, 'rgba(245,158,11,0.85)')
    ctx.fillStyle = hGrad
    ctx.beginPath()
    ctx.roundRect(barX + 2, barY + 2, Math.max(4, (barW - 4) * classic.powerValue), barH - 4, 999)
    ctx.fill()

    // Marcações de referência (Baixo / Médio / Alto)
    ctx.fillStyle = 'rgba(255,255,255,0.45)'
    for (const mark of [0.33, 0.66]) {
      ctx.fillRect(barX + mark * barW - 1, barY + 2, 2, barH - 4)
    }

    const markerX = barX + 6 + classic.powerValue * (barW - 12)
    drawBarCursor(ctx, markerX, barY + barH * 0.5, '#f8fafc')
  } else {
    // Passo 2: Curva / Efeito
    const center = barX + barW * 0.5
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(center - 1, barY + 2, 2, barH - 4)
    const norm = (classic.curveValue + 1) / 2
    const markerX = barX + 6 + norm * (barW - 12)
    const fillX = Math.min(center, markerX)
    ctx.fillStyle = profile.color
    ctx.fillRect(fillX, barY + 3, Math.abs(markerX - center), barH - 6)
    drawBarCursor(ctx, markerX, barY + barH * 0.5, profile.color)

    // Linha curva 3D em tempo real mostrando o efeito que a bola vai fazer (substitui o dial de contato!)
    const preview3d = simulatePreviewCurve(
      kickType,
      classic.aimValue,
      classic.powerValue,
      classic.curveValue,
      situation,
      ballStart
    )
    const pts = preview3d
      .map((p) => projectPoint(p, camera, width, height))
      .filter((p) => p.visible)

    if (pts.length >= 2) {
      ctx.save()
      // Brilho externo suave da trajetória
      ctx.strokeStyle = profile.color
      ctx.lineWidth = 8
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.globalAlpha = 0.24
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()

      // Linha tracejada animada indicando a direção e curva do chute
      ctx.lineWidth = 3.5
      ctx.globalAlpha = 0.95
      ctx.setLineDash([9, 6])
      ctx.lineDashOffset = -time * 32
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].y)
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
      ctx.stroke()
      ctx.setLineDash([])

      // Pontos de guia que diminuem em perspectiva
      for (let i = 2; i < pts.length - 1; i += 2) {
        const ratio = 1 - i / pts.length
        ctx.fillStyle = profile.color
        ctx.globalAlpha = 0.4 + ratio * 0.5
        ctx.beginPath()
        ctx.arc(pts[i].x, pts[i].y, 2 + ratio * 3.5, 0, Math.PI * 2)
        ctx.fill()
      }

      // Seta direcional na ponta da curva
      const last = pts[pts.length - 1]
      const prev = pts[Math.max(0, pts.length - 2)]
      const ang = Math.atan2(last.y - prev.y, last.x - prev.x)
      ctx.globalAlpha = 1
      ctx.translate(last.x, last.y)
      ctx.rotate(ang)
      ctx.fillStyle = profile.color
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(11, 0)
      ctx.lineTo(-7, -7)
      ctx.lineTo(-3, 0)
      ctx.lineTo(-7, 7)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
  }

  ctx.restore()
}

function drawBarCursor(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x - 5, y - 12, 10, 24, 5)
  ctx.fill()
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function drawGaugeLabel(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string): void {
  ctx.font = '800 12px "Chakra Petch", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(text).width + 20
  ctx.fillStyle = 'rgba(15,23,42,0.82)'
  ctx.beginPath()
  ctx.roundRect(x - w * 0.5, y - 11, w, 22, 999)
  ctx.fill()
  ctx.fillStyle = color
  ctx.fillText(text, x, y + 0.5)
}

function drawSwipeOverlays(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { swipe, camera, width, height, ballStart, kickType, time, hasUsedSwipe } = state
  const profile = KICK_PROFILES[kickType]
  const ballP = projectPoint({ x: ballStart.x, y: BALL_RADIUS, z: ballStart.z }, camera, width, height)
  if (!ballP.visible) return

  ctx.save()

  if (!swipe.active) {
    // Anel pulsante convidando o jogador a arrastar a partir da bola
    const pulse = 1 + Math.sin(time * 4.5) * 0.14
    const baseR = Math.max(22, BALL_RADIUS * ballP.scale * 1.45)
    ctx.strokeStyle = profile.color
    ctx.lineWidth = 2.5
    ctx.globalAlpha = 0.78
    ctx.beginPath()
    ctx.arc(ballP.x, ballP.y, baseR * pulse, 0, Math.PI * 2)
    ctx.stroke()

    ctx.globalAlpha = 1
    if (!hasUsedSwipe) {
      drawGaugeLabel(ctx, ballP.x, ballP.y - baseR - 22, 'ARRASTE DA BOLA PARA O GOL ↑', profile.color)
    }
    ctx.restore()
    return
  }

  // Prévia curva da trajetória inicial (sem mostrar vento)
  if (swipe.points.length >= 2) {
    ctx.strokeStyle = profile.color
    ctx.lineWidth = 4
    ctx.setLineDash([7, 7])
    ctx.beginPath()
    ctx.moveTo(swipe.points[0].x, swipe.points[0].y)
    for (let i = 1; i < swipe.points.length; i++) {
      ctx.lineTo(swipe.points[i].x, swipe.points[i].y)
    }
    ctx.stroke()
    ctx.setLineDash([])

    // Pontos de destaque
    for (let i = 2; i < swipe.points.length; i += 2) {
      const ratio = 1 - i / swipe.points.length
      ctx.fillStyle = profile.color
      ctx.globalAlpha = 0.35 + ratio * 0.55
      ctx.beginPath()
      ctx.arc(swipe.points[i].x, swipe.points[i].y, 4.5 * ratio + 2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  // Badge flutuante de força e curva junto ao dedo/cursor
  const badgeX = Math.max(75, Math.min(width - 75, swipe.currX))
  const badgeY = Math.max(90, swipe.currY - 28)
  const curveTxt =
    Math.abs(swipe.curveNorm) < 0.12
      ? 'RETO'
      : swipe.curveNorm > 0
      ? `CURVA →`
      : `← CURVA`
  const label = `${Math.round(swipe.powerPct)}%  •  ${curveTxt}`
  drawGaugeLabel(ctx, badgeX, badgeY, label, profile.accent)

  // Ponto de toque/cursor
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(swipe.currX, swipe.currY, 10, 0, Math.PI * 2)
  ctx.stroke()

  ctx.restore()
}
