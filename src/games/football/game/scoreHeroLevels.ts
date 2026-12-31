/**
 * 10 Fases desenhadas à mão para Jogada de Mestre (estilo Score! Hero)
 * e utilitário para suavizar o traço desenhado pelo dedo/mouse.
 */

export const FIELD_W = 540
export const FIELD_H = 820
export const SH_GOAL_Y = 64
export const SH_GOAL_W = 172
export const SH_GOAL_LEFT = (FIELD_W - SH_GOAL_W) * 0.5
export const SH_GOAL_RIGHT = SH_GOAL_LEFT + SH_GOAL_W

export interface Vec2 {
  x: number
  y: number
}

export interface HeroTeammate {
  id: string
  number: number
  role: string
  x: number
  y: number
  runToX: number
  runToY: number
}

export interface HeroDefender {
  id: string
  number: number
  x: number
  y: number
  patrolX: number
  patrolY: number
}

export interface ScoreHeroLevel {
  id: number
  title: string
  subtitle: string
  parTouches: number
  ballStart: Vec2
  teammates: HeroTeammate[]
  defenders: HeroDefender[]
  keeper: { x: number; speed: number }
}

export const SCORE_HERO_LEVELS: ScoreHeroLevel[] = [
  {
    id: 1,
    title: 'Contra-Ataque Limpo',
    subtitle: 'Passe para o #9 correndo e finalize no canto!',
    parTouches: 2,
    ballStart: { x: 130, y: 590 },
    teammates: [
      { id: 't1', number: 9, role: 'ATA', x: 345, y: 390, runToX: 300, runToY: 235 },
    ],
    defenders: [
      { id: 'd1', number: 4, x: 230, y: 360, patrolX: 255, patrolY: 295 },
    ],
    keeper: { x: 270, speed: 120 },
  },
  {
    id: 2,
    title: 'Tabela Rápida',
    subtitle: 'Trabalhe a bola pela direita até abrir o gol.',
    parTouches: 3,
    ballStart: { x: 270, y: 650 },
    teammates: [
      { id: 't1', number: 8, role: 'MEI', x: 420, y: 510, runToX: 430, runToY: 365 },
      { id: 't2', number: 9, role: 'ATA', x: 250, y: 350, runToX: 235, runToY: 205 },
    ],
    defenders: [
      { id: 'd1', number: 5, x: 275, y: 470, patrolX: 305, patrolY: 410 },
      { id: 'd2', number: 3, x: 295, y: 270, patrolX: 265, patrolY: 235 },
    ],
    keeper: { x: 280, speed: 145 },
  },
  {
    id: 3,
    title: 'Curva na Gaveta',
    subtitle: 'Desenhe um arco por fora do zagueiro direto no ângulo!',
    parTouches: 1,
    ballStart: { x: 215, y: 420 },
    teammates: [],
    defenders: [
      { id: 'd1', number: 4, x: 225, y: 280, patrolX: 225, patrolY: 270 },
      { id: 'd2', number: 6, x: 268, y: 282, patrolX: 268, patrolY: 272 },
    ],
    keeper: { x: 235, speed: 140 },
  },
  {
    id: 4,
    title: 'Cruzamento no 2º Pau',
    subtitle: 'Mande a bola alta para o #9 aparecer livre.',
    parTouches: 2,
    ballStart: { x: 455, y: 500 },
    teammates: [
      { id: 't1', number: 9, role: 'ATA', x: 165, y: 315, runToX: 195, runToY: 195 },
    ],
    defenders: [
      { id: 'd1', number: 2, x: 355, y: 365, patrolX: 325, patrolY: 295 },
      { id: 'd2', number: 4, x: 255, y: 260, patrolX: 235, patrolY: 210 },
    ],
    keeper: { x: 300, speed: 150 },
  },
  {
    id: 5,
    title: 'Fura-Bloqueio',
    subtitle: 'Costure pelo meio e ache a diagonal mortal.',
    parTouches: 3,
    ballStart: { x: 95, y: 660 },
    teammates: [
      { id: 't1', number: 11, role: 'PTE', x: 165, y: 465, runToX: 120, runToY: 320 },
      { id: 't2', number: 9, role: 'ATA', x: 335, y: 350, runToX: 310, runToY: 210 },
    ],
    defenders: [
      { id: 'd1', number: 5, x: 235, y: 500, patrolX: 195, patrolY: 430 },
      { id: 'd2', number: 4, x: 250, y: 315, patrolX: 280, patrolY: 255 },
      { id: 'd3', number: 2, x: 365, y: 245, patrolX: 330, patrolY: 225 },
    ],
    keeper: { x: 270, speed: 155 },
  },
  {
    id: 6,
    title: 'Tiki-Taka Olímpico',
    subtitle: 'Três toques limpos para desmontar a defesa.',
    parTouches: 3,
    ballStart: { x: 270, y: 690 },
    teammates: [
      { id: 't1', number: 8, role: 'MEI', x: 125, y: 520, runToX: 150, runToY: 380 },
      { id: 't2', number: 7, role: 'PTD', x: 385, y: 410, runToX: 385, runToY: 255 },
      { id: 't3', number: 9, role: 'ATA', x: 245, y: 300, runToX: 235, runToY: 185 },
    ],
    defenders: [
      { id: 'd1', number: 6, x: 245, y: 530, patrolX: 215, patrolY: 455 },
      { id: 'd2', number: 4, x: 295, y: 360, patrolX: 330, patrolY: 300 },
      { id: 'd3', number: 3, x: 215, y: 235, patrolX: 250, patrolY: 205 },
    ],
    keeper: { x: 270, speed: 160 },
  },
  {
    id: 7,
    title: 'Inversão Letal',
    subtitle: 'Inverta o jogo da esquerda até a ponta direita.',
    parTouches: 3,
    ballStart: { x: 85, y: 540 },
    teammates: [
      { id: 't1', number: 10, role: 'MEI', x: 270, y: 495, runToX: 270, runToY: 365 },
      { id: 't2', number: 7, role: 'PTD', x: 455, y: 335, runToX: 410, runToY: 200 },
    ],
    defenders: [
      { id: 'd1', number: 2, x: 165, y: 410, patrolX: 195, patrolY: 340 },
      { id: 'd2', number: 4, x: 295, y: 280, patrolX: 325, patrolY: 230 },
      { id: 'd3', number: 5, x: 350, y: 400, patrolX: 365, patrolY: 330 },
    ],
    keeper: { x: 245, speed: 165 },
  },
  {
    id: 8,
    title: 'Paredão na Área',
    subtitle: 'Contorne a barreira humana com efeito preciso.',
    parTouches: 2,
    ballStart: { x: 355, y: 510 },
    teammates: [
      { id: 't1', number: 9, role: 'ATA', x: 165, y: 360, runToX: 175, runToY: 225 },
    ],
    defenders: [
      { id: 'd1', number: 4, x: 245, y: 325, patrolX: 245, patrolY: 300 },
      { id: 'd2', number: 5, x: 292, y: 325, patrolX: 292, patrolY: 300 },
      { id: 'd3', number: 3, x: 268, y: 215, patrolX: 240, patrolY: 198 },
    ],
    keeper: { x: 275, speed: 170 },
  },
  {
    id: 9,
    title: 'Enfiada Cirúrgica',
    subtitle: 'Faça a bola passar pela fresta entre os zagueiros.',
    parTouches: 3,
    ballStart: { x: 270, y: 710 },
    teammates: [
      { id: 't1', number: 11, role: 'PTE', x: 145, y: 465, runToX: 135, runToY: 315 },
      { id: 't2', number: 9, role: 'ATA', x: 330, y: 390, runToX: 275, runToY: 195 },
    ],
    defenders: [
      { id: 'd1', number: 6, x: 215, y: 535, patrolX: 195, patrolY: 460 },
      { id: 'd2', number: 5, x: 330, y: 510, patrolX: 305, patrolY: 435 },
      { id: 'd3', number: 4, x: 210, y: 270, patrolX: 235, patrolY: 220 },
      { id: 'd4', number: 3, x: 345, y: 265, patrolX: 320, patrolY: 220 },
    ],
    keeper: { x: 270, speed: 178 },
  },
  {
    id: 10,
    title: 'Final Olímpica • Min. 90',
    subtitle: 'O gol do ouro! Ache o caminho da imortalidade.',
    parTouches: 3,
    ballStart: { x: 115, y: 695 },
    teammates: [
      { id: 't1', number: 8, role: 'MEI', x: 265, y: 540, runToX: 295, runToY: 395 },
      { id: 't2', number: 7, role: 'PTD', x: 445, y: 410, runToX: 425, runToY: 255 },
      { id: 't3', number: 9, role: 'ATA', x: 220, y: 320, runToX: 230, runToY: 185 },
    ],
    defenders: [
      { id: 'd1', number: 6, x: 210, y: 560, patrolX: 230, patrolY: 475 },
      { id: 'd2', number: 5, x: 340, y: 465, patrolX: 365, patrolY: 375 },
      { id: 'd3', number: 4, x: 245, y: 265, patrolX: 265, patrolY: 215 },
      { id: 'd4', number: 2, x: 340, y: 240, patrolX: 360, patrolY: 210 },
    ],
    keeper: { x: 270, speed: 188 },
  },
]

