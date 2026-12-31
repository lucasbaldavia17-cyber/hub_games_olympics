export type SportId = 'football' | 'fencing' | 'javelin' | 'triple_jump'

export type HubTab = 'olympic' | 'football'

export type FootballModeId =
  | 'freekicks'
  | 'goalkeeper'
  | 'penalties'
  | 'button_soccer'
  | 'score_hero'
  | 'head_ball'
  | 'world_cup'

export type SportCategory = 'all' | 'field' | 'team'

export type MedalType = 'none' | 'bronze' | 'silver' | 'gold'

export interface Country {
  code: string
  name: string
  flag: string
  rating: number
  primary: string
  secondary: string
  accent: string
  baseGold: number
  baseSilver: number
  baseBronze: number
}

export interface SportRecord {
  bestValue: number | null
  bestLabel: string
  medal: MedalType
  attempts: number
  olympicRecordBroken: boolean
  updatedAt?: string
}

export interface OlympicSave {
  countryCode: string
  muted: boolean
  records: Record<SportId, SportRecord>
}

export interface SportMeta {
  id: SportId
  name: string
  shortName: string
  category: Exclude<SportCategory, 'all'>
  categoryLabel: string
  tagline: string
  mechanics: string[]
  unit: 'pts' | 'm' | 's'
  higherIsBetter: boolean
  bronzeTarget: number
  silverTarget: number
  goldTarget: number
  olympicRecord: number
  olympicRecordLabel: string
  bronzeLabel: string
  silverLabel: string
  goldLabel: string
  color: string
  gradient: string
  formatValue: (v: number) => string
}

export interface ResultNotification {
  sportId: SportId
  medal: MedalType
  isNewBest: boolean
  isNewOR: boolean
  label: string
}
