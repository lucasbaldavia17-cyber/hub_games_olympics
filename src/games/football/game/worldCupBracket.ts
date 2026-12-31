import { COUNTRIES } from '../../../shared/countries'
import type { Country, MedalType } from '../../../shared/types'

export type WorldCupDiscipline = 'head_ball' | 'button_soccer' | 'penalties' | 'mixed'

export type WorldCupSingleDiscipline = 'head_ball' | 'button_soccer' | 'penalties'

export interface WorldCupMatchSlot {
  id: string
  roundIndex: number
  slotIndex: number
  teamA: Country | null
  teamB: Country | null
  scoreA: number | null
  scoreB: number | null
  winner: Country | null
  isPlayerMatch: boolean
}

export interface WorldCupTournament {
  discipline: WorldCupDiscipline
  playerCountry: Country
  currentRoundIndex: number
  rounds: WorldCupMatchSlot[][]
  status: 'active' | 'champion' | 'eliminated'
  placementLabel: string
  totalScore: number
  goalsFor: number
  goalsAgainst: number
}

export interface WorldCupRoundMeta {
  index: number
  name: string
  shortName: string
  matches: number
  difficulty: number
  stageBonus: number
}

export const WORLD_CUP_ROUNDS: WorldCupRoundMeta[] = [
  { index: 0, name: 'Oitavas de Final', shortName: 'OITAVAS', matches: 8, difficulty: 0.55, stageBonus: 300 },
  { index: 1, name: 'Quartas de Final', shortName: 'QUARTAS', matches: 4, difficulty: 0.72, stageBonus: 550 },
  { index: 2, name: 'Semifinal', shortName: 'SEMIFINAL', matches: 2, difficulty: 0.86, stageBonus: 850 },
  { index: 3, name: 'Grande Final', shortName: 'FINAL', matches: 1, difficulty: 0.98, stageBonus: 1800 },
]

export const WORLD_CUP_DISCIPLINES: Array<{
  id: WorldCupDiscipline
  name: string
  icon: string
  accent: string
  desc: string
}> = [
  {
    id: 'mixed',
    name: 'Copa Mista',
    icon: '🌟',
    accent: '#facc15',
    desc: 'Pênaltis → Botão → Cabeçudinhos → Final!',
  },
  {
    id: 'head_ball',
    name: 'Cabeçudinhos 2D',
    icon: '🗣️',
    accent: '#f43f5e',
    desc: '45s frenéticos + Gol de Ouro em cada fase',
  },
  {
    id: 'button_soccer',
    name: 'Futebol de Botão',
    icon: '🔵',
    accent: '#fb923c',
    desc: 'Mata-mata 5×5 com os 4 poderzinhos!',
  },
  {
    id: 'penalties',
    name: 'Pênaltis 3D',
    icon: '🥅',
    accent: '#38bdf8',
    desc: '5×5 + Morte Súbita até a taça!',
  },
]

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function getDisciplineForRound(
  discipline: WorldCupDiscipline,
  roundIndex: number
): WorldCupSingleDiscipline {
  if (discipline !== 'mixed') return discipline
  const seq: WorldCupSingleDiscipline[] = ['penalties', 'button_soccer', 'head_ball', 'head_ball']
  return seq[Math.max(0, Math.min(3, roundIndex))]
}

export function getDisciplineLabel(d: WorldCupSingleDiscipline): string {
  if (d === 'penalties') return '🥅 Pênaltis 3D'
  if (d === 'button_soccer') return '🔵 Futebol de Botão'
  return '🗣️ Cabeçudinhos 2D'
}

export function getDifficultyForRound(roundIndex: number): number {
  return WORLD_CUP_ROUNDS[Math.max(0, Math.min(3, roundIndex))].difficulty
}

/**
 * Dificuldade real da partida: 75% baseada na força real (OVR) da seleção rival
 * + 25% do peso da fase do mata-mata!
 */
export function getMatchDifficulty(rival: Country, roundIndex: number): number {
  const normalizedRating = Math.max(0.08, Math.min(0.96, (rival.rating - 66) / 30))
  const stageAdd = [0, 0.05, 0.1, 0.16][Math.max(0, Math.min(3, roundIndex))] ?? 0
  return Math.max(0.24, Math.min(0.99, normalizedRating * 0.84 + stageAdd))
}

