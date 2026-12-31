import type { KickType, SituationType, TacticalEvaluation, TacticalRating, Wind } from './types'

export const SITUATION_META: Record<
  SituationType,
  { label: string; shortLabel: string; hint: string; badgeColor: string }
> = {
  direct: {
    label: 'Falta Direta',
    shortLabel: 'Direta',
    hint: 'Colocado por cima da barreira no ângulo, Trivela com curva ou Rasteira no pulo.',
    badgeColor: '#38bdf8',
  },
  close_wall: {
    label: 'Entrada da Área',
    shortLabel: 'Curta',
    hint: 'Barreira colada! Cavadinha por cima da barreira ou Rasteira quando ela pular.',
    badgeColor: '#f43f5e',
  },
  long_range: {
    label: 'Longa Distância',
    shortLabel: 'Longa',
    hint: 'Longe do gol: Folha Seca e Trivela potente surpreendem o goleiro.',
    badgeColor: '#a855f7',
  },
  cross: {
    label: 'Cruzamento na Área',
    shortLabel: 'Cruzar',
    hint: 'Cruze nos círculos dos companheiros (#9/#11) para cabeçada/voleio ou tente direto!',
    badgeColor: '#10b981',
  },
  tight_angle: {
    label: 'Ângulo Fechado',
    shortLabel: 'Ângulo',
    hint: 'Trivela fechada no ângulo ou cruzamento rasteiro na pequena área!',
    badgeColor: '#f59e0b',
  },
}

export function getRecommendedKicks(
  situation: SituationType,
  wallJumpChance: number,
  wind: Wind
): KickType[] {
  if (situation === 'close_wall') {
    return wallJumpChance >= 0.45 ? ['chip', 'low_driven'] : ['chip', 'placed']
  }
  if (situation === 'long_range') {
    return wind.az > 1.2 ? ['knuckleball', 'low_driven'] : ['knuckleball', 'trivela']
  }
  if (situation === 'cross') {
    return ['placed', 'chip']
  }
  if (situation === 'tight_angle') {
    return ['trivela', 'low_driven']
  }
  // Falta direta clássica
  if (wallJumpChance >= 0.5) return ['low_driven', 'trivela']
  if (wind.speed >= 4.5) return ['trivela', 'knuckleball']
  return ['placed', 'trivela']
}

