import type { OnlineSportMeta } from '../types.js'

export const ONLINE_SPORTS: OnlineSportMeta[] = [
  {
    id: 'football',
    name: 'Futebol — Faltas & Goleiro',
    shortName: 'Futebol',
    available: true,
    modes: ['1v1', '2v2'],
    description: 'Chutes e defesas alternados com barreira real e luvas ao vivo.',
  },
  {
    id: 'fencing',
    name: 'Esgrima Olímpica',
    shortName: 'Esgrima',
    available: true,
    modes: ['1v1', '2v2'],
    description: 'Triângulo tático (Estocada / Aparar / Finta) e revezamento 2×2!',
  },
  {
    id: 'javelin',
    name: 'Lançamento de Dardo',
    shortName: 'Dardo',
    available: false,
    modes: ['1v1'],
    description: 'Duelo de marcas no estádio olímpico (em breve).',
  },
  {
    id: 'triple_jump',
    name: 'Salto Triplo',
    shortName: 'Salto Triplo',
    available: false,
    modes: ['1v1'],
    description: 'Série alternada na caixa de areia (em breve).',
  },
]
