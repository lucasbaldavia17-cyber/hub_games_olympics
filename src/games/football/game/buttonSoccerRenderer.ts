/**
 * Renderizador 2.5D estilo Soccer Stars / Futebol de Botão olímpico.
 * Todas as coordenadas operam no espaço lógico do campo:
 * X: [0..PITCH_W], Y: [0..PITCH_H] (com gols em [-GOAL_DEPTH..0] e [PITCH_W..PITCH_W+GOAL_DEPTH]).
 */

import { drawOlympicSoccerBall } from './ballRenderer'
import {
  BUTTON_SOCCER_POWERS,
  GIANT_CAP_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_H,
  MAX_PULL_DIST,
  PITCH_H,
  PITCH_W,
  POST_RADIUS_2D,
  type ButtonSoccerOrb,
  type ButtonSoccerPower,
  type ButtonSoccerPowerMeta,
  type CapPiece,
  type TableBall,
} from './buttonSoccerPhysics'
import { getJerseyTextColor } from './playerRenderer'

export interface ButtonSoccerTableOptions {
  time: number
  activeTurnSide: 'left' | 'right' | null
  leftColor: string
  rightColor: string
  netShakeLeft: number
  netShakeRight: number
  postFlash: number
  goalFlash: number
  goalFlashColor: string
}

export interface ButtonSoccerCapOptions {
  cap: CapPiece
  primary: string
  secondary: string
  time: number
  rotated: boolean
  isActiveTurnPiece: boolean
  isSelectedTurn: boolean
  isFrozen: boolean
  activePower: ButtonSoccerPower | null
  selectedPower: ButtonSoccerPower | null
  isAiPlanned: boolean
  trail?: Array<{ x: number; y: number }>
}

export interface ButtonSoccerAimOptions {
  cap: CapPiece
  pullX: number
  pullY: number
  ball: TableBall
  power: ButtonSoccerPower | null
  isRemote: boolean
  time: number
  rotated: boolean
}

export interface ButtonSoccerBallOptions {
  ball: TableBall
  trail: Array<{ x: number; y: number }>
  activePower: ButtonSoccerPower | null
  magnetActive: boolean
  magnetTargetX: number
  time: number
}

export interface ButtonSoccerOrbOptions {
  orb: ButtonSoccerOrb
  time: number
  rotated: boolean
}

