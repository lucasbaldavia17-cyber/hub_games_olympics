export type JavelinGrip = 'aero' | 'power' | 'pierce'

export interface JavelinGripInfo {
  id: JavelinGrip
  name: string
  hint: string
  speedBonus: number
  liftMult: number
  dragMult: number
  optimalAoa: number
}

export const JAVELIN_GRIPS: Record<JavelinGrip, JavelinGripInfo> = {
  aero: {
    id: 'aero',
    name: 'Aerodinâmico',
    hint: 'Mais sustentação • ótimo com vento contra leve',
    speedBonus: 0,
    liftMult: 1.24,
    dragMult: 0.96,
    optimalAoa: 4.5,
  },
  power: {
    id: 'power',
    name: 'Potência',
    hint: '+0.6 m/s de saída • equilibrado em vento calmo',
    speedBonus: 0.6,
    liftMult: 1.0,
    dragMult: 1.0,
    optimalAoa: 3.5,
  },
  pierce: {
    id: 'pierce',
    name: 'Rasante',
    hint: 'Baixo arrasto • corta vento contra forte',
    speedBonus: 0.25,
    liftMult: 0.88,
    dragMult: 0.78,
    optimalAoa: 2.0,
  },
}

export interface JavelinInput {
  grip: JavelinGrip
  runSpeed: number // 6.0 .. 10.6 m/s
  foulDistance: number // metros antes da linha (negativo = FALTA!)
  releaseAngleDeg: number // 18 .. 52
  noseOffsetDeg: number // -8 .. +12 relativo ao ângulo de saída
  windMs: number // -5.5 (contra) .. +5.5 (a favor)
}

export interface JavelinPoint {
  x: number
  y: number
  pitchDeg: number
  t: number
}

export interface JavelinResult {
  foul: boolean
  distance: number
  releaseSpeed: number
  apexY: number
  flightTime: number
  stalled: boolean
  points: JavelinPoint[]
  rating: 'masterclass' | 'smart' | 'neutral' | 'poor'
  tacticalTitle: string
  tacticalNote: string
}

