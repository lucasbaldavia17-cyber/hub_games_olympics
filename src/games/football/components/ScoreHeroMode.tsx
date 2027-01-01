import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Play, RotateCcw, Trophy, Undo2, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import {
  analyzeDrawnPath,
  evaluateGoalBeauty,
  FIELD_H,
  FIELD_W,
  sampleDrawnCurve,
  SCORE_HERO_LEVELS,
  SH_GOAL_LEFT,
  SH_GOAL_RIGHT,
  SH_GOAL_Y,
  type Vec2,
} from '../game/scoreHeroLevels'
import {
  drawScoreHeroBall,
  drawScoreHeroEntities,
  drawScoreHeroStadium,
  drawTacticalOverlays,
} from '../game/scoreHeroRenderer'
import { ScoreHeroVfxSystem } from '../game/scoreHeroVfx'
import {
  drawParticles2D,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface ScoreHeroModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type ShPhase = 'intro' | 'aiming' | 'playing' | 'replay' | 'level_clear' | 'failed' | 'all_clear'

interface LiveTeammate {
  id: string
  number: number
  role: string
  x: number
  y: number
  startX: number
  startY: number
  runToX: number
  runToY: number
  hasBall: boolean
  used: boolean
  moveAmt: number
}

interface LiveDefender {
  id: string
  number: number
  x: number
  y: number
  startX: number
  startY: number
  patrolX: number
  patrolY: number
  moveAmt: number
}

interface TouchSnapshot {
  ballX: number
  ballY: number
  carrierId: string
  touches: number
  keeperX: number
  teammates: LiveTeammate[]
  defenders: LiveDefender[]
  playedTrails: Vec2[][]
}

interface FieldTransform {
  ox: number
  oy: number
  scale: number
}

export function ScoreHeroMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: ScoreHeroModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<ShPhase>('intro')
  const [levelIdx, setLevelIdx] = useState(0)
  const [touches, setTouches] = useState(0)
  const [totalScore, setTotalScore] = useState(0)
  const [starsMap, setStarsMap] = useState<Record<number, number>>({})
  const [attempts, setAttempts] = useState(1)
  const [lastStars, setLastStars] = useState(0)
  const [lastBeauty, setLastBeauty] = useState<{ tag: string; score: number } | null>(null)
  const [failMsg, setFailMsg] = useState('')
  const [canUndo, setCanUndo] = useState(false)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as ShPhase,
    levelIdx: 0,
    touches: 0,
    attempts: 1,
    totalScore: 0,
    ballX: 270,
    ballY: 600,
    ballZ: 0, // altura visual 0..1 para passe por cima/chute
    ballRot: 0,
    ballTrail: [] as Array<{ x: number; y: number; z: number }>,
    carrierId: 'start' as string,
    teammates: [] as LiveTeammate[],
    defenders: [] as LiveDefender[],
    keeperX: 270,
    keeperDiveDir: 0,
    keeperGloveFlash: 0,
    kickAnimTimer: 0,
    drawing: false,
    rawDraw: [] as Vec2[],
    previewPath: [] as Vec2[],
    previewKind: 'free' as 'pass' | 'shot' | 'free',
    lockedTeammateId: null as string | null,
    blockedByDefenderId: null as string | null,
    previewIsTopCorner: false,
    previewIsCurved: false,
    previewBadgeText: '',
    previewBadgeColor: '#38bdf8',
    flightPath: [] as Vec2[],
    flightProgress: 0,
    flightDuration: 0.65,
    flightTargetTeamId: null as string | null,
    flightIsShot: false,
    flightIsLob: false,
    flightIsCurved: false,
    flightIsTopCorner: false,
    playedTrails: [] as Vec2[][],
    touchHistory: [] as TouchSnapshot[],
    replaySegIdx: 0,
    replayProgress: 0,
    replayGoalPos: { x: 270, y: SH_GOAL_Y } as Vec2,
    netShake: 0,
    netImpactX: 270,
    goalFlash: 0,
    goalFlashColor: '#4ade80',
    crowdExcitement: 0.2,
    shake: 0,
    vfx: new ScoreHeroVfxSystem(),
    particles: [] as StageParticle[],
    tf: { ox: 0, oy: 0, scale: 1 } as FieldTransform,
  })

  const loadLevel = useCallback((idx: number, resetAttempts: boolean) => {
    const lvl = SCORE_HERO_LEVELS[idx]
    const st = stRef.current
    st.levelIdx = idx
    st.ballX = lvl.ballStart.x
    st.ballY = lvl.ballStart.y
    st.ballZ = 0
    st.ballTrail = []
    st.carrierId = 'start'
    st.touches = 0
    st.teammates = lvl.teammates.map((t) => ({
      ...t,
      startX: t.x,
      startY: t.y,
      hasBall: false,
      used: false,
      moveAmt: 0,
    }))
    st.defenders = lvl.defenders.map((d) => ({
      ...d,
      startX: d.x,
      startY: d.y,
      moveAmt: 0,
    }))
    st.keeperX = lvl.keeper.x
    st.keeperDiveDir = 0
    st.keeperGloveFlash = 0
    st.kickAnimTimer = 0
    st.drawing = false
    st.rawDraw = []
    st.previewPath = []
    st.lockedTeammateId = null
    st.blockedByDefenderId = null
    st.previewIsTopCorner = false
    st.previewIsCurved = false
    st.previewBadgeText = ''
    st.flightPath = []
    st.flightIsLob = false
    st.flightIsCurved = false
    st.flightIsTopCorner = false
    st.playedTrails = []
    st.touchHistory = []
    st.netShake = 0
    st.goalFlash = 0
    st.crowdExcitement = 0.22
    st.vfx.clear()
    if (resetAttempts) {
      st.attempts = 1
      setAttempts(1)
      setLastBeauty(null)
    }
    st.phase = 'aiming'
    setLevelIdx(idx)
    setTouches(0)
    setCanUndo(false)
    setFailMsg('')
    setPhase('aiming')
  }, [])

  const startCampaign = (startIdx = 0) => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    stRef.current.totalScore = 0
    stRef.current.particles = []
    setTotalScore(0)
    setStarsMap({})
    loadLevel(startIdx, true)
  }

  const retryLevel = () => {
    soundEngine.unlock()
    soundEngine.playTick(680)
    const nextAtt = stRef.current.attempts + 1
    stRef.current.attempts = nextAtt
    setAttempts(nextAtt)
    loadLevel(stRef.current.levelIdx, false)
  }

  const undoLastTouch = () => {
    const st = stRef.current
    const snap = st.touchHistory.pop()
    if (!snap) return
    soundEngine.unlock()
    soundEngine.playTick(540)
    st.ballX = snap.ballX
    st.ballY = snap.ballY
    st.ballZ = 0
    st.ballTrail = []
    st.carrierId = snap.carrierId
    st.touches = snap.touches
    st.keeperX = snap.keeperX
    st.keeperDiveDir = 0
    st.keeperGloveFlash = 0
    st.teammates = snap.teammates.map((t) => ({ ...t, moveAmt: 0 }))
    st.defenders = snap.defenders.map((d) => ({ ...d, moveAmt: 0 }))
    st.playedTrails = snap.playedTrails.map((tr) => [...tr])
    st.drawing = false
    st.rawDraw = []
    st.previewPath = []
    st.lockedTeammateId = null
    st.blockedByDefenderId = null
    st.previewBadgeText = ''
    st.flightPath = []
    st.attempts += 1
    setAttempts(st.attempts)
    setTouches(st.touches)
    setCanUndo(st.touchHistory.length > 0)
    setFailMsg('')
    st.phase = 'aiming'
    setPhase('aiming')
  }

  const startReplay = () => {
    const st = stRef.current
    if (st.playedTrails.length === 0) return
    soundEngine.unlock()
    soundEngine.playTick(720)
    const lvl = SCORE_HERO_LEVELS[st.levelIdx]
    st.teammates = lvl.teammates.map((t) => ({
      ...t,
      startX: t.x,
      startY: t.y,
      hasBall: false,
      used: false,
      moveAmt: 0,
    }))
    st.defenders = lvl.defenders.map((d) => ({
      ...d,
      startX: d.x,
      startY: d.y,
      moveAmt: 0,
    }))
    st.keeperX = lvl.keeper.x
    st.keeperDiveDir = 0
    st.ballTrail = []
    st.replaySegIdx = 0
    st.replayProgress = 0
    st.crowdExcitement = 0.72
    st.phase = 'replay'
    setPhase('replay')
  }

  const nextLevel = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    if (stRef.current.levelIdx + 1 >= SCORE_HERO_LEVELS.length) {
      stRef.current.phase = 'all_clear'
      setPhase('all_clear')
      spawnConfetti2D(stRef.current.particles, stRef.current.w, stRef.current.h * 0.25, 70)
      if (!reportedRef.current) {
        reportedRef.current = true
        onFinishScore(stRef.current.totalScore)
      }
      return
    }
    loadLevel(stRef.current.levelIdx + 1, true)
  }

  const computeTransform = (w: number, h: number): FieldTransform => {
    const padX = w < 640 ? 8 : 24
    const padTop = h <= 520 ? 42 : w < 640 ? 64 : 68
    const padBot = h <= 520 ? 10 : w < 640 ? 18 : 24
    const scale = Math.min((w - padX * 2) / FIELD_W, (h - padTop - padBot) / FIELD_H)
    const ox = (w - FIELD_W * scale) * 0.5
    const oy = padTop + (h - padTop - padBot - FIELD_H * scale) * 0.5
    return { ox, oy, scale }
  }

  const toField = (sx: number, sy: number, tf: FieldTransform): Vec2 => ({
    x: (sx - tf.ox) / tf.scale,
    y: (sy - tf.oy) / tf.scale,
  })

  const toScreen = (fx: number, fy: number, tf: FieldTransform): Vec2 => ({
    x: tf.ox + fx * tf.scale,
    y: tf.oy + fy * tf.scale,
  })

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'aiming') return
    soundEngine.unlock()
    const rect = e.currentTarget.getBoundingClientRect()
    const p = toField(e.clientX - rect.left, e.clientY - rect.top, st.tf)
    if (Math.hypot(p.x - st.ballX, p.y - st.ballY) > 78) return
    st.drawing = true
    st.rawDraw = [{ x: st.ballX, y: st.ballY }, p]
    st.previewPath = sampleDrawnCurve(st.rawDraw, 28)
    st.previewKind = 'free'
    st.lockedTeammateId = null
    st.blockedByDefenderId = null
    st.previewIsTopCorner = false
    st.previewIsCurved = false
    st.previewBadgeText = 'TRAÇAR'
    st.previewBadgeColor = '#38bdf8'
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (!st.drawing) return
    const rect = e.currentTarget.getBoundingClientRect()
    const p = toField(e.clientX - rect.left, e.clientY - rect.top, st.tf)
    st.rawDraw.push({
      x: Math.max(12, Math.min(FIELD_W - 12, p.x)),
      y: Math.max(18, Math.min(FIELD_H - 18, p.y)),
    })
    const smooth = sampleDrawnCurve(st.rawDraw, 32)
    const info = analyzeDrawnPath(smooth, st.teammates, st.defenders)
    st.previewPath = smooth
    st.previewKind = info.kind
    st.lockedTeammateId = info.targetTeamId
    st.blockedByDefenderId = info.blockedByDefenderId
    st.previewIsTopCorner = info.isTopCorner
    st.previewIsCurved = info.isCurved
    st.previewBadgeText = info.badgeText
    st.previewBadgeColor = info.badgeColor
  }

  const handlePointerUp = () => {
    const st = stRef.current
    if (!st.drawing) return
    st.drawing = false
    const path = sampleDrawnCurve(st.rawDraw, 40)
    st.rawDraw = []
    if (path.length < 2) {
      st.previewPath = []
      st.lockedTeammateId = null
      st.blockedByDefenderId = null
      return
    }
    const totalDist = Math.hypot(path[path.length - 1].x - path[0].x, path[path.length - 1].y - path[0].y)
    if (totalDist < 36) {
      st.previewPath = []
      st.lockedTeammateId = null
      st.blockedByDefenderId = null
      return
    }

    // Salva snapshot antes de executar o toque (para Desfazer Toque!)
    st.touchHistory.push({
      ballX: st.ballX,
      ballY: st.ballY,
      carrierId: st.carrierId,
      touches: st.touches,
      keeperX: st.keeperX,
      teammates: st.teammates.map((t) => ({ ...t })),
      defenders: st.defenders.map((d) => ({ ...d })),
      playedTrails: st.playedTrails.map((tr) => [...tr]),
    })
    setCanUndo(true)

    const info = analyzeDrawnPath(path, st.teammates, st.defenders)
    let len = 0
    for (let i = 1; i < path.length; i++) {
      len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    }

    st.flightPath = path
    st.flightProgress = 0
    st.flightDuration = Math.max(0.38, Math.min(1.08, len / (info.kind === 'shot' ? 560 : info.isLob ? 420 : 455)))
    st.flightTargetTeamId = info.targetTeamId
    st.flightIsShot = info.kind === 'shot'
    st.flightIsLob = info.isLob
    st.flightIsCurved = info.isCurved
    st.flightIsTopCorner = info.isTopCorner
    st.ballTrail = []
    st.previewPath = []
    st.lockedTeammateId = null
    st.blockedByDefenderId = null
    st.previewBadgeText = ''
    st.kickAnimTimer = 0.28
    st.touches += 1
    st.crowdExcitement = Math.min(1, st.crowdExcitement + (info.kind === 'shot' ? 0.42 : 0.16))
    st.vfx.emitKickBurst(st.ballX, st.ballY, info.kind === 'shot', info.isCurved)
    if (info.isLob) {
      st.vfx.spawnCallout(st.ballX, st.ballY - 26, '🕊️ COBERTURA!', '#38bdf8', 0.92)
    } else if (info.kind === 'shot' && info.isCurved) {
      st.vfx.spawnCallout(st.ballX, st.ballY - 26, '🌀 CURVA!', '#fde047', 0.96)
    }
    setTouches(st.touches)
    st.phase = 'playing'
    soundEngine.playKick(info.kind === 'shot' ? 'placed' : 'trivela', info.kind === 'shot')
    setPhase('playing')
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
      st.netShake = Math.max(0, st.netShake - dt * 1.35)
      st.goalFlash = Math.max(0, st.goalFlash - dt * 1.15)
      st.keeperGloveFlash = Math.max(0, st.keeperGloveFlash - dt * 2.5)
      st.kickAnimTimer = Math.max(0, st.kickAnimTimer - dt)
      st.crowdExcitement = Math.max(st.phase === 'level_clear' ? 0.85 : 0.2, st.crowdExcitement - dt * 0.22)
      st.vfx.update(dt)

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

      const tf = computeTransform(w, h)
      st.tf = tf
      const lvl = SCORE_HERO_LEVELS[st.levelIdx]

      // === SIMULAÇÃO ===
      if (st.phase === 'playing') {
        // Câmera lenta dramática quando um chute perigoso entra perto da boca do gol!
        const endPt = st.flightPath[st.flightPath.length - 1]
        const nearGoalShot =
          st.flightIsShot &&
          st.ballY <= SH_GOAL_Y + 95 &&
          endPt &&
          endPt.x >= SH_GOAL_LEFT &&
          endPt.x <= SH_GOAL_RIGHT
        const simDt = nearGoalShot ? dt * 0.44 : dt

        st.flightProgress = Math.min(1, st.flightProgress + simDt / st.flightDuration)
        const p = st.flightProgress
        const exact = p * (st.flightPath.length - 1)
        const idx = Math.min(st.flightPath.length - 2, Math.floor(exact))
        const frac = exact - idx
        const a = st.flightPath[idx]
        const b = st.flightPath[idx + 1]
        st.ballX = a.x + (b.x - a.x) * frac
        st.ballY = a.y + (b.y - a.y) * frac
        st.ballZ = Math.sin(p * Math.PI) * (st.flightIsShot ? 0.52 : st.flightIsLob ? 1.05 : 0.78)
        st.ballRot += simDt * 18

        st.ballTrail.push({ x: st.ballX, y: st.ballY, z: st.ballZ })
        if (st.ballTrail.length > 18) st.ballTrail.shift()

        // Companheiros avançam até seus pontos de corrida
        for (const tm of st.teammates) {
          if (tm.used) continue
          const prevX = tm.x
          const prevY = tm.y
          tm.x += (tm.runToX - tm.x) * Math.min(1, simDt * 2.2)
          tm.y += (tm.runToY - tm.y) * Math.min(1, simDt * 2.2)
          tm.moveAmt = Math.min(1, Math.hypot(tm.x - prevX, tm.y - prevY) / 2.2)
        }

        // Defensores fecham o espaço
        for (const df of st.defenders) {
          const prevX = df.x
          const prevY = df.y
          df.x += (df.patrolX - df.x) * Math.min(1, simDt * 1.9)
          df.y += (df.patrolY - df.y) * Math.min(1, simDt * 1.9)
          df.moveAmt = Math.min(1, Math.hypot(df.x - prevX, df.y - prevY) / 2.2)
        }

        // Goleiro acompanha o X da bola com velocidade limitada
        const maxMove = lvl.keeper.speed * simDt
        const diffK = Math.max(SH_GOAL_LEFT + 18, Math.min(SH_GOAL_RIGHT - 18, st.ballX)) - st.keeperX
        st.keeperX += Math.max(-maxMove, Math.min(maxMove, diffK))
        if (st.flightIsShot && p > 0.58) {
          st.keeperDiveDir = diffK < -10 ? -1 : diffK > 10 ? 1 : 0
        }

        // Interceptação por defensor (passes altos/cobertura passam por cima no ápice da parábola!)
        let failed: string | null = null
        const interceptHeightCap = st.flightIsLob ? 0.68 : 0.72
        if (st.ballZ < interceptHeightCap) {
          for (const df of st.defenders) {
            if (Math.hypot(st.ballX - df.x, st.ballY - df.y) < 22) {
              failed = `INTERCEPTADO PELO #${df.number}!`
              st.vfx.emitInterceptBlock(st.ballX, st.ballY)
              st.vfx.spawnCallout(st.ballX, st.ballY - 22, '⛔ BLOQUEADO!', '#f87171')
              break
            }
          }
        }

        // Defesa do goleiro ao entrar na boca do gol
        if (!failed && st.ballY <= SH_GOAL_Y + 26 && st.ballX >= SH_GOAL_LEFT && st.ballX <= SH_GOAL_RIGHT) {
          const reach = st.keeperDiveDir !== 0 ? 32 : 24
          if (Math.abs(st.ballX - st.keeperX) < reach) {
            failed = 'GOLEIRO DEFENDEU!'
            st.keeperGloveFlash = 1
            st.vfx.emitKeeperSave(st.ballX, st.ballY)
            st.vfx.spawnCallout(st.ballX, st.ballY + 28, '🧤 DEFESA!', '#38bdf8')
            soundEngine.playSave(1.0)
          } else {
            // GOLAÇO!!
            st.playedTrails.push([...st.flightPath])
            const beauty = evaluateGoalBeauty(
              st.playedTrails,
              st.ballX,
              st.attempts,
              lvl.teammates.length
            )
            const corner = st.ballX < SH_GOAL_LEFT + 44 || st.ballX > SH_GOAL_RIGHT - 44
            let stars = 1
            if (corner || st.attempts === 1) stars = 2
            if (st.touches <= lvl.parTouches && (corner || st.attempts <= 2)) stars = 3
            const pts = 350 + stars * 180 + beauty.beautyScore + Math.max(0, 160 - (st.attempts - 1) * 45)
            st.totalScore += pts
            st.replayGoalPos = { x: st.ballX, y: st.ballY }
            st.netShake = 1
            st.netImpactX = st.ballX
            st.goalFlash = 1
            st.goalFlashColor = corner ? '#fde047' : '#4ade80'
            st.crowdExcitement = 1
            st.vfx.emitGoalExplosion(st.ballX, st.ballY, country.primary, corner)
            st.vfx.spawnCallout(
              st.ballX,
              st.ballY + 34,
              corner ? '🎯 NA GAVETA!' : '⚽ GOLAÇO!',
              corner ? '#fde047' : '#4ade80',
              1.18
            )
            setTotalScore(st.totalScore)
            setLastStars(stars)
            setLastBeauty({ tag: beauty.beautyTag, score: beauty.beautyScore })
            setStarsMap((prev) => ({ ...prev, [lvl.id]: Math.max(prev[lvl.id] ?? 0, stars) }))
            const gp = toScreen(st.ballX, st.ballY, tf)
            spawnConfetti2D(st.particles, gp.x, gp.y, 48)
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(stars === 3 || beauty.beautyScore >= 85)
            st.shake = 10
            st.phase = 'level_clear'
            setPhase('level_clear')
          }
        }

        if (failed) {
          st.shake = 7
          if (!failed.includes('GOLEIRO')) soundEngine.playWallHit(0.75)
          soundEngine.playMissGroan()
          setFailMsg(failed)
          st.phase = 'failed'
          setPhase('failed')
        } else if (st.phase === 'playing' && st.flightProgress >= 1) {
          // Final do movimento: verifica recepção de companheiro
          st.playedTrails.push([...st.flightPath])
          let receiver: LiveTeammate | null = null
          for (const tm of st.teammates) {
            if (tm.used) continue
            if (Math.hypot(st.ballX - tm.x, st.ballY - tm.y) < 46) {
              receiver = tm
              break
            }
          }
          if (receiver) {
            for (const tm of st.teammates) {
              if (tm.id === st.carrierId) tm.used = true
              tm.hasBall = tm.id === receiver.id
              tm.moveAmt = 0
            }
            for (const df of st.defenders) df.moveAmt = 0
            st.carrierId = receiver.id
            st.ballX = receiver.x
            st.ballY = receiver.y
            st.ballZ = 0
            st.ballTrail = []
            st.vfx.emitPassReceive(receiver.x, receiver.y)
            st.vfx.spawnCallout(receiver.x, receiver.y - 32, `✅ #${receiver.number}!`, '#4ade80', 0.9)
            st.phase = 'aiming'
            soundEngine.playTacticalChime()
            setPhase('aiming')
          } else {
            soundEngine.playMissGroan()
            setFailMsg(st.flightIsShot ? 'PRA FORA!' : 'PASSE ERRADO!')
            st.vfx.spawnCallout(st.ballX, st.ballY - 24, st.flightIsShot ? 'PRA FORA!' : 'ERROU!', '#f87171')
            st.phase = 'failed'
            setPhase('failed')
          }
        }
      } else if (st.phase === 'replay') {
        const seg = st.playedTrails[st.replaySegIdx]
        if (!seg || seg.length < 2) {
          st.phase = 'level_clear'
          setPhase('level_clear')
        } else {
          st.replayProgress = Math.min(1, st.replayProgress + dt * 1.45)
          const p = st.replayProgress
          const exact = p * (seg.length - 1)
          const idx = Math.min(seg.length - 2, Math.floor(exact))
          const frac = exact - idx
          const a = seg[idx]
          const b = seg[idx + 1]
          const isLastSeg = st.replaySegIdx === st.playedTrails.length - 1
          st.ballX = a.x + (b.x - a.x) * frac
          st.ballY = a.y + (b.y - a.y) * frac
          st.ballZ = Math.sin(p * Math.PI) * (isLastSeg ? 0.55 : 0.78)
          st.ballRot += dt * 16
          st.ballTrail.push({ x: st.ballX, y: st.ballY, z: st.ballZ })
          if (st.ballTrail.length > 18) st.ballTrail.shift()

          for (const tm of st.teammates) {
            tm.x += (tm.runToX - tm.x) * Math.min(1, dt * 1.4)
            tm.y += (tm.runToY - tm.y) * Math.min(1, dt * 1.4)
            tm.moveAmt = 0.65
          }
          for (const df of st.defenders) {
            df.x += (df.patrolX - df.x) * Math.min(1, dt * 1.2)
            df.y += (df.patrolY - df.y) * Math.min(1, dt * 1.2)
            df.moveAmt = 0.55
          }
          if (isLastSeg && p > 0.55) {
            const dk = st.replayGoalPos.x - st.keeperX
            st.keeperDiveDir = dk < -8 ? -1 : dk > 8 ? 1 : 0
          }
          if (st.replayProgress >= 1) {
            st.replayProgress = 0
            st.replaySegIdx += 1
            st.ballTrail = []
            if (st.replaySegIdx >= st.playedTrails.length) {
              st.netShake = 0.9
              st.netImpactX = st.replayGoalPos.x
              st.vfx.emitGoalExplosion(st.replayGoalPos.x, st.replayGoalPos.y, country.primary, true)
              soundEngine.playNetSwish()
              st.phase = 'level_clear'
              setPhase('level_clear')
            } else {
              soundEngine.playTacticalChime()
            }
          }
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
      ctx.save()

      // Fundo olímpico nas laterais
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      ctx.translate(tf.ox + sx, tf.oy + sy)
      ctx.scale(tf.scale, tf.scale)

      drawScoreHeroStadium(ctx, {
        time: st.time,
        isAiming: st.phase === 'aiming',
        isShotAim: st.phase === 'aiming' && st.previewKind === 'shot',
        netShake: st.netShake,
        netImpactX: st.netImpactX,
        goalFlash: st.goalFlash,
        goalFlashColor: st.goalFlashColor,
        crowdExcitement: st.crowdExcitement,
      })

      ctx.save()
      ctx.beginPath()
      ctx.roundRect(0, 0, FIELD_W, FIELD_H, 16)
      ctx.clip()

      drawTacticalOverlays(ctx, {
        time: st.time,
        isAiming: st.phase === 'aiming',
        carrierId: st.carrierId,
        ballX: st.ballX,
        ballY: st.ballY,
        drawing: st.drawing,
        teammates: st.teammates,
        defenders: st.defenders,
        playedTrails: st.playedTrails,
        previewPath: st.previewPath,
        previewKind: st.previewKind,
        lockedTeammateId: st.lockedTeammateId,
        blockedByDefenderId: st.blockedByDefenderId,
        isTopCorner: st.previewIsTopCorner,
        isCurved: st.previewIsCurved,
        badgeText: st.previewBadgeText,
        badgeColor: st.previewBadgeColor,
      })

      const carrierTm = st.teammates.find((t) => t.id === st.carrierId)
      const carrierPos =
        st.phase === 'aiming'
          ? carrierTm
            ? { x: carrierTm.x, y: carrierTm.y }
            : { x: lvl.ballStart.x, y: lvl.ballStart.y }
          : null

      drawScoreHeroEntities(ctx, {
        time: st.time,
        keeperX: st.keeperX,
        keeperDiveDir: st.keeperDiveDir,
        keeperGloveFlash: st.keeperGloveFlash,
        defenders: st.defenders,
        teammates: st.teammates.map((tm) => ({
          ...tm,
          isLocked: st.lockedTeammateId === tm.id,
        })),
        startPlayer: {
          x: lvl.ballStart.x,
          y: lvl.ballStart.y,
          visible: st.carrierId === 'start' || st.playedTrails.length > 0,
          kickAmt: st.carrierId === 'start' ? Math.min(1, st.kickAnimTimer / 0.28) : 0,
        },
        carrierPos,
        teamPrimary: country.primary,
        teamSecondary: country.secondary,
      })

      drawScoreHeroBall(ctx, {
        ballX: st.ballX,
        ballY: st.ballY,
        ballZ: st.ballZ,
        ballRot: st.ballRot,
        trail: st.ballTrail,
        isShot: st.flightIsShot || (st.phase === 'replay' && st.replaySegIdx === st.playedTrails.length - 1),
        isCurved: st.flightIsCurved,
        isPlaying: st.phase === 'playing' || st.phase === 'replay',
      })

      st.vfx.draw(ctx)

      ctx.restore() // clip do campo

      ctx.strokeStyle = 'rgba(255,255,255,0.22)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.roundRect(0, 0, FIELD_W, FIELD_H, 16)
      ctx.stroke()

      ctx.restore()
      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.primary, country.secondary])

  const lvl = SCORE_HERO_LEVELS[levelIdx]
  const totalStars = Object.values(starsMap).reduce((s, v) => s + v, 0)

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: phase === 'aiming' ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass">
          <span className="oh-target-pill">Fase <strong>{lvl.id}/{SCORE_HERO_LEVELS.length}</strong></span>
          <span className="oh-target-pill">Toques <strong>{touches}/{lvl.parTouches}</strong></span>
          <span className="oh-target-pill" style={{ color: '#fde047' }}>★ <strong>{totalStars}</strong></span>
          <span className="oh-target-pill" style={{ color: '#4ade80' }}><strong>{totalScore}</strong></span>
        </div>

        <div className="oh-event-right oh-pointer">
          {phase === 'aiming' && canUndo && (
            <button className="oh-icon-btn oh-glass" onClick={undoLastTouch} title="Desfazer último toque">
              <Undo2 size={16} />
            </button>
          )}
          {phase === 'aiming' && (
            <button className="oh-icon-btn oh-glass" onClick={retryLevel} title="Reiniciar fase">
              <RotateCcw size={16} />
            </button>
          )}
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase === 'aiming' && (
        <div className="oh-float-tip oh-glass" style={{ bottom: 16 }}>
          {lvl.title}: <strong>{lvl.subtitle}</strong>
        </div>
      )}

      {phase === 'replay' && (
        <div className="oh-float-tip oh-glass" style={{ bottom: 16, borderColor: '#fde047', color: '#fde047' }}>
          <strong>▶ REPLAY DA JOGADA</strong>
        </div>
      )}

      {phase === 'failed' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big foul">{failMsg}</div>
          <p className="oh-res-note">Ajuste o traço ou contorne o zagueiro com curva!</p>
          <div className="oh-btn-row">
            {canUndo && (
              <button className="oh-btn-ghost" onClick={undoLastTouch}>
                <Undo2 size={16} /> Desfazer Toque
              </button>
            )}
            <button className="oh-primary-btn" onClick={retryLevel}>
              <RotateCcw size={16} /> Tentar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}

      {phase === 'level_clear' && (
        <div className="oh-center-banner oh-glass">
          <div style={{ fontSize: 34, color: '#fde047', letterSpacing: 4 }}>
            {'★'.repeat(lastStars)}{'☆'.repeat(3 - lastStars)}
          </div>
          <div className="oh-res-big good">GOLAÇO!</div>
          {lastBeauty && (
            <div style={{ fontSize: 13, color: '#7dd3fc', fontWeight: 800 }}>
              🎨 {lastBeauty.tag} • +{lastBeauty.score} pts beleza
            </div>
          )}
          <p className="oh-res-note">
            Fase <strong>{lvl.id}</strong> concluída em <strong>{touches} toque(s)</strong> (tentativa {attempts})!
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={nextLevel}>
              {levelIdx + 1 >= SCORE_HERO_LEVELS.length ? 'Ver Resultado' : 'Próxima Fase →'}
            </button>
            <button className="oh-btn-ghost" onClick={startReplay}>
              <Play size={15} /> Replay
            </button>
            <button className="oh-btn-ghost" onClick={retryLevel}>Repetir</button>
          </div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Jogada de Mestre</div>
          <p className="oh-res-note">
            Estilo <strong>Score! Hero</strong>! O tempo congela quando você tem a bola — <strong>desenhe passes enfiados, coberturas e curvas</strong> em <strong>{SCORE_HERO_LEVELS.length} jogadas olímpicas</strong>!
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', maxWidth: 330, marginBottom: 4 }}>
            {SCORE_HERO_LEVELS.map((lv, i) => (
              <button
                key={lv.id}
                type="button"
                onClick={() => startCampaign(i)}
                title={lv.title}
                style={{
                  minWidth: 30,
                  height: 28,
                  borderRadius: 8,
                  border: i >= 10 ? '1px solid rgba(250,204,21,0.55)' : '1px solid rgba(255,255,255,0.16)',
                  background: i >= 10 ? 'rgba(250,204,21,0.15)' : 'rgba(15,23,42,0.75)',
                  color: i >= 10 ? '#fde047' : '#e2e8f0',
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {lv.id}
              </button>
            ))}
          </div>
          <button className="oh-primary-btn" onClick={() => startCampaign(0)}>
            Começar Fases
          </button>
        </div>
      )}

      {phase === 'all_clear' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">CAMPEÃO!</div>
          <p className="oh-res-note">
            Todas as {SCORE_HERO_LEVELS.length} fases concluídas • <strong>★ {totalStars}/{SCORE_HERO_LEVELS.length * 3} estrelas</strong> • <strong>{totalScore} pts</strong>!
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={() => startCampaign(0)}>
              <RotateCcw size={16} /> Jogar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}