// ---------------------------------------------------------------------------
// Utilitários de cor e geometria
// ---------------------------------------------------------------------------

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b]
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return [r, g, b]
  }
  return [148, 163, 184]
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r * factor)}, ${clampByte(g * factor)}, ${clampByte(b * factor)})`
}

function mixHex(hex: string, target: [number, number, number], amount: number): string {
  const [r, g, b] = parseHex(hex)
  const t = Math.max(0, Math.min(1, amount))
  return `rgb(${clampByte(r + (target[0] - r) * t)}, ${clampByte(g + (target[1] - g) * t)}, ${clampByte(b + (target[2] - b) * t)})`
}

function getPowerMeta(power: ButtonSoccerPower): ButtonSoccerPowerMeta {
  return BUTTON_SOCCER_POWERS.find((p) => p.id === power) ?? BUTTON_SOCCER_POWERS[0]
}

function safeRoundRect(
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

function drawArrowHead(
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
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, -size * 0.56)
  ctx.lineTo(-size * 0.72, 0)
  ctx.lineTo(-size, size * 0.56)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// ---------------------------------------------------------------------------
// 1. Mesa / Estádio de Futebol de Botão
// ---------------------------------------------------------------------------

function drawCornerRivet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const grad = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r)
  grad.addColorStop(0, '#f1f5f9')
  grad.addColorStop(0.45, '#64748b')
  grad.addColorStop(1, '#0f172a')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x - r * 0.48, y - r * 0.18)
  ctx.lineTo(x + r * 0.48, y + r * 0.18)
  ctx.stroke()

  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)'
  ctx.beginPath()
  ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.19, 0, Math.PI * 2)
  ctx.fill()
}

function drawOlympicWatermark(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save()
  ctx.translate(cx, cy)

  // Sutil anel concêntrico geométrico de estádio olímpico
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(0, 0, 62, 0, Math.PI * 2)
  ctx.stroke()

  // 5 anéis entrelaçados translúcidos (watermark discreto)
  const r = 18.5
  const gapX = r * 2.18
  const rowY = r * 0.92
  const rings: Array<{ x: number; y: number; color: string }> = [
    { x: -gapX, y: -rowY * 0.55, color: 'rgba(125, 211, 252, 0.11)' },
    { x: 0, y: -rowY * 0.55, color: 'rgba(241, 245, 249, 0.10)' },
    { x: gapX, y: -rowY * 0.55, color: 'rgba(252, 165, 165, 0.11)' },
    { x: -gapX * 0.5, y: rowY * 0.55, color: 'rgba(253, 224, 71, 0.11)' },
    { x: gapX * 0.5, y: rowY * 0.55, color: 'rgba(134, 239, 172, 0.11)' },
  ]

  ctx.lineWidth = 3.2
  for (const ring of rings) {
    ctx.strokeStyle = ring.color
    ctx.beginPath()
    ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.restore()
}

function drawGoalNet(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  shake: number,
  time: number
): void {
  const gTop = PITCH_H * 0.5 - GOAL_HALF_H
  const gBot = PITCH_H * 0.5 + GOAL_HALF_H
  const gHeight = gBot - gTop
  const dir = side === 'left' ? -1 : 1
  const mouthX = side === 'left' ? 0 : PITCH_W
  const backX = mouthX + dir * GOAL_DEPTH
  const xMin = Math.min(mouthX, backX)
  const clampedShake = Math.max(0, Math.min(1, shake))
  const waveAmp = clampedShake * 9.5

  ctx.save()

  // Fundo escuro com profundidade 3D da caixa do gol
  const recessGrad = ctx.createLinearGradient(mouthX, 0, backX, 0)
  recessGrad.addColorStop(0, 'rgba(6, 78, 59, 0.72)')
  recessGrad.addColorStop(0.32, 'rgba(15, 23, 42, 0.62)')
  recessGrad.addColorStop(1, 'rgba(2, 6, 23, 0.9)')
  ctx.fillStyle = recessGrad
  safeRoundRect(ctx, xMin, gTop, GOAL_DEPTH, gHeight, 8)
  ctx.fill()

  // Sombra interna junto às laterais da rede
  const topShade = ctx.createLinearGradient(0, gTop, 0, gTop + 26)
  topShade.addColorStop(0, 'rgba(2, 6, 23, 0.65)')
  topShade.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = topShade
  ctx.fillRect(xMin, gTop, GOAL_DEPTH, 26)

  const botShade = ctx.createLinearGradient(0, gBot, 0, gBot - 26)
  botShade.addColorStop(0, 'rgba(2, 6, 23, 0.65)')
  botShade.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = botShade
  ctx.fillRect(xMin, gBot - 26, GOAL_DEPTH, 26)

  // Clip da malha interna da rede
  ctx.save()
  safeRoundRect(ctx, xMin - 4, gTop, GOAL_DEPTH + 4, gHeight, 8)
  ctx.clip()

  const netStroke = clampedShake > 0.05 ? 'rgba(248, 250, 252, 0.56)' : 'rgba(226, 232, 240, 0.34)'
  ctx.strokeStyle = netStroke
  ctx.lineWidth = 1.1

  // Linhas horizontais deformadas suavemente em curva
  const rows = 11
  for (let i = 1; i < rows; i++) {
    const t = i / rows
    const y = gTop + t * gHeight
    const belly = Math.sin(t * Math.PI)
    const osc = Math.sin(time * 28 + t * 9.5) * waveAmp * belly
    const bulgeX = dir * (4.5 * belly + osc)
    const midY = y + Math.cos(time * 22 + t * 7) * waveAmp * 0.25 * belly

    ctx.beginPath()
    ctx.moveTo(mouthX, y)
    ctx.quadraticCurveTo(mouthX + dir * (GOAL_DEPTH * 0.56) + bulgeX * 0.55, midY, backX + bulgeX, y)
    ctx.stroke()
  }

  // Linhas verticais (profundidade) com ondulação orgânica
  const cols = 7
  for (let i = 1; i <= cols; i++) {
    const u = i / (cols + 0.35)
    const baseX = mouthX + dir * u * GOAL_DEPTH
    const depthAmp = u * (4.2 + waveAmp)
    const phase = Math.sin(time * 26 + u * 6.5) * depthAmp

    ctx.beginPath()
    ctx.moveTo(baseX, gTop)
    ctx.bezierCurveTo(
      baseX + dir * (depthAmp * 0.45) + phase * 0.6,
      gTop + gHeight * 0.33,
      baseX + dir * (depthAmp * 0.45) - phase * 0.45,
      gTop + gHeight * 0.66,
      baseX,
      gBot
    )
    ctx.stroke()
  }

  // Micro-malha diagonal sutil
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.lineWidth = 0.75
  for (let d = -gHeight; d < GOAL_DEPTH + gHeight; d += 18) {
    const sx = side === 'left' ? -GOAL_DEPTH + d : PITCH_W + d
    const drift = Math.sin(time * 24 + d * 0.08) * waveAmp * 0.55
    ctx.beginPath()
    ctx.moveTo(sx + drift, gTop)
    ctx.lineTo(sx - dir * 32 - drift, gBot)
    ctx.stroke()
  }

  ctx.restore()

  // Armação traseira e lateral externa metálica do gol
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)'
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(mouthX, gTop)
  ctx.lineTo(backX, gTop)
  ctx.lineTo(backX, gBot)
  ctx.lineTo(mouthX, gBot)
  ctx.stroke()

  const frameGrad = ctx.createLinearGradient(0, gTop, 0, gBot)
  frameGrad.addColorStop(0, '#f8fafc')
  frameGrad.addColorStop(0.5, '#cbd5e1')
  frameGrad.addColorStop(1, '#94a3b8')
  ctx.strokeStyle = frameGrad
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(mouthX, gTop)
  ctx.lineTo(backX, gTop)
  ctx.lineTo(backX, gBot)
  ctx.lineTo(mouthX, gBot)
  ctx.stroke()

  // Linha de brilho sutil na parte superior da barra lateral
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(mouthX, gTop - 1.4)
  ctx.lineTo(backX, gTop - 1.4)
  ctx.stroke()

  // Brilho de rede vibrando no momento do gol
  if (clampedShake > 0.06) {
    ctx.strokeStyle = `rgba(254, 240, 138, ${clampedShake * 0.65})`
    ctx.lineWidth = 3 + clampedShake * 4
    safeRoundRect(ctx, xMin, gTop, GOAL_DEPTH, gHeight, 8)
    ctx.stroke()
  }

  ctx.restore()
}

function drawGoalPost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  postFlash: number
): void {
  const r = POST_RADIUS_2D

  ctx.save()

  // Sombra da trave
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)'
  ctx.beginPath()
  ctx.arc(x + 2, y + 3, r + 1.5, 0, Math.PI * 2)
  ctx.fill()

  // Flash incandescente quando a bola carimba a trave
  if (postFlash > 0.01) {
    const f = Math.min(1, postFlash)
    const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * (2.6 + f * 1.4))
    glow.addColorStop(0, `rgba(255, 255, 255, ${0.85 * f})`)
    glow.addColorStop(0.35, `rgba(253, 224, 71, ${0.55 * f})`)
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y, r * (2.6 + f * 1.4), 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = `rgba(254, 240, 138, ${0.9 * f})`
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(x, y, r + 4 + (1 - f) * 14, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Corpo de aço escovado da trave
  const steelGrad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.38, r * 0.12, x, y, r)
  steelGrad.addColorStop(0, '#ffffff')
  steelGrad.addColorStop(0.38, '#e2e8f0')
  steelGrad.addColorStop(0.75, '#64748b')
  steelGrad.addColorStop(1, '#1e293b')
  ctx.fillStyle = steelGrad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.25
  ctx.stroke()

  // Ponto especular
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.beginPath()
  ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.24, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

export function drawButtonSoccerTable(
  ctx: CanvasRenderingContext2D,
  opts: ButtonSoccerTableOptions
): void {
  const {
    time,
    activeTurnSide,
    leftColor,
    rightColor,
    netShakeLeft,
    netShakeRight,
    postFlash,
    goalFlash,
    goalFlashColor,
  } = opts

  const framePad = 22
  const fx = -GOAL_DEPTH - framePad
  const fy = -framePad
  const fw = PITCH_W + (GOAL_DEPTH + framePad) * 2
  const fh = PITCH_H + framePad * 2
  const gTop = PITCH_H * 0.5 - GOAL_HALF_H
  const gBot = PITCH_H * 0.5 + GOAL_HALF_H

  ctx.save()

  // 1. Sombra profunda sob a mesa
  ctx.save()
  ctx.shadowColor = 'rgba(2, 6, 23, 0.78)'
  ctx.shadowBlur = 46
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 22
  ctx.fillStyle = '#020617'
  safeRoundRect(ctx, fx, fy, fw, fh, 30)
  ctx.fill()
  ctx.restore()

  // 2. Moldura externa metálica / carbono chanfrada 3D
  const outerGrad = ctx.createLinearGradient(fx, fy, fx + fw * 0.25, fy + fh)
  outerGrad.addColorStop(0, '#334155')
  outerGrad.addColorStop(0.18, '#1e293b')
  outerGrad.addColorStop(0.55, '#0f172a')
  outerGrad.addColorStop(0.88, '#1e293b')
  outerGrad.addColorStop(1, '#020617')
  ctx.fillStyle = outerGrad
  safeRoundRect(ctx, fx, fy, fw, fh, 28)
  ctx.fill()

  // Brilho superior / borda chanfrada brilhante
  ctx.save()
  safeRoundRect(ctx, fx + 1.5, fy + 1.5, fw - 3, fh - 3, 27)
  ctx.clip()

  const rimBevel = ctx.createLinearGradient(0, fy, 0, fy + fh)
  rimBevel.addColorStop(0, 'rgba(226, 232, 240, 0.34)')
  rimBevel.addColorStop(0.08, 'rgba(148, 163, 184, 0.08)')
  rimBevel.addColorStop(0.92, 'rgba(15, 23, 42, 0.2)')
  rimBevel.addColorStop(1, 'rgba(2, 6, 23, 0.72)')
  ctx.strokeStyle = rimBevel
  ctx.lineWidth = 4
  safeRoundRect(ctx, fx + 2, fy + 2, fw - 4, fh - 4, 26)
  ctx.stroke()

  // Textura sutil de carbono escovado na borda da mesa
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)'
  ctx.lineWidth = 2
  for (let i = -fh; i < fw + fh; i += 14) {
    ctx.beginPath()
    ctx.moveTo(fx + i, fy)
    ctx.lineTo(fx + i - fh * 0.35, fy + fh)
    ctx.stroke()
  }
  ctx.restore()

  // Rebaixo interno técnico (deck escuro ao redor do gramado e dos gols)
  const deckX = -GOAL_DEPTH - 8
  const deckY = -8
  const deckW = PITCH_W + (GOAL_DEPTH + 8) * 2
  const deckH = PITCH_H + 16
  ctx.fillStyle = '#07131e'
  safeRoundRect(ctx, deckX, deckY, deckW, deckH, 18)
  ctx.fill()

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'
  ctx.lineWidth = 1.6
  safeRoundRect(ctx, deckX, deckY, deckW, deckH, 18)
  ctx.stroke()

  // Rebites metálicos nos 4 cantos da moldura
  const rivetPositions: Array<[number, number]> = [
    [fx + 14, fy + 14],
    [fx + fw - 14, fy + 14],
    [fx + 14, fy + fh - 14],
    [fx + fw - 14, fy + fh - 14],
    [PITCH_W * 0.5, fy + 10],
    [PITCH_W * 0.5, fy + fh - 10],
  ]
  for (const [rx, ry] of rivetPositions) {
    drawCornerRivet(ctx, rx, ry, 4.4)
  }

  // 3. Fitas LED das equipes nas bordas laterais/finais
  const pulse = 0.55 + Math.sin(time * 4.4) * 0.28
  const goalFlashClamped = Math.max(0, Math.min(1, goalFlash))
  const leftLedBase = goalFlashClamped > 0.05 ? goalFlashColor : leftColor
  const rightLedBase = goalFlashClamped > 0.05 ? goalFlashColor : rightColor
  const leftLedAlpha =
    goalFlashClamped > 0.05 ? 0.55 + goalFlashClamped * 0.45 : activeTurnSide === 'left' ? pulse : 0.22
  const rightLedAlpha =
    goalFlashClamped > 0.05 ? 0.55 + goalFlashClamped * 0.45 : activeTurnSide === 'right' ? pulse : 0.22

  ctx.save()
  ctx.lineCap = 'round'

  // LED esquerdo (topo metade esquerda, base metade esquerda, cabeceira esquerda)
  ctx.strokeStyle = hexToRgba(leftLedBase, leftLedAlpha * 0.45)
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(PITCH_W * 0.48, -11)
  ctx.lineTo(-GOAL_DEPTH - 2, -11)
  ctx.quadraticCurveTo(-GOAL_DEPTH - 11, -11, -GOAL_DEPTH - 11, -2)
  ctx.lineTo(-GOAL_DEPTH - 11, PITCH_H + 2)
  ctx.quadraticCurveTo(-GOAL_DEPTH - 11, PITCH_H + 11, -GOAL_DEPTH - 2, PITCH_H + 11)
  ctx.lineTo(PITCH_W * 0.48, PITCH_H + 11)
  ctx.stroke()

  ctx.strokeStyle = hexToRgba(leftLedBase, Math.min(1, leftLedAlpha * 1.15))
  ctx.lineWidth = 2.6
  ctx.stroke()

  // LED direito (topo metade direita, base metade direita, cabeceira direita)
  ctx.strokeStyle = hexToRgba(rightLedBase, rightLedAlpha * 0.45)
  ctx.lineWidth = 8
  ctx.beginPath()
  ctx.moveTo(PITCH_W * 0.52, -11)
  ctx.lineTo(PITCH_W + GOAL_DEPTH + 2, -11)
  ctx.quadraticCurveTo(PITCH_W + GOAL_DEPTH + 11, -11, PITCH_W + GOAL_DEPTH + 11, -2)
  ctx.lineTo(PITCH_W + GOAL_DEPTH + 11, PITCH_H + 2)
  ctx.quadraticCurveTo(PITCH_W + GOAL_DEPTH + 11, PITCH_H + 11, PITCH_W + GOAL_DEPTH + 2, PITCH_H + 11)
  ctx.lineTo(PITCH_W * 0.52, PITCH_H + 11)
  ctx.stroke()

  ctx.strokeStyle = hexToRgba(rightLedBase, Math.min(1, rightLedAlpha * 1.15))
  ctx.lineWidth = 2.6
  ctx.stroke()
  ctx.restore()

  // 4. Gramado esmeralda com 10 faixas acetinadas
  ctx.save()
  safeRoundRect(ctx, 0, 0, PITCH_W, PITCH_H, 8)
  ctx.clip()

  const baseTurf = ctx.createLinearGradient(0, 0, 0, PITCH_H)
  baseTurf.addColorStop(0, '#0f6d3d')
  baseTurf.addColorStop(0.5, '#15803d')
  baseTurf.addColorStop(1, '#0d5c33')
  ctx.fillStyle = baseTurf
  ctx.fillRect(0, 0, PITCH_W, PITCH_H)

  const stripeCount = 10
  const stripeW = PITCH_W / stripeCount
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(34, 197, 94, 0.14)' : 'rgba(6, 78, 59, 0.17)'
    ctx.fillRect(i * stripeW, 0, stripeW, PITCH_H)
  }

  // Faixas diagonais de corte acetinado ultra-sutis (efeito estádio de elite)
  ctx.fillStyle = 'rgba(134, 239, 172, 0.032)'
  for (let d = -PITCH_H; d < PITCH_W; d += 120) {
    ctx.beginPath()
    ctx.moveTo(d, 0)
    ctx.lineTo(d + 58, 0)
    ctx.lineTo(d + 58 + PITCH_H * 0.35, PITCH_H)
    ctx.lineTo(d + PITCH_H * 0.35, PITCH_H)
    ctx.closePath()
    ctx.fill()
  }

  // Holofote central suave
  const spotlight = ctx.createRadialGradient(
    PITCH_W * 0.5,
    PITCH_H * 0.5,
    24,
    PITCH_W * 0.5,
    PITCH_H * 0.5,
    PITCH_W * 0.62
  )
  spotlight.addColorStop(0, 'rgba(187, 247, 208, 0.16)')
  spotlight.addColorStop(0.45, 'rgba(22, 163, 74, 0.03)')
  spotlight.addColorStop(1, 'rgba(2, 44, 34, 0.42)')
  ctx.fillStyle = spotlight
  ctx.fillRect(0, 0, PITCH_W, PITCH_H)

  // Feixes diagonais sutis dos refletores nos cantos
  const drawBeam = (ox: number, oy: number, tx: number, ty: number, spread: number) => {
    const beam = ctx.createLinearGradient(ox, oy, tx, ty)
    beam.addColorStop(0, 'rgba(255, 255, 255, 0.095)')
    beam.addColorStop(0.55, 'rgba(255, 255, 255, 0.025)')
    beam.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = beam
    ctx.beginPath()
    ctx.moveTo(ox, oy)
    ctx.lineTo(tx - spread, ty + spread * 0.4)
    ctx.lineTo(tx + spread, ty - spread * 0.4)
    ctx.closePath()
    ctx.fill()
  }
  drawBeam(-30, -30, 320, 260, 140)
  drawBeam(PITCH_W + 30, -30, PITCH_W - 320, 260, 140)
  drawBeam(-30, PITCH_H + 30, 300, PITCH_H - 250, 130)
  drawBeam(PITCH_W + 30, PITCH_H + 30, PITCH_W - 300, PITCH_H - 250, 130)

  // Clarão comemorativo quando sai gol
  if (goalFlashClamped > 0.02) {
    const gGrad = ctx.createRadialGradient(
      PITCH_W * 0.5,
      PITCH_H * 0.5,
      10,
      PITCH_W * 0.5,
      PITCH_H * 0.5,
      PITCH_W * 0.65
    )
    gGrad.addColorStop(0, hexToRgba(goalFlashColor, goalFlashClamped * 0.34))
    gGrad.addColorStop(1, hexToRgba(goalFlashColor, 0))
    ctx.fillStyle = gGrad
    ctx.fillRect(0, 0, PITCH_W, PITCH_H)
  }

  // Watermark geométrico olímpico no círculo central
  drawOlympicWatermark(ctx, PITCH_W * 0.5, PITCH_H * 0.5)

  // 5. Linhas brancas luminosas do campo
  const penBoxW = 148
  const penBoxH = 344
  const penTop = (PITCH_H - penBoxH) * 0.5
  const smallBoxW = 58
  const smallBoxH = 216
  const smallTop = (PITCH_H - smallBoxH) * 0.5
  const penSpotDist = 112
  const arcRadius = 74
  const cornerR = 24

  const drawPitchMarkings = () => {
    ctx.beginPath()

    // Linhas laterais e de fundo
    ctx.rect(2, 2, PITCH_W - 4, PITCH_H - 4)

    // Linha de meio de campo
    ctx.moveTo(PITCH_W * 0.5, 2)
    ctx.lineTo(PITCH_W * 0.5, PITCH_H - 2)

    // Círculo central
    ctx.moveTo(PITCH_W * 0.5 + 88, PITCH_H * 0.5)
    ctx.arc(PITCH_W * 0.5, PITCH_H * 0.5, 88, 0, Math.PI * 2)

    // Grande área esquerda e direita
    ctx.rect(2, penTop, penBoxW, penBoxH)
    ctx.rect(PITCH_W - 2 - penBoxW, penTop, penBoxW, penBoxH)

    // Pequena área esquerda e direita
    ctx.rect(2, smallTop, smallBoxW, smallBoxH)
    ctx.rect(PITCH_W - 2 - smallBoxW, smallTop, smallBoxW, smallBoxH)

    // Meia-luas das grandes áreas
    const arcAng = Math.acos((penBoxW - penSpotDist) / arcRadius)
    ctx.moveTo(penSpotDist + Math.cos(-arcAng) * arcRadius, PITCH_H * 0.5 + Math.sin(-arcAng) * arcRadius)
    ctx.arc(penSpotDist, PITCH_H * 0.5, arcRadius, -arcAng, arcAng)

    ctx.moveTo(
      PITCH_W - penSpotDist + Math.cos(Math.PI - arcAng) * arcRadius,
      PITCH_H * 0.5 + Math.sin(Math.PI - arcAng) * arcRadius
    )
    ctx.arc(PITCH_W - penSpotDist, PITCH_H * 0.5, arcRadius, Math.PI - arcAng, Math.PI + arcAng)

    // 4 arcos de escanteio
    ctx.moveTo(2 + cornerR, 2)
    ctx.arc(2, 2, cornerR, 0, Math.PI * 0.5)
    ctx.moveTo(PITCH_W - 2, 2 + cornerR)
    ctx.arc(PITCH_W - 2, 2, cornerR, Math.PI * 0.5, Math.PI)
    ctx.moveTo(PITCH_W - 2 - cornerR, PITCH_H - 2)
    ctx.arc(PITCH_W - 2, PITCH_H - 2, cornerR, Math.PI, Math.PI * 1.5)
    ctx.moveTo(2, PITCH_H - 2 - cornerR)
    ctx.arc(2, PITCH_H - 2, cornerR, Math.PI * 1.5, Math.PI * 2)

    ctx.stroke()

    // Pontos (central e pênaltis)
    const spots: Array<[number, number, number]> = [
      [PITCH_W * 0.5, PITCH_H * 0.5, 4.6],
      [penSpotDist, PITCH_H * 0.5, 4],
      [PITCH_W - penSpotDist, PITCH_H * 0.5, 4],
    ]
    for (const [sx, sy, sr] of spots) {
      ctx.beginPath()
      ctx.arc(sx, sy, sr, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Halo suave externo nas linhas
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
  ctx.lineWidth = 7
  drawPitchMarkings()

  // Linha nítida principal
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)'
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)'
  ctx.lineWidth = 2.6
  drawPitchMarkings()

  // Sombra interna suave da parede/tabela em volta do gramado
  const innerWallShade = ctx.createLinearGradient(0, 0, 0, 18)
  innerWallShade.addColorStop(0, 'rgba(2, 6, 23, 0.48)')
  innerWallShade.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = innerWallShade
  ctx.fillRect(0, 0, PITCH_W, 18)

  const innerBotShade = ctx.createLinearGradient(0, PITCH_H, 0, PITCH_H - 18)
  innerBotShade.addColorStop(0, 'rgba(2, 6, 23, 0.42)')
  innerBotShade.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = innerBotShade
  ctx.fillRect(0, PITCH_H - 18, PITCH_W, 18)

  ctx.restore() // fim do clip do gramado

  // Borda chanfrada nítida entre mesa e gramado
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)'
  ctx.lineWidth = 1.6
  safeRoundRect(ctx, 0, 0, PITCH_W, PITCH_H, 8)
  ctx.stroke()

  // 6. Gols 3D com redes animadas
  drawGoalNet(ctx, 'left', netShakeLeft, time)
  drawGoalNet(ctx, 'right', netShakeRight, time)

  // 7. 4 Traves de aço escovado
  drawGoalPost(ctx, 0, gTop, postFlash)
  drawGoalPost(ctx, 0, gBot, postFlash)
  drawGoalPost(ctx, PITCH_W, gTop, postFlash)
  drawGoalPost(ctx, PITCH_W, gBot, postFlash)

  ctx.restore()
}

// ---------------------------------------------------------------------------
// 2. Botões 3D (Acrílico/Esmalte)
// ---------------------------------------------------------------------------

function drawCapAura(
  ctx: CanvasRenderingContext2D,
  cap: CapPiece,
  power: ButtonSoccerPower,
  time: number
): void {
  const r = cap.radius
  ctx.save()
  ctx.translate(cap.x, cap.y)

  if (power === 'turbo') {
    const pulse = 1 + Math.sin(time * 16) * 0.08
    const outerGrad = ctx.createRadialGradient(0, 0, r * 0.72, 0, 0, r * 1.68 * pulse)
    outerGrad.addColorStop(0, 'rgba(251, 146, 60, 0.55)')
    outerGrad.addColorStop(0.55, 'rgba(234, 88, 12, 0.25)')
    outerGrad.addColorStop(1, 'rgba(234, 88, 12, 0)')
    ctx.fillStyle = outerGrad
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.68 * pulse, 0, Math.PI * 2)
    ctx.fill()

    // Anel duplo flamejante pulsante
    ctx.strokeStyle = 'rgba(253, 186, 116, 0.9)'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(0, 0, r + 6 + Math.sin(time * 18) * 1.8, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(249, 115, 22, 0.78)'
    ctx.lineWidth = 2
    ctx.setLineDash([8, 6])
    ctx.lineDashOffset = -time * 65
    ctx.beginPath()
    ctx.arc(0, 0, r + 12, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])

    // Pequenas chamas oscilantes ao redor
    const flames = 8
    for (let i = 0; i < flames; i++) {
      const ang = (i / flames) * Math.PI * 2 + time * 4.2
      const fLen = 5 + Math.sin(time * 22 + i * 2.3) * 3.2
      const sx = Math.cos(ang) * (r + 5)
      const sy = Math.sin(ang) * (r + 5)
      const ex = Math.cos(ang) * (r + 8 + fLen)
      const ey = Math.sin(ang) * (r + 8 + fLen)
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(254, 215, 170, 0.85)' : 'rgba(249, 115, 22, 0.85)'
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(ex, ey)
      ctx.stroke()
    }
  } else if (power === 'giant') {
    const pulse = 1 + Math.sin(time * 5.2) * 0.045
    const hexR = (r + 10) * pulse
    const glow = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, hexR + 12)
    glow.addColorStop(0, 'rgba(74, 222, 128, 0.35)')
    glow.addColorStop(1, 'rgba(74, 222, 128, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, hexR + 12, 0, Math.PI * 2)
    ctx.fill()

    // Escudo hexagonal segmentado girando lentamente
    ctx.save()
    ctx.rotate(time * 0.7)
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.88)'
    ctx.lineWidth = 2.6
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const px = Math.cos(a) * hexR
      const py = Math.sin(a) * hexR
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.stroke()

    ctx.strokeStyle = 'rgba(187, 247, 208, 0.72)'
    ctx.lineWidth = 1.6
    ctx.setLineDash([12, 10])
    ctx.beginPath()
    ctx.arc(0, 0, hexR + 4, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  } else if (power === 'magnet') {
    const glow = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.55)
    glow.addColorStop(0, 'rgba(34, 211, 238, 0.42)')
    glow.addColorStop(1, 'rgba(34, 211, 238, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2)
    ctx.fill()

    // Arcos elétricos ciano em órbita
    ctx.save()
    ctx.rotate(time * 3.1)
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.92)'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(0, 0, r + 9, a, a + 0.85)
      ctx.stroke()
    }
    ctx.rotate(-time * 5.6)
    ctx.strokeStyle = 'rgba(207, 250, 254, 0.78)'
    ctx.lineWidth = 1.6
    ctx.setLineDash([4, 9])
    ctx.beginPath()
    ctx.arc(0, 0, r + 14, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  } else if (power === 'freeze') {
    const glow = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.55)
    glow.addColorStop(0, 'rgba(147, 197, 253, 0.46)')
    glow.addColorStop(1, 'rgba(147, 197, 253, 0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2)
    ctx.fill()

    ctx.save()
    ctx.rotate(-time * 1.2)
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)'
    ctx.lineWidth = 2
    const spikes = 6
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(Math.cos(a) * (r + 3), Math.sin(a) * (r + 3))
      ctx.lineTo(Math.cos(a) * (r + 12), Math.sin(a) * (r + 12))
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  ctx.restore()
}

function drawFrozenOverlay(
  ctx: CanvasRenderingContext2D,
  r: number,
  time: number,
  rotated: boolean
): void {
  ctx.save()

  // Polígono facetado de cristal de gelo 3D translúcido
  const sides = 7
  const iceR = r + 3.5
  const pts: Array<[number, number]> = []
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - 0.35
    const jitter = i % 2 === 0 ? 1.04 : 0.94
    pts.push([Math.cos(a) * iceR * jitter, Math.sin(a) * iceR * jitter])
  }

  ctx.beginPath()
  pts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.closePath()

  const iceGrad = ctx.createLinearGradient(-iceR, -iceR, iceR, iceR)
  iceGrad.addColorStop(0, 'rgba(224, 242, 254, 0.62)')
  iceGrad.addColorStop(0.45, 'rgba(125, 211, 252, 0.42)')
  iceGrad.addColorStop(1, 'rgba(14, 116, 144, 0.56)')
  ctx.fillStyle = iceGrad
  ctx.fill()

  ctx.strokeStyle = 'rgba(240, 249, 255, 0.92)'
  ctx.lineWidth = 1.9
  ctx.stroke()

  // Facetas internas brilhantes
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.5)'
  ctx.lineWidth = 1.15
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  ctx.lineTo(-r * 0.14, -r * 0.12)
  ctx.lineTo(pts[2][0], pts[2][1])
  ctx.moveTo(-r * 0.14, -r * 0.12)
  ctx.lineTo(pts[5][0], pts[5][1])
  ctx.moveTo(-r * 0.14, -r * 0.12)
  ctx.lineTo(pts[3][0], pts[3][1])
  ctx.stroke()

  // Brilho pulsante sutil no gelo
  const glintAlpha = 0.25 + Math.sin(time * 4.5) * 0.12
  ctx.fillStyle = `rgba(255, 255, 255, ${glintAlpha})`
  ctx.beginPath()
  ctx.moveTo(pts[5][0] * 0.85, pts[5][1] * 0.85)
  ctx.lineTo(pts[6][0] * 0.9, pts[6][1] * 0.9)
  ctx.lineTo(-r * 0.14, -r * 0.12)
  ctx.closePath()
  ctx.fill()

  // Emblema de floco de neve sempre em pé
  ctx.save()
  const badgeDist = r * 0.78
  const bx = rotated ? -badgeDist : badgeDist
  const by = rotated ? badgeDist * 0.05 : -badgeDist
  ctx.translate(bx, by)
  if (rotated) ctx.rotate(Math.PI * 0.5)

  ctx.fillStyle = 'rgba(15, 23, 42, 0.76)'
  ctx.beginPath()
  ctx.arc(0, 0, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#bae6fd'
  ctx.lineWidth = 1.4
  ctx.stroke()

  ctx.font = '12px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('❄️', 0, 0.5)
  ctx.restore()

  ctx.restore()
}

export function drawProButtonCap(
  ctx: CanvasRenderingContext2D,
  opts: ButtonSoccerCapOptions
): void {
  const {
    cap,
    primary,
    secondary,
    time,
    rotated,
    isActiveTurnPiece,
    isSelectedTurn,
    isFrozen,
    activePower,
    selectedPower,
    isAiPlanned,
    trail,
  } = opts

  const r = cap.radius
  const isGiant = r >= GIANT_CAP_RADIUS - 2
  const speed = Math.hypot(cap.vx, cap.vy)
  const displayPower = activePower ?? (isSelectedTurn ? selectedPower : null)

  ctx.save()

  // 1. Trilha curta de motion-blur para botões em alta velocidade
  if (trail && trail.length > 1 && speed > 75) {
    const trailColor = displayPower ? getPowerMeta(displayPower).color : primary
    for (let i = 0; i < trail.length - 1; i++) {
      const p = trail[i]
      const frac = (i + 1) / trail.length
      ctx.fillStyle = hexToRgba(trailColor, frac * Math.min(0.28, speed / 2600))
      ctx.beginPath()
      ctx.arc(p.x, p.y, r * (0.42 + frac * 0.5), 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 2. Sombra de contato direcional (levemente deslocada em alta velocidade ou gigante)
  const lift = Math.min(7, speed / 240) + (isGiant ? 2.5 : 0)
  const shadowGrad = ctx.createRadialGradient(
    cap.x + 2 + lift * 0.35,
    cap.y + 4.5 + lift * 0.55,
    r * 0.2,
    cap.x + 2 + lift * 0.35,
    cap.y + 4.5 + lift * 0.55,
    r * 1.18
  )
  shadowGrad.addColorStop(0, 'rgba(2, 6, 23, 0.58)')
  shadowGrad.addColorStop(0.68, 'rgba(2, 6, 23, 0.28)')
  shadowGrad.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = shadowGrad
  ctx.beginPath()
  ctx.arc(cap.x + 2 + lift * 0.35, cap.y + 4.5 + lift * 0.55, r * 1.18, 0, Math.PI * 2)
  ctx.fill()

  // 3. Auras de poder ativas
  if (displayPower) {
    drawCapAura(ctx, cap, displayPower, time)
  }

  // 4. Anel de turno / seleção / alvo da IA
  if (isAiPlanned) {
    const pulse = 0.55 + Math.sin(time * 11) * 0.35
    ctx.save()
    ctx.translate(cap.x, cap.y)
    ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`
    ctx.lineWidth = 3.2
    ctx.setLineDash([10, 6])
    ctx.lineDashOffset = -time * 38
    ctx.beginPath()
    ctx.arc(0, 0, r + 9, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  } else if (isActiveTurnPiece && !isFrozen) {
    const ringColor = isSelectedTurn
      ? selectedPower
        ? getPowerMeta(selectedPower).color
        : '#facc15'
      : 'rgba(255, 255, 255, 0.85)'
    const ringAlpha = isSelectedTurn ? 0.96 : 0.45 + Math.sin(time * 5.2) * 0.2
    const ringR = r + (isSelectedTurn ? 8.5 : 6.5)

    ctx.save()
    ctx.translate(cap.x, cap.y)
    ctx.rotate(time * (isSelectedTurn ? 2.2 : 1.0))
    ctx.strokeStyle = ringColor.startsWith('#') ? hexToRgba(ringColor, ringAlpha) : ringColor
    ctx.lineWidth = isSelectedTurn ? 3.2 : 2.1
    ctx.lineCap = 'round'
    const segs = isSelectedTurn ? 4 : 3
    const arcLen = isSelectedTurn ? 1.08 : 1.28
    for (let i = 0; i < segs; i++) {
      const start = (i / segs) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(0, 0, ringR, start, start + arcLen)
      ctx.stroke()
    }
    ctx.restore()
  }

  // 5. Corpo 3D acrílico/esmalte do botão
  ctx.save()
  ctx.translate(cap.x, cap.y)

  // Aro externo cromado / acrílicoChanfrado
  const rimGrad = ctx.createLinearGradient(-r, -r, r, r)
  rimGrad.addColorStop(0, '#ffffff')
  rimGrad.addColorStop(0.24, '#e2e8f0')
  rimGrad.addColorStop(0.55, '#64748b')
  rimGrad.addColorStop(0.84, '#334155')
  rimGrad.addColorStop(1, '#0f172a')
  ctx.fillStyle = rimGrad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)'
  ctx.lineWidth = 1.4
  ctx.stroke()

  // Sulco escuro do aro interno
  const innerR = r * 0.82
  ctx.fillStyle = 'rgba(15, 23, 42, 0.48)'
  ctx.beginPath()
  ctx.arc(0, 0, innerR + 1.5, 0, Math.PI * 2)
  ctx.fill()

  // Disco interno de esmalte com cor primária
  const discGrad = ctx.createRadialGradient(-innerR * 0.3, -innerR * 0.32, innerR * 0.08, 0, 0, innerR * 1.08)
  discGrad.addColorStop(0, mixHex(primary, [255, 255, 255], 0.28))
  discGrad.addColorStop(0.58, primary)
  discGrad.addColorStop(1, shadeHex(primary, 0.68))
  ctx.fillStyle = discGrad

  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, innerR, 0, Math.PI * 2)
  ctx.fill()
  ctx.clip()

  // Faixa de camisa em ângulo sutil + listra acetinada secundária
  ctx.save()
  if (rotated) ctx.rotate(Math.PI * 0.5)
  ctx.fillStyle = hexToRgba(secondary, 0.28)
  ctx.fillRect(-innerR * 0.34, -innerR, innerR * 0.68, innerR * 2)
  ctx.fillStyle = hexToRgba(secondary, 0.55)
  ctx.fillRect(-innerR * 0.14, -innerR, innerR * 0.08, innerR * 2)
  ctx.fillRect(innerR * 0.06, -innerR, innerR * 0.08, innerR * 2)
  ctx.restore()

  // Sombra côncava sutil na borda inferior-direita do esmalte
  const bevelShade = ctx.createRadialGradient(-innerR * 0.25, -innerR * 0.28, innerR * 0.35, 0, 0, innerR)
  bevelShade.addColorStop(0, 'rgba(255, 255, 255, 0)')
  bevelShade.addColorStop(0.82, 'rgba(15, 23, 42, 0.06)')
  bevelShade.addColorStop(1, 'rgba(15, 23, 42, 0.34)')
  ctx.fillStyle = bevelShade
  ctx.beginPath()
  ctx.arc(0, 0, innerR, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore() // fim do clip do disco

  // Anel concêntrico usinado na cor secundária
  ctx.strokeStyle = secondary
  ctx.lineWidth = Math.max(1.8, r * 0.075)
  ctx.beginPath()
  ctx.arc(0, 0, innerR * 0.87, 0, Math.PI * 2)
  ctx.stroke()

  // Brilho de cúpula acrílica (crescente superior-esquerdo)
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, innerR * 0.94, Math.PI * 1.02, Math.PI * 1.88)
  ctx.quadraticCurveTo(-innerR * 0.1, -innerR * 0.18, -innerR * 0.92, -innerR * 0.08)
  ctx.closePath()
  const glossGrad = ctx.createLinearGradient(-innerR * 0.65, -innerR * 0.85, 0, -innerR * 0.05)
  glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.52)')
  glossGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.16)')
  glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = glossGrad
  ctx.fill()
  ctx.restore()

  // 6. Número da camisa + ícones sutis de capitão (#10) e goleiro (#1)
  ctx.save()
  if (rotated) ctx.rotate(Math.PI * 0.5)

  const textColor = getJerseyTextColor(primary)
  const outlineColor = textColor === '#0f172a' ? 'rgba(255, 255, 255, 0.65)' : 'rgba(15, 23, 42, 0.82)'
  const fontSize = Math.round(r * 0.68)

  // Pequeno detalhe de coroa acima do #10 (estrela/capitão)
  if (cap.number === 10) {
    const cy = -r * 0.49
    const cw = r * 0.25
    const ch = r * 0.14
    ctx.fillStyle = '#facc15'
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(-cw, cy + ch * 0.45)
    ctx.lineTo(-cw * 1.05, cy - ch * 0.45)
    ctx.lineTo(-cw * 0.42, cy)
    ctx.lineTo(0, cy - ch * 0.82)
    ctx.lineTo(cw * 0.42, cy)
    ctx.lineTo(cw * 1.05, cy - ch * 0.45)
    ctx.lineTo(cw, cy + ch * 0.45)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  // Pequenos arcos / pips de luva nas laterais do #1 (goleiro)
  if (cap.number === 1) {
    ctx.strokeStyle = textColor === '#0f172a' ? 'rgba(15, 23, 42, 0.72)' : 'rgba(254, 240, 138, 0.92)'
    ctx.lineWidth = Math.max(1.6, r * 0.068)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.52, -0.58, 0.58)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.52, Math.PI - 0.58, Math.PI + 0.58)
    ctx.stroke()
  }

  ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(2.4, r * 0.11)
  ctx.strokeStyle = outlineColor
  ctx.strokeText(String(cap.number), 0, cap.number === 10 ? r * 0.07 : r * 0.03)
  ctx.fillStyle = textColor
  ctx.fillText(String(cap.number), 0, cap.number === 10 ? r * 0.07 : r * 0.03)

  ctx.restore()

  // 7. Camada de gelo facetada quando congelado
  if (isFrozen) {
    drawFrozenOverlay(ctx, r, time, rotated)
  }

  ctx.restore() // fim do translate(cap.x, cap.y)
  ctx.restore()
}