/**
 * Reamostra e suaviza o traço desenhado pelo dedo/mouse em N pontos equidistantes
 * preservando curvas acentuadas para passes e finalizações estilo Score! Hero.
 */
export function sampleDrawnCurve(rawPoints: Vec2[], samples = 36): Vec2[] {
  if (rawPoints.length === 0) return []
  if (rawPoints.length === 1) return [{ ...rawPoints[0] }]

  // 1. Filtra pontos muito próximos
  const cleaned: Vec2[] = [{ ...rawPoints[0] }]
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = cleaned[cleaned.length - 1]
    if (Math.hypot(rawPoints[i].x - prev.x, rawPoints[i].y - prev.y) >= 4) {
      cleaned.push({ ...rawPoints[i] })
    }
  }
  if (cleaned.length < 2) {
    cleaned.push({ ...rawPoints[rawPoints.length - 1] })
  }

  // 2. Comprimento acumulado
  const cumLen: number[] = [0]
  for (let i = 1; i < cleaned.length; i++) {
    cumLen.push(cumLen[i - 1] + Math.hypot(cleaned[i].x - cleaned[i - 1].x, cleaned[i].y - cleaned[i - 1].y))
  }
  const total = cumLen[cumLen.length - 1]
  if (total < 1) return [cleaned[0], cleaned[cleaned.length - 1]]

  // 3. Reamostragem uniforme
  const resampled: Vec2[] = []
  let seg = 0
  for (let s = 0; s < samples; s++) {
    const target = (s / (samples - 1)) * total
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) seg++
    const segLen = Math.max(0.0001, cumLen[seg + 1] - cumLen[seg])
    const t = Math.max(0, Math.min(1, (target - cumLen[seg]) / segLen))
    resampled.push({
      x: cleaned[seg].x + (cleaned[seg + 1].x - cleaned[seg].x) * t,
      y: cleaned[seg].y + (cleaned[seg + 1].y - cleaned[seg].y) * t,
    })
  }

  // 4. Duas passadas suaves mantendo início e fim fixos
  let cur = resampled
  for (let pass = 0; pass < 2; pass++) {
    const next: Vec2[] = [{ ...cur[0] }]
    for (let i = 1; i < cur.length - 1; i++) {
      next.push({
        x: cur[i - 1].x * 0.22 + cur[i].x * 0.56 + cur[i + 1].x * 0.22,
        y: cur[i - 1].y * 0.22 + cur[i].y * 0.56 + cur[i + 1].y * 0.22,
      })
    }
    next.push({ ...cur[cur.length - 1] })
    cur = next
  }

  return cur
}

