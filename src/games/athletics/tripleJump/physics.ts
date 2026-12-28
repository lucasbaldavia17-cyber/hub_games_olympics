export interface TripleJumpInput {
  runSpeed: number // 6.5 .. 10.6 m/s
  boardOffsetM: number // distância antes da faixa vermelha (negativo = FALTA)
  hopAngleDeg: number // 10 .. 34 (ideal 15..21 para preservar velocidade!)
  stepAngleDeg: number // 10 .. 34 (ideal 17..23)
  jumpAngleDeg: number // 12 .. 36 (ideal 23..30)
  windMs: number // -2.0 .. +2.0
}

export interface JumpPhaseArc {
  phase: 'hop' | 'step' | 'jump'
  startX: number
  distance: number
  angleDeg: number
  entrySpeed: number
  peakY: number
  points: Array<{ x: number; y: number }>
}

export interface TripleJumpResult {
  foul: boolean
  hopDist: number
  stepDist: number
  jumpDist: number
  totalDist: number
  arcs: JumpPhaseArc[]
  rating: 'masterclass' | 'smart' | 'neutral' | 'poor'
  tacticalTitle: string
  tacticalNote: string
}

function simulatePhase(
  phase: 'hop' | 'step' | 'jump',
  startX: number,
  horizontalSpeed: number,
  angleDeg: number,
  windMs: number,
  baseTakeoffBoost: number
): JumpPhaseArc {
  const rad = (angleDeg * Math.PI) / 180
  const vx = horizontalSpeed + windMs * 0.14
  const vy = Math.max(1.8, Math.tan(rad) * horizontalSpeed * baseTakeoffBoost)
  const g = 9.81
  const dt = 0.02
  let x = startX
  let y = 0.05
  let curVy = vy
  let peakY = y
  const points: Array<{ x: number; y: number }> = [{ x, y }]

  for (let i = 0; i < 160; i++) {
    x += vx * dt
    curVy -= g * dt
    y += curVy * dt
    if (y > peakY) peakY = y
    points.push({ x, y: Math.max(0, y) })
    if (y <= 0 && i > 2) break
  }

  return {
    phase,
    startX,
    distance: Math.round((x - startX) * 100) / 100,
    angleDeg,
    entrySpeed: Math.round(horizontalSpeed * 10) / 10,
    peakY: Math.round(peakY * 100) / 100,
    points,
  }
}

export function simulateTripleJump(input: TripleJumpInput): TripleJumpResult {
  const foul = input.boardOffsetM < 0
  const gHop = 1 - Math.abs(input.hopAngleDeg - 18) * 0.015
  const hopSpeed = input.runSpeed * (0.94 + Math.max(-0.12, gHop * 0.05))
  const startX = -Math.max(0, input.boardOffsetM)

  const hopArc = simulatePhase('hop', startX, hopSpeed, input.hopAngleDeg, input.windMs, 0.82)

  // Biomecânica real: Hop alto demais (> 21°) causa impacto vertical forte e derruba a velocidade do Step!
  const hopOverload = Math.max(0, input.hopAngleDeg - 21) * 0.044
  const hopUnderload = Math.max(0, 14 - input.hopAngleDeg) * 0.014
  const stepRetention = Math.max(0.52, Math.min(0.94, 0.92 - hopOverload - hopUnderload))
  const stepArc = simulatePhase('step', startX + hopArc.distance, hopSpeed * stepRetention, input.stepAngleDeg, input.windMs, 0.80)

  // Retenção do Step para o Jump final
  const stepOverload = Math.max(0, input.stepAngleDeg - 23.5) * 0.032
  const stepUnderload = Math.max(0, 15.5 - input.stepAngleDeg) * 0.012
  const jumpRetention = Math.max(0.55, Math.min(0.92, 0.9 - stepOverload - stepUnderload))
  const jumpArc = simulatePhase(
    'jump',
    startX + hopArc.distance + stepArc.distance,
    stepArc.entrySpeed * jumpRetention,
    input.jumpAngleDeg,
    input.windMs,
    0.85
  )

  const rawTotal = hopArc.distance + stepArc.distance + jumpArc.distance - Math.max(0, input.boardOffsetM)
  const totalDist = foul ? 0 : Math.max(0, Math.round(rawTotal * 100) / 100)

  let rating: TripleJumpResult['rating'] = 'neutral'
  let tacticalTitle = 'Salto Equilibrado'
  let tacticalNote = `Distribuição: ${hopArc.distance.toFixed(1)}m / ${stepArc.distance.toFixed(1)}m / ${jumpArc.distance.toFixed(1)}m`

  if (foul) {
    rating = 'poor'
    tacticalTitle = 'QUEIMOU A TÁBUA!'
    tacticalNote = 'Salte antes da faixa vermelha de plasticina.'
  } else if (input.hopAngleDeg >= 24) {
    rating = 'poor'
    tacticalTitle = 'HOP ALTO DEMAIS!'
    tacticalNote = 'Subiu muito no 1º salto e perdeu velocidade para o Step e Jump.'
  } else if (
    input.hopAngleDeg >= 15 &&
    input.hopAngleDeg <= 21 &&
    input.stepAngleDeg >= 17 &&
    input.stepAngleDeg <= 23 &&
    input.jumpAngleDeg >= 23 &&
    input.jumpAngleDeg <= 30 &&
    input.boardOffsetM <= 0.35
  ) {
    rating = 'masterclass'
    tacticalTitle = 'BIOMECÂNICA PERFEITA!'
    tacticalNote = 'Ritmo ideal Hop → Step → Jump conservando velocidade até a areia!'
  } else if (totalDist >= 17.2) {
    rating = 'smart'
    tacticalTitle = 'EXCELENTE PROGRESSÃO'
    tacticalNote = 'Boa conservação de embalo entre os três impulsos.'
  } else if (input.boardOffsetM > 0.7) {
    rating = 'poor'
    tacticalTitle = 'LONGE DA TÁBUA'
    tacticalNote = `Desperdiçou ${Math.round(input.boardOffsetM * 100)}cm na impulsão.`
  }

  return {
    foul,
    hopDist: hopArc.distance,
    stepDist: stepArc.distance,
    jumpDist: jumpArc.distance,
    totalDist,
    arcs: [hopArc, stepArc, jumpArc],
    rating,
    tacticalTitle,
    tacticalNote,
  }
}
