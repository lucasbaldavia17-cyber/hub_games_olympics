/**
 * Renderizador 2.5D sports-arcade para Cabeçudinhos 2D (Head Ball).
 * Fornece arena com gramado em perspectiva, painel LED, traves 2.5D com rede animada,
 * jogadores cabeçudos expressivos com olhos rastreando a bola e bola olímpica com rastro.
 */

import { drawOlympicSoccerBall } from './ballRenderer'
import {
  HB_BALL_R,
  HB_GOAL_H,
  HB_GOAL_W,
  HB_GROUND_Y,
  HB_H,
  HB_HEAD_R,
  HB_W,
} from './headBallPhysics'
import { getJerseyTextColor } from './playerRenderer'

export interface HeadBallArenaOptions {
  leftCode: string
  rightCode: string
  goalHeightA: number
  goalHeightB: number
  bigGoalTeam: 'A' | 'B' | null
  netShakeA: number
  netShakeB: number
  goalFlash: number
  time: number
  bannerText?: string
}

export interface HeadBallCharacterRenderOptions {
  x: number
  y: number
  vx: number
  vy: number
  facing: -1 | 1
  primary: string
  secondary: string
  kickTimer: number
  frozen: boolean
  fireReady: boolean
  celebrating?: boolean
  ballX: number
  ballY: number
  time: number
  slot?: number
  label?: string
  squashX?: number
  squashY?: number
}

export interface HeadBallBallRenderOptions {
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  isFire: boolean
  time: number
  trail: Array<{ x: number; y: number }>
}

const HEAD_SKIN_TONES = [
  { base: '#f0c39d', light: '#fde2c8', shadow: '#c5885c', cheek: 'rgba(244, 114, 114, 0.28)' },
  { base: '#d9a478', light: '#f0c69e', shadow: '#9f693e', cheek: 'rgba(239, 98, 98, 0.24)' },
  { base: '#b97e53', light: '#d69d72', shadow: '#7b4d2b', cheek: 'rgba(220, 88, 88, 0.2)' },
  { base: '#f5d2b5', light: '#fff0e2', shadow: '#cc976f', cheek: 'rgba(248, 113, 113, 0.3)' },
  { base: '#9e6742', light: '#c08760', shadow: '#663c20', cheek: 'rgba(210, 80, 75, 0.18)' },
] as const

const HAIR_COLORS = ['#1e1b18', '#3f2314', '#0f172a', '#6b3a1e', '#2c1e16'] as const

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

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
  return [51, 65, 85]
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r * factor)}, ${clampByte(g * factor)}, ${clampByte(b * factor)})`
}

function mixHex(hex: string, target: [number, number, number], amount: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r + (target[0] - r) * amount)}, ${clampByte(g + (target[1] - g) * amount)}, ${clampByte(b + (target[2] - b) * amount)})`
}

function drawSafeRoundRect(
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

function drawLedPerimeterBoard(
  ctx: CanvasRenderingContext2D,
  opts: HeadBallArenaOptions
): void {
  const boardH = 38
  const boardY = HB_GROUND_Y - boardH
  const flash = clamp(opts.goalFlash, 0, 1)
  const leftText = (opts.leftCode || 'AAA').toUpperCase().slice(0, 5)
  const rightText = (opts.rightCode || 'BBB').toUpperCase().slice(0, 5)
  const centerLabel = (opts.bannerText || 'OLYMPIC HEAD BALL').toUpperCase().slice(0, 26)

  ctx.save()

  // Suporte metálico atrás do painel LED (estendido para telas ultrawide)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(-360, boardY - 5, HB_W + 720, boardH + 8)

  // Fundo digital do LED
  const bgGrad = ctx.createLinearGradient(0, boardY, 0, HB_GROUND_Y)
  if (flash > 0.01) {
    bgGrad.addColorStop(0, mixHex('#0c1f3d', [250, 204, 21], flash * 0.78))
    bgGrad.addColorStop(0.5, mixHex('#071327', [234, 179, 8], flash * 0.55))
    bgGrad.addColorStop(1, '#0b1930')
  } else {
    bgGrad.addColorStop(0, '#0d2240')
    bgGrad.addColorStop(0.55, '#071426')
    bgGrad.addColorStop(1, '#040b16')
  }
  ctx.fillStyle = bgGrad
  ctx.fillRect(-360, boardY, HB_W + 720, boardH)

  // Recorte para o brilho rolante e micro-grade LED
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, boardY, HB_W, boardH)
  ctx.clip()

  // Onda diagonal suave de luz percorrendo o painel
  const sweepSpan = HB_W + 360
  const sweepX = ((opts.time * 155) % sweepSpan) - 180
  const sweepGrad = ctx.createLinearGradient(sweepX - 110, 0, sweepX + 110, 0)
  sweepGrad.addColorStop(0, 'rgba(56, 189, 248, 0)')
  sweepGrad.addColorStop(0.5, flash > 0.05 ? 'rgba(254, 240, 138, 0.42)' : 'rgba(56, 189, 248, 0.2)')
  sweepGrad.addColorStop(1, 'rgba(56, 189, 248, 0)')
  ctx.fillStyle = sweepGrad
  ctx.fillRect(sweepX - 110, boardY, 220, boardH)

  // Listras olímpicas esportivas nos cantos
  ctx.fillStyle = flash > 0.1 ? 'rgba(250, 204, 21, 0.45)' : 'rgba(56, 189, 248, 0.34)'
  for (let i = 0; i < 3; i++) {
    const ox = 154 + i * 16
    ctx.beginPath()
    ctx.moveTo(ox, boardY + boardH)
    ctx.lineTo(ox + 8, boardY + boardH)
    ctx.lineTo(ox + 22, boardY)
    ctx.lineTo(ox + 14, boardY)
    ctx.closePath()
    ctx.fill()

    const rx = HB_W - ox
    ctx.beginPath()
    ctx.moveTo(rx, boardY + boardH)
    ctx.lineTo(rx - 8, boardY + boardH)
    ctx.lineTo(rx - 22, boardY)
    ctx.lineTo(rx - 14, boardY)
    ctx.closePath()
    ctx.fill()
  }

  // Micro-varredura horizontal de painel LED
  ctx.fillStyle = 'rgba(2, 6, 23, 0.28)'
  for (let y = boardY + 3; y < HB_GROUND_Y; y += 5) {
    ctx.fillRect(0, y, HB_W, 1)
  }

  // Textos principais do placar de publicidade
  ctx.textBaseline = 'middle'
  const textY = boardY + boardH * 0.53

  ctx.textAlign = 'left'
  ctx.font = '800 18px "Chakra Petch", system-ui, sans-serif'
  ctx.fillStyle = flash > 0.15 ? '#fef9c3' : '#38bdf8'
  ctx.fillText(leftText, 92, textY)

  ctx.textAlign = 'right'
  ctx.fillStyle = flash > 0.15 ? '#fef9c3' : '#facc15'
  ctx.fillText(rightText, HB_W - 92, textY)

  ctx.textAlign = 'center'
  ctx.font = '800 15px "Chakra Petch", system-ui, sans-serif'
  ctx.fillStyle = flash > 0.1 ? '#ffffff' : 'rgba(248, 250, 252, 0.92)'
  if (flash > 0.05) {
    ctx.shadowColor = 'rgba(250, 204, 21, 0.9)'
    ctx.shadowBlur = 12 * flash
  }
  ctx.fillText(centerLabel, HB_W * 0.5, textY)
  ctx.shadowBlur = 0

  // Separadores verticais luminosos
  ctx.fillStyle = flash > 0.1 ? '#facc15' : 'rgba(148, 163, 184, 0.35)'
  ctx.fillRect(238, boardY + 8, 2, boardH - 16)
  ctx.fillRect(HB_W - 240, boardY + 8, 2, boardH - 16)

  ctx.restore()

  // Friso superior metálico com brilho dos refletores
  const railGrad = ctx.createLinearGradient(0, boardY - 4, 0, boardY + 2)
  railGrad.addColorStop(0, '#64748b')
  railGrad.addColorStop(0.5, '#cbd5e1')
  railGrad.addColorStop(1, '#1e293b')
  ctx.fillStyle = railGrad
  ctx.fillRect(-360, boardY - 4, HB_W + 720, 5)

  // Filete LED inferior brilhante junto ao gramado
  ctx.fillStyle = flash > 0.05 ? `rgba(250, 204, 21, ${0.55 + flash * 0.45})` : 'rgba(56, 189, 248, 0.5)'
  ctx.fillRect(-360, HB_GROUND_Y - 2, HB_W + 720, 2)

  // Reflexo quente do flash de gol
  if (flash > 0.02) {
    ctx.fillStyle = `rgba(254, 240, 138, ${flash * 0.36})`
    ctx.fillRect(-360, boardY - 4, HB_W + 720, boardH + 4)
  }

  ctx.restore()
}

