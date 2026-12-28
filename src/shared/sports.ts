import type { MedalType, SportId, SportMeta } from './types'

export function formatTimeMMSS(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec - m * 60
  return `${m}:${s.toFixed(2).padStart(5, '0')}`
}

export const SPORTS_ORDER: SportId[] = ['football', 'fencing', 'javelin', 'triple_jump']

export const SPORTS: Record<SportId, SportMeta> = {
  football: {
    id: 'football',
    name: 'Futebol — Faltas & Goleiro',
    shortName: 'Futebol',
    category: 'team',
    categoryLabel: 'Modalidade Coletiva',
    tagline: 'Cobrança de faltas com 5 chutes, cruzamentos e novo Modo Goleiro com as duas luvinhas!',
    mechanics: ['5 tipos de chute', 'Modo Goleiro (luvas)', 'Cruzamentos #9/#11'],
    unit: 'pts',
    higherIsBetter: true,
    bronzeTarget: 1200,
    silverTarget: 2800,
    goldTarget: 4500,
    olympicRecord: 5000,
    olympicRecordLabel: '5000 pts',
    bronzeLabel: '1200 pts',
    silverLabel: '2800 pts',
    goldLabel: '4500 pts',
    color: '#4ade80',
    gradient: 'linear-gradient(135deg, #15803d, #0f172a)',
    formatValue: (v) => `${Math.round(v)} pts`,
  },
  fencing: {
    id: 'fencing',
    name: 'Esgrima Olímpica',
    shortName: 'Esgrima',
    category: 'team',
    categoryLabel: 'Combate • 1×1 & 2×2',
    tagline: 'Duelo mental na pista do Grand Palais: Estocada, Aparar e Finta com luzes olímpicas!',
    mechanics: ['Triângulo tático', 'Lâminas & faíscas', 'Revezamento 2×2'],
    unit: 'pts',
    higherIsBetter: true,
    bronzeTarget: 800,
    silverTarget: 1800,
    goldTarget: 3200,
    olympicRecord: 4000,
    olympicRecordLabel: '4000 pts',
    bronzeLabel: '800 pts',
    silverLabel: '1800 pts',
    goldLabel: '3200 pts',
    color: '#a855f7',
    gradient: 'linear-gradient(135deg, #7e22ce, #0f172a)',
    formatValue: (v) => `${Math.round(v)} pts`,
  },
  javelin: {
    id: 'javelin',
    name: 'Lançamento de Dardo',
    shortName: 'Dardo',
    category: 'field',
    categoryLabel: 'Atletismo • Campo',
    tagline: 'Aerodinâmica real: empunhadura, ângulo de ataque, vento e linha de falta.',
    mechanics: ['Vento e sustentação', 'Arraste p/ mirar', '3 lançamentos'],
    unit: 'm',
    higherIsBetter: true,
    bronzeTarget: 78.0,
    silverTarget: 84.0,
    goldTarget: 89.0,
    olympicRecord: 90.57,
    olympicRecordLabel: '90.57m',
    bronzeLabel: '78.00m',
    silverLabel: '84.00m',
    goldLabel: '89.00m',
    color: '#38bdf8',
    gradient: 'linear-gradient(135deg, #0284c7, #0f172a)',
    formatValue: (v) => `${v.toFixed(2)}m`,
  },
  triple_jump: {
    id: 'triple_jump',
    name: 'Salto Triplo',
    shortName: 'Salto Triplo',
    category: 'field',
    categoryLabel: 'Atletismo • Campo',
    tagline: 'Equilibre Hop → Step → Jump para conservar velocidade sem queimar a tábua.',
    mechanics: ['Conservação de energia', 'Tábua de falta', '3 fases'],
    unit: 'm',
    higherIsBetter: true,
    bronzeTarget: 16.6,
    silverTarget: 17.25,
    goldTarget: 17.75,
    olympicRecord: 18.09,
    olympicRecordLabel: '18.09m',
    bronzeLabel: '16.60m',
    silverLabel: '17.25m',
    goldLabel: '17.75m',
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #047857, #0f172a)',
    formatValue: (v) => `${v.toFixed(2)}m`,
  },
}

export function evaluateMedal(sportId: SportId, value: number): MedalType {
  const meta = SPORTS[sportId]
  if (meta.higherIsBetter) {
    if (value >= meta.goldTarget) return 'gold'
    if (value >= meta.silverTarget) return 'silver'
    if (value >= meta.bronzeTarget) return 'bronze'
    return 'none'
  }
  if (value <= meta.goldTarget) return 'gold'
  if (value <= meta.silverTarget) return 'silver'
  if (value <= meta.bronzeTarget) return 'bronze'
  return 'none'
}

export function isOlympicRecord(sportId: SportId, value: number): boolean {
  const meta = SPORTS[sportId]
  return meta.higherIsBetter ? value > meta.olympicRecord : value < meta.olympicRecord
}
