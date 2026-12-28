import { COUNTRIES, getCountryByCode } from './countries'
import { evaluateMedal, isOlympicRecord, SPORTS, SPORTS_ORDER } from './sports'
import type { MedalType, OlympicSave, ResultNotification, SportId, SportRecord } from './types'

const STORAGE_KEY = 'hub-olimpico-save-v1'

const MEDAL_RANK: Record<MedalType, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
}

function emptyRecord(): SportRecord {
  return {
    bestValue: null,
    bestLabel: '—',
    medal: 'none',
    attempts: 0,
    olympicRecordBroken: false,
  }
}

export function createDefaultSave(): OlympicSave {
  const records = {} as Record<SportId, SportRecord>
  for (const id of SPORTS_ORDER) {
    records[id] = emptyRecord()
  }
  return {
    countryCode: 'BRA',
    muted: false,
    records,
  }
}

export function loadOlympicSave(): OlympicSave {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createDefaultSave()
    const parsed = JSON.parse(raw) as Partial<OlympicSave>
    const base = createDefaultSave()
    if (parsed.countryCode) base.countryCode = parsed.countryCode
    if (typeof parsed.muted === 'boolean') base.muted = parsed.muted
    if (parsed.records) {
      for (const id of SPORTS_ORDER) {
        if (parsed.records[id]) {
          base.records[id] = { ...emptyRecord(), ...parsed.records[id] }
        }
      }
    }
    return base
  } catch {
    return createDefaultSave()
  }
}

export function saveOlympicSave(save: OlympicSave): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save))
  } catch {
    // ignora erro de armazenamento
  }
}

export function recordSportPerformance(
  save: OlympicSave,
  sportId: SportId,
  value: number,
  forcedMedal?: MedalType
): { next: OlympicSave; notification: ResultNotification } {
  const meta = SPORTS[sportId]
  const prev = save.records[sportId] ?? emptyRecord()
  const computedMedal = evaluateMedal(sportId, value)
  const medal: MedalType =
    forcedMedal && MEDAL_RANK[forcedMedal] > MEDAL_RANK[computedMedal]
      ? forcedMedal
      : computedMedal

  const isNewBest =
    prev.bestValue === null ||
    (meta.higherIsBetter ? value > prev.bestValue : value < prev.bestValue)

  const newOR = isOlympicRecord(sportId, value)
  const bestValue = isNewBest ? value : prev.bestValue
  const bestLabel = isNewBest ? meta.formatValue(value) : prev.bestLabel
  const bestMedal = MEDAL_RANK[medal] > MEDAL_RANK[prev.medal] ? medal : prev.medal

  const updatedRecord: SportRecord = {
    bestValue,
    bestLabel,
    medal: bestMedal,
    attempts: prev.attempts + 1,
    olympicRecordBroken: prev.olympicRecordBroken || newOR,
    updatedAt: new Date().toISOString(),
  }

  const next: OlympicSave = {
    ...save,
    records: {
      ...save.records,
      [sportId]: updatedRecord,
    },
  }
  saveOlympicSave(next)

  return {
    next,
    notification: {
      sportId,
      medal,
      isNewBest,
      isNewOR: newOR && !prev.olympicRecordBroken,
      label: meta.formatValue(value),
    },
  }
}

export function getPlayerMedalTotals(save: OlympicSave): { gold: number; silver: number; bronze: number; total: number } {
  let gold = 0
  let silver = 0
  let bronze = 0
  for (const id of SPORTS_ORDER) {
    const m = save.records[id]?.medal ?? 'none'
    if (m === 'gold') gold++
    else if (m === 'silver') silver++
    else if (m === 'bronze') bronze++
  }
  return { gold, silver, bronze, total: gold + silver + bronze }
}

export interface MedalStandingRow {
  code: string
  name: string
  flag: string
  isPlayer: boolean
  gold: number
  silver: number
  bronze: number
  total: number
}

export function computeMedalTable(save: OlympicSave): MedalStandingRow[] {
  const playerCountry = getCountryByCode(save.countryCode)
  const playerMedals = getPlayerMedalTotals(save)

  const rows: MedalStandingRow[] = COUNTRIES.map((c) => {
    const isPlayer = c.code === playerCountry.code
    const gold = c.baseGold + (isPlayer ? playerMedals.gold : 0)
    const silver = c.baseSilver + (isPlayer ? playerMedals.silver : 0)
    const bronze = c.baseBronze + (isPlayer ? playerMedals.bronze : 0)
    return {
      code: c.code,
      name: c.name,
      flag: c.flag,
      isPlayer,
      gold,
      silver,
      bronze,
      total: gold + silver + bronze,
    }
  })

  rows.sort((a, b) => {
    if (b.gold !== a.gold) return b.gold - a.gold
    if (b.silver !== a.silver) return b.silver - a.silver
    if (b.bronze !== a.bronze) return b.bronze - a.bronze
    return a.name.localeCompare(b.name)
  })
  return rows
}