function draw25DPitchTurf(
  ctx: CanvasRenderingContext2D,
  goalFlash: number,
  time: number
): void {
  const turfTop = HB_GROUND_Y
  const turfBottom = HB_H + 56
  const turfH = turfBottom - turfTop
  const flash = clamp(goalFlash, 0, 1)
  const stripes = 10
  const stripeW = HB_W / stripes

  ctx.save()

  // Base esmeralda profunda com gradiente de iluminação de estádio (estendida para telas ultrawide)
  const baseGrad = ctx.createLinearGradient(0, turfTop, 0, turfBottom)
  baseGrad.addColorStop(0, '#16a34a')
  baseGrad.addColorStop(0.28, '#15803d')
  baseGrad.addColorStop(0.76, '#14532d')
  baseGrad.addColorStop(1, '#0b321d')
  ctx.fillStyle = baseGrad
  ctx.fillRect(-360, turfTop, HB_W + 720, turfH + 140)

  // Faixas alternadas de corte do gramado (ligeira perspectiva 2.5D)
  for (let i = 0; i < stripes; i++) {
    const topX0 = i * stripeW
    const topX1 = topX0 + stripeW
    const spread = 1.07
    const botX0 = HB_W * 0.5 + (topX0 - HB_W * 0.5) * spread
    const botX1 = HB_W * 0.5 + (topX1 - HB_W * 0.5) * spread

    ctx.beginPath()
    ctx.moveTo(topX0, turfTop)
    ctx.lineTo(topX1, turfTop)
    ctx.lineTo(botX1, turfBottom)
    ctx.lineTo(botX0, turfBottom)
    ctx.closePath()
    ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 239, 172, 0.12)' : 'rgba(5, 46, 22, 0.16)'
    ctx.fill()
  }

  // Halo central suave dos refletores no gramado
  const floodGlow = ctx.createRadialGradient(
    HB_W * 0.5,
    turfTop + 26,
    40,
    HB_W * 0.5,
    turfTop + 44,
    HB_W * 0.52
  )
  floodGlow.addColorStop(0, 'rgba(187, 247, 208, 0.18)')
  floodGlow.addColorStop(0.55, 'rgba(74, 222, 128, 0.05)')
  floodGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = floodGlow
  ctx.fillRect(-40, turfTop, HB_W + 80, turfH)

  // Textura sutil de folhas na borda superior da grama
  ctx.strokeStyle = 'rgba(134, 239, 172, 0.34)'
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  for (let gx = 4; gx < HB_W; gx += 12) {
    const sway = Math.sin(time * 2.2 + gx * 0.09) * 1.1
    const h = 4 + ((gx * 7) % 5)
    ctx.beginPath()
    ctx.moveTo(gx, turfTop + 2)
    ctx.lineTo(gx + sway, turfTop - h * 0.72)
    ctx.stroke()
  }

  // Bordas brancas da linha de fundo / lateral superior
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)'
  ctx.fillRect(-360, turfTop + 3, HB_W + 720, 5)

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(-16, turfTop)
  ctx.lineTo(HB_W + 16, turfTop)
  ctx.stroke()

  // Linha do meio-campo em perspectiva
  const midX = HB_W * 0.5
  const midLineGrad = ctx.createLinearGradient(0, turfTop, 0, turfBottom)
  midLineGrad.addColorStop(0, 'rgba(248, 250, 252, 0.88)')
  midLineGrad.addColorStop(0.65, 'rgba(226, 232, 240, 0.56)')
  midLineGrad.addColorStop(1, 'rgba(226, 232, 240, 0.14)')
  ctx.strokeStyle = midLineGrad
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(midX, turfTop)
  ctx.lineTo(midX, turfBottom)
  ctx.stroke()

  // Círculo central 2.5D (elipse achatada na perspectiva do gramado)
  const centerY = turfTop + (HB_H - turfTop) * 0.48
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.62)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.ellipse(midX, centerY, 76, 21, 0, 0, Math.PI * 2)
  ctx.stroke()

  // Ponto central
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.ellipse(midX, centerY, 6, 2.8, 0, 0, Math.PI * 2)
  ctx.fill()

  // Marcações sutis das áreas de gol (esquerda e direita) em perspectiva
  const areaDepthY = turfTop + (HB_H - turfTop) * 0.8
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)'
  ctx.lineWidth = 2.6
  for (const side of [-1, 1] as const) {
    const lineStart = side === -1 ? HB_GOAL_W : HB_W - HB_GOAL_W
    const innerTop = side === -1 ? HB_GOAL_W + 132 : HB_W - HB_GOAL_W - 132
    const innerBot = side === -1 ? HB_GOAL_W + 168 : HB_W - HB_GOAL_W - 168
    const goalBot = side === -1 ? HB_GOAL_W - 12 : HB_W - HB_GOAL_W + 12

    ctx.beginPath()
    ctx.moveTo(lineStart, turfTop + 1)
    ctx.lineTo(innerTop, turfTop + 1)
    ctx.lineTo(innerBot, areaDepthY)
    ctx.lineTo(goalBot, areaDepthY)
    ctx.stroke()

    // Pequena linha da boca do gol no chão
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(lineStart, turfTop)
    ctx.lineTo(lineStart - side * 10, areaDepthY * 0.45 + turfTop * 0.55)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)'
    ctx.lineWidth = 2.6
  }

  // Lavagem dourada no gramado durante comemoração de gol
  if (flash > 0.02) {
    const flashGrad = ctx.createRadialGradient(
      midX,
      turfTop + 20,
      20,
      midX,
      turfTop + 20,
      HB_W * 0.55
    )
    flashGrad.addColorStop(0, `rgba(254, 240, 138, ${flash * 0.34})`)
    flashGrad.addColorStop(1, 'rgba(250, 204, 21, 0)')
    ctx.fillStyle = flashGrad
    ctx.fillRect(-40, turfTop, HB_W + 80, turfH)
  }

  // Vinheta suave de profundidade no rodapé da tela
  const botShade = ctx.createLinearGradient(0, HB_H - 12, 0, turfBottom)
  botShade.addColorStop(0, 'rgba(2, 6, 23, 0)')
  botShade.addColorStop(1, 'rgba(2, 6, 23, 0.46)')
  ctx.fillStyle = botShade
  ctx.fillRect(-40, HB_H - 12, HB_W + 80, turfBottom - (HB_H - 12))

  ctx.restore()
}

