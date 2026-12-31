import { useEffect, useRef, useState } from 'react'
import { ArrowDown, Crosshair, Gauge, Hand, Navigation, Sparkles, Zap } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { AIM_MAX, BALL_RADIUS, GOAL_HEIGHT, KICK_ORDER, KICK_PROFILES } from '../game/constants'
import { computeLaunchParams, simulatePreviewCurve } from '../game/physics'
import { createCamera, projectPoint } from '../game/projection'
import { renderFrame } from '../game/renderer'
import { evaluateTacticalCombo, getRecommendedKicks } from '../game/tactics'
import type {
  BallState,
  ClassicState,
  ControlMode,
  GoalkeeperState,
  KickType,
  NetRipple,
  Particle,
  SwipePreviewState,
  WallDefender,
} from '../game/types'
import type {
  FootballResolvePayload,
  FootballRoundResult,
  FootballRoundSetup,
  FootballShotPayload,
} from '../../../multiplayer/types'
import { createOnlineBallFromShot, createOnlineWallState, ONLINE_TIME_SCALE, stepOnlineBall, type OnlineBallState, type OnlineWallState } from './onlinePhysics'

interface OnlineKickerViewProps {
  round: FootballRoundSetup
  isActiveKicker: boolean
  liveGlove: { gx: number; gy: number }
  shotFired: FootballShotPayload | null
  roundResult: FootballRoundResult | null
  onShoot: (payload: FootballShotPayload) => void
  onResolveFallback: (payload: FootballResolvePayload) => void
}

const KICK_SHORT_LABELS: Record<KickType, string> = {
  placed: 'Coloc.',
  trivela: 'Trivela',
  knuckleball: 'Folha',
  chip: 'Cavad.',
  low_driven: 'Rast.',
}

function getKickIcon(type: KickType) {
  switch (type) {
    case 'placed':
      return <Crosshair size={13} />
    case 'trivela':
      return <Sparkles size={13} />
    case 'knuckleball':
      return <Zap size={13} />
    case 'chip':
      return <Navigation size={13} style={{ transform: 'rotate(20deg)' }} />
    case 'low_driven':
      return <ArrowDown size={13} />
  }
}

function applyKeeperDivePose(keeper: GoalkeeperState, gloveX: number, gloveY: number): void {
  const diveDir: -1 | 0 | 1 = Math.abs(gloveX) < 0.45 ? 0 : gloveX > 0 ? 1 : -1
  const diveProgress = diveDir !== 0 ? Math.min(1, Math.abs(gloveX) / 2.2) : 0
  keeper.diving = diveDir !== 0 || gloveY > 1.55
  keeper.diveDir = diveDir
  keeper.diveProgress = diveProgress
  keeper.diveHeight = gloveY > 1.55 ? 'high' : gloveY < 0.85 ? 'low' : 'mid'
  keeper.x = gloveX - diveDir * 0.42 * diveProgress
  keeper.y = Math.max(0, Math.min(0.85, gloveY - 0.98))
}