export function simulateJavelinThrow(input: JavelinInput): JavelinResult {
  const grip = JAVELIN_GRIPS[input.grip]
  const foul = input.foulDistance < 0
  const releaseSpeed = 18.8 + (input.runSpeed / 10.6) * 9.0 + grip.speedBonus
  const launchRad = (input.releaseAngleDeg * Math.PI) / 180

  let x = -Math.max(0, input.foulDistance)
  let y = 2.05
  let vx = Math.cos(launchRad) * releaseSpeed
  let vy = Math.sin(launchRad) * releaseSpeed
  let pitchDeg = input.releaseAngleDeg + input.noseOffsetDeg
  const dt = 0.02
  const g = 9.81

  const points: JavelinPoint[] = [{ x, y, pitchDeg, t: 0 }]
  let apexY = y
  let stalled = false
  let t = 0

  for (let i = 0; i < 600; i++) {
    // Velocidade relativa ao ar (windMs < 0 = vento contra!)
    const relVx = vx - input.windMs
    const relVy = vy
    const airSpeed = Math.hypot(relVx, relVy) || 0.1
    const velAngleDeg = (Math.atan2(relVy, relVx) * 180) / Math.PI

    // Ângulo de ataque real do dardo
    const aoaDeg = pitchDeg - velAngleDeg
    const absAoa = Math.abs(aoaDeg)

    // Sustentação aerodinâmica: ideal em AoA 1..7°, estol (stall) se > 11.5°
    let liftCoeff = 0
    let stallDrag = 0
    if (aoaDeg > -3 && aoaDeg <= 11.5) {
      liftCoeff = 0.00052 * (aoaDeg + 0.8) * grip.liftMult
    } else if (aoaDeg > 11.5) {
      if (vy > -2.5 && i > 4) stalled = true
      liftCoeff = 0.00018 * grip.liftMult
      stallDrag = (aoaDeg - 11.5) * 0.00018
    } else {
      liftCoeff = -0.00038 * absAoa
    }

    const dragCoeff = (0.00036 + absAoa * 0.000048 + stallDrag) * grip.dragMult

    // Direção do arrasto e sustentação (perpendicular à velocidade relativa ao ar)
    const ux = relVx / airSpeed
    const uy = relVy / airSpeed
    const nx = -uy
    const ny = ux

    const dragForce = dragCoeff * airSpeed * airSpeed
    const liftForce = liftCoeff * airSpeed * airSpeed

    const ax = -dragForce * ux + liftForce * nx
    const ay = -dragForce * uy + liftForce * ny - g

    vx += ax * dt
    vy += ay * dt
    x += vx * dt
    y += vy * dt
    t += dt

    // Dardo acompanha a trajetória pelo estabilizador da cauda
    const pitchDiff = velAngleDeg + input.noseOffsetDeg * 0.18 - pitchDeg
    pitchDeg += pitchDiff * dt * 4.4

    if (y > apexY) apexY = y
    if (i % 2 === 0) points.push({ x, y: Math.max(0, y), pitchDeg, t })
    if (y <= 0) break
  }

  // Avaliação tática realística
  const distance = foul ? 0 : Math.max(0, Math.round(x * 100) / 100)
  let rating: JavelinResult['rating'] = 'neutral'
  let tacticalTitle = 'Lançamento Equilibrado'
  let tacticalNote = 'Boa técnica geral de corrida e ângulo.'

  if (foul) {
    rating = 'poor'
    tacticalTitle = 'QUEIMOU A LINHA!'
    tacticalNote = 'Solte o dardo antes da faixa branca (0.00m).'
  } else if (stalled) {
    rating = 'poor'
    tacticalTitle = 'ESTOL AERODINÂMICO'
    tacticalNote = 'Bico alto demais para esse vento — reduza o ângulo de ataque!'
  } else if (input.windMs <= -2.5 && input.grip === 'pierce' && input.releaseAngleDeg <= 36 && input.noseOffsetDeg <= 4) {
    rating = 'masterclass'
    tacticalTitle = 'CORTE PERFEITO NO VENTO CONTRA'
    tacticalNote = 'Empunhadura rasante + ângulo baixo venceram o vento forte!'
  } else if (input.windMs < -0.5 && input.grip === 'aero' && input.noseOffsetDeg >= 1 && input.noseOffsetDeg <= 6 && input.releaseAngleDeg >= 31 && input.releaseAngleDeg <= 39) {
    rating = 'masterclass'
    tacticalTitle = 'PLANAGEM OLÍMPICA'
    tacticalNote = 'Sustentação ideal! O dardo surfou o vento contra.'
  } else if (input.windMs >= 1.5 && input.grip === 'power' && input.releaseAngleDeg >= 32 && input.releaseAngleDeg <= 40) {
    rating = 'masterclass'
    tacticalTitle = 'POTÊNCIA + VENTO A FAVOR'
    tacticalNote = 'Saída explosiva aproveitando o vento pelas costas!'
  } else if (input.foulDistance > 1.8) {
    rating = 'poor'
    tacticalTitle = 'SOLTOU LONGE DEMAIS'
    tacticalNote = `Desperdiçou ${input.foulDistance.toFixed(2)}m antes da linha.`
  } else if (distance >= 84) {
    rating = 'smart'
    tacticalTitle = 'ÓTIMA COMBINAÇÃO TÉCNICA'
    tacticalNote = 'Bom equilíbrio entre corrida, ângulo e inclinação do bico.'
  }

  return {
    foul,
    distance,
    releaseSpeed: Math.round(releaseSpeed * 10) / 10,
    apexY: Math.round(apexY * 10) / 10,
    flightTime: Math.round(t * 100) / 100,
    stalled,
    points,
    rating,
    tacticalTitle,
    tacticalNote,
  }
}
