/**
 * Renderizador 2.5D tático estilo Score! Hero para o modo Jogada de Mestre.
 * Otimizado para 60fps mobile (sem shadowBlur em caminhos quentes).
 */

import {
  FIELD_H,
  FIELD_W,
  SH_GOAL_LEFT,
  SH_GOAL_RIGHT,
  SH_GOAL_W,
  SH_GOAL_Y,
  type Vec2,
} from './scoreHeroLevels'
import { drawOlympicSoccerBall } from './ballRenderer'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from './playerRenderer'

export interface ScoreHeroStadiumOptions {
  time: number
  isAiming: boolean
  isShotAim: boolean
  netShake: number
  netImpactX: number
  goalFlash: number
  goalFlashColor: string
  crowdExcitement: number
}

export interface TacticalTeammateView {
  id: string
  number: number
  role: string
  x: number
  y: number
  runToX: number
  runToY: number
  used: boolean
}

export interface TacticalDefenderView {
  id: string
  number: number
  x: number
  y: number
}

export interface ScoreHeroOverlayOptions {
  time: number
  isAiming: boolean
  carrierId: string
  ballX: number
  ballY: number
  drawing: boolean
  teammates: TacticalTeammateView[]
  defenders: TacticalDefenderView[]
  playedTrails: Vec2[][]
  previewPath: Vec2[]
  previewKind: 'shot' | 'pass' | 'free'
  lockedTeammateId: string | null
  blockedByDefenderId: string | null
  isTopCorner: boolean
  isCurved: boolean
  badgeText: string
  badgeColor: string
}

export interface ScoreHeroEntitiesOptions {
  time: number
  keeperX: number
  keeperDiveDir: number
  keeperGloveFlash: number
  defenders: Array<{ id: string; number: number; x: number; y: number; moveAmt: number }>
  teammates: Array<{
    id: string
    number: number
    role: string
    x: number
    y: number
    moveAmt: number
    used: boolean
    isLocked: boolean
  }>
  startPlayer: { x: number; y: number; visible: boolean; kickAmt: number }
  carrierPos: Vec2 | null
  teamPrimary: string
  teamSecondary: string
}

export interface ScoreHeroBallOptions {
  ballX: number
  ballY: number
  ballZ: number
  ballRot: number
  trail: Array<{ x: number; y: number; z: number }>
  isShot: boolean
  isCurved: boolean
  isPlaying: boolean
}

interface CrowdSpectator {
  x: number
  baseY: number
  row: number
  jersey: string
  skin: string
  phase: number
  speed: number
  scale: number
  hasFlag: boolean
  flagColor: string
}

interface CameraFlash {
  x: number
  y: number
  phase: number
  freq: number
}

interface TurfGrain {
  x: number
  y: number
  len: number
  alpha: number
}

interface LedSegment {
  text: string
  color: string
  width: number
}

const CORNER_RADIUS = 16
const LED_TOP_Y = SH_GOAL_Y - 14
const LED_HEIGHT = 14
const GOAL_HEIGHT = 42
const GOAL_TOP_Y = SH_GOAL_Y - GOAL_HEIGHT
const GAVETA_W = 42
const PENALTY_BOX_X = 56
const PENALTY_BOX_W = FIELD_W - 112
const PENALTY_BOX_H = 240
const SIX_YARD_X = 156
const SIX_YARD_W = FIELD_W - 312
const SIX_YARD_H = 84
const PENALTY_SPOT_Y = SH_GOAL_Y + 170
const D_ARC_RADIUS = 92
const D_ARC_HALF_ANGLE = Math.acos((PENALTY_BOX_H - 170) / D_ARC_RADIUS)

const SPECTATOR_JERSEYS = [
  '#facc15',
  '#38bdf8',
  '#22c55e',
  '#f8fafc',
  '#ef4444',
  '#fb923c',
  '#a78bfa',
  '#14b8a6',
]
const SPECTATOR_SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac']
const LED_ITEMS: ReadonlyArray<{ text: string; color: string }> = [
  { text: 'JOGADA DE MESTRE', color: '#38bdf8' },
  { text: '•', color: '#64748b' },
  { text: 'OLIMPÍADAS', color: '#facc15' },
  { text: '•', color: '#64748b' },
  { text: 'GOLAÇO', color: '#34d399' },
  { text: '•', color: '#64748b' },
]

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function buildCrowdSpectators(): CrowdSpectator[] {
  const rng = seededRandom(20261231)
  const list: CrowdSpectator[] = []
  const rows = 4
  const rowTop = 7
  const rowStep = 10.5

  for (let row = 0; row < rows; row++) {
    const baseY = rowTop + row * rowStep
    const cols = 46 - row * 2
    for (let i = 0; i < cols; i++) {
      // Pequenas escadas de acesso laterais e centrais
      const nx = (i + 0.5) / cols
      if (Math.abs(nx - 0.19) < 0.018 || Math.abs(nx - 0.81) < 0.018) continue

      const x = nx * (FIELD_W - 12) + 6 + (rng() - 0.5) * 4.5
      list.push({
        x,
        baseY: baseY + (rng() - 0.5) * 1.4,
        row,
        jersey: SPECTATOR_JERSEYS[Math.floor(rng() * SPECTATOR_JERSEYS.length)],
        skin: SPECTATOR_SKINS[Math.floor(rng() * SPECTATOR_SKINS.length)],
        phase: rng() * Math.PI * 2,
        speed: 4.5 + rng() * 3.8,
        scale: 0.82 + row * 0.08 + (rng() - 0.5) * 0.1,
        hasFlag: rng() > 0.86,
        flagColor: rng() > 0.5 ? '#facc15' : '#38bdf8',
      })
    }
  }
  return list
}

function buildCameraFlashes(): CameraFlash[] {
  const rng = seededRandom(994411)
  const flashes: CameraFlash[] = []
  for (let i = 0; i < 16; i++) {
    flashes.push({
      x: 16 + rng() * (FIELD_W - 32),
      y: 6 + rng() * (LED_TOP_Y - 12),
      phase: rng() * Math.PI * 2,
      freq: 1.6 + rng() * 2.8,
    })
  }
  return flashes
}

function buildTurfGrains(): TurfGrain[] {
  const rng = seededRandom(55123)
  const grains: TurfGrain[] = []
  for (let i = 0; i < 150; i++) {
    grains.push({
      x: 10 + rng() * (FIELD_W - 20),
      y: SH_GOAL_Y + 6 + rng() * (FIELD_H - SH_GOAL_Y - 14),
      len: 2 + rng() * 3.2,
      alpha: 0.04 + rng() * 0.055,
    })
  }
  return grains
}

const CROWD_SPECTATORS = buildCrowdSpectators()
const CAMERA_FLASHES = buildCameraFlashes()
const TURF_GRAINS = buildTurfGrains()

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.max(0, Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, rr)
}

