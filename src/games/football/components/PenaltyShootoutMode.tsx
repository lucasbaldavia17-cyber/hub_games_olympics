import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { GOAL_HALF_W, GOAL_HEIGHT } from '../game/constants'
import { drawAthleticGoalkeeper, drawAthleticPlayer, drawProKeeperGloves } from '../game/playerRenderer'
import { computeKeeperGoalRect, pointerToKeeperWorld, projectFromKeeperWorld } from '../online/onlinePhysics'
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
}

type PenaltyStyle = 'placed' | 'power' | 'panenka'
type PenPhase = 'intro' | 'kick_aim' | 'kick_power' | 'kick_run' | 'kick_fly' | 'save_run' | 'save_fly' | 'round_result' | 'finished'

type ShotOutcome = 'goal' | 'saved' | 'miss'

const STYLE_INFO: Record<PenaltyStyle, { label: string; icon: string; color: string; greenHalf: number; speed: number }> = {
  placed: { label: 'Colocado', icon: '🎯', color: '#38bdf8', greenHalf: 0.24, speed: 1.0 },
  power: { label: 'Bomba', icon: '💥', color: '#f43f5e', greenHalf: 0.14, speed: 1.38 },
  panenka: { label: 'Cavadinha', icon: '🪶', color: '#10b981', greenHalf: 0.2, speed: 0.68 },
}

function pickRival(playerCode: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== playerCode)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

