export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface Vec2 {
  x: number
  y: number
}

export type KickType = 'placed' | 'trivela' | 'knuckleball' | 'chip' | 'low_driven'

export type ControlMode = 'classic' | 'swipe'

export type GameMode = 'cups' | 'targets' | 'practice'

export type SituationType = 'direct' | 'close_wall' | 'long_range' | 'cross' | 'tight_angle'

export type TacticalRating = 'masterclass' | 'smart' | 'neutral' | 'poor'

export type GamePhase =
  | 'title'
  | 'aiming'
  | 'runup'
  | 'flying'
  | 'result'
  | 'stage_clear'
  | 'cup_won'
  | 'game_over'

export type ClassicStep = 0 | 1 | 2 // 0: Direção, 1: Altura/Força, 2: Curva/Efeito

export type SkyTheme = 'day' | 'sunset' | 'twilight' | 'night'

export type WallJumpMode = 'always' | 'random' | 'never'

export interface Wind {
  speed: number // m/s (0..12)
  angleDeg: number // 0 = tailwind (towards goal), 90 = right crosswind (+x), -90 = left (-x), 180 = headwind
  ax: number // lateral wind accel
  az: number // depth wind accel
}

export interface TacticalEvaluation {
  rating: TacticalRating
  synergyScore: number // -0.6 .. +1.15
  title: string
  reason: string
  precisionBonus: number // >0 mais preciso, <0 mais impreciso
  keeperDelayMod: number // em segundos (positivo atrasa o goleiro)
  finishQuality: number // 0.6 .. 1.15 para finalização de companheiros
  bonusPoints: number
}

export interface Teammate {
  id: string
  jerseyNumber: number
  role: 'striker' | 'winger'
  startX: number
  startZ: number
  targetX: number
  targetZ: number
  x: number
  y: number
  z: number
  jumpY: number
  jumpVel: number
  runProgress: number
  finishType: 'header' | 'volley' | 'tap_in' | null
  hasFinished: boolean
  hitFlash: number
}

export interface BoxMarker {
  id: string
  startX: number
  startZ: number
  targetX: number
  targetZ: number
  x: number
  z: number
  jumpY: number
  jumpVel: number
  jerseyNumber: number
  hitFlash: number
}

export interface KickProfile {
  id: KickType
  name: string
  shortName: string
  hotkey: string
  color: string
  accent: string
  description: string
  tip: string
  speedRange: [number, number]
  loftBias: number
  magnusMultiplier: number
  windSensitivity: number
  dipStrength: number
  knuckleWobble: number
  maxHeightCap?: number
  keeperDelayBonus: number
}

export interface StageConfig {
  id: string
  name: string
  cupIndex: number
  stageIndex: number
  situation: SituationType
  ballPos: { x: number; z: number }
  wallCount: number
  wallJumpChance: number
  keeperSkill: number // 0.35 .. 0.95
  windRange: [number, number]
  skyTheme: SkyTheme
  attempts: number
  goalsRequired: number
}

export interface CupConfig {
  id: string
  name: string
  subtitle: string
  trophyColor: string
  skyTheme: SkyTheme
  stages: StageConfig[]
}

export interface TrailPoint {
  x: number
  y: number
  z: number
  alpha: number
  kickType: KickType
}

export interface BallState {
  pos: Vec3
  vel: Vec3
  startZ?: number // z inicial da cobrança para calcular o terço do trajeto
  wallZ?: number // z da barreira para iniciar a curva apenas após ultrapassá-la
  spinX: number // topspin/backspin (rad/s visual/lift)
  spinY: number // sidespin (+ bends right, - bends left)
  rotAngle: number
  rotAxis: number
  kickType: KickType
  active: boolean
  time: number
  knucklePhase: number
  touchedPost: boolean
  touchedKeeper: boolean
  touchedWall: boolean
  touchedTeammate: boolean
  teammateFinishType: 'header' | 'volley' | 'tap_in' | null
  touchedMarker: boolean
  bounced: boolean
  passedUnderWall: boolean
  passedOverWall: boolean
  peakY: number
  trail: TrailPoint[]
}