function drawStadiumCrowd(
  ctx: CanvasRenderingContext2D,
  time: number,
  crowdExcitement: number,
  goalFlash: number
): void {
  const excite = clamp(crowdExcitement, 0, 1)

  // Fundo escuro escalonado das arquibancadas
  const standsGrad = ctx.createLinearGradient(0, 0, 0, LED_TOP_Y)
  standsGrad.addColorStop(0, '#020617')
  standsGrad.addColorStop(0.55, '#0f172a')
  standsGrad.addColorStop(1, '#1e293b')
  ctx.fillStyle = standsGrad
  ctx.fillRect(0, 0, FIELD_W, LED_TOP_Y)

  // Degraus arquitetônicos sutis
  for (let row = 0; row < 4; row++) {
    const stepY = 4 + row * 11
    ctx.fillStyle = row % 2 === 0 ? 'rgba(30, 41, 59, 0.55)' : 'rgba(15, 23, 42, 0.7)'
    ctx.fillRect(0, stepY, FIELD_W, 10)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.08)'
    ctx.fillRect(0, stepY, FIELD_W, 1)
  }

  // Escadas verticais de circulação
  const aisleXs = [FIELD_W * 0.19, FIELD_W * 0.81]
  ctx.fillStyle = 'rgba(241, 245, 249, 0.08)'
  for (const ax of aisleXs) {
    ctx.fillRect(ax - 7, 0, 14, LED_TOP_Y)
    ctx.fillStyle = 'rgba(250, 204, 21, 0.22)'
    ctx.fillRect(ax - 1, 0, 2, LED_TOP_Y)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.08)'
  }

  // Torcedores animados
  const bounceAmp = 1.0 + excite * 3.8 + goalFlash * 2.2
  for (const sp of CROWD_SPECTATORS) {
    const bounce = Math.abs(Math.sin(time * (sp.speed + excite * 3.5) + sp.phase)) * bounceAmp
    const sx = sp.x
    const sy = sp.baseY - bounce
    const s = sp.scale

    // Tronco / camisa
    ctx.fillStyle = sp.jersey
    ctx.beginPath()
    ctx.ellipse(sx, sy + 4.4 * s, 3.6 * s, 3.4 * s, 0, Math.PI, 0, false)
    ctx.fill()

    // Cabeça
    ctx.fillStyle = sp.skin
    ctx.beginPath()
    ctx.arc(sx, sy, 2.05 * s, 0, Math.PI * 2)
    ctx.fill()

    // Pequenas bandeiras agitando durante empolgação
    if (sp.hasFlag && (excite > 0.2 || goalFlash > 0.1)) {
      const wave = Math.sin(time * 9 + sp.phase) * (2 + excite * 2)
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)'
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(sx + 2.6 * s, sy + 2 * s)
      ctx.lineTo(sx + 4.5 * s + wave * 0.35, sy - 6.5 * s)
      ctx.stroke()

      ctx.fillStyle = sp.flagColor
      ctx.beginPath()
      ctx.moveTo(sx + 4.5 * s + wave * 0.35, sy - 6.5 * s)
      ctx.lineTo(sx + 9.5 * s + wave * 0.7, sy - 4.7 * s)
      ctx.lineTo(sx + 4.2 * s + wave * 0.28, sy - 3 * s)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Vinheta sutil nos cantos das arquibancadas
  const crownGlow = ctx.createRadialGradient(FIELD_W * 0.5, 0, 20, FIELD_W * 0.5, 0, FIELD_W * 0.6)
  crownGlow.addColorStop(0, `rgba(56, 189, 248, ${0.12 + excite * 0.14})`)
  crownGlow.addColorStop(1, 'rgba(2, 6, 23, 0.52)')
  ctx.fillStyle = crownGlow
  ctx.fillRect(0, 0, FIELD_W, LED_TOP_Y)

  // Flashes de câmera ocasionais na torcida
  const flashThreshold = 0.96 - excite * 0.14 - goalFlash * 0.22
  for (const fl of CAMERA_FLASHES) {
    const pulse = Math.sin(time * fl.freq + fl.phase) * Math.sin(time * (fl.freq * 2.3) + fl.phase * 1.7)
    if (pulse <= flashThreshold) continue
    const strength = clamp((pulse - flashThreshold) / (1 - flashThreshold), 0, 1)
    const r = 3.2 + strength * 5.2

    const glow = ctx.createRadialGradient(fl.x, fl.y, 0.4, fl.x, fl.y, r * 1.6)
    glow.addColorStop(0, `rgba(255, 255, 255, ${strength * 0.92})`)
    glow.addColorStop(0.45, `rgba(224, 242, 254, ${strength * 0.42})`)
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(fl.x, fl.y, r * 1.6, 0, Math.PI * 2)
    ctx.fill()

    // Estrela fina do flash
    ctx.strokeStyle = `rgba(255, 255, 255, ${strength * 0.9})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(fl.x - r, fl.y)
    ctx.lineTo(fl.x + r, fl.y)
    ctx.moveTo(fl.x, fl.y - r * 0.75)
    ctx.lineTo(fl.x, fl.y + r * 0.75)
    ctx.stroke()
  }
}

function drawLedPerimeterBoards(
  ctx: CanvasRenderingContext2D,
  time: number,
  crowdExcitement: number
): void {
  // Corpo escuro metálico da placa LED
  const boardGrad = ctx.createLinearGradient(0, LED_TOP_Y, 0, SH_GOAL_Y)
  boardGrad.addColorStop(0, '#020617')
  boardGrad.addColorStop(0.25, '#0b1120')
  boardGrad.addColorStop(1, '#020617')
  ctx.fillStyle = boardGrad
  ctx.fillRect(0, LED_TOP_Y, FIELD_W, LED_HEIGHT)

  // Filetes luminosos superior e inferior
  const accentAlpha = 0.48 + clamp(crowdExcitement, 0, 1) * 0.35
  ctx.fillStyle = `rgba(56, 189, 248, ${accentAlpha})`
  ctx.fillRect(0, LED_TOP_Y, FIELD_W, 1.2)
  ctx.fillStyle = `rgba(250, 204, 21, ${accentAlpha * 0.75})`
  ctx.fillRect(0, SH_GOAL_Y - 1.3, FIELD_W, 1.3)

  // Texto rolante iluminado sem alocação excessiva
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, LED_TOP_Y + 1, FIELD_W, LED_HEIGHT - 2)
  ctx.clip()

  ctx.font = '800 8.5px "Chakra Petch", system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'

  const gap = 10
  const segments: LedSegment[] = []
  let cycleWidth = 0
  for (const item of LED_ITEMS) {
    const width = ctx.measureText(item.text).width + gap
    segments.push({ text: item.text, color: item.color, width })
    cycleWidth += width
  }

  const scrollSpeed = 38 + clamp(crowdExcitement, 0, 1) * 26
  const offset = -((time * scrollSpeed) % cycleWidth)
  const midY = LED_TOP_Y + LED_HEIGHT * 0.5 + 0.4

  for (let startX = offset; startX < FIELD_W + cycleWidth; startX += cycleWidth) {
    let cursorX = startX
    for (const seg of segments) {
      if (cursorX + seg.width >= -12 && cursorX <= FIELD_W + 12) {
        // Sutil halo por baixo da letra LED
        ctx.fillStyle = `${seg.color}40`
        ctx.fillText(seg.text, cursorX, midY + 0.7)
        ctx.fillStyle = seg.color
        ctx.fillText(seg.text, cursorX, midY)
      }
      cursorX += seg.width
    }
  }
  ctx.restore()

  // Leve reflexo colorido do painel LED no topo do gramado
  const spillGrad = ctx.createLinearGradient(0, SH_GOAL_Y, 0, SH_GOAL_Y + 20)
  spillGrad.addColorStop(0, `rgba(56, 189, 248, ${0.12 + clamp(crowdExcitement, 0, 1) * 0.1})`)
  spillGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
  ctx.fillStyle = spillGrad
  ctx.fillRect(0, SH_GOAL_Y, FIELD_W, 20)
}

function drawEmeraldTurf(ctx: CanvasRenderingContext2D, time: number): void {
  const turfH = FIELD_H - SH_GOAL_Y
  const stripeCount = 10
  const stripeH = turfH / stripeCount

  // 10 faixas horizontais acetinadas de grama olímpica
  for (let i = 0; i < stripeCount; i++) {
    const sy = SH_GOAL_Y + i * stripeH
    const isLight = i % 2 === 0
    ctx.fillStyle = isLight ? '#15803d' : '#166534'
    ctx.fillRect(0, sy, FIELD_W, stripeH + 0.6)

    // Brilho acetinado muito leve no centro da faixa
    const sheen = ctx.createLinearGradient(0, sy, FIELD_W, sy)
    sheen.addColorStop(0, 'rgba(2, 44, 34, 0.2)')
    sheen.addColorStop(0.5, isLight ? 'rgba(74, 222, 128, 0.08)' : 'rgba(20, 83, 45, 0.04)')
    sheen.addColorStop(1, 'rgba(2, 44, 34, 0.2)')
    ctx.fillStyle = sheen
    ctx.fillRect(0, sy, FIELD_W, stripeH + 0.6)
  }

  // Granulado leve de grama para sensação tátil (sem custo de pattern dinâmico)
  ctx.strokeStyle = '#dcfce7'
  ctx.lineWidth = 1
  for (const g of TURF_GRAINS) {
    ctx.globalAlpha = g.alpha
    ctx.beginPath()
    ctx.moveTo(g.x, g.y)
    ctx.lineTo(g.x + g.len, g.y)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // Iluminação de refletor focada na grande área
  const spotGrad = ctx.createRadialGradient(
    FIELD_W * 0.5,
    SH_GOAL_Y + 145,
    30,
    FIELD_W * 0.5,
    SH_GOAL_Y + 235,
    FIELD_W * 0.88
  )
  spotGrad.addColorStop(0, 'rgba(134, 239, 172, 0.2)')
  spotGrad.addColorStop(0.48, 'rgba(34, 197, 94, 0.05)')
  spotGrad.addColorStop(1, 'rgba(2, 44, 34, 0.34)')
  ctx.fillStyle = spotGrad
  ctx.fillRect(0, SH_GOAL_Y, FIELD_W, turfH)

  // Feixes diagonais suaves dos refletores vindos dos cantos superiores
  const sweep = Math.sin(time * 0.35) * 18
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, SH_GOAL_Y, FIELD_W, turfH)
  ctx.clip()

  const leftBeam = ctx.createLinearGradient(0, SH_GOAL_Y, FIELD_W * 0.62, FIELD_H * 0.62)
  leftBeam.addColorStop(0, 'rgba(224, 242, 254, 0.09)')
  leftBeam.addColorStop(0.65, 'rgba(224, 242, 254, 0.025)')
  leftBeam.addColorStop(1, 'rgba(224, 242, 254, 0)')
  ctx.fillStyle = leftBeam
  ctx.beginPath()
  ctx.moveTo(0, SH_GOAL_Y)
  ctx.lineTo(135 + sweep, SH_GOAL_Y)
  ctx.lineTo(FIELD_W * 0.72 + sweep, FIELD_H * 0.68)
  ctx.lineTo(FIELD_W * 0.14, FIELD_H * 0.68)
  ctx.closePath()
  ctx.fill()

  const rightBeam = ctx.createLinearGradient(FIELD_W, SH_GOAL_Y, FIELD_W * 0.38, FIELD_H * 0.62)
  rightBeam.addColorStop(0, 'rgba(254, 249, 195, 0.08)')
  rightBeam.addColorStop(0.65, 'rgba(254, 249, 195, 0.02)')
  rightBeam.addColorStop(1, 'rgba(254, 249, 195, 0)')
  ctx.fillStyle = rightBeam
  ctx.beginPath()
  ctx.moveTo(FIELD_W, SH_GOAL_Y)
  ctx.lineTo(FIELD_W - 135 + sweep, SH_GOAL_Y)
  ctx.lineTo(FIELD_W * 0.28 + sweep, FIELD_H * 0.68)
  ctx.lineTo(FIELD_W * 0.86, FIELD_H * 0.68)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Vinheta lateral e inferior sutil da grama
  const edgeVig = ctx.createLinearGradient(0, 0, FIELD_W, 0)
  edgeVig.addColorStop(0, 'rgba(2, 24, 16, 0.34)')
  edgeVig.addColorStop(0.1, 'rgba(2, 24, 16, 0)')
  edgeVig.addColorStop(0.9, 'rgba(2, 24, 16, 0)')
  edgeVig.addColorStop(1, 'rgba(2, 24, 16, 0.34)')
  ctx.fillStyle = edgeVig
  ctx.fillRect(0, SH_GOAL_Y, FIELD_W, turfH)

  const botVig = ctx.createLinearGradient(0, FIELD_H - 95, 0, FIELD_H)
  botVig.addColorStop(0, 'rgba(2, 24, 16, 0)')
  botVig.addColorStop(1, 'rgba(2, 24, 16, 0.32)')
  ctx.fillStyle = botVig
  ctx.fillRect(0, FIELD_H - 95, FIELD_W, 95)
}

function strokeLuminousPath(
  ctx: CanvasRenderingContext2D,
  drawPath: () => void,
  coreWidth = 2.6
): void {
  // Camada difusa externa (simula tinta branca sob refletores sem shadowBlur)
  ctx.strokeStyle = 'rgba(240, 253, 244, 0.24)'
  ctx.lineWidth = coreWidth + 3.2
  drawPath()
  ctx.stroke()

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)'
  ctx.lineWidth = coreWidth
  drawPath()
  ctx.stroke()
}

function drawCornerFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: 1 | -1,
  time: number
): void {
  const flutter = Math.sin(time * 6.5 + dir) * 3.2
  const flutter2 = Math.cos(time * 9.2 + dir * 2) * 1.8

  // Sombra da bandeirinha no gramado
  ctx.strokeStyle = 'rgba(2, 24, 16, 0.38)'
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + dir * 10, y + 6)
  ctx.stroke()

  // Arco do escanteio
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  if (dir === 1) {
    ctx.arc(x, y, 16, 0, Math.PI * 0.5)
  } else {
    ctx.arc(x, y, 16, Math.PI * 0.5, Math.PI)
  }
  ctx.stroke()

  // Base de borracha
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.ellipse(x, y, 3, 1.8, 0, 0, Math.PI * 2)
  ctx.fill()

  // Haste inclinada branca
  const topX = x + dir * 1.5
  const topY = y - 22
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(topX, topY)
  ctx.stroke()

  // Bandeirola triangular ondulando ao vento
  const flagGrad = ctx.createLinearGradient(topX, topY, topX + dir * 16, topY + 6)
  flagGrad.addColorStop(0, '#facc15')
  flagGrad.addColorStop(1, '#f97316')
  ctx.fillStyle = flagGrad
  ctx.beginPath()
  ctx.moveTo(topX, topY + 0.5)
  ctx.quadraticCurveTo(
    topX + dir * 8,
    topY + 1 + flutter * 0.55,
    topX + dir * 16,
    topY + 5.2 + flutter
  )
  ctx.quadraticCurveTo(
    topX + dir * 8,
    topY + 8.5 + flutter2,
    topX,
    topY + 9.5
  )
  ctx.closePath()
  ctx.fill()

  // Ponta esférica dourada
  ctx.fillStyle = '#fef08a'
  ctx.beginPath()
  ctx.arc(topX, topY, 1.8, 0, Math.PI * 2)
  ctx.fill()
}

function drawPitchLines(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // Linha de fundo (goal line) e laterais discretas
  strokeLuminousPath(
    ctx,
    () => {
      ctx.beginPath()
      ctx.moveTo(6, SH_GOAL_Y)
      ctx.lineTo(FIELD_W - 6, SH_GOAL_Y)
      ctx.moveTo(6, SH_GOAL_Y)
      ctx.lineTo(6, FIELD_H)
      ctx.moveTo(FIELD_W - 6, SH_GOAL_Y)
      ctx.lineTo(FIELD_W - 6, FIELD_H)
    },
    2.8
  )

  // Grande área (56, SH_GOAL_Y, FIELD_W - 112, 240)
  strokeLuminousPath(
    ctx,
    () => {
      ctx.beginPath()
      ctx.rect(PENALTY_BOX_X, SH_GOAL_Y, PENALTY_BOX_W, PENALTY_BOX_H)
    },
    2.6
  )

  // Pequena área (156, SH_GOAL_Y, FIELD_W - 312, 84)
  strokeLuminousPath(
    ctx,
    () => {
      ctx.beginPath()
      ctx.rect(SIX_YARD_X, SH_GOAL_Y, SIX_YARD_W, SIX_YARD_H)
    },
    2.4
  )

  // Meia-lua da área (raio 92 centrada na marca do pênalti)
  strokeLuminousPath(
    ctx,
    () => {
      ctx.beginPath()
      ctx.arc(
        FIELD_W * 0.5,
        PENALTY_SPOT_Y,
        D_ARC_RADIUS,
        Math.PI * 0.5 - D_ARC_HALF_ANGLE,
        Math.PI * 0.5 + D_ARC_HALF_ANGLE
      )
    },
    2.5
  )

  // Marca do pênalti
  ctx.fillStyle = 'rgba(240, 253, 244, 0.25)'
  ctx.beginPath()
  ctx.arc(FIELD_W * 0.5, PENALTY_SPOT_Y, 6.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(FIELD_W * 0.5, PENALTY_SPOT_Y, 3.6, 0, Math.PI * 2)
  ctx.fill()

  // Linha sutil de meio de campo lá embaixo para âncora visual de profundidade
  strokeLuminousPath(
    ctx,
    () => {
      ctx.beginPath()
      ctx.moveTo(6, FIELD_H - 18)
      ctx.lineTo(FIELD_W - 6, FIELD_H - 18)
      ctx.moveTo(FIELD_W * 0.5 - 82, FIELD_H - 18)
      ctx.arc(FIELD_W * 0.5, FIELD_H - 18, 82, Math.PI, Math.PI * 2, false)
    },
    2
  )

  // Bandeirinhas de escanteio nos cantos superiores
  drawCornerFlag(ctx, 6, SH_GOAL_Y, 1, time)
  drawCornerFlag(ctx, FIELD_W - 6, SH_GOAL_Y, -1, time)

  ctx.restore()
}

function drawOlympicGoal(
  ctx: CanvasRenderingContext2D,
  time: number,
  netShake: number,
  netImpactX: number,
  isShotAim: boolean
): void {
  const shake = clamp(netShake, 0, 1)
  const impactX = clamp(netImpactX, SH_GOAL_LEFT + 6, SH_GOAL_RIGHT - 6)

  // Sombra suave da estrutura no gramado
  ctx.fillStyle = 'rgba(2, 24, 16, 0.36)'
  ctx.beginPath()
  ctx.moveTo(SH_GOAL_LEFT - 2, SH_GOAL_Y)
  ctx.lineTo(SH_GOAL_RIGHT + 2, SH_GOAL_Y)
  ctx.lineTo(SH_GOAL_RIGHT + 14, SH_GOAL_Y + 11)
  ctx.lineTo(SH_GOAL_LEFT - 14, SH_GOAL_Y + 11)
  ctx.closePath()
  ctx.fill()

  // Interior profundo escuro do gol
  const depthGrad = ctx.createLinearGradient(0, GOAL_TOP_Y, 0, SH_GOAL_Y)
  depthGrad.addColorStop(0, 'rgba(2, 6, 23, 0.88)')
  depthGrad.addColorStop(0.55, 'rgba(15, 23, 42, 0.68)')
  depthGrad.addColorStop(1, 'rgba(6, 78, 59, 0.42)')
  ctx.fillStyle = depthGrad
  ctx.fillRect(SH_GOAL_LEFT, GOAL_TOP_Y, SH_GOAL_W, GOAL_HEIGHT)

  // Paredes laterais internas em perspectiva 3D
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)'
  ctx.beginPath()
  ctx.moveTo(SH_GOAL_LEFT, GOAL_TOP_Y)
  ctx.lineTo(SH_GOAL_LEFT + 14, GOAL_TOP_Y + 9)
  ctx.lineTo(SH_GOAL_LEFT + 14, SH_GOAL_Y)
  ctx.lineTo(SH_GOAL_LEFT, SH_GOAL_Y)
  ctx.closePath()
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(SH_GOAL_RIGHT, GOAL_TOP_Y)
  ctx.lineTo(SH_GOAL_RIGHT - 14, GOAL_TOP_Y + 9)
  ctx.lineTo(SH_GOAL_RIGHT - 14, SH_GOAL_Y)
  ctx.lineTo(SH_GOAL_RIGHT, SH_GOAL_Y)
  ctx.closePath()
  ctx.fill()

  // Malha 3D orgânica da rede com deformação a partir de netImpactX
  const deformAt = (nx: number, ny: number): Vec2 => {
    const distX = nx - impactX
    const gaussX = Math.exp(-(distX * distX) / (34 * 34))
    const midY = Math.sin(ny * Math.PI)
    const wave = Math.sin(time * 28 - Math.abs(distX) * 0.14)
    const pushUp = -shake * 9.5 * gaussX * midY * (0.55 + 0.45 * wave)
    const pushSide = Math.sign(distX || 1) * shake * 5.2 * gaussX * midY * Math.abs(wave)
    return { x: nx + pushSide, y: GOAL_TOP_Y + ny * GOAL_HEIGHT + pushUp }
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(SH_GOAL_LEFT - 2, GOAL_TOP_Y - 12, SH_GOAL_W + 4, GOAL_HEIGHT + 13)
  ctx.clip()

  ctx.strokeStyle = `rgba(226, 232, 240, ${0.34 + shake * 0.18})`
  ctx.lineWidth = 0.85

  const cols = 16
  for (let c = 0; c <= cols; c++) {
    const baseX = SH_GOAL_LEFT + (c / cols) * SH_GOAL_W
    ctx.beginPath()
    for (let s = 0; s <= 6; s++) {
      const p = deformAt(baseX, s / 6)
      if (s === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }

  const rows = 5
  for (let r = 0; r <= rows; r++) {
    const ny = r / rows
    ctx.beginPath()
    for (let s = 0; s <= 18; s++) {
      const bx = SH_GOAL_LEFT + (s / 18) * SH_GOAL_W
      const p = deformAt(bx, ny)
      if (s === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }

  // Rede traseira inclinada (efeito profundidade superior)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(SH_GOAL_LEFT + 14, GOAL_TOP_Y + 9)
  ctx.lineTo(SH_GOAL_RIGHT - 14, GOAL_TOP_Y + 9)
  ctx.stroke()
  ctx.restore()

  // Zonas douradas pulsantes de "GAVETA" dentro dos ângulos quando em mira de chute
  if (isShotAim) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 7.2)
    for (const side of ['left', 'right'] as const) {
      const gx = side === 'left' ? SH_GOAL_LEFT + 2 : SH_GOAL_RIGHT - GAVETA_W - 2
      const grad = ctx.createLinearGradient(
        side === 'left' ? gx : gx + GAVETA_W,
        GOAL_TOP_Y,
        side === 'left' ? gx + GAVETA_W : gx,
        SH_GOAL_Y
      )
      grad.addColorStop(0, `rgba(250, 204, 21, ${0.26 + pulse * 0.24})`)
      grad.addColorStop(0.65, `rgba(245, 158, 11, ${0.12 + pulse * 0.14})`)
      grad.addColorStop(1, 'rgba(250, 204, 21, 0.03)')
      ctx.fillStyle = grad
      ctx.fillRect(gx, GOAL_TOP_Y + 2, GAVETA_W, GOAL_HEIGHT - 3)

      // Cantoneira brilhante de alvo na gaveta
      const cx = gx + GAVETA_W * 0.5
      const cy = GOAL_TOP_Y + 18
      ctx.strokeStyle = `rgba(254, 240, 138, ${0.55 + pulse * 0.4})`
      ctx.lineWidth = 1.6
      ctx.setLineDash([4, 3])
      ctx.strokeRect(gx + 2, GOAL_TOP_Y + 4, GAVETA_W - 4, GOAL_HEIGHT - 7)
      ctx.setLineDash([])

      // Mira central discreta dentro da gaveta
      const r = 6 + pulse * 2
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(cx - r - 3, cy)
      ctx.lineTo(cx + r + 3, cy)
      ctx.moveTo(cx, cy - r - 3)
      ctx.lineTo(cx, cy + r + 3)
      ctx.stroke()
    }
  }

  // Trave e travessão metálicos branco escovado com reflexo especular
  const postW = 5.4
  const crossbarH = 5.4

  // Contorno escuro para destaque sobre o fundo iluminado
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)'
  ctx.lineWidth = postW + 2.4
  ctx.lineCap = 'square'
  ctx.beginPath()
  ctx.moveTo(SH_GOAL_LEFT, SH_GOAL_Y)
  ctx.lineTo(SH_GOAL_LEFT, GOAL_TOP_Y)
  ctx.lineTo(SH_GOAL_RIGHT, GOAL_TOP_Y)
  ctx.lineTo(SH_GOAL_RIGHT, SH_GOAL_Y)
  ctx.stroke()

  // Postes laterais com gradiente cilíndrico
  const leftPostGrad = ctx.createLinearGradient(SH_GOAL_LEFT - 3, 0, SH_GOAL_LEFT + 3, 0)
  leftPostGrad.addColorStop(0, '#94a3b8')
  leftPostGrad.addColorStop(0.4, '#ffffff')
  leftPostGrad.addColorStop(0.75, '#e2e8f0')
  leftPostGrad.addColorStop(1, '#64748b')
  ctx.fillStyle = leftPostGrad
  ctx.fillRect(SH_GOAL_LEFT - postW * 0.5, GOAL_TOP_Y - 1, postW, GOAL_HEIGHT + 2)

  const rightPostGrad = ctx.createLinearGradient(SH_GOAL_RIGHT - 3, 0, SH_GOAL_RIGHT + 3, 0)
  rightPostGrad.addColorStop(0, '#94a3b8')
  rightPostGrad.addColorStop(0.4, '#ffffff')
  rightPostGrad.addColorStop(0.75, '#e2e8f0')
  rightPostGrad.addColorStop(1, '#64748b')
  ctx.fillStyle = rightPostGrad
  ctx.fillRect(SH_GOAL_RIGHT - postW * 0.5, GOAL_TOP_Y - 1, postW, GOAL_HEIGHT + 2)

  // Travessão superior metálico
  const barGrad = ctx.createLinearGradient(0, GOAL_TOP_Y - 3, 0, GOAL_TOP_Y + 3)
  barGrad.addColorStop(0, '#94a3b8')
  barGrad.addColorStop(0.32, '#ffffff')
  barGrad.addColorStop(0.72, '#e2e8f0')
  barGrad.addColorStop(1, '#64748b')
  ctx.fillStyle = barGrad
  ctx.fillRect(
    SH_GOAL_LEFT - postW * 0.5,
    GOAL_TOP_Y - crossbarH * 0.5,
    SH_GOAL_W + postW,
    crossbarH
  )

  // Filete especular fino no travessão
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.fillRect(SH_GOAL_LEFT - 1, GOAL_TOP_Y - 1.5, SH_GOAL_W + 2, 1.2)

  // Bases de fixação dos postes na linha do gol
  ctx.fillStyle = '#334155'
  ctx.beginPath()
  ctx.ellipse(SH_GOAL_LEFT, SH_GOAL_Y, 4.2, 2.2, 0, 0, Math.PI * 2)
  ctx.ellipse(SH_GOAL_RIGHT, SH_GOAL_Y, 4.2, 2.2, 0, 0, Math.PI * 2)
  ctx.fill()
}

export function drawScoreHeroStadium(
  ctx: CanvasRenderingContext2D,
  opts: ScoreHeroStadiumOptions
): void {
  const {
    time,
    isAiming,
    isShotAim,
    netShake,
    netImpactX,
    goalFlash,
    goalFlashColor,
    crowdExcitement,
  } = opts

  ctx.save()
  drawRoundRectPath(ctx, 0, 0, FIELD_W, FIELD_H, CORNER_RADIUS)
  ctx.clip()

  drawStadiumCrowd(ctx, time, crowdExcitement, goalFlash)
  drawLedPerimeterBoards(ctx, time, crowdExcitement)
  drawEmeraldTurf(ctx, time)
  drawPitchLines(ctx, time)
  drawOlympicGoal(ctx, time, netShake, netImpactX, isShotAim)

  // Vinheta tática de tempo congelado estilo Score! Hero quando o jogador está mirando
  if (isAiming) {
    const freezeVig = ctx.createRadialGradient(
      FIELD_W * 0.5,
      FIELD_H * 0.48,
      FIELD_W * 0.28,
      FIELD_W * 0.5,
      FIELD_H * 0.5,
      FIELD_H * 0.65
    )
    freezeVig.addColorStop(0, 'rgba(15, 23, 42, 0)')
    freezeVig.addColorStop(0.75, 'rgba(15, 23, 42, 0.14)')
    freezeVig.addColorStop(1, 'rgba(2, 6, 23, 0.42)')
    ctx.fillStyle = freezeVig
    ctx.fillRect(0, 0, FIELD_W, FIELD_H)

    // Borda interna ciano/ardósia sutil sinalizando modo tático
    const pulse = 0.4 + 0.25 * Math.sin(time * 4)
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse * 0.45})`
    ctx.lineWidth = 6
    drawRoundRectPath(ctx, 1, 1, FIELD_W - 2, FIELD_H - 2, CORNER_RADIUS - 1)
    ctx.stroke()

    ctx.strokeStyle = `rgba(125, 211, 252, ${pulse})`
    ctx.lineWidth = 1.6
    drawRoundRectPath(ctx, 2, 2, FIELD_W - 4, FIELD_H - 4, CORNER_RADIUS - 2)
    ctx.stroke()
  }

  // Flash de celebração ao marcar gol
  if (goalFlash > 0.01) {
    ctx.save()
    ctx.globalAlpha = clamp(goalFlash, 0, 1) * 0.36
    ctx.fillStyle = goalFlashColor
    ctx.fillRect(0, 0, FIELD_W, FIELD_H)
    ctx.restore()
  }

  // Acabamento interno elegante do campo arredondado
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)'
  ctx.lineWidth = 1.5
  drawRoundRectPath(ctx, 0.75, 0.75, FIELD_W - 1.5, FIELD_H - 1.5, CORNER_RADIUS - 0.5)
  ctx.stroke()

  ctx.restore()
}

