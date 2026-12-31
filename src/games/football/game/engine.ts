import { soundEngine } from './audio'
import {
  AIM_MAX,
  BALL_RADIUS,
  CUPS,
  DEFAULT_PRACTICE,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  KICK_ORDER,
  KICK_PROFILES,
  SESSION_STORAGE_KEY,
  STATS_STORAGE_KEY,
} from './constants'
import {
  computeLaunchParams,
  createGoalkeeper,
  createTeammatesAndMarkers,
  createWallDefenders,
  createWind,
  simulatePreviewCurve,
  stepPhysics,
} from './physics'
import { aimTargetFromNormalized, createCamera, projectPoint } from './projection'
import { renderFrame } from './renderer'
import { evaluateTacticalCombo, getRecommendedKicks, SITUATION_META } from './tactics'
import type {
  BallState,
  BoxMarker,
  ClassicState,
  ControlMode,
  GameMode,
  GamePhase,
  GameSnapshot,
  GameStats,
  GoalkeeperState,
  KickType,
  NetRipple,
  Particle,
  PracticeSettings,
  ShotResult,
  SituationType,
  StageConfig,
  SwipePreviewState,
  TacticalEvaluation,
  TargetBullseye,
  Teammate,
  Vec3,
  WallDefender,
  Wind,
} from './types'

type SnapshotListener = (snap: GameSnapshot) => void

const DEFAULT_TACTICAL: TacticalEvaluation = {
  rating: 'neutral',
  synergyScore: 0,
  title: 'Cobrança Equilibrada',
  reason: 'Escolha razoável para a posição',
  precisionBonus: 0,
  keeperDelayMod: 0,
  finishQuality: 0.95,
  bonusPoints: 20,
}

function loadStats(): GameStats {
  try {
    const raw = localStorage.getItem(STATS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameStats>
      return {
        goals: parsed.goals ?? 0,
        crossbars: parsed.crossbars ?? 0,
        streak: 0,
        bestStreak: parsed.bestStreak ?? 0,
        cupsWon: parsed.cupsWon ?? 0,
        score: 0,
        highScore: parsed.highScore ?? 0,
        totalShots: parsed.totalShots ?? 0,
      }
    }
  } catch {
    // ignora erro de leitura
  }
  return {
    goals: 0,
    crossbars: 0,
    streak: 0,
    bestStreak: 0,
    cupsWon: 0,
    score: 0,
    highScore: 0,
    totalShots: 0,
  }
}

function saveStats(stats: GameStats): void {
  try {
    localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats))
  } catch {
    // ignora erro
  }
}

interface SavedFootballSession {
  phase: 'aiming' | 'stage_clear' | 'cup_won' | 'game_over'
  gameMode: GameMode
  controlMode: ControlMode
  kickType: KickType
  cupIndex: number
  stageIndex: number
  attemptsLeft: number
  stageGoals: number
  targetsRound: number
  practice: PracticeSettings
  score: number
  streak: number
  wind: Wind
  ballStart: { x: number; z: number }
  targets: TargetBullseye[]
  recentShotZones: number[]
}

function loadSession(): SavedFootballSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedFootballSession>
    if (!parsed.gameMode || typeof parsed.cupIndex !== 'number' || typeof parsed.stageIndex !== 'number') {
      return null
    }
    return parsed as SavedFootballSession
  } catch {
    return null
  }
}