export interface WallDefender {
  x: number
  z: number
  width: number
  height: number
  jumpY: number
  jumpVel: number
  willJump: boolean
  jumpDelay: number
  hasJumped: boolean
  jerseyNumber: number
  hitFlash: number
  lean: number
}

export interface GoalkeeperState {
  x: number
  y: number
  z: number
  startX: number
  targetX: number
  targetY: number
  diveProgress: number
  diving: boolean
  diveDir: -1 | 0 | 1
  diveHeight: 'low' | 'mid' | 'high'
  reactionTimer: number
  reacted: boolean
  reachX: number
  reachY: number
  leanBias: number
  gloveFlash: number
  predictedX: number
  predictedY: number
  skill: number
}

export interface TargetBullseye {
  id: string
  x: number
  y: number
  radius: number
  points: number
  hit: boolean
  pulse: number
  hitTimer: number
}

export interface NetRipple {
  x: number
  y: number
  z: number
  side: 'back' | 'left' | 'right' | 'top'
  age: number
  strength: number
}

export interface Particle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  color: string
  size: number
  life: number
  maxLife: number
  gravity: number
  shape: 'circle' | 'spark' | 'confetti'
  rot: number
  vRot: number
}

export interface ShotResult {
  outcome: 'goal' | 'saved' | 'wall' | 'post' | 'miss' | 'cleared'
  label: string
  sublabel: string
  points: number
  isTopCorner: boolean
  isUnderWall: boolean
  speedKmh: number
  tactical: TacticalEvaluation
  assistedByTeammate?: boolean
  finishType?: 'header' | 'volley' | 'tap_in'
  targetHitPoints?: number
}

export interface GameStats {
  goals: number
  crossbars: number
  streak: number
  bestStreak: number
  cupsWon: number
  score: number
  highScore: number
  totalShots: number
}

export interface PracticeSettings {
  situation: SituationType
  distance: number // 10..35
  angleX: number // -15..15
  wallCount: number // 0..5
  wallJumpMode: WallJumpMode
  windSpeed: number // 0..11
  windAngleDeg: number // -180..180
  keeperSkill: number // 0.35..0.95
  skyTheme: SkyTheme
}

export interface Camera {
  pos: Vec3
  forward: Vec3
  right: Vec3
  up: Vec3
  focalLength: number
}

export interface ProjectedPoint {
  x: number
  y: number
  scale: number
  depth: number
  visible: boolean
}

export interface ClassicState {
  step: ClassicStep
  aimValue: number // -AIM_MAX .. +AIM_MAX
  aimDir: 1 | -1
  powerValue: number // 0 .. 1
  powerDir: 1 | -1
  curveValue: number // -1 .. +1
  curveDir: 1 | -1
  lockedAim: boolean
  lockedPower: boolean
  lockedCurve: boolean
}

export interface SwipePreviewState {
  active: boolean
  startX: number
  startY: number
  currX: number
  currY: number
  points: Array<{ x: number; y: number }>
  aimNorm: number
  heightNorm: number
  curveNorm: number
  powerPct: number
}

export interface GameSnapshot {
  phase: GamePhase
  gameMode: GameMode
  controlMode: ControlMode
  kickType: KickType
  classicStep: ClassicStep
  wind: Wind
  stage: StageConfig
  cup: CupConfig
  cupIndex: number
  stageIndex: number
  attemptsLeft: number
  stageGoals: number
  stageGoalsRequired: number
  stats: GameStats
  lastResult: ShotResult | null
  muted: boolean
  targetsRemaining: number
  targetsRound: number
  practice: PracticeSettings
  wallJumpWarning: boolean
  hasUsedSwipe: boolean
  ballDistance: number
  lastCurveHint: string
  situation: SituationType
  situationLabel: string
  situationHint: string
  recommendedKicks: KickType[]
  teammatesCount: number
}
