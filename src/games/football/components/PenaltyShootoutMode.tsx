import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  AIR_DRAG,
  BALL_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  PENALTY_SPOT_Z,
  POST_RADIUS,
} from '../game/constants'
import { drawAthleticGoalkeeper, drawAthleticPlayer, drawProKeeperGloves } from '../game/playerRenderer'
import { createCamera, projectPoint, unprojectToPlaneZ } from '../game/projection'
import { drawBallShadow3D, drawFootballStage3D } from '../game/renderer'
import type { NetRipple, Vec3 } from '../game/types'
import { computeKeeperGoalRect, pointerToKeeperWorld, projectFromKeeperWorld } from '../online/onlinePhysics'
import { CountryFlag } from '../../../shared/CountryFlag'
import { COUNTRIES } from '../../../shared/countries'
import {
  drawOlympicSky,
  drawOlympicStands,
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface PenaltyShootoutModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
  forcedRival?: Country
  aiDifficulty?: number
  stageBadge?: string
  autoStart?: boolean
  onMatchEnd?: (res: { won: boolean; goalsFor: number; goalsAgainst: number; score: number }) => void
}

type PenaltyStyle = 'placed' | 'power' | 'panenka'
type PenPhase =
  | 'intro'
  | 'kick_aim'
  | 'kick_power'
  | 'kick_run'
  | 'kick_fly'
  | 'save_run'
  | 'save_fly'
  | 'round_result'
  | 'finished'

type ShotOutcome = 'goal' | 'saved' | 'post' | 'miss'

const STYLE_INFO: Record<
  PenaltyStyle,
  { label: string; icon: string; color: string; greenHalf: number; speed: number }
> = {
  placed: { label: 'Colocado', icon: '🎯', color: '#38bdf8', greenHalf: 0.23, speed: 24.5 },
  power: { label: 'Bomba', icon: '💥', color: '#f43f5e', greenHalf: 0.13, speed: 32.5 },
  panenka: { label: 'Cavadinha', icon: '🪶', color: '#10b981', greenHalf: 0.2, speed: 15.2 },
}

const PENALTY_START = { x: 0, z: PENALTY_SPOT_Z }
const KEEPER_Z = 0.28

function pickRival(playerCode: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== playerCode)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

function clampGoalAim(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(-GOAL_HALF_W + 0.24, Math.min(GOAL_HALF_W - 0.24, x)),
    y: Math.max(0.28, Math.min(GOAL_HEIGHT - 0.22, y)),
  }
}