export function OnlineKickerView({
  round,
  isActiveKicker,
  liveGlove,
  shotFired,
  roundResult,
  onShoot,
  onResolveFallback,
}: OnlineKickerViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dockRef = useRef<HTMLDivElement | null>(null)
  const [controlMode, setControlMode] = useState<ControlMode>('classic')
  const [kickType, setKickType] = useState<KickType>(() => {
    const rec = getRecommendedKicks(round.situation, 0.5, round.wind)
    return rec[0] ?? 'placed'
  })

  const wallJumpRatio =
    round.wallDefenders.length > 0
      ? round.wallDefenders.filter((d) => d.willJump).length / round.wallDefenders.length
      : 0
  const recommendedKicks = getRecommendedKicks(round.situation, wallJumpRatio, round.wind)

  const liveGloveRef = useRef(liveGlove)
  const shotFiredRef = useRef<FootballShotPayload | null>(null)
  const roundResultRef = useRef<FootballRoundResult | null>(null)
  const controlModeRef = useRef<ControlMode>(controlMode)
  const kickTypeRef = useRef<KickType>(kickType)
  const isActiveRef = useRef(isActiveKicker)
  const onShootRef = useRef(onShoot)
  const onFallbackRef = useRef(onResolveFallback)

  liveGloveRef.current = liveGlove
  controlModeRef.current = controlMode
  kickTypeRef.current = kickType
  isActiveRef.current = isActiveKicker
  onShootRef.current = onShoot
  onFallbackRef.current = onResolveFallback

  const stateRef = useRef({
    width: 1280,
    height: 720,
    time: 0,
    phase: 'aiming' as 'aiming' | 'runup' | 'flying' | 'result',
    runupProgress: 0,
    strikerFollowThrough: 0,
    pendingLaunch: null as { aimNorm: number; heightNorm: number; curveNorm: number } | null,
    onlineBall: null as OnlineBallState | null,
    onlineWall: createOnlineWallState(round.wallDefenders) as OnlineWallState[],
    ripples: [] as NetRipple[],
    particles: [] as Particle[],
    shake: 0,
    crowdExcitement: 0,
    fallbackSent: false,
    fallbackTimer: 0,
    fallbackOutcome: null as { outcome: FootballResolvePayload['outcome']; isTopCorner: boolean; isUnderWall: boolean } | null,
    keeper: {
      x: 0,
      y: 0,
      z: 0.28,
      startX: 0,
      targetX: 0,
      targetY: 1.1,
      diveProgress: 0,
      diving: false,
      diveDir: 0,
      diveHeight: 'mid',
      reactionTimer: 0.2,
      reacted: false,
      reachX: 0.85,
      reachY: 1.85,
      leanBias: 0,
      gloveFlash: 0,
      predictedX: 0,
      predictedY: 1.1,
      skill: 0.75,
    } as GoalkeeperState,
    classic: {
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
    } as ClassicState,
    dragRawPath: [] as Array<{ x: number; y: number }>,
    swipe: {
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
    } as SwipePreviewState,
    hasUsedSwipe: false,
  })

  // Sincroniza nova rodada
  useEffect(() => {
    const st = stateRef.current
    st.phase = 'aiming'
    st.runupProgress = 0
    st.strikerFollowThrough = 0
    st.pendingLaunch = null
    st.onlineBall = null
    st.onlineWall = createOnlineWallState(round.wallDefenders)
    st.ripples = []
    st.particles = []
    st.shake = 0
    st.crowdExcitement = 0
    st.fallbackSent = false
    st.fallbackTimer = 0
    st.fallbackOutcome = null
    st.classic = {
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
    st.swipe.active = false
    shotFiredRef.current = null
    roundResultRef.current = null
    const rec = getRecommendedKicks(round.situation, wallJumpRatio, round.wind)
    setKickType(rec[0] ?? 'placed')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.roundIndex])

  // Recebe o disparo confirmado pelo servidor (vale tanto pro batedor quanto pro espectador!)
  useEffect(() => {
    if (!shotFired || shotFired.roundIndex !== round.roundIndex) return
    if (shotFiredRef.current?.roundIndex === shotFired.roundIndex) return
    shotFiredRef.current = shotFired
    const st = stateRef.current
    st.onlineWall = createOnlineWallState(round.wallDefenders)
    st.onlineBall = createOnlineBallFromShot(round.ballStart, shotFired, st.onlineWall)
    st.phase = 'flying'
    st.strikerFollowThrough = 0.05
    soundEngine.playKick(shotFired.kickType, false)
  }, [shotFired, round.roundIndex, round.ballStart, round.wallDefenders])

  // Recebe o resultado oficial do servidor
  useEffect(() => {
    if (!roundResult || roundResult.roundIndex !== round.roundIndex) return
    if (roundResultRef.current?.roundIndex === roundResult.roundIndex) return
    roundResultRef.current = roundResult
    const st = stateRef.current
    st.phase = 'result'
    applyKeeperDivePose(st.keeper, roundResult.gloveX, roundResult.gloveY)

    const spawnSaveBurst = (x: number, y: number, z: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        st.particles.push({
          x,
          y,
          z,
          vx: (Math.random() - 0.5) * 6.5,
          vy: 1.0 + Math.random() * 4.5,
          vz: 1.5 + Math.random() * 4.5,
          color: i % 2 === 0 ? color : '#ffffff',
          size: 0.075,
          life: 0.65,
          maxLife: 0.65,
          gravity: 9.0,
          shape: 'confetti',
          rot: Math.random() * 6,
          vRot: (Math.random() - 0.5) * 10,
        })
      }
    }

    if (roundResult.isGoal) {
      soundEngine.playNetSwish()
      soundEngine.playGoalCheer(roundResult.isTopCorner)
      st.crowdExcitement = 1
      st.shake = 0.16
      if (st.onlineBall) {
        st.onlineBall.active = true
        st.onlineBall.resolved = true
        st.onlineBall.outcome = 'goal'
        if (st.onlineBall.pos.z > 0) {
          st.onlineBall.vel.z = Math.min(st.onlineBall.vel.z, -16)
        }
        st.ripples.push({
          x: st.onlineBall.pos.x,
          y: Math.min(GOAL_HEIGHT - 0.2, Math.max(0.3, st.onlineBall.pos.y)),
          z: -0.6,
          side: 'back',
          age: 0,
          strength: 0.9,
        })
      }
      for (let i = 0; i < 36; i++) {
        st.particles.push({
          x: (Math.random() - 0.5) * 6,
          y: 2.2 + Math.random() * 2,
          z: -0.4 + Math.random() * 2,
          vx: (Math.random() - 0.5) * 6,
          vy: 1.5 + Math.random() * 4,
          vz: (Math.random() - 0.5) * 3,
          color: ['#fde047', '#4ade80', '#38bdf8', '#f43f5e'][i % 4],
          size: 0.09,
          life: 2.2,
          maxLife: 2.2,
          gravity: 3.8,
          shape: 'confetti',
          rot: Math.random() * 6,
          vRot: (Math.random() - 0.5) * 8,
        })
      }
    } else if (roundResult.outcome === 'saved_catch') {
      soundEngine.playSave(0.95)
      st.keeper.gloveFlash = 1
      st.shake = 0.1
      if (st.onlineBall) {
        st.onlineBall.active = false
        st.onlineBall.touchedKeeper = true
        st.onlineBall.resolved = true
        st.onlineBall.outcome = 'saved_catch'
        st.onlineBall.pos = { x: roundResult.gloveX, y: roundResult.gloveY, z: 0.28 }
        st.onlineBall.vel = { x: 0, y: 0, z: 0 }
        st.onlineBall.trail = st.onlineBall.trail.filter((pt) => pt.z >= 0.22)
      }
      spawnSaveBurst(roundResult.gloveX, roundResult.gloveY, 0.28, '#4ade80', 16)
    } else if (roundResult.outcome === 'saved_parry') {
      soundEngine.playSave(1.0)
      st.keeper.gloveFlash = 1
      st.shake = 0.12
      if (st.onlineBall) {
        st.onlineBall.active = true
        st.onlineBall.touchedKeeper = true
        st.onlineBall.resolved = true
        st.onlineBall.outcome = 'saved_parry'
        st.onlineBall.pos = { x: roundResult.gloveX, y: roundResult.gloveY, z: 0.32 }
        st.onlineBall.vel = {
          x: (roundResult.gloveX >= 0 ? 1 : -1) * 7.8,
          y: 4.8,
          z: 9.2,
        }
        st.onlineBall.trail = st.onlineBall.trail.filter((pt) => pt.z >= 0.22)
      }
      spawnSaveBurst(roundResult.gloveX, roundResult.gloveY, 0.32, '#fde047', 18)
    } else if (roundResult.outcome === 'wall') {
      soundEngine.playWallHit(0.9)
      st.shake = 0.12
      if (st.onlineBall && st.onlineBall.outcome === 'goal') {
        st.onlineBall.pos.z = Math.max(0.28, st.onlineBall.pos.z)
        st.onlineBall.outcome = 'wall'
      }
    } else if (roundResult.outcome === 'post') {
      soundEngine.playPostClang(0.95)
      st.shake = 0.14
      if (st.onlineBall && st.onlineBall.outcome === 'goal') {
        st.onlineBall.pos.z = Math.max(0.28, st.onlineBall.pos.z)
        st.onlineBall.outcome = 'post'
      }
    } else {
      soundEngine.playMissGroan()
      if (st.onlineBall && st.onlineBall.outcome === 'goal') {
        st.onlineBall.pos.z = Math.max(0.28, st.onlineBall.pos.z)
        st.onlineBall.outcome = roundResult.outcome
      }
    }
  }, [roundResult, round.roundIndex])

  const triggerClassicLock = () => {
    const st = stateRef.current
    if (!isActiveRef.current || st.phase !== 'aiming' || controlModeRef.current !== 'classic') return
    soundEngine.unlock()
    if (st.classic.step === 0) {
      st.classic.lockedAim = true
      st.classic.step = 1
      soundEngine.playTick(680)
    } else if (st.classic.step === 1) {
      st.classic.lockedPower = true
      st.classic.step = 2
      soundEngine.playTick(820)
    } else {
      st.classic.lockedCurve = true
      soundEngine.playTick(960)
      st.pendingLaunch = {
        aimNorm: st.classic.aimValue,
        heightNorm: st.classic.powerValue,
        curveNorm: st.classic.curveValue,
      }
      st.phase = 'runup'
      st.runupProgress = 0
    }
  }

  const fireLaunch = (aimNorm: number, heightNorm: number, curveNorm: number) => {
    const kType = kickTypeRef.current
    const tac = evaluateTacticalCombo({
      situation: round.situation,
      kickType: kType,
      aimNorm,
      heightNorm,
      curveNorm,
      ballStart: round.ballStart,
      wind: round.wind,
      wallCount: round.wallDefenders.length,
      wallJumpChance: wallJumpRatio,
      aimingAtTeammate: false,
    })

    // Garante avaliação sem jitter aleatório para sincronia exata entre clientes
    const cleanTac = { ...tac, rating: tac.rating === 'poor' ? 'neutral' : tac.rating } as typeof tac
    const launch = computeLaunchParams(kType, aimNorm, heightNorm, curveNorm, cleanTac, round.situation, round.ballStart)
    const paceRatio = (round.speedScale ?? ONLINE_TIME_SCALE) / ONLINE_TIME_SCALE
    onShootRef.current({
      roundIndex: round.roundIndex,
      kickType: kType,
      vel: launch.vel,
      spinX: launch.spinX,
      spinY: launch.spinY,
      knucklePhase: launch.knucklePhase,
      speedKmh: Math.round(launch.speedKmh * paceRatio),
      tacticalTitle: tac.title,
      tacticalRating: tac.rating,
    })
  }

  // Loop de renderização 60fps reaproveitando o renderer 2.5D oficial do Futebol
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000))
      last = ts
      const st = stateRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 0.45)
      st.crowdExcitement = Math.max(0, st.crowdExcitement - dt * 0.28)
      st.keeper.gloveFlash = Math.max(0, st.keeper.gloveFlash - dt * 3.0)

      const w = window.innerWidth
      const h = window.innerHeight
      st.width = w
      st.height = h
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Atualiza goleiro remoto suavemente com as coordenadas transmitidas ao vivo!
      if (!roundResultRef.current) {
        const targetX = liveGloveRef.current.gx
        const targetY = Math.max(0, Math.min(0.85, liveGloveRef.current.gy - 0.96))
        const prevX = st.keeper.x
        st.keeper.x += (targetX - st.keeper.x) * Math.min(1, dt * 18)
        st.keeper.y += (targetY - st.keeper.y) * Math.min(1, dt * 18)
        const dx = st.keeper.x - prevX
        const extended = Math.abs(targetX) > 0.75 || liveGloveRef.current.gy > 1.55
        st.keeper.diving = extended || Math.abs(dx) > 0.03
        st.keeper.diveDir =
          Math.abs(dx) >= 0.015 ? (dx > 0 ? 1 : -1) : Math.abs(targetX) > 0.75 ? (targetX > 0 ? 1 : -1) : 0
        st.keeper.diveHeight = liveGloveRef.current.gy > 1.55 ? 'high' : liveGloveRef.current.gy < 0.85 ? 'low' : 'mid'
        st.keeper.diveProgress = st.keeper.diving ? Math.min(0.85, Math.max(0.35, Math.abs(targetX) / 2.2)) : 0
      }

      // Barras oscilantes do modo Clássico
      if (isActiveRef.current && st.phase === 'aiming' && controlModeRef.current === 'classic') {
        if (st.classic.step === 0) {
          st.classic.aimValue += st.classic.aimDir * dt * 1.90
          if (st.classic.aimValue >= AIM_MAX) { st.classic.aimValue = AIM_MAX; st.classic.aimDir = -1 }
          if (st.classic.aimValue <= -AIM_MAX) { st.classic.aimValue = -AIM_MAX; st.classic.aimDir = 1 }
        } else if (st.classic.step === 1) {
          st.classic.powerValue += st.classic.powerDir * dt * 1.05
          if (st.classic.powerValue >= 1) { st.classic.powerValue = 1; st.classic.powerDir = -1 }
          if (st.classic.powerValue <= 0) { st.classic.powerValue = 0; st.classic.powerDir = 1 }
        } else {
          st.classic.curveValue += st.classic.curveDir * dt * 1.42
          if (st.classic.curveValue >= 1) { st.classic.curveValue = 1; st.classic.curveDir = -1 }
          if (st.classic.curveValue <= -1) { st.classic.curveValue = -1; st.classic.curveDir = 1 }
        }
      }

      if (st.phase === 'runup') {
        st.runupProgress += dt * 3.8
        if (st.runupProgress >= 1) {
          st.runupProgress = 1
          const launch = st.pendingLaunch
          st.pendingLaunch = null
          if (launch) {
            st.phase = 'flying'
            fireLaunch(launch.aimNorm, launch.heightNorm, launch.curveNorm)
          }
        }
      }

      if (st.phase === 'flying' || st.phase === 'result') {
        st.strikerFollowThrough = Math.min(1, st.strikerFollowThrough + dt * 5.0)
      }

      // Física local (visual + fallback caso o goleiro perca conexão)
      if (st.onlineBall) {
        stepOnlineBall(
          dt,
          st.onlineBall,
          st.onlineWall,
          round.wind,
          {
            checkGloves: false,
            gloveX: liveGloveRef.current.gx,
            gloveY: liveGloveRef.current.gy,
            holdAtGoalLine: !roundResultRef.current,
            timeScale: round.speedScale ?? ONLINE_TIME_SCALE,
          },
          {
            onWallHit: () => {
              if (!roundResultRef.current) {
                soundEngine.playWallHit(0.85)
                st.shake = 0.08
              }
            },
            onPostHit: () => {
              if (!roundResultRef.current) {
                soundEngine.playPostClang(0.85)
                st.shake = 0.12
              }
            },
            onResolve: (outcome, isTopCorner, isUnderWall) => {
              st.fallbackOutcome = { outcome, isTopCorner, isUnderWall }
            },
          }
        )

        if (isActiveRef.current && st.fallbackOutcome && !roundResultRef.current && !st.fallbackSent) {
          st.fallbackTimer += dt
          if (st.fallbackTimer >= 1.6) {
            st.fallbackSent = true
            onFallbackRef.current({
              roundIndex: round.roundIndex,
              outcome: st.fallbackOutcome.outcome,
              gloveX: liveGloveRef.current.gx,
              gloveY: liveGloveRef.current.gy,
              isTopCorner: st.fallbackOutcome.isTopCorner,
              isUnderWall: st.fallbackOutcome.isUnderWall,
              fallback: true,
            })
          }
        }
      }

      // Partículas e ondas na rede
      for (let i = st.ripples.length - 1; i >= 0; i--) {
        st.ripples[i].age += dt
        if (st.ripples[i].age > 1.3) st.ripples.splice(i, 1)
      }
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i]
        p.life -= dt
        if (p.life <= 0) { st.particles.splice(i, 1); continue }
        p.vy -= p.gravity * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        p.rot += p.vRot * dt
      }

      const camera = createCamera(round.ballStart, w, h, {
        followBall: st.onlineBall && st.phase === 'flying' ? st.onlineBall.pos : undefined,
        shakeX: st.shake > 0 ? (Math.random() - 0.5) * st.shake : 0,
        shakeY: st.shake > 0 ? (Math.random() - 0.5) * st.shake * 0.7 : 0,
        situation: round.situation,
      })

      const ob = st.onlineBall
      const renderBall: BallState = ob
        ? {
            pos: ob.pos,
            vel: ob.vel,
            spinX: ob.spinX,
            spinY: ob.spinY,
            rotAngle: ob.rotAngle,
            rotAxis: 0,
            kickType: ob.kickType,
            active: ob.active,
            time: ob.time,
            knucklePhase: ob.knucklePhase,
            touchedPost: ob.touchedPost,
            touchedKeeper: ob.touchedKeeper,
            touchedWall: ob.touchedWall,
            touchedTeammate: false,
            teammateFinishType: null,
            touchedMarker: false,
            bounced: ob.bounced,
            passedUnderWall: ob.passedUnderWall,
            passedOverWall: false,
            peakY: ob.pos.y,
            trail: ob.trail.map((tp, idx) => ({
              ...tp,
              alpha: ((idx + 1) / Math.max(1, ob.trail.length)) * 0.85,
              kickType: ob.kickType,
            })),
          }
        : {
            pos: { x: round.ballStart.x, y: BALL_RADIUS, z: round.ballStart.z },
            vel: { x: 0, y: 0, z: 0 },
            spinX: 0,
            spinY: 0,
            rotAngle: 0,
            rotAxis: 0,
            kickType: kickTypeRef.current,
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

      const renderWall: WallDefender[] = st.onlineWall.map((d) => ({
        x: d.x,
        z: d.z,
        width: d.width,
        height: d.height,
        jumpY: d.jumpY,
        jumpVel: d.jumpVel,
        willJump: d.willJump,
        jumpDelay: d.jumpDelay,
        hasJumped: d.hasJumped,
        jerseyNumber: d.jerseyNumber,
        hitFlash: d.hitFlash,
        lean: 0,
      }))

      // Se espectador, não exibe barras de mira do batedor
      const renderPhase = !isActiveRef.current && st.phase === 'aiming' ? 'flying' : st.phase

      renderFrame(ctx, {
        width: w,
        height: h,
        time: st.time,
        camera,
        skyTheme: round.skyTheme,
        phase: renderPhase,
        gameMode: 'cups',
        controlMode: controlModeRef.current,
        kickType: kickTypeRef.current,
        situation: round.situation,
        ballStart: round.ballStart,
        ball: renderBall,
        wall: renderWall,
        teammates: [],
        markers: [],
        keeper: st.keeper,
        wind: round.wind,
        targets: [],
        ripples: st.ripples,
        particles: st.particles,
        classic: st.classic,
        swipe: st.swipe,
        runupProgress: st.runupProgress,
        strikerFollowThrough: st.strikerFollowThrough,
        crowdExcitement: st.crowdExcitement,
        hasUsedSwipe: st.hasUsedSwipe,
        slowMoActive: false,
        classicBarMaxBottom: dockRef.current ? dockRef.current.getBoundingClientRect().top : undefined,
      })

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round.roundIndex])

  const computeSwipeParams = (sx: number, sy: number, cx: number, cy: number) => {
    const raw = stateRef.current.dragRawPath
    const dx = cx - sx
    const dy = sy - cy
    const aimNorm = Math.max(-AIM_MAX, Math.min(AIM_MAX, dx / Math.max(76, stateRef.current.width * 0.135)))
    const heightNorm = Math.max(0.06, Math.min(1.0, (dy - 12) / Math.max(115, stateRef.current.height * 0.24)))
    // Calcula curva pelo desvio perpendicular máximo do arraste
    const len = Math.hypot(cx - sx, cy - sy) || 1
    let maxSigned = 0
    for (const pt of raw) {
      const signed = ((cx - sx) * (pt.y - sy) - (cy - sy) * (pt.x - sx)) / len
      if (Math.abs(signed) > Math.abs(maxSigned)) maxSigned = signed
    }
    const curveNorm = Math.max(-1, Math.min(1, -maxSigned / 46))
    return { aimNorm, heightNorm, curveNorm, powerPct: Math.round(heightNorm * 100) }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current
    if (!isActiveRef.current || st.phase !== 'aiming') return
    soundEngine.unlock()
    if (controlModeRef.current === 'classic') {
      triggerClassicLock()
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    st.dragRawPath = [{ x: px, y: py }]
    st.swipe = {
      active: true,
      startX: px,
      startY: py,
      currX: px,
      currY: py,
      points: [{ x: px, y: py }],
      aimNorm: 0,
      heightNorm: 0.45,
      curveNorm: 0,
      powerPct: 45,
    }
    st.hasUsedSwipe = true
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current
    if (!st.swipe.active) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    st.dragRawPath.push({ x: px, y: py })
    const params = computeSwipeParams(st.swipe.startX, st.swipe.startY, px, py)
    const cam = createCamera(round.ballStart, st.width, st.height, { situation: round.situation })
    const wallZ =
      st.onlineWall.length > 0
        ? st.onlineWall.reduce((sum, d) => sum + d.z, 0) / st.onlineWall.length
        : undefined
    const preview3d = simulatePreviewCurve(
      kickTypeRef.current,
      params.aimNorm,
      params.heightNorm,
      params.curveNorm,
      round.situation,
      round.ballStart,
      wallZ
    )
    const pts = preview3d
      .map((p) => projectPoint(p, cam, st.width, st.height))
      .filter((p) => p.visible)
      .map((p) => ({ x: p.x, y: p.y }))

    st.swipe = {
      ...st.swipe,
      currX: px,
      currY: py,
      points: pts,
      ...params,
    }
  }

  const handlePointerUp = () => {
    const st = stateRef.current
    if (!st.swipe.active) return
    const dist = Math.hypot(st.swipe.currX - st.swipe.startX, st.swipe.currY - st.swipe.startY)
    const { aimNorm, heightNorm, curveNorm } = st.swipe
    st.swipe.active = false
    st.dragRawPath = []
    if (dist < 28) return
    st.pendingLaunch = { aimNorm, heightNorm, curveNorm }
    st.phase = 'runup'
    st.runupProgress = 0
    soundEngine.playTick(920)
  }

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: isActiveKicker ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {isActiveKicker && !shotFired && !roundResult && (
        <div ref={dockRef} className="on-kicker-dock">
          <div className="on-kicker-toprow">
            <div className="mk-control-toggle mk-glass">
              <button
                className={`mk-seg-btn ${controlMode === 'classic' ? 'active' : ''}`}
                onClick={() => setControlMode('classic')}
              >
                <Gauge size={13} /> 3 Barras
              </button>
              <button
                className={`mk-seg-btn ${controlMode === 'swipe' ? 'active' : ''}`}
                onClick={() => setControlMode('swipe')}
              >
                <Hand size={13} /> Arrastar
              </button>
            </div>
          </div>

          <div className="mk-kicks-dock">
            {KICK_ORDER.map((id) => {
              const profile = KICK_PROFILES[id]
              const active = kickType === id
              const isRec = recommendedKicks.includes(id)
              return (
                <button
                  key={id}
                  className={`mk-kick-btn ${active ? 'active' : ''}`}
                  style={{
                    borderColor: active ? profile.color : isRec ? `${profile.color}66` : undefined,
                    boxShadow: active ? `0 0 14px ${profile.color}44` : undefined,
                  }}
                  onClick={() => {
                    soundEngine.unlock()
                    soundEngine.playTick(680)
                    setKickType(id)
                  }}
                >
                  {isRec && <span className="mk-tactic-badge">TÁTICO</span>}
                  <div className="mk-kick-head">
                    <span className="mk-kick-name" style={{ color: active ? profile.color : '#f1f5f9' }}>
                      {getKickIcon(id)}
                      <span className="mk-kick-full">{profile.shortName}</span>
                      <span className="mk-kick-short">{KICK_SHORT_LABELS[id]}</span>
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