export function getDifficultyLabel(difficulty: number): { label: string; color: string } {
  if (difficulty >= 0.86) return { label: 'Lendário 🔥', color: '#f87171' }
  if (difficulty >= 0.72) return { label: 'Difícil', color: '#fb923c' }
  if (difficulty >= 0.54) return { label: 'Equilibrado', color: '#38bdf8' }
  return { label: 'Acessível', color: '#4ade80' }
}

export function createWorldCupTournament(
  playerCountry: Country,
  discipline: WorldCupDiscipline
): WorldCupTournament {
  const others = shuffle(COUNTRIES.filter((c) => c.code !== playerCountry.code)).slice(0, 15)
  const round0: WorldCupMatchSlot[] = []

  // Jogo 0 das Oitavas é sempre o do jogador!
  round0.push({
    id: 'r0-m0',
    roundIndex: 0,
    slotIndex: 0,
    teamA: playerCountry,
    teamB: others[0],
    scoreA: null,
    scoreB: null,
    winner: null,
    isPlayerMatch: true,
  })

  for (let i = 1; i < 8; i++) {
    round0.push({
      id: `r0-m${i}`,
      roundIndex: 0,
      slotIndex: i,
      teamA: others[i * 2 - 1],
      teamB: others[i * 2],
      scoreA: null,
      scoreB: null,
      winner: null,
      isPlayerMatch: false,
    })
  }

  const rounds: WorldCupMatchSlot[][] = [round0]
  for (let r = 1; r < 4; r++) {
    const count = WORLD_CUP_ROUNDS[r].matches
    const list: WorldCupMatchSlot[] = []
    for (let s = 0; s < count; s++) {
      list.push({
        id: `r${r}-m${s}`,
        roundIndex: r,
        slotIndex: s,
        teamA: null,
        teamB: null,
        scoreA: null,
        scoreB: null,
        winner: null,
        isPlayerMatch: false,
      })
    }
    rounds.push(list)
  }

  return {
    discipline,
    playerCountry,
    currentRoundIndex: 0,
    rounds,
    status: 'active',
    placementLabel: 'Em disputa',
    totalScore: 0,
    goalsFor: 0,
    goalsAgainst: 0,
  }
}

export function getPlayerCurrentMatch(
  tournament: WorldCupTournament
): { match: WorldCupMatchSlot; rival: Country } | null {
  if (tournament.status !== 'active') return null
  const round = tournament.rounds[tournament.currentRoundIndex]
  if (!round) return null
  const match = round.find((m) => m.isPlayerMatch)
  if (!match || !match.teamA || !match.teamB) return null
  const rival = match.teamA.code === tournament.playerCountry.code ? match.teamB : match.teamA
  return { match, rival }
}

export function simulateAiMatch(teamA: Country, teamB: Country): { scoreA: number; scoreB: number; winner: Country } {
  const diff = teamA.rating - teamB.rating
  // Probabilidade logística realista baseada na diferença de OVR
  const probA = 1 / (1 + Math.exp(-diff / 7.5))
  const aWins = Math.random() < probA

  const favMargin = Math.max(0, Math.abs(diff))
  const baseGoalsWin = Math.min(5, Math.max(1, Math.round(1 + favMargin / 11 + Math.random() * 1.9)))
  const baseGoalsLose = Math.min(baseGoalsWin - 1, Math.max(0, Math.round(Math.random() * (favMargin > 12 ? 1.1 : 1.8))))

  const scoreA = aWins ? baseGoalsWin : baseGoalsLose
  const scoreB = aWins ? baseGoalsLose : baseGoalsWin
  return { scoreA, scoreB, winner: aWins ? teamA : teamB }
}