export class GameEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private onSnapshot: SnapshotListener
  private rafId: number | null = null
  private lastTs = 0
  private width = 1280
  private height = 720
  private dpr = 1
  private time = 0

  // Estado principal
  private phase: GamePhase = 'title'
  private gameMode: GameMode = 'cups'
  private controlMode: ControlMode = 'classic'
  private kickType: KickType = 'placed'
  private cupIndex = 0
  private stageIndex = 0
  private practice: PracticeSettings = { ...DEFAULT_PRACTICE }

  private stats: GameStats = loadStats()
  private attemptsLeft = 5
  private stageGoals = 0
  private lastResult: ShotResult | null = null
  private lastShotSpeedKmh = 0
  private shotResolved = false
  private goalScoredThisShot = false
  private shotTimer = 0
  private runupProgress = 0
  private strikerFollowThrough = 0
  private pendingLaunch: {
    aimNorm: number
    heightNorm: number
    curveNorm: number
  } | null = null
  private recentShotZones: number[] = [] // -1 esquerda, 0 meio, +1 direita
  private lastCurveHint = ''
  private currentTactical: TacticalEvaluation = { ...DEFAULT_TACTICAL }
  private lastHeaderBy: number | null = null

  // Alvos (modo targets)
  private targets: TargetBullseye[] = []
  private targetsRound = 1
  private targetHitPointsThisShot = 0

  // Entidades 3D
  private ballStart = { x: 0.4, z: 19.5 }
  private ball: BallState
  private wall: WallDefender[] = []
  private teammates: Teammate[] = []
  private markers: BoxMarker[] = []
  private keeper: GoalkeeperState
  private wind: Wind = createWind(1.5, 90)
  private ripples: NetRipple[] = []
  private particles: Particle[] = []

  // Câmera e juice
  private shakeMag = 0
  private crowdExcitement = 0
  private slowMoTimer = 0
  private zoomBoost = 1

  // Controles clássicos (3 barras — sem zona dourada artificial!)
  private classic: ClassicState = {
    step: 0,
    aimValue: 0,
    aimDir: 1,
    powerValue: 0.5,
    powerDir: 1,
    curveValue: 0,
    curveDir: 1,
    lockedAim: false,
    lockedPower: false,
    lockedCurve: false,
  }

  // Controle por arraste (Swipe)
  private hasUsedSwipe = false
  private dragRawPath: Array<{ x: number; y: number }> = []
  private swipe: SwipePreviewState = {
    active: false,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0,
    points: [],
    aimNorm: 0,
    heightNorm: 0.5,
    curveNorm: 0,
    powerPct: 0,
  }

  constructor(canvas: HTMLCanvasElement, onSnapshot: SnapshotListener) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D indisponível')
    this.ctx = ctx
    this.onSnapshot = onSnapshot

    this.ball = this.makeFreshBall()
    this.keeper = createGoalkeeper(this.ballStart, 0.5, [], 'direct')
    if (!this.restoreSession()) {
      this.setupCurrentStage(false)
    }
    this.bindEvents()
    this.resize()
    this.emitSnapshot()
  }

  public start(): void {
    if (this.rafId !== null) return
    this.lastTs = performance.now()
    const tick = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000))
      this.lastTs = ts
      this.update(rawDt)
      this.render()
      this.rafId = requestAnimationFrame(tick)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    window.removeEventListener('resize', this.handleResize)
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('pagehide', this.handlePageHide)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown)
    window.removeEventListener('pointermove', this.handlePointerMove)
    window.removeEventListener('pointerup', this.handlePointerUp)
    window.removeEventListener('pointercancel', this.handlePointerUp)
  }

  // --- API pública chamada pela UI React ---

  public startGame(mode: GameMode, cupIdx = 0): void {
    soundEngine.unlock()
    soundEngine.playWhistle()
    this.gameMode = mode
    this.cupIndex = Math.max(0, Math.min(CUPS.length - 1, cupIdx))
    this.stageIndex = 0
    this.stats.score = 0
    this.stats.streak = 0
    this.recentShotZones = []
    this.targetsRound = 1
    this.lastResult = null
    this.setupCurrentStage(true)
    this.phase = 'aiming'
    this.emitSnapshot()
  }

  public goToTitle(): void {
    this.clearSession()
    this.phase = 'title'
    this.lastResult = null
    this.swipe.active = false
    this.setupCurrentStage(false)
    this.emitSnapshot()
  }

  public setControlMode(mode: ControlMode): void {
    soundEngine.unlock()
    soundEngine.playTick(760)
    this.controlMode = mode
    this.swipe.active = false
    this.resetClassicMeters()
    this.emitSnapshot()
  }

  public setKickType(type: KickType): void {
    soundEngine.unlock()
    soundEngine.playTick(620 + KICK_ORDER.indexOf(type) * 55)
    this.kickType = type
    this.emitSnapshot()
  }

  public toggleMute(): void {
    soundEngine.toggleMute()
    this.emitSnapshot()
  }

  public nextShot(): void {
    if (this.phase !== 'result') return
    soundEngine.unlock()
    soundEngine.playTick(740)

    if (this.gameMode === 'practice') {
      this.resetBallForNextShot(false)
      this.phase = 'aiming'
      this.emitSnapshot()
      return
    }

    if (this.gameMode === 'targets') {
      const remaining = this.targets.filter((t) => !t.hit).length
      if (remaining === 0) {
        this.targetsRound++
        this.attemptsLeft = 6
        this.spawnTargets()
        this.randomizeStageSpotForTargets()
      } else if (this.attemptsLeft <= 0) {
        this.phase = 'game_over'
        this.emitSnapshot()
        return
      }
      this.resetBallForNextShot(false)
      this.phase = 'aiming'
      this.emitSnapshot()
      return
    }

    // Modo Copas
    const stage = this.getActiveStage()
    if (this.stageGoals >= stage.goalsRequired) {
      if (this.stageIndex >= CUPS[this.cupIndex].stages.length - 1) {
        this.stats.cupsWon++
        this.stats.score += 1000
        if (this.stats.score > this.stats.highScore) this.stats.highScore = this.stats.score
        saveStats(this.stats)
        this.spawnConfetti(60)
        soundEngine.playGoalCheer(true)
        this.phase = 'cup_won'
      } else {
        this.spawnConfetti(28)
        this.phase = 'stage_clear'
      }
      this.emitSnapshot()
      return
    }

    if (this.attemptsLeft <= 0) {
      this.phase = 'game_over'
      this.emitSnapshot()
      return
    }

    this.resetBallForNextShot(false)
    this.phase = 'aiming'
    this.emitSnapshot()
  }

  public advanceStage(): void {
    soundEngine.unlock()
    soundEngine.playWhistle()
    if (this.phase === 'cup_won') {
      if (this.cupIndex < CUPS.length - 1) {
        this.cupIndex++
      } else {
        this.cupIndex = 0
      }
      this.stageIndex = 0
    } else if (this.phase === 'stage_clear') {
      this.stageIndex++
    }
    this.setupCurrentStage(true)
    this.phase = 'aiming'
    this.emitSnapshot()
  }

  public retryStage(): void {
    soundEngine.unlock()
    soundEngine.playWhistle()
    if (this.gameMode === 'targets') {
      this.targetsRound = 1
      this.stats.score = 0
      this.stats.streak = 0
    }
    this.setupCurrentStage(true)
    this.phase = 'aiming'
    this.emitSnapshot()
  }

  public updatePracticeSettings(patch: Partial<PracticeSettings>): void {
    const prevSit = this.practice.situation
    let next: PracticeSettings = { ...this.practice, ...patch }

    // Aplica preset inteligente quando o jogador muda a situação no Treino Livre
    if (patch.situation && patch.situation !== prevSit) {
      const presets: Record<SituationType, Partial<PracticeSettings>> = {
        direct: { distance: 21, angleX: 2.5, wallCount: 4, wallJumpMode: 'random' },
        close_wall: { distance: 17, angleX: -1.5, wallCount: 4, wallJumpMode: 'always' },
        long_range: { distance: 31, angleX: 1.5, wallCount: 3, wallJumpMode: 'random' },
        cross: { distance: 18, angleX: 12, wallCount: 2, wallJumpMode: 'never' },
        tight_angle: { distance: 11, angleX: -10, wallCount: 2, wallJumpMode: 'random' },
      }
      next = { ...next, ...presets[patch.situation] }
    }

    this.practice = next
    if (this.gameMode === 'practice') {
      this.setupCurrentStage(false)
      if (this.phase !== 'aiming') {
        this.phase = 'aiming'
      }
      this.emitSnapshot()
    }
  }

  public resetPracticeShot(): void {
    if (this.gameMode !== 'practice') return
    this.resetBallForNextShot(false)
    this.phase = 'aiming'
    this.emitSnapshot()
  }

  public triggerClassicAction(): void {
    if (this.phase === 'result') {
      this.nextShot()
      return
    }
    if (this.phase !== 'aiming' || this.controlMode !== 'classic') return

    soundEngine.unlock()
    if (this.classic.step === 0) {
      this.classic.lockedAim = true
      this.classic.step = 1
      soundEngine.playTick(680)
    } else if (this.classic.step === 1) {
      this.classic.lockedPower = true
      this.classic.step = 2
      soundEngine.playTick(720)
    } else {
      this.classic.lockedCurve = true
      this.beginRunup(this.classic.aimValue, this.classic.powerValue, this.classic.curveValue)
    }
    this.emitSnapshot()
  }

  // --- Lógica interna ---

  private getActiveStage(): StageConfig {
    if (this.gameMode === 'practice') {
      return {
        id: 'practice',
        name: SITUATION_META[this.practice.situation].label,
        cupIndex: 0,
        stageIndex: 0,
        situation: this.practice.situation,
        ballPos: { x: this.practice.angleX, z: this.practice.distance },
        wallCount: this.practice.wallCount,
        wallJumpChance:
          this.practice.wallJumpMode === 'always'
            ? 1.0
            : this.practice.wallJumpMode === 'never'
            ? 0.0
            : 0.55,
        keeperSkill: this.practice.keeperSkill,
        windRange: [this.practice.windSpeed, this.practice.windSpeed],
        skyTheme: this.practice.skyTheme,
        attempts: 99,
        goalsRequired: 99,
      }
    }

    if (this.gameMode === 'targets') {
      const cycle: SituationType[] = ['direct', 'close_wall', 'long_range', 'tight_angle']
      const sit = cycle[(this.targetsRound - 1) % cycle.length]
      return {
        id: `targets-${this.targetsRound}`,
        name: `Rodada de Alvos #${this.targetsRound}`,
        cupIndex: 2,
        stageIndex: this.targetsRound - 1,
        situation: sit,
        ballPos: { x: this.ballStart.x, z: this.ballStart.z },
        wallCount: sit === 'tight_angle' ? 2 : Math.min(4, 2 + Math.floor((this.targetsRound - 1) / 2)),
        wallJumpChance: Math.min(0.85, 0.35 + this.targetsRound * 0.1),
        keeperSkill: Math.min(0.78, 0.28 + (this.targetsRound - 1) * 0.08),
        windRange: [1.5, Math.min(8.5, 2.5 + this.targetsRound * 1.1)],
        skyTheme: this.targetsRound % 2 === 0 ? 'night' : 'sunset',
        attempts: 6,
        goalsRequired: 3,
      }
    }

    return CUPS[this.cupIndex].stages[this.stageIndex]
  }

  private setupCurrentStage(fullReset: boolean): void {
    const stage = this.getActiveStage()
    if (this.gameMode === 'targets' && fullReset) {
      this.randomizeStageSpotForTargets()
      this.spawnTargets()
      this.attemptsLeft = 6
      this.stageGoals = 0
    } else if (fullReset) {
      this.ballStart = { ...stage.ballPos }
      this.attemptsLeft = stage.attempts
      this.stageGoals = 0
      this.targets = []
    } else if (this.gameMode === 'practice') {
      this.ballStart = { x: this.practice.angleX, z: this.practice.distance }
      this.targets = []
    } else {
      this.ballStart = { ...stage.ballPos }
    }

    this.resetBallForNextShot(true)
  }

  private randomizeStageSpotForTargets(): void {
    const cycle: SituationType[] = ['direct', 'close_wall', 'long_range', 'tight_angle']
    const sit = cycle[(this.targetsRound - 1) % cycle.length]
    const side = Math.random() > 0.5 ? 1 : -1
    if (sit === 'long_range') {
      this.ballStart = { x: side * (1.2 + Math.random() * 2.5), z: 28 + Math.random() * 4.5 }
    } else if (sit === 'close_wall') {
      this.ballStart = { x: side * (0.8 + Math.random() * 2.0), z: 16.8 + Math.random() * 1.8 }
    } else if (sit === 'tight_angle') {
      this.ballStart = { x: side * (9.2 + Math.random() * 2.0), z: 10.5 + Math.random() * 2.0 }
    } else {
      this.ballStart = { x: side * (1.5 + Math.random() * 4.5), z: 19.5 + Math.random() * 4.0 }
    }
  }

  private spawnTargets(): void {
    this.targets = [
      { id: 'tl', x: -GOAL_HALF_W + 0.72, y: GOAL_HEIGHT - 0.6, radius: 0.56, points: 350, hit: false, pulse: 0, hitTimer: 0 },
      { id: 'tr', x: GOAL_HALF_W - 0.72, y: GOAL_HEIGHT - 0.6, radius: 0.56, points: 350, hit: false, pulse: 1.5, hitTimer: 0 },
      { id: 'bl', x: -GOAL_HALF_W + 0.85, y: 0.62, radius: 0.58, points: 250, hit: false, pulse: 3.1, hitTimer: 0 },
      { id: 'br', x: GOAL_HALF_W - 0.85, y: 0.62, radius: 0.58, points: 250, hit: false, pulse: 4.4, hitTimer: 0 },
    ]
  }

  private resetBallForNextShot(rerollWind: boolean): void {
    const stage = this.getActiveStage()
    if (this.gameMode === 'practice') {
      this.wind = createWind(this.practice.windSpeed, this.practice.windAngleDeg)
    } else if (rerollWind || this.wind.speed === 0) {
      const [wMin, wMax] = stage.windRange
      const spd = wMin + Math.random() * (wMax - wMin)
      const angle = (Math.random() * 2 - 1) * 145
      this.wind = createWind(Math.round(spd * 10) / 10, Math.round(angle))
    } else if (this.gameMode === 'cups') {
      const [wMin, wMax] = stage.windRange
      const spd = Math.max(wMin, Math.min(wMax, this.wind.speed + (Math.random() - 0.5) * 1.6))
      const angle = this.wind.angleDeg + (Math.random() - 0.5) * 28
      this.wind = createWind(Math.round(spd * 10) / 10, Math.round(angle))
    }

    this.ball = this.makeFreshBall()
    this.wall = createWallDefenders(this.ballStart, stage.wallCount, stage.wallJumpChance)
    const boxActors = createTeammatesAndMarkers(stage.situation, this.ballStart)
    this.teammates = boxActors.teammates
    this.markers = boxActors.markers
    this.keeper = createGoalkeeper(this.ballStart, stage.keeperSkill, this.recentShotZones, stage.situation)
    this.ripples = []
    this.shotResolved = false
    this.goalScoredThisShot = false
    this.shotTimer = 0
    this.runupProgress = 0
    this.strikerFollowThrough = 0
    this.pendingLaunch = null
    this.slowMoTimer = 0
    this.zoomBoost = 1
    this.crowdExcitement = Math.max(0, this.crowdExcitement * 0.4)
    this.targetHitPointsThisShot = 0
    this.lastResult = null
    this.lastHeaderBy = null
    this.currentTactical = { ...DEFAULT_TACTICAL }
    this.resetClassicMeters()
  }

  private makeFreshBall(): BallState {
    const wallZ =
      this.wall.length > 0
        ? this.wall.reduce((sum, d) => sum + d.z, 0) / this.wall.length
        : undefined
    return {
      pos: { x: this.ballStart.x, y: BALL_RADIUS, z: this.ballStart.z },
      vel: { x: 0, y: 0, z: 0 },
      startZ: this.ballStart.z,
      wallZ,
      spinX: 0,
      spinY: 0,
      rotAngle: 0,
      rotAxis: 0,
      kickType: this.kickType,
      active: false,
      time: 0,
      knucklePhase: 0,
      touchedPost: false,
      touchedKeeper: false,
      touchedWall: false,
      touchedTeammate: false,
      teammateFinishType: null,
      touchedMarker: false,
      bounced: false,
      passedUnderWall: false,
      passedOverWall: false,
      peakY: BALL_RADIUS,
      trail: [],
    }
  }

  private resetClassicMeters(): void {
    this.classic.step = 0
    this.classic.aimValue = 0
    this.classic.aimDir = 1
    this.classic.powerValue = 0.35
    this.classic.powerDir = 1
    this.classic.curveValue = 0
    this.classic.curveDir = 1
    this.classic.lockedAim = false
    this.classic.lockedPower = false
    this.classic.lockedCurve = false
  }

  private beginRunup(aimNorm: number, heightNorm: number, curveNorm: number): void {
    this.pendingLaunch = { aimNorm, heightNorm, curveNorm }
    this.phase = 'runup'
    this.runupProgress = 0
    this.swipe.active = false
    this.emitSnapshot()
  }

  private executeKick(): void {
    if (!this.pendingLaunch) return
    const { aimNorm, heightNorm, curveNorm } = this.pendingLaunch
    this.pendingLaunch = null

    const stage = this.getActiveStage()
    const target3D = aimTargetFromNormalized(aimNorm, heightNorm, stage.situation, this.ballStart)
    const aimingAtTeammate =
      this.teammates.length > 0 &&
      (target3D.z > 2.2 ||
        this.teammates.some((tm) => Math.hypot(target3D.x - tm.targetX, target3D.z - tm.targetZ) < 3.8))

    const tactical = evaluateTacticalCombo({
      situation: stage.situation,
      kickType: this.kickType,
      aimNorm,
      heightNorm,
      curveNorm,
      ballStart: this.ballStart,
      wind: this.wind,
      wallCount: stage.wallCount,
      wallJumpChance: stage.wallJumpChance,
      aimingAtTeammate,
    })
    this.currentTactical = tactical

    const launch = computeLaunchParams(
      this.kickType,
      aimNorm,
      heightNorm,
      curveNorm,
      tactical,
      stage.situation,
      this.ballStart
    )

    this.ball = this.makeFreshBall()
    this.ball.vel = { ...launch.vel }
    this.ball.spinX = launch.spinX
    this.ball.spinY = launch.spinY
    this.ball.knucklePhase = launch.knucklePhase
    this.ball.active = true
    this.lastShotSpeedKmh = launch.speedKmh
    this.shotTimer = 0
    this.shotResolved = false
    this.goalScoredThisShot = false
    this.lastHeaderBy = null
    this.stats.totalShots++

    const zone = aimNorm < -0.25 ? -1 : aimNorm > 0.25 ? 1 : 0
    this.recentShotZones.push(zone)
    if (this.recentShotZones.length > 4) this.recentShotZones.shift()

    this.lastCurveHint = KICK_PROFILES[this.kickType].shortName

    soundEngine.playKick(this.kickType, tactical.rating === 'masterclass')
    this.spawnTurfSpray({ x: this.ballStart.x, y: 0.08, z: this.ballStart.z }, tactical.rating === 'masterclass' ? 14 : 8)
    this.shakeMag = Math.max(this.shakeMag, tactical.rating === 'masterclass' ? 0.085 : 0.04)

    this.phase = 'flying'
    this.emitSnapshot()
  }

  private update(rawDt: number): void {
    this.time += rawDt
    this.crowdExcitement = Math.max(0, this.crowdExcitement - rawDt * 0.25)
    this.shakeMag = Math.max(0, this.shakeMag - rawDt * 0.42)

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += rawDt
      if (this.ripples[i].age > 1.3) this.ripples.splice(i, 1)
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= rawDt
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      p.vy -= p.gravity * rawDt
      p.x += p.vx * rawDt
      p.y += p.vy * rawDt
      p.z += p.vz * rawDt
      p.rot += p.vRot * rawDt
      if (p.y < 0.02 && p.shape !== 'confetti') {
        p.y = 0.02
        p.vy *= -0.35
        p.vx *= 0.7
      }
    }
    for (const t of this.targets) {
      if (t.hit && t.hitTimer > 0) {
        t.hitTimer = Math.max(0, t.hitTimer - rawDt * 1.4)
      }
    }

    let timeScale = 1
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt)
      timeScale = 0.36
      this.zoomBoost += (1.13 - this.zoomBoost) * Math.min(1, rawDt * 5)
    } else {
      this.zoomBoost += (1.0 - this.zoomBoost) * Math.min(1, rawDt * 3.5)
    }

    const dt = rawDt * timeScale

    // Atualiza medidores oscilantes do modo clássico
    if (this.phase === 'aiming' && this.controlMode === 'classic') {
      const difficultySpeed = 1 + Math.min(0.45, this.cupIndex * 0.14)
      if (this.classic.step === 0) {
        this.classic.aimValue += this.classic.aimDir * rawDt * 1.95 * difficultySpeed
        if (this.classic.aimValue >= AIM_MAX) {
          this.classic.aimValue = AIM_MAX
          this.classic.aimDir = -1
        } else if (this.classic.aimValue <= -AIM_MAX) {
          this.classic.aimValue = -AIM_MAX
          this.classic.aimDir = 1
        }
      } else if (this.classic.step === 1) {
        this.classic.powerValue += this.classic.powerDir * rawDt * 1.05 * difficultySpeed
        if (this.classic.powerValue >= 1) {
          this.classic.powerValue = 1
          this.classic.powerDir = -1
        } else if (this.classic.powerValue <= 0) {
          this.classic.powerValue = 0
          this.classic.powerDir = 1
        }
      } else if (this.classic.step === 2) {
        this.classic.curveValue += this.classic.curveDir * rawDt * 1.45 * difficultySpeed
        if (this.classic.curveValue >= 1) {
          this.classic.curveValue = 1
          this.classic.curveDir = -1
        } else if (this.classic.curveValue <= -1) {
          this.classic.curveValue = -1
          this.classic.curveDir = 1
        }
      }
    }

    if (this.phase === 'runup') {
      this.runupProgress += rawDt * 3.8
      if (this.runupProgress >= 1) {
        this.runupProgress = 1
        this.executeKick()
      }
    }

    if (this.phase === 'flying' || this.phase === 'result') {
      this.strikerFollowThrough = Math.min(1, this.strikerFollowThrough + rawDt * 5.2)
    }

    if (this.ball.active) {
      this.shotTimer += dt
      const prevTrailCount = this.ball.trail.length
      if (
        prevTrailCount === 0 ||
        Math.hypot(
          this.ball.pos.x - this.ball.trail[prevTrailCount - 1].x,
          this.ball.pos.y - this.ball.trail[prevTrailCount - 1].y,
          this.ball.pos.z - this.ball.trail[prevTrailCount - 1].z
        ) > 0.25
      ) {
        this.ball.trail.push({
          x: this.ball.pos.x,
          y: this.ball.pos.y,
          z: this.ball.pos.z,
          alpha: 0.92,
          kickType: this.ball.kickType,
        })
        if (this.ball.trail.length > 26) this.ball.trail.shift()
      }
      for (const tp of this.ball.trail) {
        tp.alpha = Math.max(0, tp.alpha - rawDt * 0.45)
      }

      if (
        !this.goalScoredThisShot &&
        !this.ball.touchedWall &&
        !this.ball.touchedKeeper &&
        !this.ball.touchedMarker &&
        this.ball.pos.z > 0.5 &&
        this.ball.pos.z < 5.5 &&
        this.ball.vel.z < -6 &&
        this.ball.pos.y > GOAL_HEIGHT * 0.68 &&
        Math.abs(this.ball.pos.x) > GOAL_HALF_W * 0.58 &&
        Math.abs(this.ball.pos.x) < GOAL_HALF_W + 0.4 &&
        this.slowMoTimer === 0 &&
        this.phase === 'flying'
      ) {
        this.slowMoTimer = 0.55
      }

      stepPhysics(
        dt,
        this.ball,
        this.wall,
        this.keeper,
        this.wind,
        this.targets,
        this.goalScoredThisShot,
        {
          onGroundBounce: (pos, intensity) => {
            this.spawnTurfSpray(pos, Math.round(5 + intensity * 8))
            soundEngine.playWallHit(intensity * 0.45)
          },
          onWallHit: (_def, pos, intensity) => {
            soundEngine.playWallHit(intensity)
            this.shakeMag = Math.max(this.shakeMag, 0.08 * intensity)
            this.spawnSparks(pos, '#fde047', 6)
          },
          onPassedUnderWall: (pos) => {
            this.spawnSparks(pos, '#f43f5e', 8)
          },
          onTeammateFinish: (tm, finishType, pos) => {
            this.lastHeaderBy = tm.jerseyNumber
            soundEngine.playHeader()
            this.shakeMag = Math.max(this.shakeMag, 0.1)
            this.spawnSparks(pos, finishType === 'header' ? '#fde047' : '#38bdf8', 14)
          },
          onMarkerClear: (_mk, pos) => {
            soundEngine.playWallHit(0.95)
            this.shakeMag = Math.max(this.shakeMag, 0.09)
            this.spawnSparks(pos, '#ef4444', 10)
          },
          onPostHit: (pos, intensity) => {
            soundEngine.playPostClang(intensity)
            this.shakeMag = Math.max(this.shakeMag, 0.22 * intensity)
            this.spawnSparks(pos, '#fde047', 16)
            this.stats.crossbars++
            saveStats(this.stats)
          },
          onKeeperSave: (pos, parried, intensity) => {
            soundEngine.playSave(intensity)
            this.shakeMag = Math.max(this.shakeMag, 0.09)
            this.spawnSparks(pos, parried ? '#a3e635' : '#38bdf8', 10)
          },
          onNetHit: (pos, side, strength) => {
            soundEngine.playNetSwish()
            this.ripples.push({ x: pos.x, y: pos.y, z: pos.z, side, age: 0, strength })
          },
          onTargetHit: (target, pos) => {
            this.targetHitPointsThisShot += target.points
            this.spawnConfetti(22)
            this.spawnSparks(pos, '#fde047', 18)
          },
          onGoalLineCross: (pos, isInsideGoal) => {
            if (isInsideGoal && !this.shotResolved) {
              this.goalScoredThisShot = true
              this.resolveShot('goal', pos)
            }
          },
        },
        this.teammates,
        this.markers,
        this.currentTactical
      )

      if (!this.shotResolved && this.phase === 'flying') {
        const speed = Math.hypot(this.ball.vel.x, this.ball.vel.y, this.ball.vel.z)
        if (this.ball.pos.z < -0.6 && !this.goalScoredThisShot) {
          if (this.ball.touchedPost) this.resolveShot('post', this.ball.pos)
          else this.resolveShot('miss', this.ball.pos)
        } else if (this.ball.touchedMarker && this.shotTimer > 0.7) {
          this.resolveShot('cleared', this.ball.pos)
        } else if (this.ball.touchedWall && this.shotTimer > 0.95) {
          this.resolveShot('wall', this.ball.pos)
        } else if (this.ball.touchedKeeper && (this.shotTimer > 1.1 || speed < 2.2)) {
          this.resolveShot('saved', this.ball.pos)
        } else if (this.ball.touchedPost && this.shotTimer > 1.45) {
          this.resolveShot('post', this.ball.pos)
        } else if (this.shotTimer > 3.4 || (this.shotTimer > 1.1 && speed < 1.2)) {
          this.resolveShot(
            this.ball.touchedMarker
              ? 'cleared'
              : this.ball.touchedKeeper
              ? 'saved'
              : this.ball.touchedWall
              ? 'wall'
              : 'miss',
            this.ball.pos
          )
        }
      }
    }
  }

  private resolveShot(outcome: ShotResult['outcome'], pos: Vec3): void {
    this.shotResolved = true
    this.phase = 'result'
    if (this.gameMode !== 'practice') {
      this.attemptsLeft = Math.max(0, this.attemptsLeft - 1)
    }

    const tactical = this.currentTactical
    const isTopCorner =
      outcome === 'goal' &&
      pos.y >= GOAL_HEIGHT * 0.66 &&
      Math.abs(pos.x) >= GOAL_HALF_W * 0.62
    const isUnderWall = outcome === 'goal' && this.ball.passedUnderWall
    const finishType = this.ball.teammateFinishType ?? undefined
    const assistedByTeammate = this.ball.touchedTeammate && outcome === 'goal'

    let label = ''
    let sublabel = ''
    let points = 0

    if (outcome === 'goal') {
      this.stats.goals++
      this.stats.streak++
      if (this.stats.streak > this.stats.bestStreak) this.stats.bestStreak = this.stats.streak
      this.stageGoals++
      this.crowdExcitement = 1.0

      points = 100 + tactical.bonusPoints
      if (isTopCorner) points += 150
      if (isUnderWall) points += 180
      if (assistedByTeammate) points += 110
      if (this.ball.touchedPost) points += 120
      if (this.ball.kickType === 'trivela') points += 50
      if (this.ball.kickType === 'knuckleball') points += 60
      if (this.ball.kickType === 'chip') points += 50
      if (this.stats.streak >= 2) points += this.stats.streak * 25
      points += this.targetHitPointsThisShot

      this.stats.score += points
      if (this.stats.score > this.stats.highScore) this.stats.highScore = this.stats.score

      if (assistedByTeammate && finishType === 'header') {
        label = 'GOLAÇO DE CABEÇA!'
        sublabel = `Cruzamento na medida para o #${this.lastHeaderBy ?? 9}!`
      } else if (assistedByTeammate && finishType === 'volley') {
        label = 'VOLEIO ESPETACULAR!'
        sublabel = `Que pintura do #${this.lastHeaderBy ?? 9} após o cruzamento!`
      } else if (assistedByTeammate && finishType === 'tap_in') {
        label = 'GOL DE PRIMEIRA!'
        sublabel = `Ligação mortal com o #${this.lastHeaderBy ?? 9} na pequena área!`
      } else if (isUnderWall) {
        label = 'POR BAIXO DA BARREIRA!'
        sublabel = 'Gênio! Rasteira mortal no pulo dos zagueiros'
      } else if (this.ball.touchedPost) {
        label = 'NA TRAVE E GOL!'
        sublabel = 'Entrou raspando no metal!'
      } else if (isTopCorner) {
        label = 'GOLAÇO NO ÂNGULO!'
        sublabel = 'Onde a coruja dorme!'
      } else if (this.ball.kickType === 'trivela') {
        label = 'TRIVELA MÁGICA!'
        sublabel = 'Que curva absurda de três dedos!'
      } else if (this.ball.kickType === 'knuckleball') {
        label = 'FOLHA SECA!'
        sublabel = 'A bola despencou e matou o goleiro!'
      } else if (this.ball.kickType === 'chip') {
        label = 'CAVADINHA GENIAL!'
        sublabel = 'Categoria pura por cima da barreira!'
      } else {
        label = 'GOLAÇO!'
        sublabel = 'Bela cobrança no fundo da rede!'
      }

      if (this.targetHitPointsThisShot > 0) {
        sublabel = `ALVO ACERTADO! +${this.targetHitPointsThisShot} bônus`
      }

      soundEngine.playGoalCheer(isTopCorner || isUnderWall || assistedByTeammate || this.ball.touchedPost)
      if (tactical.rating === 'masterclass') {
        soundEngine.playTacticalChime()
      }
      this.spawnConfetti(isTopCorner || isUnderWall || assistedByTeammate ? 44 : 24)
      this.shakeMag = Math.max(this.shakeMag, 0.14)
    } else {
      this.stats.streak = 0
      if (outcome === 'cleared') {
        label = 'ZAGA CORTOU!'
        sublabel = 'O marcador levou a melhor — ajuste a curva ou altura do cruzamento'
      } else if (outcome === 'saved') {
        label = 'DEFESAÇA!'
        sublabel = 'O goleiro voou e salvou o gol'
      } else if (outcome === 'wall') {
        label = 'NA BARREIRA!'
        sublabel = 'Tente mais curva, cavadinha ou rasteira no pulo'
      } else if (outcome === 'post') {
        label = 'NA TRAVE!'
        sublabel = 'Por muito pouco! Que azar!'
      } else {
        label = 'PARA FORA!'
        sublabel = 'Ajuste a direção e observe o vento'
      }
      soundEngine.playMissGroan()
    }

    saveStats(this.stats)

    this.lastResult = {
      outcome,
      label,
      sublabel,
      points,
      isTopCorner,
      isUnderWall,
      speedKmh: this.lastShotSpeedKmh,
      tactical,
      assistedByTeammate,
      finishType,
      targetHitPoints: this.targetHitPointsThisShot || undefined,
    }
    this.emitSnapshot()
  }

  private spawnTurfSpray(pos: Vec3, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 0.25,
        y: Math.max(0.06, pos.y),
        z: pos.z + (Math.random() - 0.5) * 0.2,
        vx: (Math.random() - 0.5) * 3.8,
        vy: 1.5 + Math.random() * 3.2,
        vz: -1.2 + Math.random() * 2.4,
        color: i % 2 === 0 ? '#22c55e' : '#14532d',
        size: 0.045 + Math.random() * 0.04,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        gravity: 9.8,
        shape: 'circle',
        rot: 0,
        vRot: 0,
      })
    }
  }

  private spawnSparks(pos: Vec3, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: (Math.random() - 0.5) * 7.5,
        vy: (Math.random() - 0.2) * 6.5,
        vz: (Math.random() - 0.5) * 5.0,
        color,
        size: 0.045 + Math.random() * 0.04,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        gravity: 6.5,
        shape: 'spark',
        rot: 0,
        vRot: 0,
      })
    }
  }

  private spawnConfetti(count: number): void {
    const colors = ['#fde047', '#38bdf8', '#f43f5e', '#10b981', '#ffffff', '#a855f7']
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * GOAL_HALF_W * 2.2,
        y: GOAL_HEIGHT * (0.4 + Math.random() * 0.9),
        z: -0.6 + Math.random() * 2.0,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.8 + Math.random() * 4.2,
        vz: (Math.random() - 0.5) * 3.0,
        color: colors[i % colors.length],
        size: 0.08 + Math.random() * 0.05,
        life: 1.6 + Math.random() * 1.2,
        maxLife: 2.8,
        gravity: 2.4,
        shape: 'confetti',
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 9,
      })
    }
  }

  private render(): void {
    const shakeX = this.shakeMag > 0.002 ? (Math.random() - 0.5) * this.shakeMag * 1.2 : 0
    const shakeY = this.shakeMag > 0.002 ? (Math.random() - 0.5) * this.shakeMag * 0.9 : 0
    const stage = this.getActiveStage()

    const camera = createCamera(this.ballStart, this.width, this.height, {
      followBall: this.ball.active ? this.ball.pos : undefined,
      zoom: this.zoomBoost,
      shakeX,
      shakeY,
      situation: stage.situation,
    })

    if (this.swipe.active && this.phase === 'aiming' && this.controlMode === 'swipe') {
      const wallZ =
        this.wall.length > 0
          ? this.wall.reduce((sum, d) => sum + d.z, 0) / this.wall.length
          : undefined
      const worldPts = simulatePreviewCurve(
        this.kickType,
        this.swipe.aimNorm,
        this.swipe.heightNorm,
        this.swipe.curveNorm,
        stage.situation,
        this.ballStart,
        wallZ
      )
      this.swipe.points = worldPts
        .map((wp) => projectPoint(wp, camera, this.width, this.height))
        .filter((p) => p.visible)
        .map((p) => ({ x: p.x, y: p.y }))
    }

    renderFrame(this.ctx, {
      width: this.width,
      height: this.height,
      time: this.time,
      camera,
      skyTheme: stage.skyTheme,
      phase: this.phase,
      gameMode: this.gameMode,
      controlMode: this.controlMode,
      kickType: this.kickType,
      situation: stage.situation,
      ballStart: this.ballStart,
      ball: this.ball,
      wall: this.wall,
      teammates: this.teammates,
      markers: this.markers,
      keeper: this.keeper,
      wind: this.wind,
      targets: this.targets,
      ripples: this.ripples,
      particles: this.particles,
      classic: this.classic,
      swipe: this.swipe,
      runupProgress: this.runupProgress,
      strikerFollowThrough: this.strikerFollowThrough,
      crowdExcitement: this.crowdExcitement,
      hasUsedSwipe: this.hasUsedSwipe,
      slowMoActive: this.slowMoTimer > 0,
      classicBarMaxBottom: (() => {
        const el = document.querySelector('.mk-bottom-area')
        return el ? el.getBoundingClientRect().top : undefined
      })(),
    })
  }

  private emitSnapshot(): void {
    this.saveSession()
    const stage = this.getActiveStage()
    const cup = CUPS[this.cupIndex]
    const dist = Math.hypot(this.ballStart.x, this.ballStart.z)
    const meta = SITUATION_META[stage.situation]
    this.onSnapshot({
      phase: this.phase,
      gameMode: this.gameMode,
      controlMode: this.controlMode,
      kickType: this.kickType,
      classicStep: this.classic.step,
      wind: { ...this.wind },
      stage,
      cup,
      cupIndex: this.cupIndex,
      stageIndex: this.stageIndex,
      attemptsLeft: this.attemptsLeft,
      stageGoals: this.stageGoals,
      stageGoalsRequired: stage.goalsRequired,
      stats: { ...this.stats },
      lastResult: this.lastResult ? { ...this.lastResult } : null,
      muted: soundEngine.isMuted(),
      targetsRemaining: this.targets.filter((t) => !t.hit).length,
      targetsRound: this.targetsRound,
      practice: { ...this.practice },
      wallJumpWarning: stage.wallJumpChance >= 0.5 && stage.wallCount > 0,
      hasUsedSwipe: this.hasUsedSwipe,
      ballDistance: Math.round(dist * 10) / 10,
      lastCurveHint: this.lastCurveHint,
      situation: stage.situation,
      situationLabel: meta.label,
      situationHint: meta.hint,
      recommendedKicks: getRecommendedKicks(stage.situation, stage.wallJumpChance, this.wind),
      teammatesCount: this.teammates.length,
    })
  }

  private saveSession(): void {
    if (this.phase === 'title') return
    try {
      let persistedPhase: SavedFootballSession['phase'] = 'aiming'
      if (this.phase === 'stage_clear' || this.phase === 'cup_won' || this.phase === 'game_over') {
        persistedPhase = this.phase
      } else if (this.phase === 'result' && this.gameMode === 'cups') {
        const stage = this.getActiveStage()
        if (this.stageGoals >= stage.goalsRequired) {
          persistedPhase = this.stageIndex >= CUPS[this.cupIndex].stages.length - 1 ? 'cup_won' : 'stage_clear'
        } else if (this.attemptsLeft <= 0) {
          persistedPhase = 'game_over'
        }
      } else if (this.phase === 'result' && this.gameMode === 'targets' && this.attemptsLeft <= 0) {
        persistedPhase = 'game_over'
      }
      const data: SavedFootballSession = {
        phase: persistedPhase,
        gameMode: this.gameMode,
        controlMode: this.controlMode,
        kickType: this.kickType,
        cupIndex: this.cupIndex,
        stageIndex: this.stageIndex,
        attemptsLeft: this.attemptsLeft,
        stageGoals: this.stageGoals,
        targetsRound: this.targetsRound,
        practice: { ...this.practice },
        score: this.stats.score,
        streak: this.stats.streak,
        wind: { ...this.wind },
        ballStart: { ...this.ballStart },
        targets: this.targets.map((t) => ({ ...t })),
        recentShotZones: [...this.recentShotZones],
      }
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data))
    } catch {
      // ignora erro de quota
    }
  }

  private clearSession(): void {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY)
    } catch {
      // ignora
    }
  }

  private restoreSession(): boolean {
    const s = loadSession()
    if (!s) return false
    this.gameMode = s.gameMode
    this.controlMode = s.controlMode === 'swipe' ? 'swipe' : 'classic'
    this.kickType = KICK_PROFILES[s.kickType] ? s.kickType : 'placed'
    this.cupIndex = Math.max(0, Math.min(CUPS.length - 1, s.cupIndex))
    const maxStage = CUPS[this.cupIndex].stages.length - 1
    this.stageIndex = Math.max(0, Math.min(maxStage, s.stageIndex))
    this.practice = { ...DEFAULT_PRACTICE, ...(s.practice ?? {}) }
    this.targetsRound = Math.max(1, s.targetsRound || 1)
    this.attemptsLeft = typeof s.attemptsLeft === 'number' ? s.attemptsLeft : 5
    this.stageGoals = typeof s.stageGoals === 'number' ? s.stageGoals : 0
    this.stats.score = typeof s.score === 'number' ? s.score : 0
    this.stats.streak = typeof s.streak === 'number' ? s.streak : 0
    this.recentShotZones = Array.isArray(s.recentShotZones) ? s.recentShotZones.slice(-6) : []

    if (s.ballStart && typeof s.ballStart.x === 'number' && typeof s.ballStart.z === 'number') {
      this.ballStart = { x: s.ballStart.x, z: s.ballStart.z }
    } else {
      const stage = this.getActiveStage()
      this.ballStart = { ...stage.ballPos }
    }
    if (s.wind && typeof s.wind.speed === 'number') {
      this.wind = { ...s.wind }
    }
    if (this.gameMode === 'targets' && Array.isArray(s.targets) && s.targets.length > 0) {
      this.targets = s.targets.map((t) => ({ ...t }))
    }

    // Reconstrói bola, barreira, companheiros e goleiro mantendo vento/tentativas/gols exatos!
    const stage = this.getActiveStage()
    this.ball = this.makeFreshBall()
    this.wall = createWallDefenders(this.ballStart, stage.wallCount, stage.wallJumpChance)
    const boxActors = createTeammatesAndMarkers(stage.situation, this.ballStart)
    this.teammates = boxActors.teammates
    this.markers = boxActors.markers
    this.keeper = createGoalkeeper(this.ballStart, stage.keeperSkill, this.recentShotZones, stage.situation)
    this.ripples = []
    this.shotResolved = false
    this.goalScoredThisShot = false
    this.resetClassicMeters()
    this.phase = s.phase || 'aiming'
    return true
  }

  // --- Eventos de Input ---

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize)
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('pagehide', this.handlePageHide)
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.canvas.addEventListener('pointerdown', this.handlePointerDown)
    window.addEventListener('pointermove', this.handlePointerMove)
    window.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('pointercancel', this.handlePointerUp)
  }

  private handlePageHide = (): void => {
    this.saveSession()
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.saveSession()
    } else {
      this.lastTs = performance.now()
      this.resize()
    }
  }

  private handleResize = (): void => {
    this.resize()
  }

  private resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect()
    this.width = Math.max(320, Math.round(rect?.width ?? window.innerWidth))
    this.height = Math.max(400, Math.round(rect?.height ?? window.innerHeight))
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.round(this.width * this.dpr)
    this.canvas.height = Math.round(this.height * this.dpr)
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' || e.code === 'Enter') {
      if (this.phase === 'aiming' && this.controlMode === 'classic') {
        e.preventDefault()
        this.triggerClassicAction()
      } else if (this.phase === 'result') {
        e.preventDefault()
        this.nextShot()
      } else if (this.phase === 'stage_clear' || this.phase === 'cup_won') {
        e.preventDefault()
        this.advanceStage()
      } else if (this.phase === 'game_over') {
        e.preventDefault()
        this.retryStage()
      }
      return
    }
    if (e.key === '1') this.setKickType('placed')
    else if (e.key === '2') this.setKickType('trivela')
    else if (e.key === '3') this.setKickType('knuckleball')
    else if (e.key === '4') this.setKickType('chip')
    else if (e.key === '5') this.setKickType('low_driven')
    else if (e.key.toLowerCase() === 'c') {
      this.setControlMode(this.controlMode === 'classic' ? 'swipe' : 'classic')
    } else if (e.key.toLowerCase() === 'r' && this.gameMode === 'practice') {
      this.resetPracticeShot()
    }
  }

  private getCanvasPos(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  private handlePointerDown = (e: PointerEvent): void => {
    soundEngine.unlock()
    if (this.phase === 'result') {
      this.nextShot()
      return
    }
    if (this.phase !== 'aiming') return

    if (this.controlMode === 'classic') {
      this.triggerClassicAction()
      return
    }

    const pt = this.getCanvasPos(e)
    this.dragRawPath = [pt]
    this.swipe.active = true
    this.swipe.startX = pt.x
    this.swipe.startY = pt.y
    this.swipe.currX = pt.x
    this.swipe.currY = pt.y
    this.swipe.points = []
    this.updateSwipeCalculations()
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.swipe.active || this.controlMode !== 'swipe' || this.phase !== 'aiming') return
    const pt = this.getCanvasPos(e)
    this.swipe.currX = pt.x
    this.swipe.currY = pt.y
    const last = this.dragRawPath[this.dragRawPath.length - 1]
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 8) {
      this.dragRawPath.push(pt)
    }
    this.updateSwipeCalculations()
  }

  private handlePointerUp = (): void => {
    if (!this.swipe.active) return
    const dy = this.swipe.startY - this.swipe.currY
    const dx = this.swipe.currX - this.swipe.startX
    const dragDist = Math.hypot(dx, dy)
    this.swipe.active = false

    if (dy < 36 || dragDist < 42 || this.phase !== 'aiming') {
      this.swipe.points = []
      return
    }

    this.hasUsedSwipe = true
    this.beginRunup(this.swipe.aimNorm, this.swipe.heightNorm, this.swipe.curveNorm)
  }

  private updateSwipeCalculations(): void {
    const startX = this.swipe.startX
    const startY = this.swipe.startY
    const endX = this.swipe.currX
    const endY = this.swipe.currY

    const dx = endX - startX
    const dy = startY - endY
    const maxDrag = Math.min(this.height * 0.44, 290)
    const powerNorm = Math.max(0.05, Math.min(1, dy / maxDrag))

    const aimSpan = Math.min(this.width * 0.25, 175)
    const aimNorm = Math.max(-AIM_MAX, Math.min(AIM_MAX, dx / aimSpan))

    let maxSignedOffset = 0
    const lineLen = Math.hypot(dx, endY - startY)
    if (lineLen > 24 && this.dragRawPath.length >= 3) {
      const ux = dx / lineLen
      const uy = (endY - startY) / lineLen
      for (const p of this.dragRawPath) {
        const px = p.x - startX
        const py = p.y - startY
        const cross = px * uy - py * ux
        if (Math.abs(cross) > Math.abs(maxSignedOffset)) {
          maxSignedOffset = cross
        }
      }
    }

    const curveNorm = Math.max(-1, Math.min(1, maxSignedOffset / 65))

    this.swipe.aimNorm = aimNorm
    this.swipe.heightNorm = this.kickType === 'low_driven' ? Math.min(0.45, powerNorm) : powerNorm
    this.swipe.curveNorm = curveNorm
    this.swipe.powerPct = Math.round(powerNorm * 100)
  }
}
