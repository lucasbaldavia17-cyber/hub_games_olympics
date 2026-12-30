import type { KickType, SkyTheme } from '../games/football/game/types'

export type OnlineSportId = 'football' | 'fencing' | 'javelin' | 'triple_jump'

export type RoomMode = '1v1' | '2v2'

export type TeamId = 'A' | 'B'

export type RoomStatus = 'lobby' | 'playing' | 'finished'

export type FootballSituation = 'direct' | 'close_wall' | 'long_range' | 'tight_angle'

export type FootballOutcome =
  | 'goal'
  | 'saved_catch'
  | 'saved_parry'
  | 'wall'
  | 'post'
  | 'miss'
  | 'timeout'

export interface OnlineSportMeta {
  id: OnlineSportId
  name: string
  shortName: string
  available: boolean
  modes: RoomMode[]
  description: string
}

export interface RoomPlayer {
  id: string
  name: string
  countryCode: string
  team: TeamId
  ready: boolean
  connected: boolean
  isHost: boolean
}

export interface OnlineWallDefender {
  x: number
  z: number
  width: number
  height: number
  willJump: boolean
  jumpDelay: number
  jerseyNumber: number
}

export interface OnlineWind {
  speed: number
  angleDeg: number
  ax: number
  az: number
}

export interface FootballRoundSetup {
  roundIndex: number
  turnNumber: number
  totalRegularTurns: number
  isSuddenDeath: boolean
  kickingTeam: TeamId
  defendingTeam: TeamId
  kickerId: string
  kickerName: string
  kickerCountry: string
  keeperId: string
  keeperName: string
  keeperCountry: string
  situation: FootballSituation
  ballStart: { x: number; z: number }
  wallDefenders: OnlineWallDefender[]
  wind: OnlineWind
  skyTheme: SkyTheme
  shotClockMs: number
  startedAt: number
  saveCount: number
  speedScale: number
}

export interface FootballShotPayload {
  roundIndex: number
  kickType: KickType
  vel: { x: number; y: number; z: number }
  spinX: number
  spinY: number
  knucklePhase: number
  speedKmh: number
  tacticalTitle: string
  tacticalRating: 'masterclass' | 'smart' | 'neutral' | 'poor'
}

export interface FootballResolvePayload {
  roundIndex: number
  outcome: FootballOutcome
  gloveX: number
  gloveY: number
  isUnderWall?: boolean
  isTopCorner?: boolean
  fallback?: boolean
}

export interface FootballRoundResult {
  roundIndex: number
  kickingTeam: TeamId
  kickerId: string
  keeperId: string
  outcome: FootballOutcome
  isGoal: boolean
  label: string
  sublabel: string
  speedKmh: number
  gloveX: number
  gloveY: number
  isUnderWall: boolean
  isTopCorner: boolean
  scoreA: number
  scoreB: number
  historyA: FootballOutcome[]
  historyB: FootballOutcome[]
  matchOver: boolean
  winnerTeam: TeamId | null
}

export interface FootballMatchState {
  phase: 'aiming' | 'flying' | 'result' | 'finished'
  roundsPerTeam: number
  scoreA: number
  scoreB: number
  historyA: FootballOutcome[]
  historyB: FootballOutcome[]
  currentRound: FootballRoundSetup | null
  lastShot: FootballShotPayload | null
  lastResult: FootballRoundResult | null
  winnerTeam: TeamId | null
}

export type FencingOnlineAction = 'lunge' | 'parry' | 'feint'

export type FencingWindupState = 'windup_lunge' | 'windup_feint' | 'parry' | 'vulnerable' | 'idle'

export interface FencingWindupEvent {
  side: 'A' | 'B'
  state: FencingWindupState
  durationMs: number
  seq: number
}

export type FencingOnlineOutcome =
  | 'touch_a'
  | 'touch_b'
  | 'double_touch'
  | 'riposte_a'
  | 'riposte_b'
  | 'guard_break_a'
  | 'guard_break_b'
  | 'clashed'
  | 'whiff'
  | 'oob_a'
  | 'oob_b'

export interface FencingOnlineClash {
  seq: number
  actA: FencingOnlineAction | null
  actB: FencingOnlineAction | null
  outcome: FencingOnlineOutcome
  addA: number
  addB: number
  label: string
  sublabel: string
  lampA: 'green' | 'white' | 'off'
  lampB: 'red' | 'white' | 'off'
  isSpark: boolean
  scoreA: number
  scoreB: number
  xA: number
  xB: number
  matchOver: boolean
  winnerTeam: TeamId | null
  legRotated: boolean
}

export interface FencingMatchState {
  phase: 'engarde' | 'fighting' | 'clash_pause' | 'finished'
  targetTouches: number
  scoreA: number
  scoreB: number
  xA: number
  xB: number
  activeAId: string
  activeAName: string
  activeACountry: string
  activeBId: string
  activeBName: string
  activeBCountry: string
  legIndex: number
  lampA: 'green' | 'white' | 'off'
  lampB: 'red' | 'white' | 'off'
  lastClash: FencingOnlineClash | null
  winnerTeam: TeamId | null
}

export interface RoomSnapshot {
  code: string
  sportId: OnlineSportId
  mode: RoomMode
  roundsPerTeam: number
  status: RoomStatus
  hostId: string
  players: RoomPlayer[]
  footballMatch: FootballMatchState | null
  fencingMatch: FencingMatchState | null
}

export const CLIENT_ONLINE_SPORTS: OnlineSportMeta[] = [
  {
    id: 'football',
    name: 'Futebol — Faltas & Goleiro',
    shortName: 'Futebol',
    available: true,
    modes: ['1v1', '2v2'],
    description: 'Chutes e defesas alternados com barreira real e duas luvinhas ao vivo.',
  },
  {
    id: 'fencing',
    name: 'Esgrima Olímpica',
    shortName: 'Esgrima',
    available: true,
    modes: ['1v1', '2v2'],
    description: 'Reflexo real com brilhos de ataque, aparar, esquiva e revezamento 2×2!',
  },
  {
    id: 'javelin',
    name: 'Lançamento de Dardo',
    shortName: 'Dardo',
    available: false,
    modes: ['1v1'],
    description: 'Duelo de marcas alternadas no estádio (em breve).',
  },
  {
    id: 'triple_jump',
    name: 'Salto Triplo',
    shortName: 'Salto Triplo',
    available: false,
    modes: ['1v1'],
    description: 'Saltos alternados na caixa de areia (em breve).',
  },
]