function draw25DGoal(
  ctx: CanvasRenderingContext2D,
  side: 'A' | 'B',
  goalHeight: number,
  isBigGoal: boolean,
  netShake: number,
  time: number
): void {
  const dir = side === 'A' ? 1 : -1 // aponta da parede para dentro do campo
  const frontX = side === 'A' ? HB_GOAL_W : HB_W - HB_GOAL_W
  const backOuterX = side === 'A' ? 4 : HB_W - 4
  const depthSkewX = dir * 18
  const backInnerX = backOuterX + depthSkewX
  const crossbarY = HB_GROUND_Y - goalHeight
  const backTopY = crossbarY + 13
  const backBotY = HB_GROUND_Y - 6
  const shake = clamp(netShake, 0, 1)
  const postRadius = 6.5

  ctx.save()

  // Sombra de contato da trave e rede no gramado
  const shadowGrad = ctx.createLinearGradient(backOuterX, HB_GROUND_Y, frontX + dir * 14, HB_GROUND_Y)
  shadowGrad.addColorStop(0, 'rgba(2, 6, 23, 0.46)')
  shadowGrad.addColorStop(1, 'rgba(2, 6, 23, 0.08)')
  ctx.fillStyle = shadowGrad
  ctx.beginPath()
  ctx.ellipse((backOuterX + frontX) * 0.5, HB_GROUND_Y + 3, HB_GOAL_W * 0.62, 6.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Fundo sombreado interno para dar profundidade real ao gol
  const innerShade = ctx.createLinearGradient(backOuterX, crossbarY, frontX, crossbarY)
  if (side === 'A') {
    innerShade.addColorStop(0, 'rgba(2, 6, 23, 0.52)')
    innerShade.addColorStop(1, 'rgba(2, 6, 23, 0.1)')
  } else {
    innerShade.addColorStop(0, 'rgba(2, 6, 23, 0.1)')
    innerShade.addColorStop(1, 'rgba(2, 6, 23, 0.52)')
  }
  ctx.fillStyle = innerShade
  ctx.beginPath()
  ctx.moveTo(backOuterX, crossbarY)
  ctx.lineTo(frontX, crossbarY)
  ctx.lineTo(frontX, HB_GROUND_Y)
  ctx.lineTo(backOuterX, HB_GROUND_Y)
  ctx.closePath()
  ctx.fill()

  // Brilho dourado suave vertical quando Gol Gigante estiver ativo
  const heightRatio = goalHeight / HB_GOAL_H
  if (isBigGoal || heightRatio > 1.04) {
    const auraAlpha = isBigGoal ? 0.24 + Math.sin(time * 7) * 0.08 : clamp((heightRatio - 1) * 0.45, 0, 0.2)
    const energyGrad = ctx.createLinearGradient(frontX - dir * 32, 0, frontX + dir * 24, 0)
    energyGrad.addColorStop(0, 'rgba(250, 204, 21, 0)')
    energyGrad.addColorStop(0.6, `rgba(250, 204, 21, ${auraAlpha})`)
    energyGrad.addColorStop(1, 'rgba(250, 204, 21, 0)')
    ctx.fillStyle = energyGrad
    ctx.fillRect(
      Math.min(frontX - dir * 32, frontX + dir * 24),
      crossbarY - 6,
      56,
      goalHeight + 8
    )
  }

  // Estrutura traseira escura da rede (dá perspectiva 2.5D)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.58)'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(frontX, crossbarY)
  ctx.lineTo(backInnerX, backTopY)
  ctx.lineTo(backInnerX, backBotY)
  ctx.lineTo(frontX, HB_GROUND_Y)
  ctx.stroke()

  // Malha da rede animada (ondula com netShake e time!)
  const waveAmp = 2 + shake * 12
  const netCols = 6
  const netRows = Math.max(8, Math.round(goalHeight / 17))
  ctx.strokeStyle = isBigGoal
    ? `rgba(254, 240, 138, ${0.42 + shake * 0.35})`
    : `rgba(241, 245, 249, ${0.38 + shake * 0.38})`
  ctx.lineWidth = 1.25

  // Linhas verticais da rede traseira
  for (let c = 0; c <= netCols; c++) {
    const t = c / netCols
    const topX = backOuterX + (frontX - backOuterX) * t
    const botX = backOuterX + (frontX - backOuterX) * t
    const topY = crossbarY + (backTopY - crossbarY) * (1 - t) * 0.35
    const midBend =
      Math.sin(time * 28 + t * 5.2) * waveAmp * (1 - t * 0.55) * (shake > 0.01 ? 1 : 0.08)
    const dirPush = -dir * shake * 9 * (1 - t * 0.6)

    ctx.beginPath()
    ctx.moveTo(topX, topY)
    ctx.quadraticCurveTo(
      (topX + botX) * 0.5 + midBend + dirPush,
      (topY + HB_GROUND_Y) * 0.5,
      botX,
      HB_GROUND_Y
    )
    ctx.stroke()
  }

  // Linhas horizontais da rede com ondulação
  for (let r = 1; r < netRows; r++) {
    const v = r / netRows
    const yLeft = crossbarY + (HB_GROUND_Y - crossbarY) * v
    const yWave = Math.sin(time * 24 + v * 7.5) * waveAmp * 0.55 * (shake > 0.01 ? 1 : 0.06)
    ctx.beginPath()
    ctx.moveTo(backOuterX, yLeft + yWave)
    ctx.quadraticCurveTo(
      (backOuterX + frontX) * 0.5 - dir * shake * 6,
      yLeft + (1 - v) * 5 - yWave * 0.7,
      frontX,
      yLeft
    )
    ctx.stroke()
  }

  // Malha do teto do gol (conecta travessão frontal à parede traseira)
  ctx.strokeStyle = isBigGoal ? 'rgba(254, 240, 138, 0.55)' : 'rgba(241, 245, 249, 0.45)'
  ctx.lineWidth = 1.15
  for (let c = 1; c < 5; c++) {
    const t = c / 5
    const rx = backOuterX + (frontX - backOuterX) * t
    ctx.beginPath()
    ctx.moveTo(rx, crossbarY)
    ctx.lineTo(rx + depthSkewX * 0.45, backTopY)
    ctx.stroke()
  }

  // Poste metálico frontal (cilíndrico com reflexo especular)
  const postX0 = frontX - postRadius
  const postGrad = ctx.createLinearGradient(postX0, 0, frontX + postRadius, 0)
  if (isBigGoal) {
    postGrad.addColorStop(0, '#92400e')
    postGrad.addColorStop(0.28, '#fef08a')
    postGrad.addColorStop(0.55, '#facc15')
    postGrad.addColorStop(1, '#78350f')
  } else {
    postGrad.addColorStop(0, '#64748b')
    postGrad.addColorStop(0.32, '#ffffff')
    postGrad.addColorStop(0.62, '#cbd5e1')
    postGrad.addColorStop(1, '#334155')
  }

  // Contorno externo sutil do poste frontal
  ctx.fillStyle = '#0f172a'
  drawSafeRoundRect(ctx, postX0 - 1.5, crossbarY, postRadius * 2 + 3, goalHeight + 2, 4)
  ctx.fill()

  ctx.fillStyle = postGrad
  drawSafeRoundRect(ctx, postX0, crossbarY, postRadius * 2, goalHeight + 1, 3)
  ctx.fill()

  // Travessão superior metálico horizontal
  const barMinX = Math.min(backOuterX, frontX)
  const barW = Math.abs(frontX - backOuterX) + postRadius
  const barH = 11.5
  const barGrad = ctx.createLinearGradient(0, crossbarY - barH * 0.5, 0, crossbarY + barH * 0.5)
  if (isBigGoal) {
    barGrad.addColorStop(0, '#fef9c3')
    barGrad.addColorStop(0.35, '#facc15')
    barGrad.addColorStop(0.75, '#d97706')
    barGrad.addColorStop(1, '#78350f')
  } else {
    barGrad.addColorStop(0, '#ffffff')
    barGrad.addColorStop(0.32, '#f1f5f9')
    barGrad.addColorStop(0.72, '#94a3b8')
    barGrad.addColorStop(1, '#334155')
  }

  if (isBigGoal) {
    ctx.save()
    ctx.shadowColor = 'rgba(250, 204, 21, 0.92)'
    ctx.shadowBlur = 18 + Math.sin(time * 9) * 6
    ctx.fillStyle = 'rgba(250, 204, 21, 0.85)'
    drawSafeRoundRect(ctx, barMinX - 2, crossbarY - barH * 0.5, barW + 4, barH, 5)
    ctx.fill()
    ctx.restore()
  }

  ctx.fillStyle = '#0f172a'
  drawSafeRoundRect(
    ctx,
    (side === 'A' ? backOuterX - 2 : frontX - postRadius - 1.5),
    crossbarY - barH * 0.5 - 1.5,
    barW + 3,
    barH + 3,
    6
  )
  ctx.fill()

  ctx.fillStyle = barGrad
  drawSafeRoundRect(
    ctx,
    side === 'A' ? backOuterX - 1 : frontX - postRadius,
    crossbarY - barH * 0.5,
    barW,
    barH,
    5
  )
  ctx.fill()

  // Brilho especular contínuo no travessão
  ctx.fillStyle = isBigGoal ? 'rgba(255, 255, 255, 0.72)' : 'rgba(255, 255, 255, 0.82)'
  drawSafeRoundRect(
    ctx,
    side === 'A' ? backOuterX + 4 : frontX - postRadius + 4,
    crossbarY - barH * 0.34,
    Math.max(8, barW - 10),
    2.6,
    1.3
  )
  ctx.fill()

  // Junta / cotovelo metálico do ângulo (hitbox visual exata do travessão!)
  const cornerGrad = ctx.createRadialGradient(
    frontX - 2,
    crossbarY - 2,
    1.5,
    frontX,
    crossbarY,
    8.5
  )
  if (isBigGoal) {
    cornerGrad.addColorStop(0, '#ffffff')
    cornerGrad.addColorStop(0.45, '#fde047')
    cornerGrad.addColorStop(1, '#b45309')
  } else {
    cornerGrad.addColorStop(0, '#ffffff')
    cornerGrad.addColorStop(0.55, '#cbd5e1')
    cornerGrad.addColorStop(1, '#475569')
  }
  ctx.fillStyle = cornerGrad
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(frontX, crossbarY, 8.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Indicador vertical energético sutil na boca do Gol Gigante
  if (isBigGoal) {
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.55 + Math.sin(time * 10) * 0.3})`
    ctx.lineWidth = 2.5
    ctx.setLineDash([8, 6])
    ctx.lineDashOffset = -time * 42
    ctx.beginPath()
    ctx.moveTo(frontX + dir * 9, crossbarY + 12)
    ctx.lineTo(frontX + dir * 9, HB_GROUND_Y - 4)
    ctx.stroke()
    ctx.setLineDash([])
  }

  ctx.restore()
}

/**
 * Renderiza a arena 2.5D de Cabeçudinhos 2D (painel LED, gramado com listras esmeralda,
 * linhas em perspectiva e as duas traves 2.5D com rede animada).
 * Não sobrescreve o céu/arquibancada acima do painel LED para compor sobre o fundo olímpico.
 */
export function drawHeadBallArena(
  ctx: CanvasRenderingContext2D,
  opts: HeadBallArenaOptions
): void {
  const goalFlash = clamp(opts.goalFlash, 0, 1)

  drawLedPerimeterBoard(ctx, opts)
  draw25DPitchTurf(ctx, goalFlash, opts.time)
  draw25DGoal(ctx, 'A', opts.goalHeightA, opts.bigGoalTeam === 'A', opts.netShakeA, opts.time)
  draw25DGoal(ctx, 'B', opts.goalHeightB, opts.bigGoalTeam === 'B', opts.netShakeB, opts.time)
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  heightAboveGround: number,
  baseRadiusX: number,
  baseRadiusY: number,
  baseAlpha: number
): void {
  const hNorm = clamp(heightAboveGround / 240, 0, 1)
  const rx = baseRadiusX * (1 - hNorm * 0.48)
  const ry = baseRadiusY * (1 - hNorm * 0.44)
  const alpha = baseAlpha * (1 - hNorm * 0.65)
  if (alpha <= 0.01) return

  const grad = ctx.createRadialGradient(x, HB_GROUND_Y + 1, rx * 0.12, x, HB_GROUND_Y + 1, rx)
  grad.addColorStop(0, `rgba(2, 6, 23, ${alpha})`)
  grad.addColorStop(0.62, `rgba(2, 6, 23, ${alpha * 0.55})`)
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)')

  ctx.save()
  ctx.translate(x, HB_GROUND_Y + 1)
  ctx.scale(1, ry / Math.max(1, rx))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, rx, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawCleat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  facing: -1 | 1,
  primary: string,
  secondary: string,
  isKicking: boolean
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(facing, 1)

  // Meião curto
  ctx.fillStyle = shadeHex(primary, 0.9)
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.6
  drawSafeRoundRect(ctx, -5.5, -13, 11, 10, 3)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = secondary
  ctx.fillRect(-4.5, -10.5, 9, 2.5)

  // Travas da chuteira
  ctx.fillStyle = '#020617'
  for (const sx of [-5, 1, 7, 13]) {
    ctx.beginPath()
    ctx.moveTo(sx, 3.5)
    ctx.lineTo(sx + 2.5, 3.5)
    ctx.lineTo(sx + 1.8, 7.2)
    ctx.lineTo(sx + 0.5, 7.2)
    ctx.closePath()
    ctx.fill()
  }

  // Cabedal da chuteira
  const bootGrad = ctx.createLinearGradient(-8, -6, 16, 4)
  bootGrad.addColorStop(0, isKicking ? '#1e293b' : '#0f172a')
  bootGrad.addColorStop(0.55, '#1e293b')
  bootGrad.addColorStop(1, '#334155')
  ctx.fillStyle = bootGrad
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.9
  ctx.beginPath()
  ctx.moveTo(-7.5, -5)
  ctx.quadraticCurveTo(4, -7.5, 14.5, -2.5)
  ctx.quadraticCurveTo(18.5, -0.5, 16.5, 4)
  ctx.lineTo(-7.5, 4)
  ctx.quadraticCurveTo(-9.5, 0.5, -7.5, -5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Listras de velocidade na chuteira
  ctx.strokeStyle = isKicking ? '#fde047' : secondary
  ctx.lineWidth = 2.1
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-2, 1.5)
  ctx.quadraticCurveTo(4, -2.5, 11.5, -0.5)
  ctx.stroke()

  // Pequeno brilho no bico
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
  ctx.beginPath()
  ctx.ellipse(9.5, -2.2, 3.5, 1.2, 0.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function drawKickSwoosh(
  ctx: CanvasRenderingContext2D,
  facing: -1 | 1,
  kickProgress: number,
  fireReady: boolean
): void {
  const alpha = Math.sin(clamp(kickProgress, 0, 1) * Math.PI)
  if (alpha <= 0.05) return

  ctx.save()
  ctx.scale(facing, 1)
  ctx.translate(10, 10)
  ctx.globalAlpha = alpha

  const startA = -0.35 - (1 - kickProgress) * 0.45
  const endA = 1.05

  // Camada externa brilhante
  ctx.strokeStyle = fireReady ? '#f97316' : '#38bdf8'
  ctx.lineWidth = fireReady ? 12 : 9
  ctx.lineCap = 'round'
  ctx.shadowColor = fireReady ? '#fb923c' : '#38bdf8'
  ctx.shadowBlur = fireReady ? 18 : 11
  ctx.beginPath()
  ctx.arc(0, 0, 34, startA, endA)
  ctx.stroke()

  // Camada intermediária quente/brilhante
  ctx.strokeStyle = fireReady ? '#fde047' : '#bae6fd'
  ctx.lineWidth = fireReady ? 6 : 4.5
  ctx.beginPath()
  ctx.arc(0, 0, 34, startA + 0.14, endA - 0.04)
  ctx.stroke()

  // Núcleo branco afiado
  ctx.shadowBlur = 0
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.4
  ctx.beginPath()
  ctx.arc(0, 0, 35, startA + 0.25, endA - 0.1)
  ctx.stroke()

  ctx.restore()
}

/**
 * Renderiza um jogador cabeçudo 2.5D expressivo com sombra dinâmica, squash-and-stretch,
 * camisa/chuteiras animadas, olhos rastreando a bola, efeito de fogo e bloco de gelo.
 */
export function drawProHeadBallPlayer(
  ctx: CanvasRenderingContext2D,
  opts: HeadBallCharacterRenderOptions
): void {
  const {
    x,
    y,
    vx,
    vy,
    facing,
    primary,
    secondary,
    kickTimer,
    frozen,
    fireReady,
    celebrating = false,
    ballX,
    ballY,
    time,
    slot = 0,
    label,
    squashX = 1,
    squashY = 1,
  } = opts

  const heightAboveGround = Math.max(0, HB_GROUND_Y - (y + HB_HEAD_R))
  const isAirborne = heightAboveGround > 5
  const speedRatio = clamp(Math.abs(vx) / 365, 0, 1)
  const runCycle = time * 14.5 + slot * 1.4
  const runSwing = isAirborne ? clamp(vy * -0.0008, -0.35, 0.35) : Math.sin(runCycle) * speedRatio * 0.55
  const isKicking = kickTimer > 0
  const kickProgress = clamp(kickTimer / 0.24, 0, 1)

  const skin = HEAD_SKIN_TONES[Math.abs(Math.round(slot)) % HEAD_SKIN_TONES.length]
  const hairColor = HAIR_COLORS[Math.abs(Math.round(slot)) % HAIR_COLORS.length]

  const shiverX = frozen ? Math.sin(time * 58 + slot * 3) * 1.8 : 0
  const celebBounce = celebrating ? -Math.abs(Math.sin(time * 11 + slot)) * 8 : 0

  // 1. Sombra dinâmica no chão
  drawGroundShadow(ctx, x, heightAboveGround - celebBounce, 27 * squashX, 7.2, 0.42)

  ctx.save()
  ctx.translate(x + shiverX, y + celebBounce)

  // Inclinação dinâmica proporcional à velocidade + recuo de chute
  const leanAngle =
    clamp(vx * 0.00038, -0.14, 0.14) +
    (isKicking ? -facing * Math.sin(kickProgress * Math.PI) * 0.14 : 0)

  // Aura ardente atrás do jogador quando Super Chute está pronto
  if (fireReady && !frozen) {
    ctx.save()
    const pulse = 1 + Math.sin(time * 12) * 0.08
    const fireGlow = ctx.createRadialGradient(0, -4, HB_HEAD_R * 0.45, 0, -4, (HB_HEAD_R + 22) * pulse)
    fireGlow.addColorStop(0, 'rgba(253, 224, 71, 0.42)')
    fireGlow.addColorStop(0.5, 'rgba(249, 115, 22, 0.28)')
    fireGlow.addColorStop(1, 'rgba(249, 115, 22, 0)')
    ctx.fillStyle = fireGlow
    ctx.beginPath()
    ctx.arc(0, -4, (HB_HEAD_R + 22) * pulse, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Ancora squash-and-stretch na base dos pés (y = +HB_HEAD_R)
  ctx.translate(0, HB_HEAD_R)
  ctx.scale(squashX, squashY)
  ctx.rotate(leanAngle)
  ctx.translate(0, -HB_HEAD_R)

  // 2. Perna traseira (passada de corrida)
  const backHipX = -facing * 7
  const backFootX = backHipX - facing * runSwing * 14
  const backFootY = 27 - Math.abs(runSwing) * 4.5
  drawCleat(
    ctx,
    backFootX,
    backFootY,
    -facing * runSwing * 0.7,
    facing,
    shadeHex(primary, 0.78),
    shadeHex(secondary, 0.8),
    false
  )

  // 3. Swoosh do chute (atrás/em volta da perna frontal)
  if (isKicking) {
    drawKickSwoosh(ctx, facing, kickProgress, fireReady)
  }

  // 4. Short esportivo compacto
  ctx.fillStyle = shadeHex(secondary, 0.88)
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2
  drawSafeRoundRect(ctx, -13, 18, 26, 9, 3.5)
  ctx.fill()
  ctx.stroke()

  // 5. Perna frontal / chuteira principal animada
  const kickArc = isKicking ? Math.sin(kickProgress * Math.PI) : 0
  const frontHipX = facing * 6
  const frontFootX = isKicking ? frontHipX + facing * (12 + kickArc * 16) : frontHipX + facing * runSwing * 14
  const frontFootY = isKicking ? 25 - kickArc * 14 : 27 - Math.max(0, runSwing) * 5
  const frontAngle = isKicking ? -facing * (0.4 + kickArc * 0.92) : facing * runSwing * 0.65
  drawCleat(ctx, frontFootX, frontFootY, frontAngle, facing, primary, secondary, isKicking)

  // 6. Tronco atlético da camisa com sombreamento e faixa secundária
  ctx.save()
  drawSafeRoundRect(ctx, -14.5, 6, 29, 17, 6.5)
  const jerseyGrad = ctx.createLinearGradient(-15, 6, 15, 22)
  jerseyGrad.addColorStop(0, mixHex(primary, [255, 255, 255], 0.22))
  jerseyGrad.addColorStop(0.52, primary)
  jerseyGrad.addColorStop(1, shadeHex(primary, 0.66))
  ctx.fillStyle = jerseyGrad
  ctx.fill()

  ctx.save()
  ctx.clip()
  // Faixa diagonal moderna do uniforme
  ctx.fillStyle = secondary
  ctx.beginPath()
  ctx.moveTo(-18, 17)
  ctx.lineTo(18, 8)
  ctx.lineTo(18, 14)
  ctx.lineTo(-18, 23)
  ctx.closePath()
  ctx.fill()

  // Gola em V contrastada
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.moveTo(-6, 5)
  ctx.lineTo(6, 5)
  ctx.lineTo(0, 11.5)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = secondary
  ctx.lineWidth = 1.6
  ctx.stroke()

  // Brilho suave de tecido no ombro voltado para o estádio
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)'
  ctx.beginPath()
  ctx.ellipse(-5, 9, 8, 3.5, -0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.3
  drawSafeRoundRect(ctx, -14.5, 6, 29, 17, 6.5)
  ctx.stroke()
  ctx.restore()

  // 7. Cabeção 2.5D expressivo (centro alinhado com colisão em y - 6)
  const headY = -6
  const headR = HB_HEAD_R - 1.5

  // Fitinhas esvoaçantes da faixa esportiva atrás da cabeça
  ctx.save()
  const flutter = Math.sin(time * 13 + slot) * 4 + clamp(vx * -0.02, -6, 6)
  ctx.fillStyle = secondary
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(-facing * (headR - 4), headY - 8)
  ctx.quadraticCurveTo(-facing * (headR + 10), headY - 12 + flutter * 0.5, -facing * (headR + 16), headY - 3 + flutter)
  ctx.lineTo(-facing * (headR + 13), headY + 3 + flutter)
  ctx.quadraticCurveTo(-facing * (headR + 6), headY - 4 + flutter * 0.4, -facing * (headR - 4), headY - 3)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // Orelha no lado oposto ao olhar
  ctx.save()
  const earX = -facing * (headR - 3)
  ctx.fillStyle = skin.base
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.1
  ctx.beginPath()
  ctx.ellipse(earX, headY + 2, 6.2, 7.8, facing * 0.12, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle = skin.shadow
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(earX + facing * 1, headY + 2, 3.2, 0.3, Math.PI * 1.6)
  ctx.stroke()
  ctx.restore()

  // Sombra radial da esfera da cabeça
  const headGrad = ctx.createRadialGradient(
    -facing * 7,
    headY - 11,
    headR * 0.12,
    facing * 3,
    headY + 4,
    headR * 1.12
  )
  headGrad.addColorStop(0, skin.light)
  headGrad.addColorStop(0.58, skin.base)
  headGrad.addColorStop(1, skin.shadow)

  ctx.fillStyle = headGrad
  ctx.strokeStyle = fireReady && !frozen ? '#fb923c' : '#0f172a'
  ctx.lineWidth = fireReady && !frozen ? 3.2 : 2.8
  ctx.beginPath()
  ctx.arc(0, headY, headR, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Topete volumoso fora do recorte (espelhado de forma perfeitamente simétrica com ctx.scale)
  ctx.save()
  ctx.scale(facing, 1)
  const tuftGrad = ctx.createLinearGradient(0, headY - headR - 8, 0, headY - 12)
  tuftGrad.addColorStop(0, mixHex(hairColor, [255, 255, 255], 0.16))
  tuftGrad.addColorStop(1, hairColor)
  ctx.fillStyle = tuftGrad
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.moveTo(-18, headY - headR + 5)
  ctx.quadraticCurveTo(-4, headY - headR - 8, 12, headY - headR - 1)
  ctx.quadraticCurveTo(22, headY - headR + 2, 24, headY - 17)
  ctx.lineTo(-14, headY - 17)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // Cabelo estilizado + faixa atlética recortados no topo da cabeça
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, headY, headR - 1, 0, Math.PI * 2)
  ctx.clip()

  // Cobertura completa do cabelo (100% simétrica em ambos os lados!)
  ctx.save()
  ctx.scale(facing, 1)
  const hairGrad = ctx.createLinearGradient(0, headY - headR, 0, headY - 4)
  hairGrad.addColorStop(0, mixHex(hairColor, [255, 255, 255], 0.14))
  hairGrad.addColorStop(1, hairColor)
  ctx.fillStyle = hairGrad
  // Topo completo acima da faixa
  ctx.fillRect(-headR - 2, headY - headR - 2, headR * 2 + 4, headR - 10)
  // Nuca e costeleta atrás da orelha
  ctx.beginPath()
  ctx.moveTo(-headR - 2, headY - 15)
  ctx.lineTo(-10, headY - 15)
  ctx.quadraticCurveTo(-14, headY - 2, -22, headY + 11)
  ctx.lineTo(-headR - 2, headY + 12)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  // Faixa atlética (headband) nas cores do país/time
  const bandY = headY - 15
  const bandGrad = ctx.createLinearGradient(-headR, bandY, headR, bandY + 8)
  bandGrad.addColorStop(0, shadeHex(primary, 0.85))
  bandGrad.addColorStop(0.5, primary)
  bandGrad.addColorStop(1, shadeHex(primary, 0.8))
  ctx.fillStyle = bandGrad
  ctx.fillRect(-headR - 2, bandY, headR * 2 + 4, 8.2)
  ctx.fillStyle = secondary
  ctx.fillRect(-headR - 2, bandY + 5.2, headR * 2 + 4, 2.2)

  // Sombra fina abaixo da faixa
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)'
  ctx.fillRect(-headR - 2, bandY + 8.2, headR * 2 + 4, 2.4)

  // Bochecha rosada suave
  ctx.fillStyle = skin.cheek
  ctx.beginPath()
  ctx.ellipse(facing * 9, headY + 7, 7, 4.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // Pequeno brilho especular no topo da testa
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)'
  ctx.beginPath()
  ctx.ellipse(facing * 6, headY - 21, 9, 3.2, facing * 0.22, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  // 8. Olhos expressivos rastreando (ballX, ballY) em tempo real
  const lookDx = ballX - x
  const lookDy = ballY - (y + headY)
  const lookDist = Math.hypot(lookDx, lookDy) || 1
  const pupilMax = frozen ? 1.5 : 2.9
  const pupilOffX = (lookDx / lookDist) * pupilMax
  const pupilOffY = (lookDy / lookDist) * pupilMax

  const eyes = [
    { ex: facing * 3.2, ey: headY - 0.5, rx: 6.2, ry: 7.4 },
    { ex: facing * 15.8, ey: headY - 1.2, rx: 5.5, ry: 6.8 },
  ]

  for (const eye of eyes) {
    if (celebrating && !frozen) {
      // Olhos felizes em arco de celebração
      ctx.strokeStyle = '#0f172a'
      ctx.lineWidth = 3.1
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(eye.ex, eye.ey + 2, eye.rx * 0.72, Math.PI * 1.15, Math.PI * 1.85)
      ctx.stroke()
      continue
    }

    const ryScale = frozen ? 1.18 : 1
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 1.9
    ctx.beginPath()
    ctx.ellipse(eye.ex, eye.ey, eye.rx, eye.ry * ryScale, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Pupila / íris ardente quando Fire Ready
    const px = eye.ex + pupilOffX
    const py = eye.ey + pupilOffY
    const irisR = frozen ? 2.1 : 3.2
    ctx.fillStyle = fireReady && !frozen ? '#f97316' : '#0f172a'
    ctx.beginPath()
    ctx.arc(px, py, irisR, 0, Math.PI * 2)
    ctx.fill()

    if (fireReady && !frozen) {
      ctx.fillStyle = '#fef08a'
      ctx.beginPath()
      ctx.arc(px, py, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }

    // Brilho cristalino na pupila
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(px - 1, py - 1.1, 1.15, 0, Math.PI * 2)
    ctx.fill()
  }

  // Sobrancelhas expressivas conforme estado
  ctx.strokeStyle = fireReady && !frozen ? '#ea580c' : '#0f172a'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  if (frozen) {
    // Arqueadas assustadas
    ctx.beginPath()
    ctx.moveTo(facing * -2, headY - 10)
    ctx.quadraticCurveTo(facing * 3, headY - 15, facing * 9, headY - 11)
    ctx.moveTo(facing * 12, headY - 11)
    ctx.quadraticCurveTo(facing * 17, headY - 15, facing * 22, headY - 10)
    ctx.stroke()
  } else if (celebrating) {
    // Erguidas alegres
    ctx.beginPath()
    ctx.moveTo(facing * -1, headY - 10)
    ctx.quadraticCurveTo(facing * 3, headY - 14, facing * 8, headY - 10)
    ctx.moveTo(facing * 11, headY - 11)
    ctx.quadraticCurveTo(facing * 16, headY - 14, facing * 21, headY - 10)
    ctx.stroke()
  } else {
    // Focadas / ferozes (ainda mais intensas no chute ou fireReady)
    const rage = isKicking || fireReady ? 2.5 : 0
    ctx.beginPath()
    ctx.moveTo(facing * -3, headY - 9.5 - rage * 0.4)
    ctx.lineTo(facing * 9.5, headY - 6 + rage * 0.6)
    ctx.moveTo(facing * 11.5, headY - 6.5 + rage * 0.5)
    ctx.lineTo(facing * 22.5, headY - 11 - rage * 0.4)
    ctx.stroke()
  }

  // Nariz sutil cartoon 2.5D
  ctx.fillStyle = skin.shadow
  ctx.beginPath()
  ctx.ellipse(facing * 11.5, headY + 4.5, 2.3, 1.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Boca expressiva por estado
  if (frozen) {
    // Boca tremendo de frio
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.1
    ctx.beginPath()
    const mStart = facing * 3
    ctx.moveTo(mStart, headY + 13)
    for (let i = 1; i <= 4; i++) {
      ctx.lineTo(mStart + facing * i * 3.4, headY + 13 + (i % 2 === 0 ? -2.2 : 2.2))
    }
    ctx.stroke()
  } else if (celebrating) {
    // Sorrisão aberto de gol!
    ctx.fillStyle = '#450a0a'
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(facing * 2, headY + 10)
    ctx.lineTo(facing * 19, headY + 10)
    ctx.quadraticCurveTo(facing * 11, headY + 23, facing * 2, headY + 10)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(Math.min(facing * 4, facing * 17), headY + 10.6, 13, 3.2)
  } else if (isKicking) {
    // Grito de chute de potência!
    ctx.fillStyle = '#450a0a'
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(facing * 11, headY + 14.5, 6.8, 5.2, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#f87171'
    ctx.beginPath()
    ctx.ellipse(facing * 11, headY + 17, 4, 2, 0, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // Sorriso confiante / determinado
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(facing * 3, headY + 12.5)
    ctx.quadraticCurveTo(facing * 11.5, headY + 16.5, facing * 18.5, headY + 10.5)
    ctx.stroke()
  }

  // 9. Bloco de gelo facetado cristalino se congelado
  if (frozen) {
    const iceX = -HB_HEAD_R - 7
    const iceY = -HB_HEAD_R - 9
    const iceW = (HB_HEAD_R + 7) * 2
    const iceH = (HB_HEAD_R + 7) * 2 + 2

    const iceGrad = ctx.createLinearGradient(iceX, iceY, iceX + iceW, iceY + iceH)
    iceGrad.addColorStop(0, 'rgba(224, 242, 254, 0.56)')
    iceGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.36)')
    iceGrad.addColorStop(1, 'rgba(14, 165, 233, 0.52)')

    ctx.fillStyle = iceGrad
    ctx.strokeStyle = '#7dd3fc'
    ctx.lineWidth = 3
    drawSafeRoundRect(ctx, iceX, iceY, iceW, iceH, 10)
    ctx.fill()
    ctx.stroke()

    // Reflexos diagonais internos de cristal
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(iceX + 12, iceY + 6)
    ctx.lineTo(iceX + 4, iceY + 26)
    ctx.moveTo(iceX + 26, iceY + 6)
    ctx.lineTo(iceX + 8, iceY + 46)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(iceX + iceW - 14, iceY + 12)
    ctx.lineTo(iceX + iceW - 22, iceY + iceH - 12)
    ctx.stroke()
  }

  ctx.restore()

  // 10. Nameplate opcional nítido acima da cabeça (sem distorcer com squash)
  if (label) {
    const cleanLabel = label.slice(0, 12).toUpperCase()
    ctx.save()
    ctx.font = '800 10.5px "Chakra Petch", system-ui, sans-serif'
    const textW = ctx.measureText(cleanLabel).width
    const padX = 9
    const pillW = Math.max(46, textW + padX * 2)
    const pillH = 18
    const pillY = y + celebBounce - HB_HEAD_R - 30

    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)'
    ctx.strokeStyle = primary
    ctx.lineWidth = 1.6
    drawSafeRoundRect(ctx, x - pillW * 0.5, pillY, pillW, pillH, 9)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = getJerseyTextColor('#0f172a')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(cleanLabel, x, pillY + pillH * 0.52)
    ctx.restore()
  }
}

/**
 * Renderiza a bola olímpica 3D de Cabeçudinhos com sombra dinâmica no gramado,
 * rastro suave afunilado (ciano ou cometa de fogo), halo pulsante e squash-and-stretch.
 */
export function drawHeadBallBall(
  ctx: CanvasRenderingContext2D,
  opts: HeadBallBallRenderOptions
): void {
  const { x, y, vx, vy, rot, isFire, time, trail } = opts
  const heightAboveGround = Math.max(0, HB_GROUND_Y - (y + HB_BALL_R))
  const speed = Math.hypot(vx, vy)

  // 1. Sombra dinâmica no chão
  drawGroundShadow(ctx, x, heightAboveGround, HB_BALL_R * 1.15, HB_BALL_R * 0.34, 0.44)

  // 2. Rastro suave afunilado (fita de velocidade ou cauda de cometa em chamas)
  if (trail.length >= 2) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (let i = 1; i < trail.length; i++) {
      const p0 = trail[i - 1]
      const p1 = trail[i]
      const t = i / trail.length // 0 (cauda) -> 1 (perto da bola)
      if (isFire) {
        // Camada externa laranja-avermelhada
        ctx.strokeStyle = `rgba(249, 115, 22, ${t * 0.45})`
        ctx.lineWidth = HB_BALL_R * 1.95 * t
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()

        // Núcleo dourado
        ctx.strokeStyle = `rgba(250, 204, 21, ${t * 0.62})`
        ctx.lineWidth = HB_BALL_R * 1.15 * t
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()

        // Filamento branco incandescente
        ctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.55})`
        ctx.lineWidth = HB_BALL_R * 0.42 * t
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
      } else if (speed > 130) {
        const speedFade = clamp((speed - 130) / 420, 0, 1)
        ctx.strokeStyle = `rgba(186, 230, 253, ${t * 0.42 * speedFade})`
        ctx.lineWidth = HB_BALL_R * 1.25 * t * speedFade
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()

        ctx.strokeStyle = `rgba(255, 255, 255, ${t * 0.36 * speedFade})`
        ctx.lineWidth = HB_BALL_R * 0.48 * t * speedFade
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
      }
    }

    // Faíscas incandescentes flutuando na esteira da bola de fogo
    if (isFire) {
      for (let i = 0; i < trail.length; i += 2) {
        const pt = trail[i]
        const t = (i + 1) / trail.length
        const sparkOff = Math.sin(time * 22 + i * 2.1) * (8 + (1 - t) * 7)
        ctx.fillStyle = i % 4 === 0 ? `rgba(254, 240, 138, ${t * 0.85})` : `rgba(251, 146, 60, ${t * 0.78})`
        ctx.beginPath()
        ctx.arc(pt.x + sparkOff * 0.4, pt.y + sparkOff, 2 + t * 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // 3. Halo pulsante de brasas quando bola em chamas
  if (isFire) {
    const pulse = 1 + Math.sin(time * 18) * 0.14
    const ringR = HB_BALL_R * 1.48 * pulse
    ctx.save()
    const halo = ctx.createRadialGradient(x, y, HB_BALL_R * 0.7, x, y, ringR * 1.35)
    halo.addColorStop(0, 'rgba(253, 224, 71, 0.55)')
    halo.addColorStop(0.55, 'rgba(249, 115, 22, 0.35)')
    halo.addColorStop(1, 'rgba(249, 115, 22, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(x, y, ringR * 1.35, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)'
    ctx.lineWidth = 2.6
    ctx.setLineDash([7, 7])
    ctx.lineDashOffset = -time * 55
    ctx.beginPath()
    ctx.arc(x, y, ringR * 0.92, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()
  }

  // 4. Squash-and-stretch sutil alinhado à velocidade + bola olímpica 3D
  const stretch = speed > 180 ? clamp((speed - 180) / 1900, 0, 0.14) : 0
  const velAngle = speed > 10 ? Math.atan2(vy, vx) : 0

  ctx.save()
  ctx.translate(x, y)
  if (stretch > 0.005) {
    ctx.rotate(velAngle)
    ctx.scale(1 + stretch, 1 / (1 + stretch * 0.65))
    ctx.rotate(-velAngle)
  }

  drawOlympicSoccerBall(ctx, 0, 0, HB_BALL_R, rot, {
    glowColor: isFire ? '#fb923c' : undefined,
  })
  ctx.restore()
}