function strokePolyline(ctx: CanvasRenderingContext2D, pts: Vec2[]): void {
  if (pts.length < 2) return
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y)
  }
  ctx.stroke()
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(size, 0)
  ctx.lineTo(-size * 0.8, -size * 0.65)
  ctx.lineTo(-size * 0.42, 0)
  ctx.lineTo(-size * 0.8, size * 0.65)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawCompactPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  anchorY: number,
  accentColor: string,
  bgColor = 'rgba(15, 23, 42, 0.9)',
  fontSize = 10
): void {
  if (!text) return
  ctx.save()
  ctx.font = `800 ${fontSize}px "Chakra Petch", system-ui, sans-serif`
  const metrics = ctx.measureText(text)
  const padX = 7
  const h = fontSize + 7
  const w = metrics.width + padX * 2
  const halfW = w * 0.5
  const halfH = h * 0.5

  const cx = clamp(anchorX, 16 + halfW, FIELD_W - 16 - halfW)
  const cy = clamp(anchorY, 24 + halfH, FIELD_H - 24 - halfH)

  ctx.fillStyle = bgColor
  ctx.strokeStyle = accentColor
  ctx.lineWidth = 1.4
  drawRoundRectPath(ctx, cx - halfW, cy - halfH, w, h, h * 0.5)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = accentColor
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx, cy + 0.5)
  ctx.restore()
}