export interface GoalBeautyResult {
  beautyScore: number
  beautyTag: string
  passes: number
  maxCurve: number
  isCorner: boolean
  isLongShot: boolean
}

function measurePathCurviness(path: Vec2[]): number {
  if (path.length < 3) return 0
  const a = path[0]
  const b = path[path.length - 1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const chord = Math.hypot(dx, dy)
  if (chord < 20) return 0

  let maxDev = 0
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i]
    const dist = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / chord
    if (dist > maxDev) maxDev = dist
  }
  return maxDev / chord
}

/**
 * Avalia a beleza e elaboração do gol combinando:
 * passes/tabelas, curva desenhada, precisão na gaveta, chute de fora da área e gol de primeira.
 */
export function evaluateGoalBeauty(
  trails: Vec2[][],
  goalBallX: number,
  attempts: number,
  availableTeammates: number
): GoalBeautyResult {
  const passes = Math.max(0, trails.length - 1)
  let pts = 0

  // 1. Elaboração por passes/tabelas
  if (passes === 1) pts += 30
  else if (passes === 2) pts += 65
  else if (passes >= 3) pts += 100

  const isTikiTaka = availableTeammates >= 2 && passes >= availableTeammates
  if (isTikiTaka) pts += 20

  // 2. Curva real desenhada nos passes e na finalização
  const shotTrail = trails.length > 0 ? trails[trails.length - 1] : []
  const shotCurve = measurePathCurviness(shotTrail)
  let maxPassCurve = 0
  for (let i = 0; i < trails.length - 1; i++) {
    const c = measurePathCurviness(trails[i])
    if (c > maxPassCurve) maxPassCurve = c
  }
  const maxCurve = Math.max(shotCurve, maxPassCurve)
  const curvePts = Math.min(55, Math.round(shotCurve * 150 + maxPassCurve * 65))
  pts += curvePts

  // 3. Precisão na gaveta / canto
  const centerGoalX = SH_GOAL_LEFT + SH_GOAL_W * 0.5
  const edgeRatio = Math.abs(goalBallX - centerGoalX) / (SH_GOAL_W * 0.5)
  const isTopCorner = edgeRatio >= 0.72
  const isCorner = edgeRatio >= 0.48
  if (isTopCorner) pts += 45
  else if (isCorner) pts += 22

  // 4. Chute de fora da área (y > SH_GOAL_Y + 240)
  const shotStartY = shotTrail.length > 0 ? shotTrail[0].y : 0
  const isLongShot = shotTrail.length > 0 && shotStartY > SH_GOAL_Y + 240
  if (isLongShot) pts += 35

  // 5. De primeira
  if (attempts === 1) pts += 25

  const beautyScore = Math.max(0, Math.min(180, Math.round(pts)))

  let beautyTag = 'Gol Direto'
  if (isTikiTaka && isTopCorner) beautyTag = 'Tiki-Taka na Gaveta'
  else if (shotCurve >= 0.16 && isTopCorner) beautyTag = 'Curva na Gaveta'
  else if (isLongShot) beautyTag = 'Golaço de Longe'
  else if (passes >= 2) beautyTag = 'Tabela Olímpica'
  else if (shotCurve >= 0.14 || maxPassCurve >= 0.16) beautyTag = 'Efeito Maestro'
  else if (isTopCorner) beautyTag = 'Na Gaveta'
  else if (passes === 1) beautyTag = 'Jogada Trabalhada'
  else if (attempts === 1) beautyTag = 'De Primeira'

  return {
    beautyScore,
    beautyTag,
    passes,
    maxCurve,
    isCorner,
    isLongShot,
  }
}
