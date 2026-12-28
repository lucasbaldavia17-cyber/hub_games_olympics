export const PISTE_HALF = 7.0
export const ENGARDE_X = 2.0
export const LUNGE_REACH = 3.35
export const FEINT_REACH = 3.15
export const STEP_DIST = 0.85
export const MIN_GAP = 1.15

export const ONLINE_LUNGE_WINDUP_MS = 520
export const ONLINE_FEINT_WINDUP_MS = 580
export const PARRY_ACTIVE_MS = 380
export const RECOVERY_MS = 520

export type FencingAction = 'lunge' | 'parry' | 'feint'

export type FencingPhase = 'engarde' | 'fighting' | 'clash_pause' | 'match_over'

export type FencingClashOutcome =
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

export interface FencingClashResult {
  outcome: FencingClashOutcome
  addA: number
  addB: number
  label: string
  sublabel: string
  lampA: 'green' | 'white' | 'off'
  lampB: 'red' | 'white' | 'off'
  resetsToEngarde: boolean
  isSpark: boolean
  pushback: number
}

export interface FencerRenderState {
  x: number
  facing: 1 | -1
  action: FencingAction | 'windup_lunge' | 'windup_feint' | 'vulnerable' | 'idle' | 'hit' | 'step' | 'celebrate'
  animTimer: number
  windupProgress: number
  countryCode: string
  primaryColor: string
  secondaryColor: string
  name: string
  isLocal?: boolean
  hitFlash: number
  lampColor: 'green' | 'red' | 'white' | 'off'
}

export interface SparkParticle {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  life: number
  maxLife: number
  size: number
}

export interface FencingTournamentStage {
  index: number
  name: string
  opponentCode: string
  targetTouches: number
  aiSkill: number
  bonusPts: number
}

export const FENCING_TOURNAMENT_STAGES: FencingTournamentStage[] = [
  { index: 0, name: 'Oitavas de Final', opponentCode: 'ESP', targetTouches: 5, aiSkill: 0.34, bonusPts: 400 },
  { index: 1, name: 'Quartas de Final', opponentCode: 'ITA', targetTouches: 5, aiSkill: 0.5, bonusPts: 650 },
  { index: 2, name: 'Semifinal', opponentCode: 'JPN', targetTouches: 7, aiSkill: 0.66, bonusPts: 1000 },
  { index: 3, name: 'Final • Grand Palais', opponentCode: 'FRA', targetTouches: 10, aiSkill: 0.8, bonusPts: 1600 },
]