export function PenaltyShootoutMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: PenaltyShootoutModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => pickRival(country.code))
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
    // Kick state (normalized goal plane: x in [-1.15, 1.15], y in [0, 1.12])
    aimX: 0.55,
    aimY: 0.62,
    powerVal: 0.5,
    powerDir: 1,
    shotStartX: 0,
    shotStartY: 0,
    shotTargetX: 0,
    shotTargetY: 0,
    shotStyle: 'placed' as PenaltyStyle,
    shotProgress: 0,
    shotOutcome: 'goal' as ShotOutcome,
    runProgress: 0,
    // Rival keeper dive (for kick mode)
    aiDiveDir: 0,
    aiDiveHeight: 'mid' as 'low' | 'mid' | 'high',
    aiDiveProgress: 0,
    aiDiveTargetX: 0,
    // Save state (world coordinates via computeKeeperGoalRect)
    gloveX: 0,
    gloveY: 1.0,
    gloveTilt: 0,
    parryFlash: 0,
    catchAnim: 0,
    rivalShotTargetX: 0,
    rivalShotTargetY: 1.0,
    rivalShotSide: 1,
    rivalShotTelegraph: 0,
    rivalBallX: 0,
    rivalBallY: 0.22,
    rivalBallZ: 11,
    rivalBallVel: { x: 0, y: 0, z: 0 },
    rivalSaved: false,
    rivalOutcome: null as 'catch' | 'parry' | 'goal' | null,
    // VFX
    shake: 0,
    excitement: 0.35,
    resultTimer: 0,
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
    goalRect: { left: 100, right: 860, top: 100, bottom: 400 },
  })

  useEffect(() => {
    stRef.current.style = style
  }, [style])

  const getKickGoalRect = (w: number, h: number) => {
    const portrait = w < h
    const gW = portrait ? Math.min(w * 0.88, 520) : Math.min(w * 0.66, 660)
    const gH = gW * (GOAL_HEIGHT / (GOAL_HALF_W * 2))
    const left = (w - gW) * 0.5
    const top = portrait ? Math.max(122, h * 0.25) : Math.max(92, h * 0.2)
    return { left, right: left + gW, top, bottom: top + gH, gW, gH }
  }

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
        spawnConfetti2D(st.particles, st.w, st.h * 0.25, 55)
      }
      if (!reportedRef.current) {
        reportedRef.current = true
        onFinishScore(total)
      }
    },
    [onFinishScore]
  )

  const advanceTurn = useCallback(() => {
    const st = stRef.current
    const ended = checkShootoutEnd(st.myResults, st.rivalResults)
    if (ended) {
      finishMatch(ended, st.score)
      return
    }
    setBanner(null)
    st.trail = []
    st.catchAnim = 0
    st.parryFlash = 0
    st.rivalSaved = false
    st.rivalOutcome = null

    if (st.turn === 'kick') {
      // Agora é vez de defender
      st.turn = 'save'
      st.phase = 'save_run'
      st.runProgress = 0
      const side = Math.random() > 0.5 ? 1 : -1
      const corners = [-2.9, -2.15, -1.2, 1.2, 2.15, 2.9]
      const chosenX = corners[Math.floor(Math.random() * corners.length)]
      const chosenY = 0.42 + Math.random() * 1.72
      st.rivalShotSide = chosenX >= 0 ? 1 : -1
      st.rivalShotTargetX = chosenX + (Math.random() - 0.5) * 0.25 * side
      st.rivalShotTargetY = chosenY
      st.rivalShotTelegraph = 0
      st.rivalBallX = 0
      st.rivalBallY = 0.22
      st.rivalBallZ = 11
      setTurn('save')
      setPhase('save_run')
    } else {
      // Próxima rodada de cobrança
      const nextRound = st.roundNum + 1
      st.roundNum = nextRound
      const sd = nextRound > 5
      st.suddenDeath = sd
      st.turn = 'kick'
      st.phase = 'kick_aim'
      st.powerVal = 0.5
      st.powerDir = 1
      st.aiDiveDir = 0
      st.aiDiveProgress = 0
      st.runProgress = 0
      st.shotProgress = 0
      setRoundNum(nextRound)
      setSuddenDeath(sd)
      setTurn('kick')
      setPhase('kick_aim')
    }
  }, [checkShootoutEnd, finishMatch])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    const newRival = pickRival(country.code)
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
    st.aimX = 0.58
    st.aimY = 0.68
    st.powerVal = 0.5
    st.powerDir = 1
    st.aiDiveDir = 0
    st.aiDiveProgress = 0
    st.runProgress = 0
    st.shotProgress = 0
    st.particles = []
    st.trail = []
    setMyResults([])
    setRivalResults([])
    setScore(0)
    setRoundNum(1)
    setSuddenDeath(false)
    setWinner(null)
    setBanner(null)
    setTurn('kick')
    setPhase('kick_aim')
  }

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
      jitterX = (Math.random() - 0.5) * 0.62 * severity
      jitterY = (0.28 + Math.random() * 0.42) * severity
    }
    st.shotStyle = st.style
    st.shotTargetX = st.aimX + jitterX
    st.shotTargetY = st.aimY + jitterY
    st.runProgress = 0
    st.shotProgress = 0
    st.trail = []

    // IA do goleiro rival
    const pickLeft = Math.random() < 0.5
    const guessRight = Math.random() < (st.roundNum >= 4 ? 0.52 : 0.42)
    if (st.style === 'panenka') {
      // Cavadinha faz o goleiro tender a mergulhar para um lado!
      st.aiDiveDir = Math.random() < 0.78 ? (pickLeft ? -1 : 1) : 0
    } else if (guessRight) {
      st.aiDiveDir = st.shotTargetX < -0.15 ? -1 : st.shotTargetX > 0.15 ? 1 : 0
    } else {
      st.aiDiveDir = pickLeft ? -1 : 1
    }
    st.aiDiveHeight = st.shotTargetY > 0.66 ? 'high' : st.shotTargetY < 0.34 ? 'low' : 'mid'
    st.aiDiveProgress = 0
    st.phase = 'kick_run'
    setPhase('kick_run')
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    soundEngine.unlock()

    if (st.phase === 'kick_aim') {
      const gr = getKickGoalRect(st.w, st.h)
      const nx = Math.max(-1.12, Math.min(1.12, ((px - gr.left) / Math.max(1, gr.gW)) * 2 - 1))
      const ny = Math.max(0.08, Math.min(1.08, (gr.bottom - py) / Math.max(1, gr.gH)))
      st.aimX = nx
      st.aimY = ny
      st.powerVal = 0.08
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
      st.gloveTilt = Math.max(-0.45, Math.min(0.45, (world.x - st.gloveX) * 0.25))
      st.gloveX = world.x
      st.gloveY = world.y
      try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top

    if (st.phase === 'kick_aim') {
      const gr = getKickGoalRect(st.w, st.h)
      st.aimX = Math.max(-1.12, Math.min(1.12, ((px - gr.left) / Math.max(1, gr.gW)) * 2 - 1))
      st.aimY = Math.max(0.08, Math.min(1.08, (gr.bottom - py) / Math.max(1, gr.gH)))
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
      st.gloveTilt *= Math.pow(0.08, dt)
      st.excitement = Math.max(0.25, st.excitement - dt * 0.25)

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
        const oscSpeed = 1.65 + (st.style === 'power' ? 0.55 : st.style === 'panenka' ? 0.15 : 0.2)
        st.powerVal += st.powerDir * dt * oscSpeed
        if (st.powerVal >= 1) {
          st.powerVal = 1
          st.powerDir = -1
        } else if (st.powerVal <= 0) {
          st.powerVal = 0
          st.powerDir = 1
        }
      } else if (st.phase === 'kick_run') {
        st.runProgress = Math.min(1, st.runProgress + dt * 2.15)
        if (st.runProgress >= 1) {
          st.phase = 'kick_fly'
          st.shotProgress = 0
          soundEngine.playKick(st.shotStyle === 'power' ? 'knuckleball' : st.shotStyle === 'panenka' ? 'chip' : 'placed', true)
          setPhase('kick_fly')
        }
      } else if (st.phase === 'kick_fly') {
        const speedMult = STYLE_INFO[st.shotStyle].speed
        st.shotProgress = Math.min(1, st.shotProgress + dt * 1.95 * speedMult)
        st.aiDiveProgress = Math.min(1, st.aiDiveProgress + dt * (st.shotStyle === 'panenka' ? 2.4 : 2.9))
        if (st.shotProgress >= 1) {
          const gr = getKickGoalRect(w, h)
          const tx = st.shotTargetX
          const ty = st.shotTargetY
          const inGoal = Math.abs(tx) <= 0.96 && ty >= 0.05 && ty <= 0.96
          const hitPost = (Math.abs(Math.abs(tx) - 0.98) < 0.07 && ty <= 1.0) || (Math.abs(ty - 0.99) < 0.06 && Math.abs(tx) <= 1.02)

          const keeperReachX = st.aiDiveDir * (st.aiDiveProgress * 0.62)
          const keeperReachY = st.aiDiveHeight === 'high' ? 0.68 : st.aiDiveHeight === 'low' ? 0.25 : 0.48
          const saved =
            inGoal &&
            Math.abs(tx - keeperReachX) < (st.shotStyle === 'power' ? 0.22 : 0.27) &&
            Math.abs(ty - keeperReachY) < (st.shotStyle === 'panenka' ? 0.26 : 0.34) &&
            !(st.shotStyle === 'panenka' && Math.abs(tx) < 0.25 && st.aiDiveDir !== 0 && ty > 0.5)

          const gx = gr.left + ((tx + 1) * 0.5) * gr.gW
          const gy = gr.bottom - ty * gr.gH

          if (inGoal && !saved) {
            const topCorner = Math.abs(tx) > 0.62 && ty > 0.62
            const pts = 250 + (topCorner || st.shotStyle === 'panenka' ? 100 : 0)
            st.score += pts
            st.myResults = [...st.myResults, true]
            st.shotOutcome = 'goal'
            st.excitement = 1
            st.shake = 8
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(topCorner || st.shotStyle === 'panenka')
            spawnBurst(st.particles, gx, gy, 24, '#fde047', { speed: 200 })
            setBanner({
              text: st.shotStyle === 'panenka' ? 'CAVADINHA!' : topCorner ? 'NO ÂNGULO!' : 'GOLAÇO!',
              sub: `+${pts} pts`,
              good: true,
            })
          } else if (saved) {
            st.myResults = [...st.myResults, false]
            st.shotOutcome = 'saved'
            st.shake = 6
            soundEngine.playSave(0.9)
            soundEngine.playMissGroan()
            spawnBurst(st.particles, gx, gy, 14, '#38bdf8', { speed: 150 })
            setBanner({ text: 'DEFENDEU!', sub: 'Goleiro rival espalmou', good: false })
          } else {
            st.myResults = [...st.myResults, false]
            st.shotOutcome = 'miss'
            st.shake = 7
            if (hitPost) soundEngine.playPostClang(0.9)
            soundEngine.playMissGroan()
            setBanner({ text: hitPost ? 'NA TRAVE!' : 'PRA FORA!', sub: 'Errou a precisão', good: false })
          }
          setScore(st.score)
          setMyResults([...st.myResults])
          st.phase = 'round_result'
          st.resultTimer = 1.35
          setPhase('round_result')
        }
      } else if (st.phase === 'save_run') {
        st.runProgress = Math.min(1, st.runProgress + dt * 1.18)
        const telStart = st.roundNum >= 4 || st.suddenDeath ? 0.72 : 0.62
        st.rivalShotTelegraph = st.runProgress >= telStart ? (st.runProgress - telStart) / (1 - telStart) : 0
        if (st.runProgress >= 1) {
          const flightT = Math.max(0.46, 0.66 - Math.min(0.18, (st.roundNum - 1) * 0.032))
          st.rivalBallVel = {
            x: (st.rivalShotTargetX - 0) / flightT,
            y: (st.rivalShotTargetY - 0.22 + 0.5 * 9.81 * flightT * flightT) / flightT,
            z: -11 / flightT,
          }
          st.trail = []
          st.phase = 'save_fly'
          soundEngine.playKick('placed', false)
          setPhase('save_fly')
        }
      } else if (st.phase === 'save_fly') {
        const prevZ = st.rivalBallZ
        st.rivalBallVel.y -= 9.81 * dt
        st.rivalBallX += st.rivalBallVel.x * dt
        st.rivalBallY = Math.max(0.22, st.rivalBallY + st.rivalBallVel.y * dt)
        st.rivalBallZ += st.rivalBallVel.z * dt

        if (prevZ > 0 && st.rivalBallZ <= 0 && !st.rivalSaved) {
          const f = prevZ / Math.max(0.001, prevZ - st.rivalBallZ)
          const hitX = st.rivalBallX - st.rivalBallVel.x * dt * (1 - f)
          const hitY = st.rivalBallY - st.rivalBallVel.y * dt * (1 - f)
          const dist = Math.hypot((hitX - st.gloveX) / 0.78, (hitY - st.gloveY) / 0.56)
          const gr = computeKeeperGoalRect(w, h)
          const gp = projectFromKeeperWorld(hitX, hitY, 0, gr)

          if (dist <= 1.08) {
            st.rivalSaved = true
            const isCatch = dist <= 0.62
            st.rivalOutcome = isCatch ? 'catch' : 'parry'
            st.parryFlash = 1
            st.score += 320
            st.rivalResults = [...st.rivalResults, false]
            st.excitement = 0.95
            st.shake = 7
            soundEngine.playSave(1.0)
            soundEngine.playGoalCheer(false)
            spawnBurst(st.particles, gp.x, gp.y, 20, isCatch ? '#4ade80' : '#fde047', { speed: 185 })
            if (isCatch) st.catchAnim = 1
            setBanner({
              text: isCatch ? 'ENCAIXOU!' : 'DEFESAÇA!',
              sub: '+320 pts',
              good: true,
            })
          } else {
            st.rivalOutcome = 'goal'
            st.rivalResults = [...st.rivalResults, true]
            st.shake = 9
            soundEngine.playNetSwish()
            soundEngine.playMissGroan()
            setBanner({ text: 'GOL DO RIVAL', sub: `${rival.flag} ${rival.code} converteu`, good: false })
          }
          setScore(st.score)
          setRivalResults([...st.rivalResults])
          st.phase = 'round_result'
          st.resultTimer = 1.35
          setPhase('round_result')
        }
      } else if (st.phase === 'round_result') {
        st.resultTimer -= dt
        if (st.resultTimer <= 0) advanceTurn()
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.8 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.2 : 0
      ctx.save()
      ctx.translate(sx, sy)

      if (st.turn === 'save' && st.phase !== 'intro') {
        // VISÃO DE GOLEIRO (1ª pessoa)
        const gr = computeKeeperGoalRect(w, h)
        st.goalRect = gr
        const horizonY = gr.top + (gr.bottom - gr.top) * 0.36
        drawOlympicSky(ctx, w, horizonY, 'night', st.time)
        drawOlympicStands(ctx, w, horizonY, 'night', st.time, st.excitement, ['PÊNALTIS', country.code, 'VS', rival.code])

        const turf = ctx.createLinearGradient(0, horizonY, 0, h)
        turf.addColorStop(0, '#0d3f1d')
        turf.addColorStop(0.5, '#166534')
        turf.addColorStop(1, '#14532d')
        ctx.fillStyle = turf
        ctx.fillRect(0, horizonY, w, h - horizonY)

        // Marca do pênalti
        const penSpot = projectFromKeeperWorld(0, 0, 11, gr)
        ctx.fillStyle = 'rgba(255,255,255,0.75)'
        ctx.beginPath()
        ctx.ellipse(penSpot.x, penSpot.y, Math.max(4, penSpot.scale * 0.25), Math.max(2, penSpot.scale * 0.08), 0, 0, Math.PI * 2)
        ctx.fill()

        // Batedor rival com sutil telégrafo corporal
        const runOffsetZ = st.phase === 'save_run' ? (1 - st.runProgress) * 2.4 : 0
        const kPos = projectFromKeeperWorld(-0.4 + runOffsetZ * 0.15, 0, 11.4 + runOffsetZ, gr)
        const ks = Math.max(38, kPos.scale * 1.82)
        drawAthleticPlayer(ctx, {
          x: kPos.x,
          y: kPos.y,
          height: ks,
          width: ks * 0.28,
          view: 'front',
          pose: 'striker',
          jerseyPrimary: rival.primary,
          jerseySecondary: rival.secondary,
          shortsColor: rival.secondary,
          sockColor: rival.primary,
          jerseyNumber: 9,
          bodyTilt: st.rivalShotTelegraph * (-st.rivalShotSide * 0.12),
          followKick: st.phase === 'save_fly' ? 0.85 : 0,
        })

        // Sutil seta de leitura no chão (mostra apenas o lado escolhido pelo rival)
        if (st.phase === 'save_run' && st.rivalShotTelegraph > 0.1) {
          const arrowDir = -st.rivalShotSide // espelhado na visão do goleiro!
          ctx.save()
          ctx.globalAlpha = Math.min(0.62, st.rivalShotTelegraph * 0.65)
          ctx.strokeStyle = '#fde047'
          ctx.lineWidth = 3.5
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(penSpot.x, penSpot.y)
          ctx.lineTo(penSpot.x + arrowDir * 36, penSpot.y + 8)
          ctx.stroke()
          ctx.restore()
        }

        // Bola
        if (st.catchAnim === 0) {
          const bp = projectFromKeeperWorld(st.rivalBallX, st.rivalBallY, Math.max(-0.2, st.rivalBallZ), gr)
          const r = Math.max(7, 0.22 * bp.scale)
          drawOlympicSoccerBall(ctx, bp.x, bp.y, r, st.time * 9, {
            glowColor: st.phase === 'save_fly' ? '#fde047' : undefined,
          })
        }

        // Traves
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)'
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
        const gs = w < h ? Math.max(0.76, Math.min(1.16, (gr.right - gr.left) / 500)) : Math.max(0.78, Math.min(1.22, (gr.right - gr.left) / 760))
        drawProKeeperGloves(ctx, gp.x, gp.y, gs, st.gloveTilt, country.primary, st.parryFlash > 0.1, st.catchAnim > 0)
        if (st.catchAnim > 0) {
          drawOlympicSoccerBall(ctx, gp.x, gp.y, 26 * gs, st.time * 0.6)
        }
      } else {
        // VISÃO DE COBRANÇA (atrás da marca do pênalti)
        const gr = getKickGoalRect(w, h)
        const horizonY = gr.bottom - 14
        drawOlympicSky(ctx, w, horizonY, 'night', st.time)
        drawOlympicStands(ctx, w, horizonY, 'night', st.time, st.excitement, ['PÊNALTIS', country.code, '11M', rival.code])

        const turf = ctx.createLinearGradient(0, horizonY, 0, h)
        turf.addColorStop(0, '#14532d')
        turf.addColorStop(0.45, '#166534')
        turf.addColorStop(1, '#0d3f1d')
        ctx.fillStyle = turf
        ctx.fillRect(0, horizonY, w, h - horizonY)

        // Linha do gol e marca do pênalti
        ctx.strokeStyle = 'rgba(255,255,255,0.62)'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.moveTo(0, gr.bottom)
        ctx.lineTo(w, gr.bottom)
        ctx.stroke()

        const spotX = w * 0.5
        const spotY = Math.min(h - 108, gr.bottom + (h - gr.bottom) * 0.58)
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.beginPath()
        ctx.ellipse(spotX, spotY + 4, 14, 4.5, 0, 0, Math.PI * 2)
        ctx.fill()

        // Rede do gol
        ctx.fillStyle = 'rgba(15, 23, 42, 0.36)'
        ctx.fillRect(gr.left, gr.top, gr.gW, gr.gH)
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.16)'
        ctx.lineWidth = 1
        for (let nx = gr.left + 20; nx < gr.right; nx += 22) {
          ctx.beginPath()
          ctx.moveTo(nx, gr.top)
          ctx.lineTo(nx, gr.bottom)
          ctx.stroke()
        }
        for (let ny = gr.top + 18; ny < gr.bottom; ny += 18) {
          ctx.beginPath()
          ctx.moveTo(gr.left, ny)
          ctx.lineTo(gr.right, ny)
          ctx.stroke()
        }

        // Goleiro rival
        const kH = gr.gH * 0.78
        const kW = kH * (0.52 / 1.88)
        const diveOffsetX = st.phase === 'kick_fly' || st.phase === 'round_result' ? st.aiDiveDir * st.aiDiveProgress * gr.gW * 0.31 : 0
        const diveLiftY = st.phase === 'kick_fly' || st.phase === 'round_result' ? (st.aiDiveHeight === 'high' ? -kH * 0.22 : st.aiDiveHeight === 'low' ? 6 : -kH * 0.08) * st.aiDiveProgress : 0
        drawAthleticGoalkeeper(ctx, {
          x: w * 0.5 + diveOffsetX,
          y: gr.bottom + diveLiftY,
          h: kH,
          w: kW,
          diveAngle: st.aiDiveDir * st.aiDiveProgress * (st.aiDiveHeight === 'low' ? 1.24 : 1.02),
          diveDir: st.aiDiveDir,
          diving: st.aiDiveDir !== 0 && st.aiDiveProgress > 0.05,
          time: st.time,
          gloveFlash: st.shotOutcome === 'saved' && st.phase === 'round_result' ? 1 : 0,
        })

        // Traves
        ctx.strokeStyle = '#f8fafc'
        ctx.lineWidth = 9
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(gr.left, gr.bottom)
        ctx.lineTo(gr.left, gr.top)
        ctx.lineTo(gr.right, gr.top)
        ctx.lineTo(gr.right, gr.bottom)
        ctx.stroke()

        // Mira durante aim/power
        if (st.phase === 'kick_aim' || st.phase === 'kick_power') {
          const mx = gr.left + ((st.aimX + 1) * 0.5) * gr.gW
          const my = gr.bottom - st.aimY * gr.gH
          const pulse = 1 + Math.sin(st.time * 7) * 0.1
          const r = 18 * pulse
          const col = st.phase === 'kick_power' ? '#fde047' : STYLE_INFO[st.style].color
          ctx.save()
          ctx.strokeStyle = col
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(mx, my, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(mx - r - 6, my)
          ctx.lineTo(mx - r + 5, my)
          ctx.moveTo(mx + r - 5, my)
          ctx.lineTo(mx + r + 6, my)
          ctx.moveTo(mx, my - r - 6)
          ctx.lineTo(mx, my - r + 5)
          ctx.moveTo(mx, my + r - 5)
          ctx.lineTo(mx, my + r + 6)
          ctx.stroke()
          ctx.restore()
        }

        // Bola (no chão ou voando para o alvo)
        let bx = spotX
        let by = spotY
        let br = Math.max(15, Math.min(26, w * 0.03))
        if (st.phase === 'kick_fly' || st.phase === 'round_result') {
          const t = st.phase === 'round_result' ? 1 : st.shotProgress
          const endX = gr.left + ((st.shotTargetX + 1) * 0.5) * gr.gW
          const endY = gr.bottom - st.shotTargetY * gr.gH
          const arcLift = st.shotStyle === 'panenka' ? Math.sin(t * Math.PI) * 115 : Math.sin(t * Math.PI) * 32
          bx = spotX + (endX - spotX) * t
          by = spotY + (endY - spotY) * t - arcLift
          br = br * (1 - t * 0.52)
        }
        drawOlympicSoccerBall(ctx, bx, by, br, st.phase === 'kick_fly' ? st.time * 16 : 0, {
          glowColor: st.phase === 'kick_fly' ? STYLE_INFO[st.shotStyle].color : undefined,
        })

        // Batedor (#10 do país do jogador)
        const sH = Math.max(76, Math.min(138, (h - gr.bottom) * 0.68))
        const sRun = st.phase === 'kick_run' ? st.runProgress : st.phase === 'kick_fly' || st.phase === 'round_result' ? 1 : 0
        drawAthleticPlayer(ctx, {
          x: spotX - 42 + sRun * 20,
          y: Math.min(h - 16, spotY + 72 - sRun * 48),
          height: sH,
          width: sH * 0.27,
          view: 'back',
          pose: 'striker',
          jerseyPrimary: country.primary,
          jerseySecondary: country.secondary,
          shortsColor: country.secondary,
          sockColor: country.primary,
          jerseyNumber: 10,
          followKick: st.phase === 'kick_fly' || st.phase === 'round_result' ? 0.85 : 0,
        })

        // Barra de precisão no passo 2
        if (st.phase === 'kick_power') {
          const info = STYLE_INFO[st.style]
          const barW = Math.min(300, w * 0.78)
          const barH = 18
          const barX = (w - barW) * 0.5
          const barY = Math.max(gr.bottom + 18, h - 134)
          ctx.fillStyle = 'rgba(15,23,42,0.88)'
          ctx.beginPath()
          ctx.roundRect(barX, barY, barW, barH, 999)
          ctx.fill()
          // Zona vermelha/verde/dourada
          const greenLeft = barX + (0.5 - info.greenHalf) * barW
          const greenW = info.greenHalf * 2 * barW
          ctx.fillStyle = '#4ade80'
          ctx.beginPath()
          ctx.roundRect(greenLeft, barY + 2, greenW, barH - 4, 999)
          ctx.fill()
          ctx.fillStyle = '#fde047'
          ctx.fillRect(barX + barW * 0.45, barY + 2, barW * 0.1, barH - 4)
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
  }, [advanceTurn, country.code, country.primary, country.secondary, rival.code, rival.flag, rival.primary, rival.secondary])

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
        style={{ touchAction: 'none', cursor: phase === 'kick_aim' || phase === 'kick_power' ? 'crosshair' : 'pointer' }}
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
          <span style={{ opacity: 0.5, fontSize: 11 }}>{suddenDeath ? 'MS' : `R${roundNum}`}</span>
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
            {phase === 'kick_aim' ? 'Toque no gol para escolher o canto!' : 'Toque na barra verde/dourada para bater!'}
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
          Observe a seta no chão e mova as luvas para defender!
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
            <strong>5 cobranças alternadas</strong> (+ Morte Súbita)! Escolha o canto, acerte a precisão e depois defenda com as <strong>luvas pro</strong>.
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
          <p className="oh-res-note">
            {country.flag} <strong>{myResults.filter(Boolean).length}</strong> × <strong>{rivalResults.filter(Boolean).length}</strong> {rival.flag} • <strong>{score} pts</strong>
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={startGame}>
              <RotateCcw size={16} /> Jogar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}
