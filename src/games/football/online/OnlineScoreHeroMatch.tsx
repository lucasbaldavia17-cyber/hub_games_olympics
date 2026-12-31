import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, SkipForward, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
import {
  evaluateGoalBeauty,
  FIELD_H,
  FIELD_W,
  sampleDrawnCurve,
  SCORE_HERO_LEVELS,
  SH_GOAL_LEFT,
  SH_GOAL_RIGHT,
  SH_GOAL_W,
  SH_GOAL_Y,
  type Vec2,
} from '../game/scoreHeroLevels'
import { getCountryByCode } from '../../../shared/countries'
import {
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type {
  RoomSnapshot,
  ScoreHeroPlayerProgress,
  ScoreHeroStageSummary,
} from '../../../multiplayer/types'

interface OnlineScoreHeroMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  shProgressMap: Record<string, ScoreHeroPlayerProgress>
  shStageSummary: ScoreHeroStageSummary | null
  onToggleMute: () => void
  onProgress: (payload: { stageIndex: number; attempts: number; touches: number }) => void
  onStageComplete: (payload: {
    stageIndex: number
    scored: boolean
    attempts: number
    touches: number
    stars: number
    beautyScore?: number
    beautyTag?: string
  }) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

interface LiveTeammate {
  id: string
  number: number
  role: string
  x: number
  y: number
  runToX: number
  runToY: number
  used: boolean
}

interface LiveDefender {
  id: string
  number: number
  x: number
  y: number
  patrolX: number
  patrolY: number
}

interface FieldTransform {
  ox: number
  oy: number
  scale: number
}

export function OnlineScoreHeroMatch({
  room,
  myId,
  muted,
  shProgressMap,
  shStageSummary,
  onToggleMute,
  onProgress,
  onStageComplete,
  onRematch,
  onLeave,
}: OnlineScoreHeroMatchProps) {
  const match = room.scoreHeroMatch
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [clockSec, setClockSec] = useState(45)
  const [localPhase, setLocalPhase] = useState<'aiming' | 'playing' | 'failed' | 'done'>('aiming')
  const [failMsg, setFailMsg] = useState('')
  const [attempts, setAttempts] = useState(1)
  const [touches, setTouches] = useState(0)
  const [myGoalInfo, setMyGoalInfo] = useState<{ tag: string; beautyScore: number } | null>(null)

  const matchRef = useRef(match)
  const onProgressRef = useRef(onProgress)
  const onCompleteRef = useRef(onStageComplete)
  const completedStageRef = useRef(-1)
  matchRef.current = match
  onProgressRef.current = onProgress
  onCompleteRef.current = onStageComplete

  const myCountry = getCountryByCode(room.players.find((p) => p.id === myId)?.countryCode ?? 'BRA')

  const level =
    SCORE_HERO_LEVELS.find((l) => l.id === match?.currentLevelId) ?? SCORE_HERO_LEVELS[0]
  const levelRef = useRef(level)
  levelRef.current = level

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    localPhase: 'aiming' as 'aiming' | 'playing' | 'failed' | 'done',
    attempts: 1,
    touches: 0,
    ballX: level.ballStart.x,
    ballY: level.ballStart.y,
    ballZ: 0,
    ballRot: 0,
    carrierId: 'start',
    teammates: [] as LiveTeammate[],
    defenders: [] as LiveDefender[],
    keeperX: level.keeper.x,
    keeperDiveDir: 0,
    drawing: false,
    rawDraw: [] as Vec2[],
    previewPath: [] as Vec2[],
    previewKind: 'free' as 'pass' | 'shot' | 'free',
    flightPath: [] as Vec2[],
    flightProgress: 0,
    flightDuration: 0.65,
    flightIsShot: false,
    playedTrails: [] as Vec2[][],
    shake: 0,
    particles: [] as StageParticle[],
    tf: { ox: 0, oy: 0, scale: 1 } as FieldTransform,
  })

  const resetAttempt = useCallback((incAttempt: boolean) => {
    const lvl = levelRef.current
    const st = stRef.current
    st.ballX = lvl.ballStart.x
    st.ballY = lvl.ballStart.y
    st.ballZ = 0
    st.carrierId = 'start'
    st.touches = 0
    st.teammates = lvl.teammates.map((t) => ({ ...t, used: false }))
    st.defenders = lvl.defenders.map((d) => ({ ...d }))
    st.keeperX = lvl.keeper.x
    st.keeperDiveDir = 0
    st.drawing = false
    st.rawDraw = []
    st.previewPath = []
    st.flightPath = []
    st.playedTrails = []
    if (incAttempt) st.attempts += 1
    else st.attempts = 1
    st.localPhase = 'aiming'
    setAttempts(st.attempts)
    setTouches(0)
    setFailMsg('')
    setMyGoalInfo(null)
    setLocalPhase('aiming')

    const m = matchRef.current
    if (m && m.phase === 'playing_stage') {
      onProgressRef.current({ stageIndex: m.stageIndex, attempts: st.attempts, touches: 0 })
    }
  }, [])

  // Carrega nova fase quando stageIndex muda
  useEffect(() => {
    if (!match) return
    if (match.phase === 'playing_stage') {
      completedStageRef.current = -1
      resetAttempt(false)
    }
  }, [match?.stageIndex, match?.phase, match?.currentLevelId, resetAttempt])

  // Relógio da fase
  useEffect(() => {
    if (!match || match.phase !== 'playing_stage') return
    const update = () => {
      const elapsed = Date.now() - match.stageStartedAt
      setClockSec(Math.max(0, Math.ceil((match.stageClockMs - elapsed) / 1000)))
    }
    update()
    const id = setInterval(update, 250)
    return () => clearInterval(id)
  }, [match?.stageIndex, match?.phase, match?.stageStartedAt, match?.stageClockMs])

  const computeTransform = (w: number, h: number): FieldTransform => {
    const padX = w < 640 ? 10 : 24
    const padTop = w < 640 ? 132 : 122
    const padBot = w < 640 ? 52 : 52
    const scale = Math.min((w - padX * 2) / FIELD_W, (h - padTop - padBot) / FIELD_H)
    const ox = (w - FIELD_W * scale) * 0.5
    const oy = padTop + (h - padTop - padBot - FIELD_H * scale) * 0.5
    return { ox, oy, scale }
  }

  const toField = (sx: number, sy: number, tf: FieldTransform): Vec2 => ({
    x: (sx - tf.ox) / tf.scale,
    y: (sy - tf.oy) / tf.scale,
  })

  const classifyPath = (path: Vec2[], teammates: LiveTeammate[]) => {
    if (path.length < 2) return 'free' as const
    const end = path[path.length - 1]
    if (end.y <= SH_GOAL_Y + 26 && end.x >= SH_GOAL_LEFT - 10 && end.x <= SH_GOAL_RIGHT + 10) {
      return 'shot' as const
    }
    for (const tm of teammates) {
      if (tm.used) continue
      if (Math.hypot(end.x - tm.x, end.y - tm.y) < 56 || Math.hypot(end.x - tm.runToX, end.y - tm.runToY) < 62) {
        return 'pass' as const
      }
    }
    return 'free' as const
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.localPhase !== 'aiming' || matchRef.current?.phase !== 'playing_stage') return
    soundEngine.unlock()
    const rect = e.currentTarget.getBoundingClientRect()
    const p = toField(e.clientX - rect.left, e.clientY - rect.top, st.tf)
    if (Math.hypot(p.x - st.ballX, p.y - st.ballY) > 78) return
    st.drawing = true
    st.rawDraw = [{ x: st.ballX, y: st.ballY }, p]
    st.previewPath = sampleDrawnCurve(st.rawDraw, 28)
    st.previewKind = 'free'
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
    st.previewPath = smooth
    st.previewKind = classifyPath(smooth, st.teammates)
  }

  const handlePointerUp = () => {
    const st = stRef.current
    if (!st.drawing) return
    st.drawing = false
    const path = sampleDrawnCurve(st.rawDraw, 40)
    st.rawDraw = []
    if (path.length < 2) {
      st.previewPath = []
      return
    }
    const dist = Math.hypot(path[path.length - 1].x - path[0].x, path[path.length - 1].y - path[0].y)
    if (dist < 36) {
      st.previewPath = []
      return
    }
    const kind = classifyPath(path, st.teammates)
    let len = 0
    for (let i = 1; i < path.length; i++) {
      len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    }
    st.flightPath = path
    st.flightProgress = 0
    st.flightDuration = Math.max(0.38, Math.min(1.05, len / (kind === 'shot' ? 560 : 450)))
    st.flightIsShot = kind === 'shot'
    st.previewPath = []
    st.touches += 1
    setTouches(st.touches)
    st.localPhase = 'playing'
    setLocalPhase('playing')
    soundEngine.playKick(kind === 'shot' ? 'placed' : 'trivela', kind === 'shot')
    const m = matchRef.current
    if (m) onProgressRef.current({ stageIndex: m.stageIndex, attempts: st.attempts, touches: st.touches })
  }

  const handleSkipStage = () => {
    const m = matchRef.current
    if (!m || m.phase !== 'playing_stage' || completedStageRef.current === m.stageIndex) return
    completedStageRef.current = m.stageIndex
    stRef.current.localPhase = 'done'
    setLocalPhase('done')
    onCompleteRef.current({
      stageIndex: m.stageIndex,
      scored: false,
      attempts: stRef.current.attempts,
      touches: stRef.current.touches,
      stars: 0,
    })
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
      const lvl = levelRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 24)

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

      if (st.localPhase === 'playing') {
        st.flightProgress = Math.min(1, st.flightProgress + dt / st.flightDuration)
        const p = st.flightProgress
        const exact = p * (st.flightPath.length - 1)
        const idx = Math.min(st.flightPath.length - 2, Math.floor(exact))
        const frac = exact - idx
        const a = st.flightPath[idx]
        const b = st.flightPath[idx + 1]
        st.ballX = a.x + (b.x - a.x) * frac
        st.ballY = a.y + (b.y - a.y) * frac
        st.ballZ = Math.sin(p * Math.PI) * (st.flightIsShot ? 0.52 : 0.85)
        st.ballRot += dt * 16

        for (const tm of st.teammates) {
          if (tm.used) continue
          tm.x += (tm.runToX - tm.x) * Math.min(1, dt * 2.2)
          tm.y += (tm.runToY - tm.y) * Math.min(1, dt * 2.2)
        }
        for (const df of st.defenders) {
          df.x += (df.patrolX - df.x) * Math.min(1, dt * 1.9)
          df.y += (df.patrolY - df.y) * Math.min(1, dt * 1.9)
        }
        const maxMove = lvl.keeper.speed * dt
        const diffK = Math.max(SH_GOAL_LEFT + 18, Math.min(SH_GOAL_RIGHT - 18, st.ballX)) - st.keeperX
        st.keeperX += Math.max(-maxMove, Math.min(maxMove, diffK))
        if (st.flightIsShot && p > 0.6) st.keeperDiveDir = diffK < -10 ? -1 : diffK > 10 ? 1 : 0

        let failed: string | null = null
        if (st.ballZ < 0.72) {
          for (const df of st.defenders) {
            if (Math.hypot(st.ballX - df.x, st.ballY - df.y) < 23) {
              failed = `INTERCEPTADO PELO #${df.number}!`
              break
            }
          }
        }

        if (!failed && st.ballY <= SH_GOAL_Y + 26 && st.ballX >= SH_GOAL_LEFT && st.ballX <= SH_GOAL_RIGHT) {
          const reach = st.keeperDiveDir !== 0 ? 32 : 24
          if (Math.abs(st.ballX - st.keeperX) < reach) {
            failed = 'GOLEIRO DEFENDEU!'
            soundEngine.playSave(1.0)
          } else {
            // GOLAÇO NA FASE!
            const corner = st.ballX < SH_GOAL_LEFT + 44 || st.ballX > SH_GOAL_RIGHT - 44
            let stars = 1
            if (corner || st.attempts === 1) stars = 2
            if (st.touches <= lvl.parTouches && (corner || st.attempts <= 2)) stars = 3
            st.playedTrails.push([...st.flightPath])
            const beauty = evaluateGoalBeauty(
              st.playedTrails,
              st.ballX,
              st.attempts,
              lvl.teammates.length
            )
            setMyGoalInfo({ tag: beauty.beautyTag, beautyScore: beauty.beautyScore })
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(stars === 3 || beauty.beautyScore >= 90)
            spawnConfetti2D(st.particles, tf.ox + st.ballX * tf.scale, tf.oy + st.ballY * tf.scale, 44)
            st.shake = 9
            st.localPhase = 'done'
            setLocalPhase('done')

            const m = matchRef.current
            if (m && completedStageRef.current !== m.stageIndex) {
              completedStageRef.current = m.stageIndex
              onCompleteRef.current({
                stageIndex: m.stageIndex,
                scored: true,
                attempts: st.attempts,
                touches: st.touches,
                stars,
                beautyScore: beauty.beautyScore,
                beautyTag: beauty.beautyTag,
              })
            }
          }
        }

        if (failed) {
          st.shake = 7
          spawnBurst(st.particles, tf.ox + st.ballX * tf.scale, tf.oy + st.ballY * tf.scale, 16, '#f87171', { speed: 150 })
          soundEngine.playMissGroan()
          setFailMsg(failed)
          st.localPhase = 'failed'
          setLocalPhase('failed')
        } else if (st.localPhase === 'playing' && st.flightProgress >= 1) {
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
            }
            st.carrierId = receiver.id
            st.ballX = receiver.x
            st.ballY = receiver.y
            st.ballZ = 0
            st.localPhase = 'aiming'
            soundEngine.playTacticalChime()
            setLocalPhase('aiming')
          } else {
            soundEngine.playMissGroan()
            setFailMsg(st.flightIsShot ? 'PRA FORA!' : 'PASSE ERRADO!')
            st.localPhase = 'failed'
            setLocalPhase('failed')
          }
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
      ctx.save()
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      ctx.translate(tf.ox + sx, tf.oy + sy)
      ctx.scale(tf.scale, tf.scale)

      ctx.save()
      ctx.beginPath()
      ctx.roundRect(0, 0, FIELD_W, FIELD_H, 16)
      ctx.clip()

      ctx.fillStyle = '#15803d'
      ctx.fillRect(0, 0, FIELD_W, FIELD_H)
      for (let i = 0; i < 10; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)'
          ctx.fillRect(0, i * (FIELD_H / 10), FIELD_W, FIELD_H / 10)
        }
      }

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(0, SH_GOAL_Y)
      ctx.lineTo(FIELD_W, SH_GOAL_Y)
      ctx.stroke()
      ctx.strokeRect(56, SH_GOAL_Y, FIELD_W - 112, 240)
      ctx.strokeRect(156, SH_GOAL_Y, FIELD_W - 312, 84)

      ctx.fillStyle = 'rgba(15,23,42,0.38)'
      ctx.fillRect(SH_GOAL_LEFT, SH_GOAL_Y - 40, SH_GOAL_W, 40)
      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 6
      ctx.strokeRect(SH_GOAL_LEFT, SH_GOAL_Y - 40, SH_GOAL_W, 40)

      // Setas de corrida dos companheiros
      if (st.localPhase === 'aiming') {
        for (const tm of st.teammates) {
          if (tm.used || tm.id === st.carrierId) continue
          const dist = Math.hypot(tm.runToX - tm.x, tm.runToY - tm.y)
          if (dist < 14) continue
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)'
          ctx.lineWidth = 3
          ctx.setLineDash([8, 6])
          ctx.beginPath()
          ctx.moveTo(tm.x, tm.y)
          ctx.lineTo(tm.runToX, tm.runToY)
          ctx.stroke()
          ctx.setLineDash([])
        }
      }

      // Trilhas já feitas
      for (const tr of st.playedTrails) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)'
        ctx.lineWidth = 4
        ctx.setLineDash([7, 6])
        ctx.beginPath()
        ctx.moveTo(tr[0].x, tr[0].y)
        for (let i = 1; i < tr.length; i++) ctx.lineTo(tr[i].x, tr[i].y)
        ctx.stroke()
        ctx.setLineDash([])
      }

      // Prévia do traço
      if (st.previewPath.length >= 2) {
        const col = st.previewKind === 'shot' ? '#fde047' : st.previewKind === 'pass' ? '#4ade80' : '#38bdf8'
        ctx.strokeStyle = col
        ctx.lineWidth = 4.5
        ctx.setLineDash([10, 7])
        ctx.beginPath()
        ctx.moveTo(st.previewPath[0].x, st.previewPath[0].y)
        for (let i = 1; i < st.previewPath.length; i++) ctx.lineTo(st.previewPath[i].x, st.previewPath[i].y)
        ctx.stroke()
        ctx.setLineDash([])
      }

      drawAthleticGoalkeeper(ctx, {
        x: st.keeperX,
        y: SH_GOAL_Y + 12,
        h: 68,
        w: 19,
        diveAngle: st.keeperDiveDir * 0.95,
        diveDir: st.keeperDiveDir,
        diving: st.keeperDiveDir !== 0,
        time: st.time,
        gloveFlash: 0,
      })

      for (const df of st.defenders) {
        drawAthleticPlayer(ctx, {
          x: df.x,
          y: df.y + 4,
          height: 66,
          width: 19,
          view: 'front',
          pose: 'marker',
          jerseyPrimary: '#dc2626',
          jerseySecondary: '#ffffff',
          shortsColor: '#1e293b',
          sockColor: '#f8fafc',
          jerseyNumber: df.number,
        })
      }

      for (const tm of st.teammates) {
        drawAthleticPlayer(ctx, {
          x: tm.x,
          y: tm.y + 4,
          height: 68,
          width: 19,
          view: 'back',
          pose: 'teammate',
          jerseyPrimary: myCountry.primary,
          jerseySecondary: myCountry.secondary,
          shortsColor: myCountry.secondary,
          sockColor: myCountry.primary,
          jerseyNumber: tm.number,
        })
      }

      if (st.carrierId === 'start' || st.playedTrails.length > 0) {
        drawAthleticPlayer(ctx, {
          x: lvl.ballStart.x,
          y: lvl.ballStart.y + 4,
          height: 70,
          width: 20,
          view: 'back',
          pose: 'striker',
          jerseyPrimary: myCountry.primary,
          jerseySecondary: myCountry.secondary,
          shortsColor: myCountry.secondary,
          sockColor: myCountry.primary,
          jerseyNumber: 10,
          hairStyle: 'ponytail',
        })
      }

      if (st.localPhase === 'aiming' && !st.drawing) {
        const pulse = 1 + Math.sin(st.time * 5.5) * 0.14
        ctx.strokeStyle = '#fde047'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(st.ballX, st.ballY, 24 * pulse, 0, Math.PI * 2)
        ctx.stroke()
      }

      const liftY = st.ballZ * 26
      ctx.fillStyle = 'rgba(0,0,0,0.36)'
      ctx.beginPath()
      ctx.ellipse(st.ballX, st.ballY + 4, 12 + st.ballZ * 4, 5, 0, 0, Math.PI * 2)
      ctx.fill()
      drawOlympicSoccerBall(ctx, st.ballX, st.ballY - liftY, 12 + st.ballZ * 4, st.ballRot)

      ctx.restore()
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
  }, [myCountry.primary, myCountry.secondary])

  if (!match) return null

  const isHost = room.hostId === myId
  const myTeam = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const livePlayers = room.players.map((p) => shProgressMap[p.id] ?? match.progress[p.id]).filter(Boolean)

  return (
    <div className="on-match-root">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: localPhase === 'aiming' ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      <div className="on-top-stack">
        <div className="on-scoreboard-bar">
          <button className="oh-icon-btn oh-glass" onClick={onLeave} title="Sair da sala">
            <ArrowLeft size={16} />
          </button>

          <div className="on-scoreboard oh-glass">
            <div className="on-sb-team left">
              <div className="on-sb-info">
                <span className="on-sb-name">TIME A • ★{match.starsA}</span>
              </div>
              <strong className="on-sb-score">{match.scoreA}</strong>
            </div>

            <div className="on-sb-center">
              <span className="on-round-tag">
                FASE {match.stageIndex + 1}/{match.totalStages}
              </span>
              <span className={`on-clock ${clockSec <= 10 ? 'urgent' : ''}`}>
                {match.phase === 'stage_result' ? 'RESULTADO' : `${clockSec}s`}
              </span>
            </div>

            <div className="on-sb-team right">
              <strong className="on-sb-score">{match.scoreB}</strong>
              <div className="on-sb-info">
                <span className="on-sb-name">TIME B • ★{match.starsB}</span>
              </div>
            </div>
          </div>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="on-sh-live-bar">
          {livePlayers.map((p) => (
            <div
              key={p.playerId}
              className={`on-sh-chip oh-glass ${p.status === 'scored' ? 'scored' : p.status === 'skipped' ? 'skipped' : ''}`}
            >
              <span>{getCountryByCode(p.countryCode).flag}</span>
              <strong>{p.name}</strong>
              {p.status === 'scored' ? (
                <span className="ok">
                  ✅ {'★'.repeat(p.stars)} +{p.stagePoints}
                  {p.speedBonus > 0 ? ' ⚡' : ''}
                  {p.beautyScore >= 70 ? ' 🎨' : ''}
                </span>
              ) : p.status === 'skipped' ? (
                <span className="skip">Pulou</span>
              ) : (
                <span className="play">T{p.attempts} • {p.touches} toq.</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {match.phase === 'playing_stage' && localPhase !== 'done' && (
        <div className="on-sh-bottom-bar">
          <div className="oh-float-tip oh-glass" style={{ position: 'static', fontSize: 12 }}>
            {level.title} • T{attempts} ({touches}/{level.parTouches}) • ⚡1º + 🎨 Beleza!
          </div>
          <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto' }}>
            <button className="oh-btn-ghost oh-glass" onClick={() => resetAttempt(true)} style={{ padding: '6px 10px', fontSize: 12 }}>
              <RotateCcw size={14} /> Reiniciar
            </button>
            <button className="oh-btn-ghost oh-glass" onClick={handleSkipStage} style={{ padding: '6px 10px', fontSize: 12 }}>
              <SkipForward size={14} /> Pular
            </button>
          </div>
        </div>
      )}

      {match.phase === 'playing_stage' && localPhase === 'failed' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big foul">{failMsg}</div>
          <p className="oh-res-note">Tente novamente rápido — o relógio continua correndo!</p>
          <button className="oh-primary-btn" onClick={() => resetAttempt(true)}>
            <RotateCcw size={16} /> Tentar de Novo
          </button>
        </div>
      )}

      {match.phase === 'playing_stage' && localPhase === 'done' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">FASE CONCLUÍDA!</div>
          {myGoalInfo && (
            <div style={{ fontSize: 14, color: '#fde047', fontWeight: 800 }}>
              🎨 {myGoalInfo.tag} • +{myGoalInfo.beautyScore} pts beleza
            </div>
          )}
          <p className="oh-res-note">Aguardando os outros jogadores terminarem a fase...</p>
        </div>
      )}

      {match.phase === 'stage_result' && (shStageSummary ?? match.lastStageSummary) && (() => {
        const summary = (shStageSummary ?? match.lastStageSummary)!
        return (
          <div className="oh-center-banner oh-glass">
            <div className="oh-res-big good">FIM DA FASE {match.stageIndex + 1}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 370 }}>
              {summary.results.map((r) => (
                <div
                  key={r.playerId}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    padding: '8px 11px',
                    borderRadius: 11,
                    background: 'rgba(15,23,42,0.78)',
                    border:
                      summary.bestGoalPlayerId === r.playerId
                        ? '1px solid rgba(56, 189, 248, 0.55)'
                        : '1px solid rgba(255,255,255,0.08)',
                    fontSize: 13,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      {getCountryByCode(r.countryCode).flag} <strong>{r.name}</strong>
                      {summary.firstScorerId === r.playerId && (
                        <strong style={{ color: '#fde047', fontSize: 11 }}>⚡1º (+{r.speedBonus})</strong>
                      )}
                      {summary.bestGoalPlayerId === r.playerId && (
                        <strong style={{ color: '#38bdf8', fontSize: 11 }}>🎨 +Bonito (+{r.bestGoalBonus})</strong>
                      )}
                    </span>
                    <strong style={{ color: r.status === 'scored' ? '#4ade80' : '#94a3b8' }}>
                      {r.status === 'scored' ? `${'★'.repeat(r.stars)} +${r.stagePoints}` : '0 pts'}
                    </strong>
                  </div>
                  {r.status === 'scored' && (
                    <div style={{ fontSize: 11.5, color: '#cbd5e1', display: 'flex', justifyContent: 'space-between' }}>
                      <span>{r.beautyTag || 'Gol'}</span>
                      <span style={{ color: '#7dd3fc' }}>Beleza +{r.beautyScore}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="oh-res-note" style={{ marginTop: 6 }}>
              {match.stageIndex + 1 >= match.totalStages ? 'Calculando pódio final...' : 'Próxima fase em instantes...'}
            </p>
          </div>
        )
      })()}

      {match.phase === 'finished' && (
        <div className="oh-center-banner oh-glass on-podium">
          <Trophy size={54} color={didIWin ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${didIWin ? 'good' : ''}`}>
            {match.winnerTeam === null
              ? 'EMPATE ÉPICO!'
              : match.winnerTeam === 'A'
              ? 'TIME A VENCEU!'
              : 'TIME B VENCEU!'}
          </div>
          <div className="on-final-score">
            <span>{match.scoreA}</span>
            <span className="x">×</span>
            <span>{match.scoreB}</span>
          </div>
          <p className="oh-res-note">
            Estrelas: Time A ★{match.starsA} × ★{match.starsB} Time B
          </p>
          <div className="oh-btn-row">
            {isHost && (
              <button className="oh-primary-btn" onClick={() => onRematch(false)}>
                <RotateCcw size={16} /> Revanche
              </button>
            )}
            <button className="oh-btn-ghost" onClick={() => onRematch(true)}>
              Voltar ao Lobby
            </button>
            <button className="oh-btn-ghost" onClick={onLeave}>
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