export interface EvaluateTacticalParams {
  situation: SituationType
  kickType: KickType
  aimNorm: number
  heightNorm: number
  curveNorm: number
  ballStart: { x: number; z: number }
  wind: Wind
  wallCount: number
  wallJumpChance: number
  aimingAtTeammate: boolean
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function ratingFromScore(score: number): TacticalRating {
  if (score >= 0.72) return 'masterclass'
  if (score >= 0.35) return 'smart'
  if (score <= -0.25) return 'poor'
  return 'neutral'
}

export function evaluateTacticalCombo(params: EvaluateTacticalParams): TacticalEvaluation {
  const {
    situation,
    kickType,
    heightNorm,
    curveNorm,
    ballStart,
    wind,
    wallCount,
    wallJumpChance,
    aimingAtTeammate,
  } = params

  const dist = Math.hypot(ballStart.x, ballStart.z)
  const absCurve = Math.abs(curveNorm)
  const ballSide = ballStart.x >= 0 ? 1 : -1

  let score = 0
  let title = 'Cobrança Equilibrada'
  let reason = 'Escolha razoável para a posição'
  let keeperDelayMod = 0
  let precisionBonus = 0
  let finishQuality = 0.95

  if (situation === 'close_wall') {
    if (kickType === 'chip' && heightNorm >= 0.36 && heightNorm <= 0.88) {
      score = 0.86
      title = 'COBERTURA CIRÚRGICA'
      reason = 'Cavadinha perfeita sobre a barreira próxima'
      keeperDelayMod = 0.08
      precisionBonus = 0.9
    } else if (kickType === 'low_driven' && wallCount > 0 && wallJumpChance >= 0.35) {
      score = 0.92
      title = 'RASTEIRA NO PULO DA BARREIRA'
      reason = 'Explorou o salto dos zagueiros na entrada da área'
      keeperDelayMod = 0.11
      precisionBonus = 0.95
    } else if ((kickType === 'placed' || kickType === 'trivela') && absCurve >= 0.38) {
      score = 0.74
      title = 'CONTORNO DE BARREIRA'
      reason = 'Curva inteligente para tirar da barreira colada'
      keeperDelayMod = 0.07
      precisionBonus = 0.65
    } else if (kickType === 'knuckleball' && dist < 19.8) {
      score = -0.38
      title = 'POUCO ESPAÇO P/ FOLHA SECA'
      reason = 'Muito perto do gol para a bola oscilar e cair'
      keeperDelayMod = -0.05
      precisionBonus = -0.4
    } else if (kickType === 'low_driven' && wallCount > 0 && wallJumpChance < 0.25) {
      score = -0.26
      title = 'BARREIRA COSTUMA FICAR FIXA'
      reason = 'Rasteira arriscada quando os zagueiros não pulam'
      keeperDelayMod = -0.02
      precisionBonus = -0.2
    }
  } else if (situation === 'long_range') {
    if (kickType === 'knuckleball' && heightNorm >= 0.38 && heightNorm <= 0.9) {
      score = 0.94
      title = 'CANHÃO FOLHA SECA'
      reason = 'Espaço ideal para a bola flutuar e despencar'
      keeperDelayMod = 0.13
      precisionBonus = 0.9
    } else if (kickType === 'trivela' && absCurve >= 0.36 && heightNorm >= 0.38 && heightNorm <= 0.88) {
      score = 0.84
      title = 'TRIVELA DE LONGA DISTÂNCIA'
      reason = 'Curva violenta difícil de ler de longe'
      keeperDelayMod = 0.1
      precisionBonus = 0.8
    } else if (kickType === 'placed' && heightNorm >= 0.45 && absCurve >= 0.28) {
      score = 0.48
      title = 'COLOCADO DE LONGE'
      reason = 'Boa altura e curva para vencer o goleiro'
      keeperDelayMod = 0.05
      precisionBonus = 0.45
    } else if (kickType === 'chip' && dist >= 26) {
      score = -0.6
      title = 'CAVADINHA SEM FORÇA DE LONGE'
      reason = 'De longa distância a bola chega lenta para o goleiro'
      keeperDelayMod = -0.1
      precisionBonus = -0.5
    } else if (kickType === 'low_driven' && dist >= 26.5) {
      score = -0.4
      title = 'RASTEIRA LONGA DEMAIS'
      reason = 'Perde velocidade no gramado antes de chegar ao gol'
      keeperDelayMod = -0.06
      precisionBonus = -0.35
    }
  } else if (situation === 'cross') {
    if (aimingAtTeammate) {
      if (
        (kickType === 'chip' || kickType === 'placed' || kickType === 'trivela') &&
        heightNorm >= 0.3 &&
        heightNorm <= 0.92 &&
        absCurve >= 0.22
      ) {
        score = 0.92
        title = 'CRUZAMENTO COM CURVA NA MEDIDA'
        reason = 'Bola açucarada saindo do alcance do goleiro'
        keeperDelayMod = 0.12
        precisionBonus = 0.95
        finishQuality = 1.15
      } else if (
        (kickType === 'chip' || kickType === 'placed' || kickType === 'trivela') &&
        heightNorm >= 0.26 &&
        heightNorm <= 0.92
      ) {
        score = 0.6
        title = 'LEVANTAMENTO NA ÁREA'
        reason = 'Boa bola para os atacantes disputarem'
        keeperDelayMod = 0.06
        precisionBonus = 0.55
        finishQuality = 1.02
      } else if (kickType === 'low_driven') {
        score = 0.82
        title = 'CRUZAMENTO RASTEIRO NA ÁREA'
        reason = 'Bola forte na pequena área para chute de primeira'
        keeperDelayMod = 0.1
        precisionBonus = 0.8
        finishQuality = 1.1
      } else if (kickType === 'knuckleball') {
        score = -0.42
        title = 'BOLA DURA PRO CABECEIO'
        reason = 'Folha seca dificulta o domínio/finalização do companheiro'
        keeperDelayMod = -0.05
        precisionBonus = -0.4
        finishQuality = 0.62
      }
    } else {
      // Tentando direto da lateral!
      const curvingInward = Math.sign(curveNorm) === -ballSide && absCurve >= 0.3
      if ((kickType === 'trivela' || kickType === 'chip') && curvingInward) {
        score = 0.86
        title = 'COBERTURA DIRETA DA LATERAL!'
        reason = 'Tentativa ousada com efeito fechando no gol'
        keeperDelayMod = 0.11
        precisionBonus = 0.78
      } else {
        score = -0.28
        title = 'ÂNGULO DIFÍCIL P/ CHUTE DIRETO'
        reason = 'Tente cruzar para os companheiros (#9/#11) ou fechar a curva'
        keeperDelayMod = -0.03
        precisionBonus = -0.25
      }
    }
  } else if (situation === 'tight_angle') {
    const curvingInward = Math.sign(curveNorm) === -ballSide && absCurve >= 0.35
    if ((kickType === 'trivela' || kickType === 'placed') && curvingInward && !aimingAtTeammate) {
      score = 0.92
      title = 'CURVA FECHADA IMPOSSÍVEL'
      reason = 'Fechou o ângulo com categoria rumo ao canto'
      keeperDelayMod = 0.12
      precisionBonus = 0.9
    } else if (kickType === 'low_driven' && aimingAtTeammate) {
      score = 0.84
      title = 'PASSE RASTEIRO NO 1º PAU'
      reason = 'Ligação mortal para finalização de primeira'
      keeperDelayMod = 0.1
      precisionBonus = 0.85
      finishQuality = 1.12
    } else if (kickType === 'chip' && aimingAtTeammate) {
      score = 0.64
      title = 'ALÇADA NO SEGUNDO PAU'
      reason = 'Levantamento inteligente por cima do goleiro'
      keeperDelayMod = 0.07
      precisionBonus = 0.6
      finishQuality = 1.04
    } else if (kickType === 'knuckleball' && absCurve < 0.25) {
      score = -0.36
      title = 'SEM ÂNGULO P/ BOLA RETA'
      reason = 'Use trivela/colocado com curva ou busque o #9'
      keeperDelayMod = -0.05
      precisionBonus = -0.35
    }
  } else {
    // Falta direta clássica (direct)
    if (kickType === 'placed' && heightNorm >= 0.52 && heightNorm <= 0.82 && absCurve >= 0.12) {
      score = 0.82
      title = 'COLOCADO NA GAVETA'
      reason = 'Passou por cima da barreira e caiu direto no ângulo'
      keeperDelayMod = 0.09
      precisionBonus = 0.82
    } else if ((kickType === 'trivela' || kickType === 'placed') && absCurve >= 0.35) {
      score = 0.8
      title = 'CURVA NO CANTO DA BARREIRA'
      reason = 'Combinação clássica para tirar do alcance do goleiro'
      keeperDelayMod = 0.09
      precisionBonus = 0.8
    } else if (kickType === 'low_driven' && wallCount > 0 && wallJumpChance >= 0.45) {
      score = 0.86
      title = 'EXPLOROU O PULO DA BARREIRA'
      reason = 'Rasteira inteligente contra zagueiros que saltam'
      keeperDelayMod = 0.1
      precisionBonus = 0.85
    } else if (kickType === 'knuckleball' && dist >= 21.0 && heightNorm >= 0.38 && heightNorm <= 0.88) {
      score = 0.76
      title = 'FOLHA SECA VENENOSA'
      reason = 'Boa distância para a queda súbita enganar o goleiro'
      keeperDelayMod = 0.1
      precisionBonus = 0.7
    } else if (kickType === 'chip' && heightNorm >= 0.38 && heightNorm <= 0.82) {
      score = 0.52
      title = 'TOQUE POR CIMA DA BARREIRA'
      reason = 'Cavadinha bem medida sobre os defensores'
      keeperDelayMod = 0.05
      precisionBonus = 0.45
    }
  }

  // Jogada especial: chute por fora da barreira fechando com curva (estilo Roberto Carlos!)
  if (
    situation !== 'cross' &&
    Math.abs(params.aimNorm) >= 1.05 &&
    Math.sign(curveNorm) === -Math.sign(params.aimNorm) &&
    absCurve >= 0.45 &&
    (kickType === 'trivela' || kickType === 'placed')
  ) {
    score = Math.max(score, 0.88)
    title = 'EFEITO ROBERTO CARLOS'
    reason = 'Chute por fora da barreira fechando no ângulo!'
    keeperDelayMod = Math.max(keeperDelayMod, 0.1)
    precisionBonus = Math.max(precisionBonus, 0.85)
  }

  // Sinergia com o vento (aditiva em todas as situações!)
  if (wind.speed >= 3.8 && Math.abs(wind.ax) >= 0.9 && absCurve >= 0.25) {
    if (Math.sign(curveNorm) === Math.sign(wind.ax)) {
      score += 0.22
      keeperDelayMod += 0.04
      precisionBonus += 0.2
      reason = `${reason} + vento a favor`
    }
  }
  if (wind.az > 1.2) {
    // Vento contra
    if (kickType === 'low_driven' || kickType === 'knuckleball') {
      score += 0.2
      keeperDelayMod += 0.03
      reason = `${reason} + furou o vento contra`
    } else if (kickType === 'chip') {
      score -= 0.26
      precisionBonus -= 0.25
      reason = `${reason} (vento contra freou a cavadinha)`
    }
  }

  const finalScore = clamp(score, -0.65, 1.15)
  const rating = ratingFromScore(finalScore)
  const bonusPoints =
    rating === 'masterclass' ? 140 : rating === 'smart' ? 75 : rating === 'poor' ? 0 : 20

  return {
    rating,
    synergyScore: finalScore,
    title,
    reason,
    precisionBonus: clamp(precisionBonus, -0.6, 1.0),
    keeperDelayMod: clamp(keeperDelayMod, -0.12, 0.16),
    finishQuality: clamp(finishQuality, 0.6, 1.18),
    bonusPoints,
  }
}
