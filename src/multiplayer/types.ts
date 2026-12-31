import type { KickType, SkyTheme } from '../games/football/game/types'

export type OnlineSportId = 'football' | 'fencing' | 'javelin' | 'triple_jump'

export type OnlineFootballMode =
  | 'freekicks'
  | 'penalties'
  | 'button_soccer'
  | 'score_hero'
  | 'head_ball'
  | 'dribble_rush'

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

// === DISPUTA DE PÊNALTIS ONLINE ===
export type PenaltyStyle = 'placed' | 'power' | 'panenka'

export type PenaltyOutcome = 'goal' | 'saved_catch' | 'saved_parry' | 'post' | 'miss' | 'timeout'

export interface PenaltyRoundSetup {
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
  skyTheme: SkyTheme
  shotClockMs: number
  startedAt: number
}

export interface PenaltyShotPayload {
  roundIndex: number
  style: PenaltyStyle
  targetX: number
  targetY: number
  vel: { x: number; y: number; z: number }
  speedKmh: number
  accuracy: number
}

export interface PenaltyResolvePayload {
  roundIndex: number
  outcome: PenaltyOutcome
  gloveX: number
  gloveY: number
  isTopCorner?: boolean
  fallback?: boolean
}

export interface PenaltyRoundResult {
  roundIndex: number
  kickingTeam: TeamId
  kickerId: string
  keeperId: string
  outcome: PenaltyOutcome
  isGoal: boolean
  label: string
  sublabel: string
  speedKmh: number
  style: PenaltyStyle
  gloveX: number
  gloveY: number
  isTopCorner: boolean
  scoreA: number
  scoreB: number
  historyA: PenaltyOutcome[]
  historyB: PenaltyOutcome[]
  matchOver: boolean
  winnerTeam: TeamId | null
}

export interface PenaltyMatchState {
  phase: 'aiming' | 'flying' | 'result' | 'finished'
  roundsPerTeam: number
  scoreA: number
  scoreB: number
  historyA: PenaltyOutcome[]
  historyB: PenaltyOutcome[]
  currentRound: PenaltyRoundSetup | null
  lastShot: PenaltyShotPayload | null
  lastResult: PenaltyRoundResult | null
  winnerTeam: TeamId | null
}

// === FUTEBOL DE BOTÃO ONLINE ===
export type ButtonSoccerPower = 'turbo' | 'giant' | 'magnet' | 'freeze'

export type ButtonSoccerPowerCounts = Record<ButtonSoccerPower, number>

export interface ButtonSoccerOrb {
  id: string
  power: ButtonSoccerPower
  x: number
  y: number
  radius: number
}

export interface OnlineCapPiece {
  id: string
  team: TeamId
  number: number
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  mass: number
}

export interface OnlineTableBall {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  mass: number
  rot: number
}

export interface ButtonSoccerAimEvent {
  shooterId: string
  capId: string
  pullX: number
  pullY: number
  power?: ButtonSoccerPower | null
}

export interface ButtonSoccerShotEvent {
  seq: number
  turnNumber: number
  shooterId: string
  shooterTeam: TeamId
  capId: string
  vx: number
  vy: number
  power: ButtonSoccerPower | null
  orb: ButtonSoccerOrb | null
  startCaps: OnlineCapPiece[]
  startBall: OnlineTableBall
}

export interface ButtonSoccerGoalEvent {
  seq: number
  scoredBy: TeamId
  scoreA: number
  scoreB: number
  matchOver: boolean
  winnerTeam: TeamId | null
}

export interface ButtonSoccerMatchState {
  phase: 'aiming' | 'simulating' | 'goal_pause' | 'finished'
  targetGoals: number
  scoreA: number
  scoreB: number
  turnNumber: number
  turnTeam: TeamId
  activePlayerId: string
  activePlayerName: string
  activePlayerCountry: string
  turnClockMs: number
  turnStartedAt: number
  caps: OnlineCapPiece[]
  ball: OnlineTableBall
  powersA: ButtonSoccerPowerCounts
  powersB: ButtonSoccerPowerCounts
  frozenCapId: string | null
  frozenForTeam: TeamId | null
  orb: ButtonSoccerOrb | null
  lastScoredBy: TeamId | null
  lastShot: ButtonSoccerShotEvent | null
  winnerTeam: TeamId | null
  seq: number
}