export function drawTacticalOverlays(
  ctx: CanvasRenderingContext2D,
  opts: ScoreHeroOverlayOptions
): void {
  const {
    time,
    isAiming,
    carrierId,
    ballX,
    ballY,
    drawing,
    teammates,
    defenders,
    playedTrails,
    previewPath,
    previewKind,
    lockedTeammateId,
    blockedByDefenderId,
    isTopCorner,
    isCurved,
    badgeText,
    badgeColor,
  } = opts

  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // 1. Fitas douradas de passes já concluídos + nós numerados (1, 2, 3...)
  for (let i = 0; i < playedTrails.length; i++) {
    const seg = playedTrails[i]
    if (seg.length >= 2) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.22)'
      ctx.lineWidth = 10
      strokePolyline(ctx, seg)

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)'
      ctx.lineWidth = 4.2
      strokePolyline(ctx, seg)

      ctx.strokeStyle = 'rgba(254, 249, 195, 0.92)'
      ctx.lineWidth = 1.8
      strokePolyline(ctx, seg)

      const a = seg[seg.length - 2]
      const b = seg[seg.length - 1]
      drawArrowhead(ctx, b.x, b.y, Math.atan2(b.y - a.y, b.x - a.x), 6, '#fef08a')
    }

    if (seg.length >= 1) {
      const node = seg[0]
      ctx.fillStyle = '#0f172a'
      ctx.strokeStyle = '#facc15'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(node.x, node.y, 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = '#fef08a'
      ctx.font = '800 9.5px "Chakra Petch", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(i + 1), node.x, node.y + 0.5)
    }
  }

  // 2. Zonas de perigo dos defensores
  for (const d of defenders) {
    if (isAiming && blockedByDefenderId === d.id) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 12)
      const r = 27 + pulse * 4

      ctx.fillStyle = `rgba(239, 68, 68, ${0.16 + pulse * 0.14})`
      ctx.beginPath()
      ctx.arc(d.x, d.y, r, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = `rgba(248, 113, 113, ${0.75 + pulse * 0.25})`
      ctx.lineWidth = 2.4
      ctx.beginPath()
      ctx.arc(d.x, d.y, r, 0, Math.PI * 2)
      ctx.stroke()

      // Arco tracejado giratório indicando interceptação
      ctx.save()
      ctx.translate(d.x, d.y)
      ctx.rotate(time * 2.8)
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.9)'
      ctx.lineWidth = 1.6
      ctx.setLineDash([7, 7])
      ctx.beginPath()
      ctx.arc(0, 0, r + 5, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.restore()
    } else if (drawing) {
      // Halo defensivo discreto para orientar desvios ao desenhar
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.26)'
      ctx.lineWidth = 1.3
      ctx.setLineDash([4, 5])
      ctx.beginPath()
      ctx.arc(d.x, d.y, 25, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }
  }

  // 3. Setas de corrida tática dos companheiros livres
  if (isAiming) {
    for (const tm of teammates) {
      if (tm.used || tm.id === carrierId) continue

      const isLocked = tm.id === lockedTeammateId
      const dx = tm.runToX - tm.x
      const dy = tm.runToY - tm.y
      const dist = Math.hypot(dx, dy)
      const angle = Math.atan2(dy, dx)
      const mainColor = isLocked ? '#34d399' : '#38bdf8'
      const softColor = isLocked ? 'rgba(52, 211, 153, 0.28)' : 'rgba(56, 189, 248, 0.2)'

      if (dist > 10) {
        // Sombra suave da linha de corrida
        ctx.strokeStyle = softColor
        ctx.lineWidth = isLocked ? 7.5 : 5
        ctx.beginPath()
        ctx.moveTo(tm.x, tm.y)
        ctx.lineTo(tm.runToX, tm.runToY)
        ctx.stroke()

        // Traço tracejado animado fluindo em direção ao espaço
        ctx.strokeStyle = mainColor
        ctx.lineWidth = isLocked ? 2.8 : 2.1
        ctx.setLineDash([7, 6])
        ctx.lineDashOffset = -time * (isLocked ? 38 : 24)
        ctx.beginPath()
        ctx.moveTo(tm.x, tm.y)
        ctx.lineTo(tm.runToX, tm.runToY)
        ctx.stroke()
        ctx.setLineDash([])

        drawArrowhead(
          ctx,
          tm.runToX - Math.cos(angle) * 10,
          tm.runToY - Math.sin(angle) * 10,
          angle,
          isLocked ? 8.5 : 7,
          mainColor
        )
      }

      // Anel pulsante de destino (ou retículo esmeralda de lock-on)
      const pulse = 0.5 + 0.5 * Math.sin(time * (isLocked ? 9.5 : 5.2))
      const landR = (isLocked ? 18 : 13) + pulse * (isLocked ? 5 : 2.5)

      ctx.fillStyle = isLocked ? 'rgba(16, 185, 129, 0.2)' : 'rgba(56, 189, 248, 0.1)'
      ctx.beginPath()
      ctx.arc(tm.runToX, tm.runToY, landR, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = mainColor
      ctx.lineWidth = isLocked ? 2.4 : 1.7
      ctx.beginPath()
      ctx.arc(tm.runToX, tm.runToY, landR, 0, Math.PI * 2)
      ctx.stroke()

      if (isLocked) {
        // Anel duplo + marcadores de mira no companheiro travado
        ctx.strokeStyle = 'rgba(167, 243, 208, 0.92)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(tm.runToX, tm.runToY, landR + 5.5, 0, Math.PI * 2)
        ctx.stroke()

        const tickIn = landR - 4
        const tickOut = landR + 8
        for (let k = 0; k < 4; k++) {
          const ta = k * Math.PI * 0.5 + time * 1.4
          ctx.beginPath()
          ctx.moveTo(tm.runToX + Math.cos(ta) * tickIn, tm.runToY + Math.sin(ta) * tickIn)
          ctx.lineTo(tm.runToX + Math.cos(ta) * tickOut, tm.runToY + Math.sin(ta) * tickOut)
          ctx.stroke()
        }
      }

      // Badge compacto `#número ROLE` próximo ao ponto de chegada
      drawCompactPill(
        ctx,
        `#${tm.number} ${tm.role}`,
        tm.runToX,
        tm.runToY + (tm.runToY > FIELD_H - 64 ? -28 : 26),
        isLocked ? '#6ee7b7' : '#bae6fd',
        isLocked ? 'rgba(6, 78, 59, 0.92)' : 'rgba(15, 23, 42, 0.86)',
        9
      )
    }
  }

  // 4. Anel convidativo na bola quando esperando o jogador desenhar
  if (isAiming && !drawing) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2)
    const rOuter = 24 + pulse * 8

    ctx.strokeStyle = `rgba(250, 204, 21, ${0.32 + (1 - pulse) * 0.35})`
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.arc(ballX, ballY, rOuter, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = `rgba(254, 240, 138, ${0.72 + pulse * 0.25})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(ballX, ballY, 18.5 + pulse * 2.5, 0, Math.PI * 2)
    ctx.stroke()

    // Arco sutil de sugestão de arraste acima da bola
    const swipeProg = (time * 0.9) % 1
    const arcY = ballY - 24 - swipeProg * 22
    const arcAlpha = Math.sin(swipeProg * Math.PI) * 0.8
    ctx.strokeStyle = `rgba(254, 240, 138, ${arcAlpha})`
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(ballX, arcY + 14, 15, Math.PI * 1.28, Math.PI * 1.72)
    ctx.stroke()
  }

  // 5. Traço ao vivo desenhado pelo jogador
  if (previewPath.length >= 2) {
    const isBlocked = blockedByDefenderId !== null
    const coreColor = isBlocked
      ? '#f87171'
      : previewKind === 'shot'
        ? isCurved
          ? '#7dd3fc'
          : '#facc15'
        : previewKind === 'pass'
          ? '#34d399'
          : '#cbd5e1'
    const glowColor = isBlocked
      ? 'rgba(239, 68, 68, 0.26)'
      : previewKind === 'shot'
        ? isCurved
          ? 'rgba(56, 189, 248, 0.28)'
          : 'rgba(250, 204, 21, 0.28)'
        : previewKind === 'pass'
          ? 'rgba(16, 185, 129, 0.26)'
          : 'rgba(148, 163, 184, 0.2)'

    // Halo translúcido externo
    ctx.strokeStyle = glowColor
    ctx.lineWidth = 11.5
    strokePolyline(ctx, previewPath)

    // Base sólida nítida
    ctx.strokeStyle = isBlocked ? 'rgba(127, 29, 29, 0.72)' : 'rgba(15, 23, 42, 0.46)'
    ctx.lineWidth = 4.6
    strokePolyline(ctx, previewPath)

    // Núcleo tracejado animado
    ctx.strokeStyle = coreColor
    ctx.lineWidth = 3.2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -time * 48
    strokePolyline(ctx, previewPath)
    ctx.setLineDash([])

    // Mini-setas direcionais (chevrons) ao longo da curva
    const step = Math.max(4, Math.floor(previewPath.length / 5))
    for (let i = step; i < previewPath.length - 1; i += step) {
      const pPrev = previewPath[i - 1]
      const pCur = previewPath[i]
      const ang = Math.atan2(pCur.y - pPrev.y, pCur.x - pPrev.x)
      ctx.save()
      ctx.translate(pCur.x, pCur.y)
      ctx.rotate(ang)
      ctx.strokeStyle = isBlocked ? '#fecaca' : '#ffffff'
      ctx.lineWidth = 1.9
      ctx.beginPath()
      ctx.moveTo(-4, -4)
      ctx.lineTo(2, 0)
      ctx.lineTo(-4, 4)
      ctx.stroke()
      ctx.restore()
    }

    // Retículo luminoso na ponta da trajetória
    const tip = previewPath[previewPath.length - 1]
    const pulse = 0.5 + 0.5 * Math.sin(time * 10)
    if (isTopCorner && !isBlocked) {
      const cr = 12 + pulse * 4
      ctx.strokeStyle = '#fef08a'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.arc(tip.x, tip.y, cr, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(tip.x - cr - 5, tip.y)
      ctx.lineTo(tip.x + cr + 5, tip.y)
      ctx.moveTo(tip.x, tip.y - cr - 5)
      ctx.lineTo(tip.x, tip.y + cr + 5)
      ctx.stroke()
    } else {
      ctx.fillStyle = coreColor
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 1.8
      ctx.beginPath()
      ctx.arc(tip.x, tip.y, 5.5 + pulse * 1.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }

    // Pill compacta com feedback próximo à ponta, presa nos limites seguros do campo
    if (badgeText) {
      drawCompactPill(
        ctx,
        badgeText,
        tip.x,
        tip.y - 24,
        badgeColor,
        'rgba(15, 23, 42, 0.92)',
        10
      )
    }
  }

  ctx.restore()
}

function drawContactShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  alpha = 0.34
): void {
  ctx.fillStyle = `rgba(2, 24, 16, ${alpha})`
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

interface EntityRenderItem {
  y: number
  draw: () => void
}

export function drawScoreHeroEntities(
  ctx: CanvasRenderingContext2D,
  opts: ScoreHeroEntitiesOptions
): void {
  const {
    time,
    keeperX,
    keeperDiveDir,
    keeperGloveFlash,
    defenders,
    teammates,
    startPlayer,
    carrierPos,
    teamPrimary,
    teamSecondary,
  } = opts

  // Halo pulsante sob o portador da bola
  if (carrierPos) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.8)
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.42 + pulse * 0.35})`
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.ellipse(carrierPos.x, carrierPos.y + 2, 18 + pulse * 3.5, 8.5 + pulse * 1.6, 0, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)'
    ctx.beginPath()
    ctx.ellipse(carrierPos.x, carrierPos.y + 2, 16, 7.5, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  const items: EntityRenderItem[] = []

  // Goleiro
  const keeperY = SH_GOAL_Y + 5
  items.push({
    y: keeperY,
    draw: () => {
      const diveOffsetX = keeperDiveDir * 11
      const shadowRx = keeperDiveDir !== 0 ? 22 : 14
      drawContactShadow(ctx, keeperX + diveOffsetX, keeperY + 2, shadowRx, 6.2, 0.38)
      drawAthleticGoalkeeper(ctx, {
        x: keeperX,
        y: keeperY,
        h: 68,
        w: 19,
        diveAngle: keeperDiveDir * 0.95,
        diveDir: keeperDiveDir,
        diving: keeperDiveDir !== 0,
        time,
        gloveFlash: keeperGloveFlash,
      })
    },
  })

  // Defensores adversários
  for (const d of defenders) {
    items.push({
      y: d.y,
      draw: () => {
        drawContactShadow(ctx, d.x, d.y + 1.5, 13.5, 5.8, 0.34)
        drawAthleticPlayer(ctx, {
          x: d.x,
          y: d.y,
          height: 60,
          width: 19,
          view: 'front',
          jerseyPrimary: '#dc2626',
          jerseySecondary: '#991b1b',
          jerseyTrim: '#fef2f2',
          shortsColor: '#1e293b',
          sockColor: '#dc2626',
          sockStripe: '#f8fafc',
          bootColor: '#0f172a',
          bootAccent: '#f87171',
          jerseyNumber: d.number,
          pose: 'marker',
          stride: d.moveAmt * Math.sin(time * 14) * 5,
        })
      },
    })
  }

  // Companheiros de equipe
  for (const tm of teammates) {
    items.push({
      y: tm.y,
      draw: () => {
        if (tm.isLocked) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 10)
          ctx.strokeStyle = `rgba(52, 211, 153, ${0.65 + pulse * 0.35})`
          ctx.lineWidth = 2.6
          ctx.beginPath()
          ctx.ellipse(tm.x, tm.y + 1.5, 18 + pulse * 3, 8 + pulse * 1.4, 0, 0, Math.PI * 2)
          ctx.stroke()
        }

        drawContactShadow(ctx, tm.x, tm.y + 1.5, 13.5, 5.8, tm.used ? 0.24 : 0.34)

        ctx.save()
        if (tm.used) ctx.globalAlpha = 0.72
        drawAthleticPlayer(ctx, {
          x: tm.x,
          y: tm.y,
          height: 62,
          width: 20,
          view: 'back',
          jerseyPrimary: teamPrimary,
          jerseySecondary: teamSecondary,
          shortsColor: '#0f172a',
          sockColor: teamPrimary,
          sockStripe: teamSecondary,
          bootColor: '#0f172a',
          bootAccent: tm.isLocked ? '#34d399' : '#38bdf8',
          hairStyle: tm.number === 10 ? 'ponytail' : undefined,
          jerseyNumber: tm.number,
          pose: 'teammate',
          stride: tm.moveAmt * Math.sin(time * 14) * 5,
        })
        ctx.restore()
      },
    })
  }

  // Jogadora inicial (#10)
  if (startPlayer.visible) {
    items.push({
      y: startPlayer.y,
      draw: () => {
        drawContactShadow(ctx, startPlayer.x, startPlayer.y + 1.5, 15, 6.4, 0.36)
        drawAthleticPlayer(ctx, {
          x: startPlayer.x,
          y: startPlayer.y,
          height: 66,
          width: 21,
          view: 'back',
          jerseyPrimary: teamPrimary,
          jerseySecondary: teamSecondary,
          shortsColor: '#0f172a',
          sockColor: teamPrimary,
          sockStripe: teamSecondary,
          bootColor: '#0f172a',
          bootAccent: '#facc15',
          hairStyle: 'ponytail',
          jerseyNumber: 10,
          pose: 'striker',
          followKick: startPlayer.kickAmt,
        })
      },
    })
  }

  items.sort((a, b) => a.y - b.y)
  for (const item of items) {
    item.draw()
  }
}