// ---------------------------------------------------------------------------
// 3. Mira de Estilingue com Raycast Inteligente
// ---------------------------------------------------------------------------

function getGaugeColor(ratio: number, power: ButtonSoccerPower | null): string {
  if (power) return getPowerMeta(power).color
  if (ratio < 0.45) return '#4ade80'
  if (ratio < 0.78) return '#facc15'
  return '#fb7185'
}

export function drawProSlingshotAim(
  ctx: CanvasRenderingContext2D,
  opts: ButtonSoccerAimOptions
): void {
  const { cap, pullX, pullY, ball, power, isRemote, time, rotated } = opts
  const pullDist = Math.hypot(pullX, pullY)
  if (pullDist < 16) return

  const ux = pullX / pullDist
  const uy = pullY / pullDist
  const perpX = -uy
  const perpY = ux
  const ratio = Math.min(1, pullDist / MAX_PULL_DIST)
  const gaugeColor = getGaugeColor(ratio, power)
  const capRadiusUsed = power === 'giant' ? GIANT_CAP_RADIUS : cap.radius
  const handleDist = Math.min(MAX_PULL_DIST * 0.9, pullDist)
  const handleX = cap.x - ux * handleDist
  const handleY = cap.y - uy * handleDist
  const aimAngle = Math.atan2(uy, ux)
  const maxRay = (120 + ratio * 290) * (power === 'turbo' ? 1.2 : 1)

  ctx.save()
  if (isRemote) ctx.globalAlpha = 0.74

  // 1. Prévia do raio Gigante quando o poder estiver selecionado
  if (power === 'giant') {
    ctx.save()
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.78)'
    ctx.fillStyle = 'rgba(74, 222, 128, 0.10)'
    ctx.lineWidth = 2.2
    ctx.setLineDash([7, 5])
    ctx.lineDashOffset = -time * 24
    ctx.beginPath()
    ctx.arc(cap.x, cap.y, GIANT_CAP_RADIUS, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }

  // 2. Elástico / Cunha de tensão atrás do botão
  const anchorR = cap.radius * 0.88
  const ax1 = cap.x + perpX * anchorR
  const ay1 = cap.y + perpY * anchorR
  const ax2 = cap.x - perpX * anchorR
  const ay2 = cap.y - perpY * anchorR

  const bandGrad = ctx.createLinearGradient(cap.x, cap.y, handleX, handleY)
  bandGrad.addColorStop(0, hexToRgba(gaugeColor, 0.34))
  bandGrad.addColorStop(1, hexToRgba(gaugeColor, 0.08))
  ctx.fillStyle = bandGrad
  ctx.beginPath()
  ctx.moveTo(ax1, ay1)
  ctx.lineTo(handleX, handleY)
  ctx.lineTo(ax2, ay2)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = hexToRgba(gaugeColor, 0.9)
  ctx.lineWidth = 2.8 + ratio * 1.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(ax1, ay1)
  ctx.lineTo(handleX, handleY)
  ctx.lineTo(ax2, ay2)
  ctx.stroke()

  // Puxador (handle dot) brilhante
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(handleX, handleY, 8.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = gaugeColor
  ctx.lineWidth = 2.8
  ctx.stroke()
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(handleX, handleY, 3.2, 0, Math.PI * 2)
  ctx.fill()

  // 3. Medidor circular de potência ao redor do botão
  const gaugeR = cap.radius + 9.5
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'
  ctx.lineWidth = 4.6
  ctx.beginPath()
  ctx.arc(cap.x, cap.y, gaugeR, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = gaugeColor
  ctx.lineWidth = 3.4
  ctx.lineCap = 'round'
  const sweep = ratio * Math.PI * 2
  ctx.beginPath()
  ctx.arc(cap.x, cap.y, gaugeR, aimAngle - sweep * 0.5, aimAngle + sweep * 0.5)
  ctx.stroke()

  // 4. Smart Raycast Preview (bola vs paredes superior/inferior)
  let tBall = Infinity
  const ocx = ball.x - cap.x
  const ocy = ball.y - cap.y
  const proj = ocx * ux + ocy * uy
  if (proj > 0) {
    const perpSq = ocx * ocx + ocy * ocy - proj * proj
    const sumR = capRadiusUsed + ball.radius
    const rSq = sumR * sumR
    if (perpSq < rSq) {
      const hitT = proj - Math.sqrt(rSq - perpSq)
      if (hitT > 1 && hitT <= maxRay) {
        tBall = hitT
      }
    }
  }

  let tWall = Infinity
  if (uy < -0.001) {
    const candidate = (capRadiusUsed - cap.y) / uy
    const wx = cap.x + ux * candidate
    if (candidate > 1 && candidate <= maxRay && wx >= -12 && wx <= PITCH_W + 12) {
      tWall = candidate
    }
  } else if (uy > 0.001) {
    const candidate = (PITCH_H - capRadiusUsed - cap.y) / uy
    const wx = cap.x + ux * candidate
    if (candidate > 1 && candidate <= maxRay && wx >= -12 && wx <= PITCH_W + 12) {
      tWall = candidate
    }
  }

  const startX = cap.x + ux * (cap.radius + 4)
  const startY = cap.y + uy * (cap.radius + 4)

  ctx.save()
  ctx.lineCap = 'round'

  if (tBall < tWall && Number.isFinite(tBall)) {
    const impactX = cap.x + ux * tBall
    const impactY = cap.y + uy * tBall

    // Guia até o ponto de impacto
    ctx.strokeStyle = hexToRgba(gaugeColor, 0.92)
    ctx.lineWidth = 3.2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -time * 55
    ctx.beginPath()
    ctx.moveTo(startX, startY)
    ctx.lineTo(impactX, impactY)
    ctx.stroke()
    ctx.setLineDash([])

    // Fantasma do botão no impacto
    ctx.strokeStyle = hexToRgba(gaugeColor, 0.78)
    ctx.fillStyle = hexToRgba(gaugeColor, 0.14)
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(impactX, impactY, capRadiusUsed, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Normal de colisão (impacto -> bola)
    const ndx = ball.x - impactX
    const ndy = ball.y - impactY
    const nLen = Math.hypot(ndx, ndy) || 1
    const nx = ndx / nLen
    const ny = ndy / nLen
    const contactX = impactX + nx * capRadiusUsed
    const contactY = impactY + ny * capRadiusUsed

    // Faísca de contato
    ctx.fillStyle = '#fef08a'
    ctx.beginPath()
    ctx.arc(contactX, contactY, 4.4, 0, Math.PI * 2)
    ctx.fill()

    // Seta prevista da direção inicial da bola
    const ballArrowLen = 78 + ratio * 115
    const bEndX = ball.x + nx * ballArrowLen
    const bEndY = ball.y + ny * ballArrowLen
    const ballLineColor = power === 'magnet' ? '#22d3ee' : '#fef08a'

    ctx.strokeStyle = hexToRgba(ballLineColor, 0.92)
    ctx.lineWidth = 3
    ctx.setLineDash([8, 6])
    ctx.lineDashOffset = -time * 62
    ctx.beginPath()
    ctx.moveTo(ball.x + nx * (ball.radius + 3), ball.y + ny * (ball.radius + 3))
    ctx.lineTo(bEndX, bEndY)
    ctx.stroke()
    ctx.setLineDash([])

    drawArrowHead(ctx, bEndX, bEndY, Math.atan2(ny, nx), 13, ballLineColor)

    // Curva magnética sutil até o gol rival se power === 'magnet'
    if (power === 'magnet') {
      const targetGoalX = ux >= 0 ? PITCH_W + 6 : -6
      const targetGoalY = PITCH_H * 0.5
      const ctrlX = bEndX + nx * 70
      const ctrlY = bEndY + ny * 45
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.62)'
      ctx.lineWidth = 2.2
      ctx.setLineDash([6, 7])
      ctx.lineDashOffset = -time * 68
      ctx.beginPath()
      ctx.moveTo(bEndX, bEndY)
      ctx.quadraticCurveTo(ctrlX, ctrlY, targetGoalX, targetGoalY)
      ctx.stroke()
      ctx.setLineDash([])
    }
  } else if (Number.isFinite(tWall)) {
    const wallX = cap.x + ux * tWall
    const wallY = cap.y + uy * tWall

    // Guia até a tabela
    ctx.strokeStyle = hexToRgba(gaugeColor, 0.9)
    ctx.lineWidth = 3.2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -time * 55
    ctx.beginPath()
    ctx.moveTo(startX, startY)
    ctx.lineTo(wallX, wallY)
    ctx.stroke()
    ctx.setLineDash([])

    // Ponto brilhante de tabela
    const sparkGrad = ctx.createRadialGradient(wallX, wallY, 1, wallX, wallY, 12)
    sparkGrad.addColorStop(0, '#ffffff')
    sparkGrad.addColorStop(0.45, hexToRgba(gaugeColor, 0.85))
    sparkGrad.addColorStop(1, hexToRgba(gaugeColor, 0))
    ctx.fillStyle = sparkGrad
    ctx.beginPath()
    ctx.arc(wallX, wallY, 12, 0, Math.PI * 2)
    ctx.fill()

    // Segmento refletido (tabela)
    const refLen = Math.max(72, Math.min(220, maxRay - tWall))
    const refUy = -uy
    const refEndX = wallX + ux * refLen
    const refEndY = wallY + refUy * refLen

    ctx.strokeStyle = hexToRgba(gaugeColor, 0.56)
    ctx.lineWidth = 2.4
    ctx.setLineDash([8, 8])
    ctx.lineDashOffset = -time * 52
    ctx.beginPath()
    ctx.moveTo(wallX, wallY)
    ctx.lineTo(refEndX, refEndY)
    ctx.stroke()
    ctx.setLineDash([])

    drawArrowHead(ctx, refEndX, refEndY, Math.atan2(refUy, ux), 11, hexToRgba(gaugeColor, 0.72))
  } else {
    const endX = cap.x + ux * maxRay
    const endY = cap.y + uy * maxRay

    ctx.strokeStyle = hexToRgba(gaugeColor, 0.9)
    ctx.lineWidth = 3.2
    ctx.setLineDash([10, 8])
    ctx.lineDashOffset = -time * 55
    ctx.beginPath()
    ctx.moveTo(startX, startY)
    ctx.lineTo(endX, endY)
    ctx.stroke()
    ctx.setLineDash([])

    drawArrowHead(ctx, endX, endY, aimAngle, 13.5, gaugeColor)
  }

  ctx.restore()

  // 5. Pequena etiqueta de força (%) junto ao puxador (somente jogador local)
  if (!isRemote) {
    const pct = Math.round(ratio * 100)
    ctx.save()
    const bx = handleX - ux * 22
    const by = handleY - uy * 22
    ctx.translate(bx, by)
    if (rotated) ctx.rotate(Math.PI * 0.5)

    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)'
    safeRoundRect(ctx, -20, -10.5, 40, 21, 10)
    ctx.fill()
    ctx.strokeStyle = hexToRgba(gaugeColor, 0.9)
    ctx.lineWidth = 1.4
    ctx.stroke()

    ctx.fillStyle = '#f8fafc'
    ctx.font = '800 11px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${pct}%`, 0, 0.5)
    ctx.restore()
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
// 4. Bola Olímpica com Trilha e Feixe Magnético
// ---------------------------------------------------------------------------

export function drawProTableBall(
  ctx: CanvasRenderingContext2D,
  opts: ButtonSoccerBallOptions
): void {
  const { ball, trail, activePower, magnetActive, magnetTargetX, time } = opts
  const speed = Math.hypot(ball.vx, ball.vy)

  ctx.save()

  // 1. Feixe magnético animado até o centro do gol rival
  if (magnetActive) {
    const targetY = PITCH_H * 0.5
    const dx = magnetTargetX - ball.x
    const dy = targetY - ball.y
    const midX = ball.x + dx * 0.45
    const midY = ball.y + dy * 0.45 + Math.sin(time * 10) * 26

    // Brilho largo do feixe
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)'
    ctx.lineWidth = 10
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(ball.x, ball.y)
    ctx.quadraticCurveTo(midX, midY, magnetTargetX, targetY)
    ctx.stroke()

    // Núcleo elétrico tracejado animado
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.92)'
    ctx.lineWidth = 2.6
    ctx.setLineDash([12, 10])
    ctx.lineDashOffset = -time * 110
    ctx.beginPath()
    ctx.moveTo(ball.x, ball.y)
    ctx.quadraticCurveTo(midX, midY, magnetTargetX, targetY)
    ctx.stroke()
    ctx.setLineDash([])

    // Anéis de energia viajando pelo feixe
    for (let i = 0; i < 3; i++) {
      const u = (time * 1.65 + i / 3) % 1
      const inv = 1 - u
      const rx = inv * inv * ball.x + 2 * inv * u * midX + u * u * magnetTargetX
      const ry = inv * inv * ball.y + 2 * inv * u * midY + u * u * targetY
      ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - Math.abs(u - 0.5) * 1.6) * 0.95})`
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.arc(rx, ry, 5 + u * 6, 0, Math.PI * 2)
      ctx.stroke()
    }
  }

  // 2. Trilha cônica de velocidade (estilizada por poder)
  if (trail.length > 1) {
    let outerColor = '#fde68a'
    let coreColor = '#ffffff'
    if (activePower === 'turbo') {
      outerColor = '#f97316'
      coreColor = '#fef08a'
    } else if (activePower === 'magnet') {
      outerColor = '#06b6d4'
      coreColor = '#ecfeff'
    } else if (activePower === 'freeze') {
      outerColor = '#38bdf8'
      coreColor = '#e0f2fe'
    }

    for (let i = 0; i < trail.length - 1; i++) {
      const p0 = trail[i]
      const p1 = trail[i + 1]
      const frac = (i + 1) / trail.length
      const alpha = frac * (activePower ? 0.58 : 0.34)
      ctx.lineCap = 'round'

      ctx.strokeStyle = hexToRgba(outerColor, alpha)
      ctx.lineWidth = Math.max(1.5, ball.radius * 1.72 * frac)
      ctx.beginPath()
      ctx.moveTo(p0.x, p0.y)
      ctx.lineTo(p1.x, p1.y)
      ctx.stroke()

      if (activePower === 'turbo' || activePower === 'magnet' || speed > 420) {
        ctx.strokeStyle = hexToRgba(coreColor, alpha * 0.9)
        ctx.lineWidth = Math.max(1, ball.radius * 0.72 * frac)
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
      }
    }
  }

  // 3. Sombra de contato da bola no gramado
  const lift = Math.min(5, speed / 340)
  const sGrad = ctx.createRadialGradient(
    ball.x + 2 + lift * 0.3,
    ball.y + 3.5 + lift * 0.5,
    ball.radius * 0.2,
    ball.x + 2 + lift * 0.3,
    ball.y + 3.5 + lift * 0.5,
    ball.radius * 1.24
  )
  sGrad.addColorStop(0, 'rgba(2, 6, 23, 0.56)')
  sGrad.addColorStop(0.7, 'rgba(2, 6, 23, 0.2)')
  sGrad.addColorStop(1, 'rgba(2, 6, 23, 0)')
  ctx.fillStyle = sGrad
  ctx.beginPath()
  ctx.arc(ball.x + 2 + lift * 0.3, ball.y + 3.5 + lift * 0.5, ball.radius * 1.24, 0, Math.PI * 2)
  ctx.fill()

  // 4. Bola Olímpica 3D compartilhada
  drawOlympicSoccerBall(ctx, ball.x, ball.y, ball.radius, ball.rot)

  // 5. Anel brilhante de velocidade supersônica
  if (speed > 520) {
    const sheenAlpha = Math.min(0.75, (speed - 520) / 520)
    const sheenColor = activePower ? getPowerMeta(activePower).color : '#fef08a'
    ctx.strokeStyle = hexToRgba(sheenColor, sheenAlpha)
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.arc(ball.x, ball.y, ball.radius + 4 + Math.sin(time * 24) * 1.5, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
// 5. Orbe de Poder Holográfico
// ---------------------------------------------------------------------------

export function drawProPowerOrb(
  ctx: CanvasRenderingContext2D,
  opts: ButtonSoccerOrbOptions
): void {
  const { orb, time, rotated } = opts
  const meta = getPowerMeta(orb.power)
  const bob = Math.sin(time * 4.2 + orb.x * 0.03) * 2.2
  const r = orb.radius
  const cx = orb.x
  const cy = orb.y + bob

  ctx.save()

  // 1. Halo radial pulsante no gramado
  const pulse = 1 + Math.sin(time * 5.1) * 0.14
  const groundGlow = ctx.createRadialGradient(orb.x, orb.y + 3, r * 0.2, orb.x, orb.y + 3, r * 2.05 * pulse)
  groundGlow.addColorStop(0, hexToRgba(meta.color, 0.44))
  groundGlow.addColorStop(0.55, hexToRgba(meta.color, 0.16))
  groundGlow.addColorStop(1, hexToRgba(meta.color, 0))
  ctx.fillStyle = groundGlow
  ctx.beginPath()
  ctx.arc(orb.x, orb.y + 3, r * 2.05 * pulse, 0, Math.PI * 2)
  ctx.fill()

  // 2. Anel holográfico giratório com 4 faíscas diamante
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(time * 1.9)

  ctx.strokeStyle = hexToRgba(meta.color, 0.72)
  ctx.lineWidth = 1.8
  ctx.setLineDash([7, 7])
  ctx.beginPath()
  ctx.arc(0, 0, r + 8, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    const sx = Math.cos(a) * (r + 8)
    const sy = Math.sin(a) * (r + 8)
    ctx.save()
    ctx.translate(sx, sy)
    ctx.rotate(a + Math.PI * 0.25)
    ctx.fillStyle = '#f8fafc'
    ctx.beginPath()
    ctx.rect(-2.2, -2.2, 4.4, 4.4)
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()

  // 3. Esfera de vidro escuro brilhante com aro luminoso
  ctx.save()
  ctx.translate(cx, cy)

  const sphereGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.34, r * 0.08, 0, 0, r)
  sphereGrad.addColorStop(0, mixHex(meta.color, [255, 255, 255], 0.32))
  sphereGrad.addColorStop(0.28, hexToRgba(meta.color, 0.42))
  sphereGrad.addColorStop(0.75, 'rgba(15, 23, 42, 0.9)')
  sphereGrad.addColorStop(1, 'rgba(2, 6, 23, 0.96)')
  ctx.fillStyle = sphereGrad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = meta.color
  ctx.lineWidth = 2.6
  ctx.stroke()

  // Reflexo especular curvo de vidro
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)'
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.72, Math.PI * 1.12, Math.PI * 1.62)
  ctx.stroke()

  // 4. Ícone central sempre em pé
  ctx.save()
  if (rotated) ctx.rotate(Math.PI * 0.5)
  ctx.font = `${Math.round(r * 0.95)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(meta.icon, 0, 1)
  ctx.restore()

  ctx.restore()
  ctx.restore()
}