// === JOGADA DE MESTRE ONLINE ===
export interface ScoreHeroPlayerProgress {
  playerId: string
  team: TeamId
  name: string
  countryCode: string
  status: 'playing' | 'scored' | 'skipped'
  attempts: number
  touches: number
  stars: number
  speedBonus: number
  beautyScore: number
  beautyTag: string
  bestGoalBonus: number
  stagePoints: number
  finishedAt: number | null
}

export interface ScoreHeroStageSummary {
  stageIndex: number
  levelId: number
  teamAPoints: number
  teamBPoints: number
  firstScorerId: string | null
  firstScorerTeam: TeamId | null
  bestGoalPlayerId: string | null
  bestGoalTeam: TeamId | null
  bestGoalTag: string | null
  results: ScoreHeroPlayerProgress[]
}

export interface ScoreHeroMatchState {
  phase: 'playing_stage' | 'stage_result' | 'finished'
  totalStages: number
  stageIndex: number
  levelIds: number[]
  currentLevelId: number
  stageClockMs: number
  stageStartedAt: number
  scoreA: number
  scoreB: number
  starsA: number
  starsB: number
  progress: Record<string, ScoreHeroPlayerProgress>
  lastStageSummary: ScoreHeroStageSummary | null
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

// === CABEÇUDINHOS 2D ONLINE (HEAD BALL) ===
export type HeadBallPower = 'fire' | 'freeze' | 'big_goal'

export interface HeadBallInputPayload {
  move: -1 | 0 | 1
  jump: boolean
  kick: boolean
}

export interface HeadBallPlayerState {
  id: string
  name: string
  countryCode: string
  team: TeamId
  slot: number
  x: number
  y: number
  vx: number
  vy: number
  facing: -1 | 1
  kickTimer: number
  frozenUntil: number
  fireReady: boolean
  powerCooldownUntil: number
}

export interface HeadBallMatchState {
  phase: 'countdown' | 'playing' | 'goal_pause' | 'finished'
  durationSec: number
  timeLeftMs: number
  isGoldenGoal: boolean
  scoreA: number
  scoreB: number
  bigGoalForTeam: TeamId | null
  bigGoalUntil: number
  ball: { x: number; y: number; vx: number; vy: number; rot: number; isFire: boolean }
  players: HeadBallPlayerState[]
  lastScorerTeam: TeamId | null
  lastPowerBanner: string | null
  winnerTeam: TeamId | null
  seq: number
}

// === DRIBLE & ARRANCADA ONLINE (SOCCER SKILLS) ===
export interface DribbleRushInputPayload {
  dx: number
  dy: number
  dash: boolean
  shoot: boolean
}

export type DribbleRushOutcome = 'goal' | 'tackle' | 'saved' | 'miss' | 'timeout'

export interface DribbleRushPlayerState {
  id: string
  name: string
  countryCode: string
  team: TeamId
  role: 'attacker' | 'defender'
  x: number
  y: number
  vx: number
  vy: number
  facingX: number
  facingY: number
  dashTimer: number
  dashCooldown: number
  tackleTimer: number
  tackleCooldown: number
  stunTimer: number
  hasBall: boolean
}

export interface DribbleRushMatchState {
  phase: 'playing' | 'round_result' | 'finished'
  roundsPerTeam: number
  roundIndex: number
  turnNumber: number
  totalRegularTurns: number
  isSuddenDeath: boolean
  attackingTeam: TeamId
  defendingTeam: TeamId
  timeLeftMs: number
  scoreA: number
  scoreB: number
  historyA: DribbleRushOutcome[]
  historyB: DribbleRushOutcome[]
  keeper: { x: number; y: number; diveDir: number }
  ball: {
    x: number
    y: number
    vx: number
    vy: number
    z: number
    vz: number
    rot: number
    ownerId: string | null
    shotActive: boolean
  }
  players: DribbleRushPlayerState[]
  lastOutcome: {
    outcome: DribbleRushOutcome
    label: string
    sublabel: string
    isGoal: boolean
  } | null
  winnerTeam: TeamId | null
  seq: number
}

export interface RoomSnapshot {
  code: string
  sportId: OnlineSportId
  footballMode: OnlineFootballMode
  mode: RoomMode
  roundsPerTeam: number
  status: RoomStatus
  hostId: string
  players: RoomPlayer[]
  footballMatch: FootballMatchState | null
  penaltyMatch: PenaltyMatchState | null
  buttonSoccerMatch: ButtonSoccerMatchState | null
  scoreHeroMatch: ScoreHeroMatchState | null
  headBallMatch: HeadBallMatchState | null
  dribbleRushMatch: DribbleRushMatchState | null
  fencingMatch: FencingMatchState | null
}

export interface OnlineFootballModeMeta {
  id: OnlineFootballMode
  name: string
  shortName: string
  icon: string
  accent: string
  badge: string
  description: string
  roundsLabel: string
  roundsUnit: string
  allowedRounds: number[]
  defaultRounds: number
}

export const ONLINE_FOOTBALL_MODES: OnlineFootballModeMeta[] = [
  {
    id: 'freekicks',
    name: 'Faltas & Goleiro',
    shortName: 'Faltas',
    icon: '⚡',
    accent: '#38bdf8',
    badge: 'CLÁSSICO',
    description: 'Chutes e defesas alternados com barreira real e efeito Roberto Carlos.',
    roundsLabel: 'Cobranças por time',
    roundsUnit: 'cob.',
    allowedRounds: [3, 5, 7],
    defaultRounds: 5,
  },
  {
    id: 'penalties',
    name: 'Disputa de Pênaltis',
    shortName: 'Pênaltis',
    icon: '🥅',
    accent: '#facc15',
    badge: 'NOVO',
    description: 'Cobrança 3D a 11m (Colocado, Bomba e Cavadinha) + defesa com duas luvas!',
    roundsLabel: 'Pênaltis por time',
    roundsUnit: 'pên.',
    allowedRounds: [3, 5, 7],
    defaultRounds: 5,
  },
  {
    id: 'button_soccer',
    name: 'Futebol de Botão',
    shortName: 'Botão',
    icon: '🔵',
    accent: '#fb923c',
    badge: 'NOVO',
    description: 'Mesa 5×5 com PODERES (Turbo, Gigante, Imã e Gelo) e estilingue ao vivo!',
    roundsLabel: 'Gols para vencer',
    roundsUnit: 'gols',
    allowedRounds: [2, 3, 5],
    defaultRounds: 3,
  },
  {
    id: 'score_hero',
    name: 'Jogada de Mestre',
    shortName: 'Jogada',
    icon: '⭐',
    accent: '#22d3ee',
    badge: 'NOVO',
    description: 'Duelo tático ao vivo! Velocidade + Beleza do Gol (tabelas, curva e gaveta)!',
    roundsLabel: 'Fases no duelo',
    roundsUnit: 'fases',
    allowedRounds: [3, 5, 7],
    defaultRounds: 5,
  },
  {
    id: 'head_ball',
    name: 'Cabeçudinhos 2D',
    shortName: 'Cabeçudos',
    icon: '🗣️',
    accent: '#f43f5e',
    badge: 'VIRAL',
    description: 'Tempo real frenético com Super Chute, Gelo e Gol Gigante + Gol de Ouro!',
    roundsLabel: 'Duração da partida',
    roundsUnit: 'seg',
    allowedRounds: [45, 60, 90],
    defaultRounds: 60,
  },
  {
    id: 'dribble_rush',
    name: 'Drible & Arrancada',
    shortName: 'Drible',
    icon: '🏃',
    accent: '#a78bfa',
    badge: 'VIRAL',
    description: 'Ataque vs Defesa ao vivo! Finte o marcador e finalize no canto!',
    roundsLabel: 'Ataques por time',
    roundsUnit: 'ataq.',
    allowedRounds: [3, 5, 7],
    defaultRounds: 5,
  },
]

export function getOnlineFootballModeMeta(mode: OnlineFootballMode | undefined): OnlineFootballModeMeta {
  return ONLINE_FOOTBALL_MODES.find((m) => m.id === mode) ?? ONLINE_FOOTBALL_MODES[0]
}

export const CLIENT_ONLINE_SPORTS: OnlineSportMeta[] = [
  {
    id: 'football',
    name: 'Arena de Futebol (6 Modos)',
    shortName: 'Futebol',
    available: true,
    modes: ['1v1', '2v2'],
    description: 'Faltas, Pênaltis, Botão, Jogada de Mestre, Cabeçudinhos e Drible!',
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
