import {
  FEINT_REACH,
  LUNGE_REACH,
  type FencingAction,
  type FencingClashResult,
} from './types'

/**
 * Resolve o duelo tático olímpico entre dois esgrimistas:
 * - ESTOCADA (lunge) vence FINTA (feint)
 * - APARAR (parry) vence ESTOCADA (lunge) -> Riposte!
 * - FINTA (feint) vence APARAR (parry) -> Quebrou a guarda!
 * - ESTOCADA vs ESTOCADA -> TOQUE DUPLO (+1 / +1)
 */
export function resolveFencingClash(
  actA: FencingAction | null,
  actB: FencingAction | null,
  dist: number
): FencingClashResult {
  const inLunge = dist <= LUNGE_REACH
  const inFeint = dist <= FEINT_REACH
  const inParryRange = dist <= LUNGE_REACH + 0.35

  if (actA && !actB) {
    if (actA === 'lunge' && inLunge) {
      return {
        outcome: 'touch_a',
        addA: 1,
        addB: 0,
        label: 'TOQUE!',
        sublabel: 'Estocada direta!',
        lampA: 'green',
        lampB: 'off',
        resetsToEngarde: true,
        isSpark: false,
        pushback: 0,
      }
    }
    if (actA === 'feint' && inFeint) {
      return {
        outcome: 'touch_a',
        addA: 1,
        addB: 0,
        label: 'TOQUE!',
        sublabel: 'Ataque enganoso!',
        lampA: 'green',
        lampB: 'off',
        resetsToEngarde: true,
        isSpark: false,
        pushback: 0,
      }
    }
    return {
      outcome: 'whiff',
      addA: 0,
      addB: 0,
      label: actA === 'parry' ? 'EM GUARDA' : 'NO VAZIO!',
      sublabel: actA === 'parry' ? '' : 'Aproxime-se para acertar!',
      lampA: 'off',
      lampB: 'off',
      resetsToEngarde: false,
      isSpark: false,
      pushback: 0,
    }
  }

  if (actB && !actA) {
    if (actB === 'lunge' && inLunge) {
      return {
        outcome: 'touch_b',
        addA: 0,
        addB: 1,
        label: 'TOQUE!',
        sublabel: 'Estocada direta!',
        lampA: 'off',
        lampB: 'red',
        resetsToEngarde: true,
        isSpark: false,
        pushback: 0,
      }
    }
    if (actB === 'feint' && inFeint) {
      return {
        outcome: 'touch_b',
        addA: 0,
        addB: 1,
        label: 'TOQUE!',
        sublabel: 'Ataque enganoso!',
        lampA: 'off',
        lampB: 'red',
        resetsToEngarde: true,
        isSpark: false,
        pushback: 0,
      }
    }
    return {
      outcome: 'whiff',
      addA: 0,
      addB: 0,
      label: actB === 'parry' ? 'EM GUARDA' : 'NO VAZIO!',
      sublabel: actB === 'parry' ? '' : 'Aproxime-se para acertar!',
      lampA: 'off',
      lampB: 'off',
      resetsToEngarde: false,
      isSpark: false,
      pushback: 0,
    }
  }

  if (!actA && !actB) {
    return {
      outcome: 'clashed',
      addA: 0,
      addB: 0,
      label: '',
      sublabel: '',
      lampA: 'off',
      lampB: 'off',
      resetsToEngarde: false,
      isSpark: false,
      pushback: 0,
    }
  }

  // Ambos agiram!
  if (actA === 'lunge' && actB === 'lunge') {
    if (inLunge) {
      return {
        outcome: 'double_touch',
        addA: 1,
        addB: 1,
        label: 'TOQUE DUPLO!',
        sublabel: '+1 para cada lado!',
        lampA: 'green',
        lampB: 'red',
        resetsToEngarde: true,
        isSpark: true,
        pushback: 0,
      }
    }
    return {
      outcome: 'whiff',
      addA: 0,
      addB: 0,
      label: 'LONGE DEMAIS!',
      sublabel: 'Avance mais um passo!',
      lampA: 'off',
      lampB: 'off',
      resetsToEngarde: false,
      isSpark: false,
      pushback: 0,
    }
  }

  if (actA === 'parry' && actB === 'lunge' && inParryRange) {
    return {
      outcome: 'riposte_a',
      addA: 1,
      addB: 0,
      label: 'APAROU & RIPOSTE!',
      sublabel: 'Contra-ataque perfeito!',
      lampA: 'green',
      lampB: 'white',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  if (actB === 'parry' && actA === 'lunge' && inParryRange) {
    return {
      outcome: 'riposte_b',
      addA: 0,
      addB: 1,
      label: 'APAROU & RIPOSTE!',
      sublabel: 'Contra-ataque perfeito!',
      lampA: 'white',
      lampB: 'red',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  if (actA === 'feint' && actB === 'parry' && inFeint) {
    return {
      outcome: 'guard_break_a',
      addA: 1,
      addB: 0,
      label: 'QUEBROU A GUARDA!',
      sublabel: 'Finta genial!',
      lampA: 'green',
      lampB: 'off',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  if (actB === 'feint' && actA === 'parry' && inFeint) {
    return {
      outcome: 'guard_break_b',
      addA: 0,
      addB: 1,
      label: 'QUEBROU A GUARDA!',
      sublabel: 'Finta genial!',
      lampA: 'off',
      lampB: 'red',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  if (actA === 'lunge' && actB === 'feint' && inLunge) {
    return {
      outcome: 'touch_a',
      addA: 1,
      addB: 0,
      label: 'ESTOCADA!',
      sublabel: 'Cortou a finta!',
      lampA: 'green',
      lampB: 'off',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  if (actB === 'lunge' && actA === 'feint' && inLunge) {
    return {
      outcome: 'touch_b',
      addA: 0,
      addB: 1,
      label: 'ESTOCADA!',
      sublabel: 'Cortou a finta!',
      lampA: 'off',
      lampB: 'red',
      resetsToEngarde: true,
      isSpark: true,
      pushback: 0,
    }
  }

  return {
    outcome: 'clashed',
    addA: 0,
    addB: 0,
    label: 'LÂMINAS CRUZADAS!',
    sublabel: 'Faíscas na pista!',
    lampA: 'white',
    lampB: 'white',
    resetsToEngarde: false,
    isSpark: true,
    pushback: 0.75,
  }
}

export function chooseAiDecision(
  dist: number,
  skill: number,
  playerHistory: FencingAction[],
  aiX: number
): { kind: 'step_in' | 'step_back' | FencingAction } {
  // Se estiver longe demais, avança!
  if (dist > LUNGE_REACH - 0.1) {
    return { kind: 'step_in' }
  }
  // Evita recuar para fora da pista (PISTE_HALF = 7)
  if (aiX > 5.4 && Math.random() < 0.7) {
    return { kind: 'lunge' }
  }
  if (dist < 1.8 && Math.random() < 0.25) {
    return { kind: 'step_back' }
  }

  // Analisa o hábito recente do jogador para contra-jogar!
  const recent = playerHistory.slice(-4)
  if (recent.length >= 2 && Math.random() < skill * 0.72) {
    const counts = { lunge: 0, parry: 0, feint: 0 }
    for (const a of recent) counts[a]++
    if (counts.lunge >= 2) return { kind: 'parry' }
    if (counts.parry >= 2) return { kind: 'feint' }
    if (counts.feint >= 2) return { kind: 'lunge' }
  }

  const r = Math.random()
  if (r < 0.36) return { kind: 'lunge' }
  if (r < 0.68) return { kind: 'parry' }
  return { kind: 'feint' }
}