export function advanceWorldCupAfterPlayerMatch(
  prev: WorldCupTournament,
  result: { won: boolean; goalsFor: number; goalsAgainst: number; score: number }
): { next: WorldCupTournament; medal: MedalType } {
  const rounds: WorldCupMatchSlot[][] = prev.rounds.map((r) => r.map((m) => ({ ...m })))
  const rIdx = prev.currentRoundIndex
  const curRound = rounds[rIdx]
  const playerSlot = curRound.find((m) => m.isPlayerMatch)
  if (!playerSlot || !playerSlot.teamA || !playerSlot.teamB) {
    return { next: prev, medal: 'none' }
  }

  const playerIsA = playerSlot.teamA.code === prev.playerCountry.code
  const rival = playerIsA ? playerSlot.teamB : playerSlot.teamA

  let gf = Math.max(0, Math.round(result.goalsFor))
  let ga = Math.max(0, Math.round(result.goalsAgainst))
  if (result.won && gf <= ga) gf = ga + 1
  if (!result.won && ga <= gf) ga = gf + 1

  playerSlot.scoreA = playerIsA ? gf : ga
  playerSlot.scoreB = playerIsA ? ga : gf
  playerSlot.winner = result.won ? prev.playerCountry : rival

  // Simula todos os outros confrontos da mesma fase (sem empates!)
  for (const m of curRound) {
    if (m.id === playerSlot.id || !m.teamA || !m.teamB) continue
    const sim = simulateAiMatch(m.teamA, m.teamB)
    m.scoreA = sim.scoreA
    m.scoreB = sim.scoreB
    m.winner = sim.winner
  }

  // Promove os vencedores para a próxima fase
  if (rIdx < 3) {
    const nextRound = rounds[rIdx + 1]
    for (let i = 0; i < curRound.length; i += 2) {
      const m1 = curRound[i]
      const m2 = curRound[i + 1]
      const target = nextRound[Math.floor(i / 2)]
      target.teamA = m1.winner
      target.teamB = m2.winner
      target.isPlayerMatch =
        target.teamA?.code === prev.playerCountry.code ||
        target.teamB?.code === prev.playerCountry.code
    }
  }

  const roundMeta = WORLD_CUP_ROUNDS[rIdx]
  const totalScore = prev.totalScore + Math.max(0, Math.round(result.score)) + (result.won ? roundMeta.stageBonus : 0)
  const goalsFor = prev.goalsFor + gf
  const goalsAgainst = prev.goalsAgainst + ga

  if (result.won && rIdx === 3) {
    return {
      next: {
        ...prev,
        rounds,
        status: 'champion',
        placementLabel: 'Campeão Mundial! 🏆',
        totalScore,
        goalsFor,
        goalsAgainst,
      },
      medal: 'gold',
    }
  }

  if (!result.won) {
    const labels = [
      'Oitavas de Final',
      'Quartas de Final',
      'Semifinalista 🥉',
      'Vice-Campeão Mundial 🥈',
    ]
    const medal: MedalType = rIdx === 3 ? 'silver' : rIdx === 2 ? 'bronze' : 'none'
    return {
      next: {
        ...prev,
        rounds,
        status: 'eliminated',
        placementLabel: labels[rIdx] ?? 'Eliminado',
        totalScore,
        goalsFor,
        goalsAgainst,
      },
      medal,
    }
  }

  return {
    next: {
      ...prev,
      rounds,
      currentRoundIndex: rIdx + 1,
      status: 'active',
      placementLabel: WORLD_CUP_ROUNDS[rIdx + 1].name,
      totalScore,
      goalsFor,
      goalsAgainst,
    },
    medal: 'none',
  }
}

const TROPHIES_STORAGE_KEY = 'hub-olimpico-wc-trophies-v1'

export interface WorldCupTrophySave {
  totalTitles: number
  byCountry: Record<string, number>
}

export function loadWorldCupTrophies(): WorldCupTrophySave {
  try {
    const raw = localStorage.getItem(TROPHIES_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as WorldCupTrophySave
      return {
        totalTitles: Number(parsed?.totalTitles) || 0,
        byCountry: parsed?.byCountry && typeof parsed.byCountry === 'object' ? parsed.byCountry : {},
      }
    }
  } catch {
    // ignora
  }
  return { totalTitles: 0, byCountry: {} }
}

export function recordWorldCupTitle(countryCode: string): WorldCupTrophySave {
  const cur = loadWorldCupTrophies()
  const next: WorldCupTrophySave = {
    totalTitles: cur.totalTitles + 1,
    byCountry: {
      ...cur.byCountry,
      [countryCode]: (cur.byCountry[countryCode] ?? 0) + 1,
    },
  }
  try {
    localStorage.setItem(TROPHIES_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignora
  }
  return next
}