export function PenaltyShootoutMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
  forcedRival,
  aiDifficulty = 0.65,
  stageBadge,
  autoStart = false,
  onMatchEnd,
}: PenaltyShootoutModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => forcedRival ?? pickRival(country.code))
  const [phase, setPhase] = useState<PenPhase>('intro')
  const [turn, setTurn] = useState<'kick' | 'save'>('kick')
  const [style, setStyle] = useState<PenaltyStyle>('placed')
  const [myResults, setMyResults] = useState<boolean[]>([])
  const [rivalResults, setRivalResults] = useState<boolean[]>([])
  const [score, setScore] = useState(0)
  const [roundNum, setRoundNum] = useState(1)
  const [suddenDeath, setSuddenDeath] = useState(false)
  const [banner, setBanner] = useState<{ text: string; sub: string; good: boolean } | null>(null)
  const [winner, setWinner] = useState<'player' | 'rival' | null>(null)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as PenPhase,
    turn: 'kick' as 'kick' | 'save',
    style: 'placed' as PenaltyStyle,
    roundNum: 1,
    myResults: [] as boolean[],
    rivalResults: [] as boolean[],
    score: 0,
    suddenDeath: false,
    // Kick 3D state
    aimWorld: { x: 1.85, y: 1.55 },
    powerVal: 0.5,
    powerDir: 1,
    shotTarget: { x: 1.85, y: 1.55 },
    shotStyle: 'placed' as PenaltyStyle,
    shotResolved: false,
    shotOutcome: 'goal' as ShotOutcome,
    ballPos: { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z } as Vec3,
    ballVel: { x: 0, y: 0, z: 0 } as Vec3,
    ballRot: 0,
    ballTrail: [] as Vec3[],
    runProgress: 0,
    followThrough: 0,
    // Rival goalkeeper AI (in kick mode)
    aiKeeperX: 0,
    aiDiveDir: 0,
    aiDiveTargetX: 0,
    aiDiveHeight: 'mid' as 'low' | 'mid' | 'high',
    aiDiveProgress: 0,
    aiGloveFlash: 0,
    // Save state (1st person world coords)
    gloveX: 0,
    gloveY: 1.0,
    gloveTilt: 0,
    parryFlash: 0,
    catchAnim: 0,
    rivalTargetX: 0,
    rivalTargetY: 1.1,
    rivalShotSide: 1,
    rivalTelegraph: 0,
    rivalBallPos: { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z } as Vec3,
    rivalBallVel: { x: 0, y: 0, z: 0 } as Vec3,
    rivalBallTrail: [] as Vec3[],
    rivalSaved: false,
    rivalResolved: false,
    // VFX
    shake: 0,
    zoomBoost: 1,
    excitement: 0.35,
    resultTimer: 0,
    ripples: [] as NetRipple[],
    particles: [] as StageParticle[],
  })

  useEffect(() => {
    stRef.current.style = style
  }, [style])

  const checkShootoutEnd = useCallback(
    (myRes: boolean[], rivRes: boolean[]): 'player' | 'rival' | null => {
      const myG = myRes.filter(Boolean).length
      const rivG = rivRes.filter(Boolean).length
      const myDone = myRes.length
      const rivDone = rivRes.length

      if (myDone <= 5 && rivDone <= 5) {
        const myLeft = 5 - myDone
        const rivLeft = 5 - rivDone
        if (myG > rivG + rivLeft) return 'player'
        if (rivG > myG + myLeft) return 'rival'
      }
      if (myDone === rivDone && myDone >= 5 && myG !== rivG) {
        return myG > rivG ? 'player' : 'rival'
      }
      return null
    },
    []
  )

  const finishMatch = useCallback(
    (who: 'player' | 'rival', finalScore: number) => {
      const st = stRef.current
      const total = who === 'player' ? finalScore + 800 : finalScore
      st.score = total
      st.phase = 'finished'
      setScore(total)
      setWinner(who)
      setPhase('finished')
      if (who === 'player') {
        soundEngine.playGoalCheer(true)
        spawnConfetti2D(st.particles, st.w, st.h * 0.28, 60)
      }
      if (!reportedRef.current) {
        reportedRef.current = true
        onFinishScore(total)
      }
    },
    [onFinishScore]
  )

  const resetKickBall = useCallback(() => {
    const st = stRef.current
    st.ballPos = { x: PENALTY_START.x, y: BALL_RADIUS, z: PENALTY_START.z }
    st.ballVel = { x: 0, y: 0, z: 0 }
    st.ballTrail = []
    st.ballRot = 0
    st.shotResolved = false
    st.runProgress = 0
    st.followThrough = 0
    st.aiKeeperX = 0
    st.aiDiveDir = 0
    st.aiDiveTargetX = 0
    st.aiDiveProgress = 0
    st.aiGloveFlash = 0
  }, [])

  const advanceTurn = useCallback(() => {
    const st = stRef.current
    const ended = checkShootoutEnd(st.myResults, st.rivalResults)
    if (ended) {
      finishMatch(ended, st.score)
      return
    }
    setBanner(null)
    st.catchAnim = 0
    st.parryFlash = 0
    st.rivalSaved = false
    st.rivalResolved = false
    st.rivalBallTrail = []
    st.zoomBoost = 1

    if (st.turn === 'kick') {
      st.turn = 'save'
      st.phase = 'save_run'
      st.runProgress = 0
      const corners = [-2.95, -2.2, -1.25, 1.25, 2.2, 2.95]
      const chosenX = corners[Math.floor(Math.random() * corners.length)]
      st.rivalShotSide = chosenX >= 0 ? 1 : -1
      st.rivalTargetX = Math.max(-GOAL_HALF_W + 0.35, Math.min(GOAL_HALF_W - 0.35, chosenX + (Math.random() - 0.5) * 0.32))
      st.rivalTargetY = 0.42 + Math.random() * 1.65
      st.rivalTelegraph = 0
      st.rivalBallPos = { x: 0, y: BALL_RADIUS, z: PENALTY_SPOT_Z }
      st.rivalBallVel = { x: 0, y: 0, z: 0 }
      setTurn('save')
      setPhase('save_run')
    } else {
      const nextRound = st.roundNum + 1
      st.roundNum = nextRound
      const sd = nextRound > 5
      st.suddenDeath = sd
      st.turn = 'kick'
      st.phase = 'kick_aim'
      st.powerVal = 0.5
      st.powerDir = 1
      resetKickBall()
      setRoundNum(nextRound)
      setSuddenDeath(sd)
      setTurn('kick')
      setPhase('kick_aim')
    }
  }, [checkShootoutEnd, finishMatch, resetKickBall])

  const startGame = useCallback(() => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    const newRival = forcedRival ?? pickRival(country.code)
    setRival(newRival)
    reportedRef.current = false
    const st = stRef.current
    st.myResults = []
    st.rivalResults = []
    st.score = 0
    st.roundNum = 1
    st.suddenDeath = false
    st.turn = 'kick'
    st.phase = 'kick_aim'
    st.aimWorld = { x: 1.85, y: 1.55 }
    st.powerVal = 0.5
    st.powerDir = 1
    st.ripples = []
    st.particles = []
    st.zoomBoost = 1
    resetKickBall()
    setMyResults([])
    setRivalResults([])
    setScore(0)
    setRoundNum(1)
    setSuddenDeath(false)
    setWinner(null)
    setBanner(null)
    setTurn('kick')
    setPhase('kick_aim')
  }, [country.code, forcedRival, resetKickBall])

  useEffect(() => {
    if (autoStart) startGame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, forcedRival?.code])

  const launchPlayerShot = useCallback(() => {
    const st = stRef.current
    const info = STYLE_INFO[st.shotStyle]
    const tx = st.shotTarget.x
    const ty = st.shotTarget.y
    const dist = Math.hypot(tx - PENALTY_START.x, -PENALTY_START.z)
    const flightT = Math.max(0.36, dist / (info.speed * 0.94))
    const dragComp = 1 + Math.min(0.18, AIR_DRAG * info.speed * flightT * 0.45)

    if (st.shotStyle === 'panenka') {
      const chipT = Math.max(0.95, flightT * 1.15)
      st.ballVel = {
        x: ((tx - PENALTY_START.x) / chipT) * dragComp,
        y: (ty - BALL_RADIUS + 0.5 * GRAVITY * chipT * chipT) / chipT,
        z: (-PENALTY_START.z / chipT) * dragComp,
      }
    } else {
      st.ballVel = {
        x: ((tx - PENALTY_START.x) / flightT) * dragComp,
        y: (ty - BALL_RADIUS + 0.5 * GRAVITY * flightT * flightT) / flightT,
        z: (-PENALTY_START.z / flightT) * dragComp,
      }
    }
    st.ballTrail = [{ ...st.ballPos }]
    st.shotResolved = false
    soundEngine.playKick(
      st.shotStyle === 'power' ? 'knuckleball' : st.shotStyle === 'panenka' ? 'chip' : 'placed',
      true
    )

    // IA do goleiro rival escolhe o canto escalonado pela força da seleção!
    const pickLeft = Math.random() < 0.5
    const guessChance = Math.min(0.68, 0.20 + aiDifficulty * 0.44 + (st.roundNum - 1) * 0.025)
    if (st.shotStyle === 'panenka') {
      st.aiDiveDir = Math.random() < 0.8 ? (pickLeft ? -1 : 1) : 0
    } else if (Math.random() < guessChance) {
      st.aiDiveDir = tx < -0.5 ? -1 : tx > 0.5 ? 1 : 0
    } else {
      st.aiDiveDir = pickLeft ? -1 : 1
    }
    st.aiDiveTargetX = st.aiDiveDir * (1.85 + Math.random() * 0.95)
    st.aiDiveHeight = ty > 1.65 ? 'high' : ty < 0.85 ? 'low' : 'mid'
    st.aiDiveProgress = 0
  }, [])

  const triggerPlayerKick = useCallback(() => {
    const st = stRef.current
    if (st.phase !== 'kick_power') return
    soundEngine.unlock()
    const info = STYLE_INFO[st.style]
    const err = Math.abs(st.powerVal - 0.5)
    let jitterX = 0
    let jitterY = 0
    if (err > info.greenHalf) {
      const severity = Math.min(1, (err - info.greenHalf) / (0.5 - info.greenHalf))
      jitterX = (Math.random() - 0.5) * 1.65 * severity
      jitterY = (0.35 + Math.random() * 0.95) * severity
    }
    st.shotStyle = st.style
    st.shotTarget = {
      x: st.aimWorld.x + jitterX,
      y: Math.max(0.22, st.aimWorld.y + jitterY),
    }
    st.runProgress = 0
    st.followThrough = 0
    st.phase = 'kick_run'
    setPhase('kick_run')
  }, [])

  const updateAimFromPointer = (px: number, py: number) => {
    const st = stRef.current
    const cam = createCamera(PENALTY_START, st.w, st.h, { zoom: 1.0 })
    const hit = unprojectToPlaneZ(px, py, 0, cam, st.w, st.h)
    if (!hit) return
    st.aimWorld = clampGoalAim(hit.x, hit.y)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    soundEngine.unlock()

    if (st.phase === 'kick_aim') {
      updateAimFromPointer(px, py)
      st.powerVal = 0.06
      st.powerDir = 1
      st.phase = 'kick_power'
      soundEngine.playTick(720)
      setPhase('kick_power')
      return
    }

    if (st.phase === 'kick_power') {
      triggerPlayerKick()
      return
    }

    if (st.phase === 'save_run' || st.phase === 'save_fly') {
      const gr = computeKeeperGoalRect(st.w, st.h)
      const world = pointerToKeeperWorld(px, py, gr)
      st.gloveTilt = Math.max(-0.45, Math.min(0.45, (world.x - st.gloveX) * 0.26))
      st.gloveX = world.x
      st.gloveY = world.y
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // ignora
      }
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top

    if (st.phase === 'kick_aim') {
      updateAimFromPointer(px, py)
      return
    }

    if (st.phase === 'save_run' || st.phase === 'save_fly') {
      const gr = computeKeeperGoalRect(st.w, st.h)
      const world = pointerToKeeperWorld(px, py, gr)
      st.gloveTilt = Math.max(-0.45, Math.min(0.45, (world.x - st.gloveX) * 0.28))
      st.gloveX = world.x
      st.gloveY = world.y
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = stRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 24)
      st.parryFlash = Math.max(0, st.parryFlash - dt * 3.5)
      st.aiGloveFlash = Math.max(0, st.aiGloveFlash - dt * 3.2)
      st.gloveTilt *= Math.pow(0.08, dt)
      st.excitement = Math.max(0.25, st.excitement - dt * 0.2)
      st.ripples = st.ripples
        .map((r) => ({ ...r, age: r.age + dt }))
        .filter((r) => r.age < 1.35)

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      st.w = w
      st.h = h
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      // === SIMULAÇÃO ===
      if (st.phase === 'kick_power') {
        const oscSpeed = st.style === 'power' ? 2.15 : st.style === 'panenka' ? 1.55 : 1.72
        st.powerVal += st.powerDir * dt * oscSpeed
        if (st.powerVal >= 1) {
          st.powerVal = 1
          st.powerDir = -1
        } else if (st.powerVal <= 0) {
          st.powerVal = 0
          st.powerDir = 1
        }
      } else if (st.phase === 'kick_run') {
        st.runProgress = Math.min(1, st.runProgress + dt * 2.45)
        if (st.runProgress >= 1) {
          st.phase = 'kick_fly'
          launchPlayerShot()
          setPhase('kick_fly')
        }
      } else if (st.phase === 'kick_fly' || (st.phase === 'round_result' && st.turn === 'kick')) {
        st.followThrough = Math.min(1, st.followThrough + dt * 4.8)
        st.zoomBoost += ((st.phase === 'kick_fly' ? 1.07 : 1.0) - st.zoomBoost) * Math.min(1, dt * 4)

        // Goleiro rival mergulha
        if (st.aiDiveDir !== 0) {
          st.aiDiveProgress = Math.min(1, st.aiDiveProgress + dt * (st.shotStyle === 'panenka' ? 2.2 : 2.95))
          st.aiKeeperX += (st.aiDiveTargetX - st.aiKeeperX) * Math.min(1, dt * 6.5)
        }

        // Física 3D com substeps
        const steps = 4
        const sub = dt / steps
        for (let i = 0; i < steps; i++) {
          const prevZ = st.ballPos.z
          const spd = Math.hypot(st.ballVel.x, st.ballVel.y, st.ballVel.z)
          const drag = AIR_DRAG * spd
          st.ballVel.x += -drag * st.ballVel.x * sub
          st.ballVel.y += (-drag * st.ballVel.y - GRAVITY) * sub
          st.ballVel.z += -drag * st.ballVel.z * sub
          st.ballPos.x += st.ballVel.x * sub
          st.ballPos.y += st.ballVel.y * sub
          st.ballPos.z += st.ballVel.z * sub
          st.ballRot += spd * 2.2 * sub

          // Chão
          if (st.ballPos.y <= BALL_RADIUS) {
            st.ballPos.y = BALL_RADIUS
            if (st.ballVel.y < -0.9) st.ballVel.y = -st.ballVel.y * 0.52
            else st.ballVel.y = 0
            st.ballVel.x *= 0.88
            st.ballVel.z *= 0.88
          }

          // Rede traseira / laterais dentro do gol
          if (Math.abs(st.ballPos.x) < GOAL_HALF_W && st.ballPos.y < GOAL_HEIGHT && st.ballPos.z < -GOAL_DEPTH + BALL_RADIUS) {
            st.ballPos.z = -GOAL_DEPTH + BALL_RADIUS
            if (st.ballVel.z < -1.5) {
              st.ripples.push({
                x: st.ballPos.x,
                y: st.ballPos.y,
                z: -GOAL_DEPTH,
                age: 0,
                strength: Math.min(1.4, Math.abs(st.ballVel.z) / 14),
                side: 'back',
              })
              st.ballVel.z = -st.ballVel.z * 0.16
              st.ballVel.x *= 0.42
            } else {
              st.ballVel.z = 0
            }
          }

          if (!st.shotResolved) {
            // 1. Defesa do goleiro rival em z = KEEPER_Z
            if (prevZ > KEEPER_Z && st.ballPos.z <= KEEPER_Z) {
              const reachX = st.aiDiveDir !== 0 ? 1.18 : 0.72
              const reachY = st.aiDiveHeight === 'high' ? 2.15 : st.aiDiveHeight === 'low' ? 1.25 : 1.85
              const hitKeeper =
                Math.abs(st.ballPos.x - st.aiKeeperX) < reachX &&
                st.ballPos.y <= reachY &&
                !(st.shotStyle === 'panenka' && Math.abs(st.ballPos.x) < 0.7 && st.aiDiveDir !== 0 && st.ballPos.y > 1.35)
              if (hitKeeper) {
                st.shotResolved = true
                st.shotOutcome = 'saved'
                st.aiGloveFlash = 1
                st.ballVel.z = Math.abs(st.ballVel.z) * 0.45 + 3.5
                st.ballVel.x = (st.ballPos.x - st.aiKeeperX) * 5.2 + (Math.random() - 0.5) * 2
                st.ballVel.y = 4.2
                st.myResults = [...st.myResults, false]
                st.shake = 6
                soundEngine.playSave(0.95)
                soundEngine.playMissGroan()
                const cam = createCamera(PENALTY_START, w, h, { zoom: st.zoomBoost })
                const sp = projectPoint(st.ballPos, cam, w, h)
                if (sp.visible) spawnBurst(st.particles, sp.x, sp.y, 18, '#38bdf8', { speed: 170 })
                setMyResults([...st.myResults])
                setBanner({ text: 'DEFENDEU!', sub: 'Goleiro rival salvou no canto', good: false })
                st.phase = 'round_result'
                st.resultTimer = 1.4
                setPhase('round_result')
              }
            }

            // 2. Cruzou a linha do gol (z = 0)
            if (!st.shotResolved && prevZ > 0 && st.ballPos.z <= 0) {
              const bx = st.ballPos.x
              const by = st.ballPos.y
              const hitLeftPost = Math.abs(bx + GOAL_HALF_W) < POST_RADIUS + BALL_RADIUS * 0.85 && by <= GOAL_HEIGHT + POST_RADIUS
              const hitRightPost = Math.abs(bx - GOAL_HALF_W) < POST_RADIUS + BALL_RADIUS * 0.85 && by <= GOAL_HEIGHT + POST_RADIUS
              const hitBar = Math.abs(by - GOAL_HEIGHT) < POST_RADIUS + BALL_RADIUS * 0.85 && Math.abs(bx) <= GOAL_HALF_W + POST_RADIUS

              if (hitLeftPost || hitRightPost || hitBar) {
                st.shotResolved = true
                st.shotOutcome = 'post'
                st.ballVel.z = Math.abs(st.ballVel.z) * 0.42
                st.ballVel.x = hitLeftPost ? 3.5 : hitRightPost ? -3.5 : st.ballVel.x * 0.6
                st.ballVel.y = hitBar ? 3.8 : st.ballVel.y
                st.myResults = [...st.myResults, false]
                st.shake = 10
                soundEngine.playPostClang(1.0)
                soundEngine.playMissGroan()
                const cam = createCamera(PENALTY_START, w, h, { zoom: st.zoomBoost })
                const sp = projectPoint(st.ballPos, cam, w, h)
                if (sp.visible) spawnBurst(st.particles, sp.x, sp.y, 20, '#fef08a', { speed: 210 })
                setMyResults([...st.myResults])
                setBanner({ text: hitBar ? 'NO TRAVESSÃO!' : 'NA TRAVE!', sub: 'Por muito pouco!', good: false })
                st.phase = 'round_result'
                st.resultTimer = 1.4
                setPhase('round_result')
              } else if (Math.abs(bx) < GOAL_HALF_W - BALL_RADIUS * 0.3 && by > 0 && by < GOAL_HEIGHT - BALL_RADIUS * 0.25) {
                st.shotResolved = true
                st.shotOutcome = 'goal'
                const topCorner = Math.abs(bx) > 2.35 && by > 1.55
                const pts = 250 + (topCorner || st.shotStyle === 'panenka' ? 100 : 0)
                st.score += pts
                st.myResults = [...st.myResults, true]
                st.excitement = 1
                st.shake = 8
                soundEngine.playNetSwish()
                soundEngine.playGoalCheer(topCorner || st.shotStyle === 'panenka')
                const cam = createCamera(PENALTY_START, w, h, { zoom: st.zoomBoost })
                const sp = projectPoint(st.ballPos, cam, w, h)
                if (sp.visible) spawnBurst(st.particles, sp.x, sp.y, 24, '#fde047', { speed: 210 })
                setScore(st.score)
                setMyResults([...st.myResults])
                setBanner({
                  text: st.shotStyle === 'panenka' ? 'CAVADINHA!' : topCorner ? 'NO ÂNGULO!' : 'GOLAÇO!',
                  sub: `+${pts} pts`,
                  good: true,
                })
                st.phase = 'round_result'
                st.resultTimer = 1.4
                setPhase('round_result')
              } else {
                st.shotResolved = true
                st.shotOutcome = 'miss'
                st.myResults = [...st.myResults, false]
                st.shake = 5
                soundEngine.playMissGroan()
                setMyResults([...st.myResults])
                setBanner({ text: 'PRA FORA!', sub: 'Errou o alvo na barra de precisão', good: false })
                st.phase = 'round_result'
                st.resultTimer = 1.35
                setPhase('round_result')
              }
            }
          }
        }

        if (st.phase === 'kick_fly') {
          st.ballTrail.push({ ...st.ballPos })
          if (st.ballTrail.length > 18) st.ballTrail.shift()
        } else if (st.phase === 'round_result') {
          st.resultTimer -= dt
          if (st.resultTimer <= 0) advanceTurn()
        }
      } else if (st.phase === 'save_run') {
        st.runProgress = Math.min(1, st.runProgress + dt * 1.15)
        const telStart = st.roundNum >= 4 || st.suddenDeath ? 0.72 : 0.58
        st.rivalTelegraph = st.runProgress >= telStart ? (st.runProgress - telStart) / (1 - telStart) : 0
        if (st.runProgress >= 1) {
          const flightT = Math.max(0.42, 0.72 - aiDifficulty * 0.2 - Math.min(0.1, (st.roundNum - 1) * 0.02))
          st.rivalBallVel = {
            x: st.rivalTargetX / flightT,
            y: (st.rivalTargetY - BALL_RADIUS + 0.5 * GRAVITY * flightT * flightT) / flightT,
            z: -PENALTY_SPOT_Z / flightT,
          }
          st.rivalBallTrail = [{ ...st.rivalBallPos }]
          st.phase = 'save_fly'
          soundEngine.playKick('placed', false)
          setPhase('save_fly')
        }
      } else if (st.phase === 'save_fly' || (st.phase === 'round_result' && st.turn === 'save')) {
        const steps = 3
        const sub = dt / steps
        for (let i = 0; i < steps; i++) {
          const prevZ = st.rivalBallPos.z
          st.rivalBallVel.y -= GRAVITY * sub
          st.rivalBallPos.x += st.rivalBallVel.x * sub
          st.rivalBallPos.y = Math.max(BALL_RADIUS, st.rivalBallPos.y + st.rivalBallVel.y * sub)
          st.rivalBallPos.z += st.rivalBallVel.z * sub

          if (!st.rivalResolved && prevZ > 0 && st.rivalBallPos.z <= 0) {
            st.rivalResolved = true
            const gr = computeKeeperGoalRect(w, h)
            const dist = Math.hypot((st.rivalBallPos.x - st.gloveX) / 0.78, (st.rivalBallPos.y - st.gloveY) / 0.56)
            const gp = projectFromKeeperWorld(st.rivalBallPos.x, st.rivalBallPos.y, 0, gr)
            if (dist <= 1.06) {
              st.rivalSaved = true
              const isCatch = dist <= 0.6
              st.parryFlash = 1
              st.score += 320
              st.rivalResults = [...st.rivalResults, false]
              st.excitement = 0.95
              st.shake = 7
              soundEngine.playSave(1.0)
              soundEngine.playGoalCheer(false)
              spawnBurst(st.particles, gp.x, gp.y, 22, isCatch ? '#4ade80' : '#fde047', { speed: 190 })
              if (isCatch) {
                st.catchAnim = 1
              } else {
                st.rivalBallVel.z = 7.5
                st.rivalBallVel.x = (st.rivalBallPos.x >= st.gloveX ? 1 : -1) * 6.5
                st.rivalBallVel.y = 4.2
              }
              setBanner({ text: isCatch ? 'ENCAIXOU!' : 'ESPALMOU!', sub: '+320 pts', good: true })
            } else {
              st.rivalResults = [...st.rivalResults, true]
              st.shake = 9
              soundEngine.playNetSwish()
              soundEngine.playMissGroan()
              setBanner({ text: 'GOL DO RIVAL', sub: `${rival.flag} ${rival.code} converteu`, good: false })
            }
            setScore(st.score)
            setRivalResults([...st.rivalResults])
            st.phase = 'round_result'
            st.resultTimer = 1.4
            setPhase('round_result')
          }
        }
        if (st.phase === 'save_fly') {
          st.rivalBallTrail.push({ ...st.rivalBallPos })
          if (st.rivalBallTrail.length > 14) st.rivalBallTrail.shift()
        } else if (st.phase === 'round_result') {
          st.resultTimer -= dt
          if (st.resultTimer <= 0) advanceTurn()
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.6 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
      ctx.save()
      ctx.translate(sx, sy)

      if (st.turn === 'save' && st.phase !== 'intro') {
        // === VISÃO DE GOLEIRO (1ª PESSOA POLIDA) ===
        const gr = computeKeeperGoalRect(w, h)
        const gW = gr.right - gr.left
        const gH = gr.bottom - gr.top
        const horizonY = gr.top + gH * 0.36
        drawOlympicSky(ctx, w, horizonY, 'night', st.time)
        drawOlympicStands(ctx, w, horizonY, 'night', st.time, st.excitement, ['PÊNALTIS', country.code, 'VS', rival.code])

        const turf = ctx.createLinearGradient(0, horizonY, 0, h)
        turf.addColorStop(0, '#0d3f1d')
        turf.addColorStop(0.5, '#166534')
        turf.addColorStop(1, '#14532d')
        ctx.fillStyle = turf
        ctx.fillRect(0, horizonY, w, h - horizonY)

        // Faixas cortadas do gramado em perspectiva
        for (let z = 0; z < 24; z += 4) {
          if ((z / 4) % 2 === 1) {
            const p0 = projectFromKeeperWorld(-16, 0, z, gr)
            const p1 = projectFromKeeperWorld(16, 0, z, gr)
            const p2 = projectFromKeeperWorld(16, 0, z + 4, gr)
            const p3 = projectFromKeeperWorld(-16, 0, z + 4, gr)
            ctx.fillStyle = 'rgba(255,255,255,0.055)'
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.lineTo(p2.x, p2.y)
            ctx.lineTo(p3.x, p3.y)
            ctx.closePath()
            ctx.fill()
          }
        }

        // Linhas da pequena/grande área
        ctx.strokeStyle = 'rgba(255,255,255,0.72)'
        ctx.lineWidth = 2.5
        const lineK = (x1: number, z1: number, x2: number, z2: number) => {
          const a = projectFromKeeperWorld(x1, 0, z1, gr)
          const b = projectFromKeeperWorld(x2, 0, z2, gr)
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
        lineK(-9.16, 0, -9.16, 5.5)
        lineK(9.16, 0, 9.16, 5.5)
        lineK(-9.16, 5.5, 9.16, 5.5)
        lineK(-16, 16.5, 16, 16.5)

        // Marca da cal
        const penSpot = projectFromKeeperWorld(0, 0, PENALTY_SPOT_Z, gr)
        ctx.fillStyle = 'rgba(255,255,255,0.88)'
        ctx.beginPath()
        ctx.ellipse(penSpot.x, penSpot.y, Math.max(4, penSpot.scale * 0.22), Math.max(2, penSpot.scale * 0.08), 0, 0, Math.PI * 2)
        ctx.fill()

        // Batedor rival + sombra + telégrafo corporal natural
        const runOffsetZ = st.phase === 'save_run' ? (1 - st.runProgress) * 2.4 : 0
        const kx = -0.35 + runOffsetZ * 0.14
        const kz = PENALTY_SPOT_Z + 0.45 + runOffsetZ
        const kShadow = projectFromKeeperWorld(kx, 0, kz, gr)
        ctx.fillStyle = 'rgba(0,0,0,0.36)'
        ctx.beginPath()
        ctx.ellipse(kShadow.x, kShadow.y, Math.max(8, kShadow.scale * 0.34), Math.max(3, kShadow.scale * 0.1), 0, 0, Math.PI * 2)
        ctx.fill()

        const kH = Math.max(42, kShadow.scale * 1.82)
        drawAthleticPlayer(ctx, {
          x: kShadow.x,
          y: kShadow.y,
          height: kH,
          width: kH * 0.27,
          view: 'front',
          pose: 'striker',
          jerseyPrimary: rival.primary,
          jerseySecondary: rival.secondary,
          shortsColor: rival.secondary,
          sockColor: rival.primary,
          jerseyNumber: 9,
          bodyTilt: st.rivalTelegraph * (-st.rivalShotSide * 0.15),
          followKick: st.phase === 'save_fly' || st.phase === 'round_result' ? 0.85 : 0,
        })

        // Sutil brilho indicador no lado do gol (rodadas 1–3 apenas)
        if (st.phase === 'save_run' && st.rivalTelegraph > 0.1 && st.roundNum <= 3 && !st.suddenDeath) {
          const hintX = st.rivalShotSide > 0 ? gr.left + gW * 0.22 : gr.right - gW * 0.22
          const glow = ctx.createRadialGradient(hintX, gr.top + gH * 0.55, 4, hintX, gr.top + gH * 0.55, gW * 0.24)
          glow.addColorStop(0, `rgba(253, 224, 71, ${(st.rivalTelegraph * 0.22).toFixed(3)})`)
          glow.addColorStop(1, 'rgba(253, 224, 71, 0)')
          ctx.fillStyle = glow
          ctx.fillRect(gr.left, gr.top, gW, gH)
        }

        // Rastro da bola rival
        if (st.rivalBallTrail.length > 1) {
          for (let i = 1; i < st.rivalBallTrail.length; i++) {
            const p0 = projectFromKeeperWorld(st.rivalBallTrail[i - 1].x, st.rivalBallTrail[i - 1].y, st.rivalBallTrail[i - 1].z, gr)
            const p1 = projectFromKeeperWorld(st.rivalBallTrail[i].x, st.rivalBallTrail[i].y, st.rivalBallTrail[i].z, gr)
            const ratio = i / st.rivalBallTrail.length
            ctx.strokeStyle = '#fde047'
            ctx.globalAlpha = ratio * 0.65
            ctx.lineWidth = Math.max(2, BALL_RADIUS * p1.scale * 1.1 * ratio)
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.stroke()
          }
          ctx.globalAlpha = 1
        }

        // Bola + sombra
        if (st.catchAnim === 0) {
          const bShadow = projectFromKeeperWorld(st.rivalBallPos.x, 0, Math.max(-0.1, st.rivalBallPos.z), gr)
          ctx.fillStyle = 'rgba(0,0,0,0.4)'
          ctx.beginPath()
          ctx.ellipse(bShadow.x, bShadow.y, Math.max(4, BALL_RADIUS * bShadow.scale), Math.max(2, BALL_RADIUS * bShadow.scale * 0.35), 0, 0, Math.PI * 2)
          ctx.fill()
          const bp = projectFromKeeperWorld(st.rivalBallPos.x, st.rivalBallPos.y, Math.max(-0.2, st.rivalBallPos.z), gr)
          drawOlympicSoccerBall(ctx, bp.x, bp.y, Math.max(7, BALL_RADIUS * bp.scale), st.time * 9, {
            glowColor: st.phase === 'save_fly' ? '#fde047' : undefined,
          })
        }

        // Traves
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.94)'
        ctx.lineWidth = 10
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(gr.left, gr.bottom)
        ctx.lineTo(gr.left, gr.top)
        ctx.lineTo(gr.right, gr.top)
        ctx.lineTo(gr.right, gr.bottom)
        ctx.stroke()

        // Luvas pro
        const gp = projectFromKeeperWorld(st.gloveX, st.gloveY, 0, gr)
        const gs = w < h ? Math.max(0.76, Math.min(1.16, gW / 500)) : Math.max(0.78, Math.min(1.22, gW / 760))
        drawProKeeperGloves(ctx, gp.x, gp.y, gs, st.gloveTilt, country.primary, st.parryFlash > 0.1, st.catchAnim > 0)
        if (st.catchAnim > 0) {
          drawOlympicSoccerBall(ctx, gp.x, gp.y, 26 * gs, st.time * 0.6)
        }
      } else {
        // === VISÃO DE COBRANÇA (ENGINE 3D REAL DO MAGICAL KICKS!) ===
        const cam = createCamera(PENALTY_START, w, h, {
          followBall: st.phase === 'kick_fly' ? st.ballPos : undefined,
          zoom: st.zoomBoost,
          shakeX: sx * 0.015,
          shakeY: sy * 0.015,
        })

        drawFootballStage3D(ctx, {
          width: w,
          height: h,
          camera: cam,
          skyTheme: 'night',
          time: st.time,
          crowdExcitement: st.excitement,
          ripples: st.ripples,
          ballSpot: PENALTY_START,
        })

        // Linha guia sutil + mira travada DENTRO do gol
        if (st.phase === 'kick_aim' || st.phase === 'kick_power') {
          const bp = projectPoint({ x: PENALTY_START.x, y: 0.05, z: PENALTY_START.z }, cam, w, h)
          const tp = projectPoint({ x: st.aimWorld.x, y: st.aimWorld.y, z: 0 }, cam, w, h)
          const col = st.phase === 'kick_power' ? '#fde047' : STYLE_INFO[st.style].color
          if (bp.visible && tp.visible) {
            ctx.save()
            ctx.strokeStyle = `${col}66`
            ctx.lineWidth = 2.5
            ctx.setLineDash([7, 7])
            ctx.beginPath()
            ctx.moveTo(bp.x, bp.y)
            ctx.lineTo(tp.x, tp.y)
            ctx.stroke()
            ctx.setLineDash([])

            const pulse = 1 + Math.sin(st.time * 7) * 0.1
            const r = Math.max(13, 18 * pulse)
            ctx.strokeStyle = col
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.arc(tp.x, tp.y, r, 0, Math.PI * 2)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(tp.x - r - 6, tp.y)
            ctx.lineTo(tp.x - r + 4, tp.y)
            ctx.moveTo(tp.x + r - 4, tp.y)
            ctx.lineTo(tp.x + r + 6, tp.y)
            ctx.moveTo(tp.x, tp.y - r - 6)
            ctx.lineTo(tp.x, tp.y - r + 4)
            ctx.moveTo(tp.x, tp.y + r - 4)
            ctx.lineTo(tp.x, tp.y + r + 6)
            ctx.stroke()
            ctx.restore()
          }
        }

        // Entidades ordenadas por profundidade 3D
        const drawList: Array<{ depth: number; draw: () => void }> = []

        // Goleiro rival (1.88m em z = 0.28m)
        const kgP = projectPoint({ x: st.aiKeeperX, y: 0, z: KEEPER_Z }, cam, w, h)
        if (kgP.visible) {
          drawList.push({
            depth: kgP.depth,
            draw: () => {
              const s = kgP.scale
              ctx.fillStyle = 'rgba(0,0,0,0.36)'
              ctx.beginPath()
              ctx.ellipse(kgP.x, kgP.y, (st.aiDiveDir !== 0 ? 0.72 : 0.42) * s, 0.1 * s, 0, 0, Math.PI * 2)
              ctx.fill()
              drawAthleticGoalkeeper(ctx, {
                x: kgP.x,
                y: kgP.y,
                h: 1.88 * s,
                w: 0.52 * s,
                diveAngle: st.aiDiveDir * st.aiDiveProgress * (st.aiDiveHeight === 'low' ? 1.24 : 1.04),
                diveDir: st.aiDiveDir,
                diving: st.aiDiveDir !== 0 && st.aiDiveProgress > 0.05,
                time: st.time,
                gloveFlash: st.aiGloveFlash,
              })
            },
          })
        }

        // Rastro da bola
        if (st.ballTrail.length > 1) {
          const midP = projectPoint(st.ballTrail[Math.floor(st.ballTrail.length / 2)], cam, w, h)
          drawList.push({
            depth: Math.max(midP.depth, kgP.depth + 0.01) - 0.5,
            draw: () => {
              const tc = STYLE_INFO[st.shotStyle].color
              for (let i = 1; i < st.ballTrail.length; i++) {
                const p0 = projectPoint(st.ballTrail[i - 1], cam, w, h)
                const p1 = projectPoint(st.ballTrail[i], cam, w, h)
                if (!p0.visible || !p1.visible) continue
                const ratio = i / st.ballTrail.length
                ctx.strokeStyle = tc
                ctx.globalAlpha = ratio * 0.65
                ctx.lineWidth = Math.max(2, BALL_RADIUS * p1.scale * 1.15 * ratio)
                ctx.lineCap = 'round'
                ctx.beginPath()
                ctx.moveTo(p0.x, p0.y)
                ctx.lineTo(p1.x, p1.y)
                ctx.stroke()
              }
              ctx.globalAlpha = 1
            },
          })
        }

        // Bola 3D oficial (0.22m!)
        const bp = projectPoint(st.ballPos, cam, w, h)
        if (bp.visible) {
          drawList.push({
            depth: bp.depth,
            draw: () => {
              drawBallShadow3D(ctx, cam, w, h, st.ballPos)
              drawOlympicSoccerBall(ctx, bp.x, bp.y, Math.max(4, BALL_RADIUS * bp.scale), st.ballRot, {
                glowColor: st.phase === 'kick_fly' ? STYLE_INFO[st.shotStyle].color : undefined,
              })
            },
          })
        }

        // Batedor #10 (1.82m com corrida e sombra!)
        const runEase = 1 - Math.pow(1 - st.runProgress, 2)
        const sxW = -1.1 + (-0.52 + 1.1) * runEase
        const szW = PENALTY_SPOT_Z + 2.35 + (0.45 - 2.35) * runEase
        const sp = projectPoint({ x: sxW, y: 0, z: szW }, cam, w, h)
        if (sp.visible) {
          drawList.push({
            depth: sp.depth,
            draw: () => {
              const s = sp.scale
              ctx.fillStyle = 'rgba(0,0,0,0.34)'
              ctx.beginPath()
              ctx.ellipse(sp.x, sp.y, 0.34 * s, 0.1 * s, 0, 0, Math.PI * 2)
              ctx.fill()
              drawAthleticPlayer(ctx, {
                x: sp.x,
                y: sp.y,
                height: 1.82 * s,
                width: 0.48 * s,
                view: 'back',
                pose: 'striker',
                jerseyPrimary: country.primary,
                jerseySecondary: country.secondary,
                shortsColor: country.secondary,
                sockColor: country.primary,
                jerseyNumber: 10,
                hairStyle: 'ponytail',
                followKick: st.followThrough,
                runSwing: st.phase === 'kick_run' ? Math.sin(st.runProgress * Math.PI * 2.5) * 0.18 : 0,
                bodyTilt: -st.followThrough * 0.11 + (st.phase === 'kick_run' ? 0.06 : 0),
              })
            },
          })
        }

        drawList.sort((a, b) => b.depth - a.depth)
        for (const item of drawList) item.draw()

        // Barra de precisão no passo 2
        if (st.phase === 'kick_power') {
          const info = STYLE_INFO[st.style]
          const barW = Math.min(320, w * 0.8)
          const barH = 18
          const barX = (w - barW) * 0.5
          const barY = h - (w < 640 ? 128 : 118)
          ctx.fillStyle = 'rgba(15,23,42,0.88)'
          ctx.beginPath()
          ctx.roundRect(barX, barY, barW, barH, 999)
          ctx.fill()
          ctx.strokeStyle = 'rgba(255,255,255,0.28)'
          ctx.lineWidth = 1.5
          ctx.stroke()

          const greenLeft = barX + (0.5 - info.greenHalf) * barW
          const greenW = info.greenHalf * 2 * barW
          ctx.fillStyle = '#22c55e'
          ctx.beginPath()
          ctx.roundRect(greenLeft, barY + 2, greenW, barH - 4, 999)
          ctx.fill()
          ctx.fillStyle = '#fde047'
          ctx.fillRect(barX + barW * 0.455, barY + 2, barW * 0.09, barH - 4)

          const cx = barX + 6 + st.powerVal * (barW - 12)
          ctx.fillStyle = '#ffffff'
          ctx.strokeStyle = '#0f172a'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.roundRect(cx - 5, barY - 5, 10, barH + 10, 5)
          ctx.fill()
          ctx.stroke()
        }
      }

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [advanceTurn, country.code, country.primary, country.secondary, launchPlayerShot, rival.code, rival.flag, rival.primary, rival.secondary])

  const renderDots = (res: boolean[], count = 5) => (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
      {Array.from({ length: Math.max(count, res.length) }).map((_, i) => (
        <span
          key={i}
          style={{
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: i >= res.length ? 'rgba(255,255,255,0.2)' : res[i] ? '#4ade80' : '#ef4444',
            border: '1px solid rgba(255,255,255,0.35)',
          }}
        />
      ))}
    </span>
  )

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: phase === 'kick_aim' || phase === 'kick_power' ? 'crosshair' : 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass" style={{ display: 'inline-flex', gap: 10 }}>
          <span className="oh-target-pill" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            {country.flag} {renderDots(myResults)}
          </span>
          <span style={{ opacity: 0.55, fontSize: 11 }}>{suddenDeath ? 'MS' : `R${roundNum}`}</span>
          <span className="oh-target-pill" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            {renderDots(rivalResults)} {rival.flag}
          </span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase !== 'intro' && phase !== 'finished' && (
        <div className="oh-float-hud">
          {stageBadge && (
            <div className="oh-pill-box oh-glass" style={{ color: '#fde047' }}>
              {stageBadge}
            </div>
          )}
          <div className="oh-pill-box oh-glass">
            {turn === 'kick' ? '⚽ SUA COBRANÇA' : '🧤 SUA DEFESA'}
          </div>
          <div className="oh-pill-box oh-glass" style={{ color: '#4ade80' }}>
            <strong>{score} pts</strong>
          </div>
        </div>
      )}

      {(phase === 'kick_aim' || phase === 'kick_power') && (
        <>
          <div className="oh-float-tip oh-glass">
            {phase === 'kick_aim' ? 'Toque dentro do gol para mirar!' : 'Toque na zona verde/dourada para bater!'}
          </div>
          <div className="oh-float-dock oh-glass">
            {(['placed', 'power', 'panenka'] as PenaltyStyle[]).map((s) => (
              <button
                key={s}
                className={`oh-dock-chip ${style === s ? 'active' : ''}`}
                style={style === s ? { borderColor: STYLE_INFO[s].color, color: '#fff' } : undefined}
                onClick={() => {
                  soundEngine.playTick(700)
                  setStyle(s)
                }}
              >
                {STYLE_INFO[s].icon} {STYLE_INFO[s].label}
              </button>
            ))}
          </div>
        </>
      )}

      {phase === 'save_run' && (
        <div className="oh-float-tip oh-glass">
          Leia o corpo do batedor e posicione as luvas!
        </div>
      )}

      {phase === 'round_result' && banner && (
        <div className="oh-big-flash" style={{ color: banner.good ? '#4ade80' : '#f87171', textAlign: 'center' }}>
          <div>{banner.text}</div>
          <div style={{ fontSize: 15, color: '#f8fafc', marginTop: 4 }}>{banner.sub}</div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Disputa de Pênaltis</div>
          <p className="oh-res-note">
            <strong>5 cobranças alternadas</strong> (+ Morte Súbita) no estádio 3D! Mire dentro do gol, acerte a precisão e defenda com as <strong>luvas pro</strong>.
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Disputa
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color={winner === 'player' ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${winner === 'player' ? 'good' : ''}`}>
            {winner === 'player' ? 'CAMPEÃO!' : 'DERROTA'}
          </div>
          <p className="oh-res-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <CountryFlag code={country.code} size={22} /> <strong>{myResults.filter(Boolean).length}</strong> × <strong>{rivalResults.filter(Boolean).length}</strong> <CountryFlag code={rival.code} size={22} /> • <strong>{score} pts</strong>
          </p>
          <div className="oh-btn-row">
            {onMatchEnd ? (
              <button
                className="oh-primary-btn"
                onClick={() =>
                  onMatchEnd({
                    won: winner === 'player',
                    goalsFor: myResults.filter(Boolean).length,
                    goalsAgainst: rivalResults.filter(Boolean).length,
                    score,
                  })
                }
              >
                Continuar na Copa →
              </button>
            ) : (
              <>
                <button className="oh-primary-btn" onClick={startGame}>
                  <RotateCcw size={16} /> Jogar de Novo
                </button>
                <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