export function drawScoreHeroBall(
  ctx: CanvasRenderingContext2D,
  opts: ScoreHeroBallOptions
): void {
  const { ballX, ballY, ballZ, ballRot, trail, isShot, isCurved, isPlaying } = opts

  ctx.save()

  // 1. Rastro cometa afilado em voo
  if (trail.length >= 2) {
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let i = 1; i < trail.length; i++) {
      const t = i / trail.length
      const p0 = trail[i - 1]
      const p1 = trail[i]
      const y0 = p0.y - p0.z * 28
      const y1 = p1.y - p1.z * 28

      // Camada de aura quente / ciano-dourada para curvas
      ctx.strokeStyle = isCurved
        ? `rgba(56, 189, 248, ${t * (isShot ? 0.52 : 0.36)})`
        : isShot
          ? `rgba(245, 158, 11, ${t * 0.52})`
          : `rgba(250, 204, 21, ${t * 0.34})`
      ctx.lineWidth = 2.4 + t * (isShot ? 16 : 11)
      ctx.beginPath()
      ctx.moveTo(p0.x, y0)
      ctx.lineTo(p1.x, y1)
      ctx.stroke()

      // Núcleo luminoso afilado
      ctx.strokeStyle = isCurved && i % 2 === 0
        ? `rgba(254, 240, 138, ${t * 0.85})`
        : isShot
          ? `rgba(254, 249, 195, ${t * 0.88})`
          : `rgba(255, 255, 255, ${t * 0.72})`
      ctx.lineWidth = 1 + t * (isShot ? 6.5 : 4.2)
      ctx.beginPath()
      ctx.moveTo(p0.x, y0)
      ctx.lineTo(p1.x, y1)
      ctx.stroke()
    }
  }

  // 2. Sombra de contato elíptica escalada pela altitude
  const shadowScale = 1 + ballZ * 0.55
  const shadowAlpha = clamp(0.42 - ballZ * 0.22, 0.14, 0.42)
  ctx.fillStyle = `rgba(2, 24, 16, ${shadowAlpha})`
  ctx.beginPath()
  ctx.ellipse(ballX + ballZ * 3, ballY + 2.5, 11.5 * shadowScale, 5.2 * shadowScale, 0, 0, Math.PI * 2)
  ctx.fill()

  // 3. Bola olímpica 3D elevada conforme altitude
  const liftY = ballZ * 28
  const radius = 12 + ballZ * 4.2
  const glowColor = isPlaying
    ? isCurved
      ? '#38bdf8'
      : isShot
        ? '#facc15'
        : '#fef08a'
    : undefined

  drawOlympicSoccerBall(ctx, ballX, ballY - liftY, radius, ballRot, { glowColor })

  ctx.restore()
}
