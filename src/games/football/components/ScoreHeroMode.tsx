import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
import {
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
import {
  drawParticles2D,
  spawnBurst,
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

type ShPhase = 'intro' | 'aiming' | 'playing' | 'level_clear' | 'failed' | 'all_clear'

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
  const [failMsg, setFailMsg] = useState('')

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
    carrierId: 'start' as string,
    teammates: [] as LiveTeammate[],
    defenders: [] as LiveDefender[],
    keeperX: 270,
    keeperDiveDir: 0,
    drawing: false,
    rawDraw: [] as Vec2[],
    previewPath: [] as Vec2[],
    previewKind: 'free' as 'pass' | 'shot' | 'free',
    flightPath: [] as Vec2[],
    flightProgress: 0,
    flightDuration: 0.65,
    flightTargetTeamId: null as string | null,
    flightIsShot: false,
    playedTrails: [] as Vec2[][],
    shake: 0,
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
    st.carrierId = 'start'
    st.touches = 0
    st.teammates = lvl.teammates.map((t) => ({
      ...t,
      startX: t.x,
      startY: t.y,
      hasBall: false,
      used: false,
    }))
    st.defenders = lvl.defenders.map((d) => ({
      ...d,
      startX: d.x,
      startY: d.y,
    }))
    st.keeperX = lvl.keeper.x
    st.keeperDiveDir = 0
    st.drawing = false
    st.rawDraw = []
    st.previewPath = []
    st.flightPath = []
    st.playedTrails = []
    if (resetAttempts) {
      st.attempts = 1
      setAttempts(1)
    }
    st.phase = 'aiming'
    setLevelIdx(idx)
    setTouches(0)
    setFailMsg('')
    setPhase('aiming')
  }, [])

  const startCampaign = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    stRef.current.totalScore = 0
    stRef.current.particles = []
    setTotalScore(0)
    setStarsMap({})
    loadLevel(0, true)
  }

  const retryLevel = () => {
    soundEngine.unlock()
    soundEngine.playTick(680)
    const nextAtt = stRef.current.attempts + 1
    stRef.current.attempts = nextAtt
    setAttempts(nextAtt)
    loadLevel(stRef.current.levelIdx, false)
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
    const padTop = w < 640 ? 64 : 68
    const padBot = w < 640 ? 18 : 24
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

  const classifyDrawnPath = (path: Vec2[], teammates: LiveTeammate[]) => {
    if (path.length < 2) return { kind: 'free' as const, targetTeamId: null as string | null }
    const end = path[path.length - 1]
    // Verifica se termina dentro da área do gol
    if (end.y <= SH_GOAL_Y + 26 && end.x >= SH_GOAL_LEFT - 10 && end.x <= SH_GOAL_RIGHT + 10) {
      return { kind: 'shot' as const, targetTeamId: null }
    }
    // Verifica se termina perto de um companheiro (posição inicial ou destino de corrida!)
    for (const tm of teammates) {
      if (tm.used) continue
      const dCurr = Math.hypot(end.x - tm.x, end.y - tm.y)
      const dRun = Math.hypot(end.x - tm.runToX, end.y - tm.runToY)
      if (dCurr < 56 || dRun < 62) {
        return { kind: 'pass' as const, targetTeamId: tm.id }
      }
    }
    return { kind: 'free' as const, targetTeamId: null }
  }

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
    st.previewKind = classifyDrawnPath(smooth, st.teammates).kind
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
    const totalDist = Math.hypot(path[path.length - 1].x - path[0].x, path[path.length - 1].y - path[0].y)
    if (totalDist < 36) {
      st.previewPath = []
      return
    }

    const info = classifyDrawnPath(path, st.teammates)
    let len = 0
    for (let i = 1; i < path.length; i++) {
      len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
    }

    st.flightPath = path
    st.flightProgress = 0
    st.flightDuration = Math.max(0.38, Math.min(1.05, len / (info.kind === 'shot' ? 560 : 450)))
    st.flightTargetTeamId = info.targetTeamId
    st.flightIsShot = info.kind === 'shot'
    st.previewPath = []
    st.touches += 1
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

        // Companheiros avançam até seus pontos de corrida
        for (const tm of st.teammates) {
          if (tm.used) continue
          tm.x += (tm.runToX - tm.x) * Math.min(1, dt * 2.2)
          tm.y += (tm.runToY - tm.y) * Math.min(1, dt * 2.2)
        }

        // Defensores fecham o espaço
        for (const df of st.defenders) {
          df.x += (df.patrolX - df.x) * Math.min(1, dt * 1.9)
          df.y += (df.patrolY - df.y) * Math.min(1, dt * 1.9)
        }

        // Goleiro acompanha o X da bola com velocidade limitada
        const maxMove = lvl.keeper.speed * dt
        const diffK = Math.max(SH_GOAL_LEFT + 18, Math.min(SH_GOAL_RIGHT - 18, st.ballX)) - st.keeperX
        st.keeperX += Math.max(-maxMove, Math.min(maxMove, diffK))
        if (st.flightIsShot && p > 0.6) {
          st.keeperDiveDir = diffK < -10 ? -1 : diffK > 10 ? 1 : 0
        }

        // Interceptação por defensor (somente quando a bola não está no topo da parábola de um passe longo)
        let failed: string | null = null
        if (st.ballZ < 0.72) {
          for (const df of st.defenders) {
            if (Math.hypot(st.ballX - df.x, st.ballY - df.y) < 23) {
              failed = `INTERCEPTADO PELO #${df.number}!`
              break
            }
          }
        }

        // Defesa do goleiro ao entrar na boca do gol
        if (!failed && st.ballY <= SH_GOAL_Y + 26 && st.ballX >= SH_GOAL_LEFT && st.ballX <= SH_GOAL_RIGHT) {
          const reach = st.keeperDiveDir !== 0 ? 32 : 24
          if (Math.abs(st.ballX - st.keeperX) < reach) {
            failed = 'GOLEIRO DEFENDEU!'
            soundEngine.playSave(1.0)
          } else {
            // GOLAÇO!!
            st.playedTrails.push([...st.flightPath])
            const corner = st.ballX < SH_GOAL_LEFT + 44 || st.ballX > SH_GOAL_RIGHT - 44
            let stars = 1
            if (corner || st.attempts === 1) stars = 2
            if (st.touches <= lvl.parTouches && (corner || st.attempts <= 2)) stars = 3
            const pts = 350 + stars * 180 + Math.max(0, 180 - (st.attempts - 1) * 50)
            st.totalScore += pts
            setTotalScore(st.totalScore)
            setLastStars(stars)
            setStarsMap((prev) => ({ ...prev, [lvl.id]: Math.max(prev[lvl.id] ?? 0, stars) }))
            const gp = toScreen(st.ballX, st.ballY, tf)
            spawnConfetti2D(st.particles, gp.x, gp.y, 48)
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(stars === 3)
            st.shake = 9
            st.phase = 'level_clear'
            setPhase('level_clear')
          }
        }

        if (failed) {
          st.shake = 7
          const fp = toScreen(st.ballX, st.ballY, tf)
          spawnBurst(st.particles, fp.x, fp.y, 16, '#f87171', { speed: 150 })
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
            // Marca quem tinha a bola como usado e congela o tempo no novo portador!
            for (const tm of st.teammates) {
              if (tm.id === st.carrierId) tm.used = true
              tm.hasBall = tm.id === receiver.id
            }
            st.carrierId = receiver.id
            st.ballX = receiver.x
            st.ballY = receiver.y
            st.ballZ = 0
            st.phase = 'aiming'
            soundEngine.playTacticalChime()
            setPhase('aiming')
          } else {
            soundEngine.playMissGroan()
            setFailMsg(st.flightIsShot ? 'PRA FORA!' : 'PASSE ERRADO!')
            st.phase = 'failed'
            setPhase('failed')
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

      // Gramado do campo de ataque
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

      // Linhas táticas oficiais
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)'
      ctx.lineWidth = 3
      // Linha de fundo
      ctx.beginPath()
      ctx.moveTo(0, SH_GOAL_Y)
      ctx.lineTo(FIELD_W, SH_GOAL_Y)
      ctx.stroke()
      // Grande área
      ctx.strokeRect(56, SH_GOAL_Y, FIELD_W - 112, 240)
      // Pequena área
      ctx.strokeRect(156, SH_GOAL_Y, FIELD_W - 312, 84)
      // Meia-lua
      ctx.beginPath()
      ctx.arc(FIELD_W * 0.5, SH_GOAL_Y + 170, 92, 0.25 * Math.PI, 0.75 * Math.PI)
      ctx.stroke()
      // Marca do pênalti
      ctx.fillStyle = 'rgba(248,250,252,0.88)'
      ctx.beginPath()
      ctx.arc(FIELD_W * 0.5, SH_GOAL_Y + 170, 5, 0, Math.PI * 2)
      ctx.fill()

      // Gol no topo com rede
      ctx.fillStyle = 'rgba(15,23,42,0.38)'
      ctx.fillRect(SH_GOAL_LEFT, SH_GOAL_Y - 40, SH_GOAL_W, 40)
      ctx.strokeStyle = 'rgba(255,255,255,0.2)'
      ctx.lineWidth = 1.2
      for (let gx = SH_GOAL_LEFT + 16; gx < SH_GOAL_RIGHT; gx += 16) {
        ctx.beginPath()
        ctx.moveTo(gx, SH_GOAL_Y - 40)
        ctx.lineTo(gx, SH_GOAL_Y)
        ctx.stroke()
      }
      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 6
      ctx.strokeRect(SH_GOAL_LEFT, SH_GOAL_Y - 40, SH_GOAL_W, 40)

      // Vinheta tática quando o tempo está congelado
      if (st.phase === 'aiming') {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.16)'
        ctx.fillRect(0, 0, FIELD_W, FIELD_H)
      }

      // Trilhas de passes já completados na jogada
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

      // Setas tracejadas mostrando a corrida futura dos companheiros
      if (st.phase === 'aiming') {
        for (const tm of st.teammates) {
          if (tm.used || tm.id === st.carrierId) continue
          const dist = Math.hypot(tm.runToX - tm.x, tm.runToY - tm.y)
          if (dist < 14) continue
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)'
          ctx.lineWidth = 3
          ctx.setLineDash([8, 6])
          ctx.beginPath()
          ctx.moveTo(tm.x, tm.y)
          ctx.lineTo(tm.runToX, tm.runToY)
          ctx.stroke()
          ctx.setLineDash([])

          // Ponta de seta
          const ang = Math.atan2(tm.runToY - tm.y, tm.runToX - tm.x)
          ctx.save()
          ctx.translate(tm.runToX, tm.runToY)
          ctx.rotate(ang)
          ctx.fillStyle = '#38bdf8'
          ctx.beginPath()
          ctx.moveTo(9, 0)
          ctx.lineTo(-6, -6)
          ctx.lineTo(-6, 6)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }
      }

      // Prévia do traço sendo desenhado
      if (st.previewPath.length >= 2) {
        const col =
          st.previewKind === 'shot' ? '#fde047' : st.previewKind === 'pass' ? '#4ade80' : '#38bdf8'
        ctx.strokeStyle = col
        ctx.lineWidth = 6
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.globalAlpha = 0.25
        ctx.beginPath()
        ctx.moveTo(st.previewPath[0].x, st.previewPath[0].y)
        for (let i = 1; i < st.previewPath.length; i++) ctx.lineTo(st.previewPath[i].x, st.previewPath[i].y)
        ctx.stroke()

        ctx.globalAlpha = 0.95
        ctx.lineWidth = 4
        ctx.setLineDash([10, 7])
        ctx.beginPath()
        ctx.moveTo(st.previewPath[0].x, st.previewPath[0].y)
        for (let i = 1; i < st.previewPath.length; i++) ctx.lineTo(st.previewPath[i].x, st.previewPath[i].y)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.globalAlpha = 1

        const lastP = st.previewPath[st.previewPath.length - 1]
        ctx.fillStyle = col
        ctx.beginPath()
        ctx.arc(lastP.x, lastP.y, 9, 0, Math.PI * 2)
        ctx.fill()
      }

      // Ordena entidades por Y (de cima para baixo)
      const entities: Array<{ y: number; draw: () => void }> = []

      // Goleiro rival
      entities.push({
        y: SH_GOAL_Y + 8,
        draw: () => {
          ctx.fillStyle = 'rgba(0,0,0,0.34)'
          ctx.beginPath()
          ctx.ellipse(st.keeperX, SH_GOAL_Y + 12, 18, 6, 0, 0, Math.PI * 2)
          ctx.fill()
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
        },
      })

      // Defensores vermelhos
      for (const df of st.defenders) {
        entities.push({
          y: df.y,
          draw: () => {
            ctx.fillStyle = 'rgba(0,0,0,0.3)'
            ctx.beginPath()
            ctx.ellipse(df.x, df.y + 4, 16, 6, 0, 0, Math.PI * 2)
            ctx.fill()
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
          },
        })
      }

      // Companheiros do jogador
      for (const tm of st.teammates) {
        entities.push({
          y: tm.y,
          draw: () => {
            ctx.fillStyle = 'rgba(0,0,0,0.3)'
            ctx.beginPath()
            ctx.ellipse(tm.x, tm.y + 4, 16, 6, 0, 0, Math.PI * 2)
            ctx.fill()
            drawAthleticPlayer(ctx, {
              x: tm.x,
              y: tm.y + 4,
              height: 68,
              width: 19,
              view: 'back',
              pose: 'teammate',
              jerseyPrimary: country.primary,
              jerseySecondary: country.secondary,
              shortsColor: country.secondary,
              sockColor: country.primary,
              jerseyNumber: tm.number,
            })
          },
        })
      }

      // Jogador inicial (quando ainda está na jogada)
      const startUsed = st.carrierId !== 'start'
      if (!startUsed || st.playedTrails.length > 0) {
        entities.push({
          y: lvl.ballStart.y,
          draw: () => {
            ctx.fillStyle = 'rgba(0,0,0,0.3)'
            ctx.beginPath()
            ctx.ellipse(lvl.ballStart.x, lvl.ballStart.y + 4, 16, 6, 0, 0, Math.PI * 2)
            ctx.fill()
            drawAthleticPlayer(ctx, {
              x: lvl.ballStart.x,
              y: lvl.ballStart.y + 4,
              height: 70,
              width: 20,
              view: 'back',
              pose: 'striker',
              jerseyPrimary: country.primary,
              jerseySecondary: country.secondary,
              shortsColor: country.secondary,
              sockColor: country.primary,
              jerseyNumber: 10,
              hairStyle: 'ponytail',
            })
          },
        })
      }

      entities.sort((a, b) => a.y - b.y)
      for (const e of entities) e.draw()

      // Anel pulsante convidando a desenhar a partir da bola
      if (st.phase === 'aiming' && !st.drawing) {
        const pulse = 1 + Math.sin(st.time * 5.5) * 0.14
        ctx.strokeStyle = '#fde047'
        ctx.lineWidth = 3
        ctx.globalAlpha = 0.85
        ctx.beginPath()
        ctx.arc(st.ballX, st.ballY, 24 * pulse, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
      }

      // Bola 3D + sombra de elevação
      const liftY = st.ballZ * 26
      ctx.fillStyle = `rgba(0,0,0,${(0.42 - st.ballZ * 0.18).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(st.ballX, st.ballY + 4, 12 + st.ballZ * 4, 5, 0, 0, Math.PI * 2)
      ctx.fill()
      drawOlympicSoccerBall(ctx, st.ballX, st.ballY - liftY, 12 + st.ballZ * 4, st.ballRot, {
        glowColor: st.flightIsShot && st.phase === 'playing' ? '#fde047' : undefined,
      })

      ctx.restore() // clip do campo

      // Borda externa elegante do campo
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

      {phase === 'failed' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big foul">{failMsg}</div>
          <p className="oh-res-note">Ajuste o traço ou contorne o zagueiro com curva!</p>
          <div className="oh-btn-row">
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
          <p className="oh-res-note">
            Fase <strong>{lvl.id}</strong> concluída em <strong>{touches} toque(s)</strong> (tentativa {attempts})!
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={nextLevel}>
              {levelIdx + 1 >= SCORE_HERO_LEVELS.length ? 'Ver Resultado' : 'Próxima Fase →'}
            </button>
            <button className="oh-btn-ghost" onClick={retryLevel}>Repetir</button>
          </div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Jogada de Mestre</div>
          <p className="oh-res-note">
            Estilo <strong>Score! Hero</strong>! O tempo congela quando você tem a bola — <strong>desenhe passes enfiados, cruzamentos e curvas</strong> em 10 jogadas olímpicas!
          </p>
          <button className="oh-primary-btn" onClick={startCampaign}>
            Começar Fases
          </button>
        </div>
      )}

      {phase === 'all_clear' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">CAMPEÃO!</div>
          <p className="oh-res-note">
            Todas as 10 fases concluídas • <strong>★ {totalStars}/30 estrelas</strong> • <strong>{totalScore} pts</strong>!
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={startCampaign}>
              <RotateCcw size={16} /> Jogar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}
