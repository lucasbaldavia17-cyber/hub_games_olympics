import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  chooseDefenderAiInput,
  DR_BALL_R,
  DR_GOAL_LEFT,
  DR_GOAL_W,
  DR_GOAL_Y,
  DR_H,
  DR_ROUND_CLOCK_MS,
  DR_W,
  stepDribbleRush,
  type DRBall,
  type DRInput,
  type DRPlayer,
  type DribbleOutcome,
} from '../game/dribbleRushPhysics'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
import { COUNTRIES } from '../../../shared/countries'
import {
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface DribbleRushModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type DrPhase = 'intro' | 'playing' | 'round_result' | 'finished'
const TOTAL_ROUNDS = 5

function pickRival(code: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== code)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

export function drawDribbleRushField(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#15803d'
  ctx.fillRect(0, 0, DR_W, DR_H)
  for (let i = 0; i < 10; i++) {
    if (i % 2 === 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(0, i * (DR_H / 10), DR_W, DR_H / 10)
    }
  }
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(0, DR_GOAL_Y)
  ctx.lineTo(DR_W, DR_GOAL_Y)
  ctx.stroke()
  // Grande e pequena área
  ctx.strokeRect(92, DR_GOAL_Y, DR_W - 184, 240)
  ctx.strokeRect(190, DR_GOAL_Y, DR_W - 380, 88)
  ctx.beginPath()
  ctx.arc(DR_W * 0.5, DR_GOAL_Y + 178, 86, 0.2 * Math.PI, 0.8 * Math.PI)
  ctx.stroke()
  // Linha de saída
  ctx.setLineDash([12, 10])
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'
  ctx.beginPath()
  ctx.moveTo(0, 675)
  ctx.lineTo(DR_W, 675)
  ctx.stroke()
  ctx.setLineDash([])

  // Gol
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)'
  ctx.fillRect(DR_GOAL_LEFT, DR_GOAL_Y - 46, DR_GOAL_W, 46)
  ctx.strokeStyle = 'rgba(255,255,255,0.2)'
  ctx.lineWidth = 1.5
  for (let gx = DR_GOAL_LEFT + 18; gx < DR_GOAL_LEFT + DR_GOAL_W; gx += 18) {
    ctx.beginPath()
    ctx.moveTo(gx, DR_GOAL_Y - 46)
    ctx.lineTo(gx, DR_GOAL_Y)
    ctx.stroke()
  }
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 7
  ctx.strokeRect(DR_GOAL_LEFT, DR_GOAL_Y - 46, DR_GOAL_W, 46)
}

export function DribbleRushMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: DribbleRushModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => pickRival(country.code))
  const [phase, setPhase] = useState<DrPhase>('intro')
  const [roundNum, setRoundNum] = useState(1)
  const [goals, setGoals] = useState(0)
  const [timeLeft, setTimeLeft] = useState(12)
  const [banner, setBanner] = useState<{ text: string; sub: string; color: string } | null>(null)

  const reportedRef = useRef(false)
  const inputRef = useRef<DRInput>({ dx: 0, dy: 0, dash: false, shoot: false })
  const joyRef = useRef<{ active: boolean; ox: number; oy: number; cx: number; cy: number }>({
    active: false,
    ox: 0,
    oy: 0,
    cx: 0,
    cy: 0,
  })

  const stRef = useRef({
    time: 0,
    phase: 'intro' as DrPhase,
    roundNum: 1,
    goals: 0,
    timeLeft: DR_ROUND_CLOCK_MS / 1000,
    pauseTimer: 0,
    keeper: { x: DR_W * 0.5, y: DR_GOAL_Y + 14, diveDir: 0 },
    ball: { x: DR_W * 0.5, y: 645, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, ownerId: 'me', shotActive: false } as DRBall,
    players: [] as DRPlayer[],
    particles: [] as StageParticle[],
    shake: 0,
  })

  const setupRound = useCallback((num: number) => {
    const st = stRef.current
    const players: DRPlayer[] = [
      {
        id: 'me',
        team: 'A',
        role: 'attacker',
        x: DR_W * 0.5,
        y: 675,
        vx: 0,
        vy: 0,
        facingX: 0,
        facingY: -1,
        dashTimer: 0,
        dashCooldown: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        hasBall: true,
      },
    ]
    // Aumenta quantidade de zagueiros nas rodadas finais!
    const defCount = num >= 4 ? 2 : 1
    for (let i = 0; i < defCount; i++) {
      players.push({
        id: `d${i}`,
        team: 'B',
        role: 'defender',
        x: defCount === 1 ? DR_W * 0.5 : i === 0 ? 210 : 430,
        y: defCount === 1 ? 355 : i === 0 ? 395 : 295,
        vx: 0,
        vy: 0,
        facingX: 0,
        facingY: 1,
        dashTimer: 0,
        dashCooldown: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stunTimer: 0,
        hasBall: false,
      })
    }
    st.players = players
    st.keeper = { x: DR_W * 0.5, y: DR_GOAL_Y + 14, diveDir: 0 }
    st.ball = { x: DR_W * 0.5, y: 645, vx: 0, vy: 0, z: 0, vz: 0, rot: 0, ownerId: 'me', shotActive: false }
    st.timeLeft = DR_ROUND_CLOCK_MS / 1000
    st.roundNum = num
    inputRef.current = { dx: 0, dy: 0, dash: false, shoot: false }
    setRoundNum(num)
    setTimeLeft(Math.ceil(st.timeLeft))
    setBanner(null)
    st.phase = 'playing'
    setPhase('playing')
  }, [])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    setRival(pickRival(country.code))
    stRef.current.goals = 0
    stRef.current.particles = []
    setGoals(0)
    setupRound(1)
  }

  const finishOutcome = useCallback((outcome: DribbleOutcome, w: number, h: number) => {
    const st = stRef.current
    if (outcome === 'goal') {
      st.goals += 1
      setGoals(st.goals)
      soundEngine.playNetSwish()
      soundEngine.playGoalCheer(true)
      spawnConfetti2D(st.particles, w * 0.5, h * 0.25, 36)
      setBanner({ text: 'GOLAÇO!', sub: 'Drible desconcertante!', color: '#4ade80' })
    } else if (outcome === 'tackle') {
      soundEngine.playWallHit(0.75)
      soundEngine.playMissGroan()
      spawnBurst(st.particles, w * 0.5, h * 0.5, 16, '#f87171', { speed: 150 })
      setBanner({ text: 'DESARMADO!', sub: 'Use a ⚡ Finta para passar!', color: '#f87171' })
    } else if (outcome === 'saved') {
      soundEngine.playSave(0.95)
      setBanner({ text: 'DEFENDEU!', sub: 'O goleiro salvou!', color: '#fbbf24' })
    } else {
      soundEngine.playMissGroan()
      setBanner({ text: outcome === 'timeout' ? 'TEMPO!' : 'PRA FORA!', sub: 'Tente finalizar no canto!', color: '#fb923c' })
    }
    st.shake = 8
    st.pauseTimer = 1.5
    st.phase = 'round_result'
    setPhase('round_result')
  }, [])

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stRef.current.phase !== 'playing') return
    soundEngine.unlock()
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    joyRef.current = { active: true, ox: x, oy: y, cx: x, cy: y }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!joyRef.current.active) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    joyRef.current.cx = x
    joyRef.current.cy = y
    const dx = x - joyRef.current.ox
    const dy = y - joyRef.current.oy
    const maxR = 46
    const dist = Math.hypot(dx, dy)
    if (dist > 4) {
      const k = Math.min(1, dist / maxR)
      inputRef.current.dx = (dx / dist) * k
      inputRef.current.dy = (dy / dist) * k
    } else {
      inputRef.current.dx = 0
      inputRef.current.dy = 0
    }
  }

  const handlePointerUp = () => {
    joyRef.current.active = false
    inputRef.current.dx = 0
    inputRef.current.dy = 0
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
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      if (st.phase === 'playing') {
        st.timeLeft = Math.max(0, st.timeLeft - dt)
        setTimeLeft(Math.ceil(st.timeLeft))
        if (st.timeLeft <= 0) {
          finishOutcome('timeout', w, h)
        } else {
          const inpMap: Record<string, DRInput> = { me: { ...inputRef.current } }
          // Consome pulsos únicos de finta/chute
          inputRef.current.dash = false
          inputRef.current.shoot = false
          for (const p of st.players) {
            if (p.role === 'defender') {
              inpMap[p.id] = chooseDefenderAiInput(p, st.ball)
            }
          }
          const outcome = stepDribbleRush(dt, st.players, st.ball, st.keeper, inpMap)
          if (outcome) finishOutcome(outcome, w, h)
        }
      } else if (st.phase === 'round_result') {
        st.pauseTimer -= dt
        if (st.pauseTimer <= 0) {
          if (st.roundNum >= TOTAL_ROUNDS) {
            st.phase = 'finished'
            setPhase('finished')
            if (!reportedRef.current) {
              reportedRef.current = true
              onFinishScore(st.goals * 550)
            }
          } else {
            setupRound(st.roundNum + 1)
          }
        }
      }

      // === RENDERIZAÇÃO ===
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.35, 60, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      const padTop = 64
      const padBot = 24
      const scale = Math.min((w - 16) / DR_W, Math.max(0.25, (h - padTop - padBot) / DR_H))
      const ox = (w - DR_W * scale) * 0.5
      const oy = padTop + (h - padTop - padBot - DR_H * scale) * 0.5
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0

      ctx.save()
      ctx.translate(ox + sx, oy + sy)
      ctx.scale(scale, scale)
      ctx.beginPath()
      ctx.roundRect(0, 0, DR_W, DR_H, 16)
      ctx.clip()

      drawDribbleRushField(ctx)

      // Goleiro
      drawAthleticGoalkeeper(ctx, {
        x: st.keeper.x,
        y: st.keeper.y + 8,
        h: 72,
        w: 20,
        diveAngle: st.keeper.diveDir * 0.85,
        diveDir: st.keeper.diveDir,
        diving: st.keeper.diveDir !== 0,
        time: st.time,
        gloveFlash: 0,
      })

      // Jogadores
      const sorted = [...st.players].sort((a, b) => a.y - b.y)
      for (const p of sorted) {
        const isMe = p.id === 'me'
        ctx.fillStyle = 'rgba(0,0,0,0.34)'
        ctx.beginPath()
        ctx.ellipse(p.x, p.y + 6, 18, 7, 0, 0, Math.PI * 2)
        ctx.fill()

        if (isMe && p.dashTimer > 0) {
          ctx.strokeStyle = '#a78bfa'
          ctx.lineWidth = 5
          ctx.beginPath()
          ctx.arc(p.x, p.y - 10, 32, 0, Math.PI * 2)
          ctx.stroke()
        }

        drawAthleticPlayer(ctx, {
          x: p.x,
          y: p.y + 8,
          height: 70,
          width: 20,
          view: isMe ? 'back' : 'front',
          pose: isMe ? 'striker' : 'marker',
          jerseyPrimary: isMe ? country.primary : rival.primary,
          jerseySecondary: isMe ? country.secondary : rival.secondary,
          shortsColor: isMe ? country.secondary : rival.secondary,
          sockColor: isMe ? country.primary : rival.primary,
          jerseyNumber: isMe ? 10 : 4,
        })
      }

      // Bola
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.beginPath()
      ctx.ellipse(st.ball.x, st.ball.y + 4, DR_BALL_R, 6, 0, 0, Math.PI * 2)
      ctx.fill()
      drawOlympicSoccerBall(ctx, st.ball.x, st.ball.y - st.ball.z * 0.45, DR_BALL_R + st.ball.z * 0.08, st.ball.rot)

      ctx.restore()

      // Joystick flutuante visual
      if (joyRef.current.active) {
        const j = joyRef.current
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(j.ox, j.oy, 44, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(167, 139, 250, 0.72)'
        ctx.beginPath()
        ctx.arc(j.cx, j.cy, 20, 0, Math.PI * 2)
        ctx.fill()
      }

      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.primary, country.secondary, finishOutcome, onFinishScore, rival.primary, rival.secondary, setupRound])

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none' }}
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

        <div className="oh-gk-stats oh-glass" style={{ gap: 10 }}>
          <span className="oh-target-pill">ATAQUE <strong>{roundNum}/{TOTAL_ROUNDS}</strong></span>
          <span className="oh-target-pill" style={{ color: '#4ade80' }}>GOLS <strong>{goals}</strong></span>
          <span className="oh-target-pill" style={{ color: timeLeft <= 4 ? '#f87171' : '#fde047' }}>{timeLeft}s</span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase === 'playing' && (
        <>
          <div className="oh-float-tip oh-glass" style={{ bottom: 18, left: 16, transform: 'none', maxWidth: 210, fontSize: 11.5 }}>
            Arraste para correr &amp; driblar!
          </div>
          <div className="dr-action-dock">
            <button
              type="button"
              className="dr-action-btn dash"
              onPointerDown={() => {
                soundEngine.unlock()
                soundEngine.playTick(820)
                inputRef.current.dash = true
              }}
            >
              ⚡<span>FINTA</span>
            </button>
            <button
              type="button"
              className="dr-action-btn shoot"
              onPointerDown={() => {
                soundEngine.unlock()
                soundEngine.playKick('placed', true)
                inputRef.current.shoot = true
              }}
            >
              ⚽<span>CHUTAR</span>
            </button>
          </div>
        </>
      )}

      {phase === 'round_result' && banner && (
        <div className="oh-big-flash" style={{ textAlign: 'center', color: banner.color }}>
          <div>{banner.text}</div>
          <div style={{ fontSize: 16, color: '#f8fafc', marginTop: 4 }}>{banner.sub}</div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Drible &amp; Arrancada</div>
          <p className="oh-res-note">
            Estilo <strong>Soccer Skills</strong>! Arraste em qualquer lugar para conduzir a bola, dê <strong>⚡ Finta</strong> para passar pelos zagueiros e toque em <strong>⚽ Chutar</strong> para marcar!
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Desafio
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color={goals >= 3 ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${goals >= 3 ? 'good' : ''}`}>
            {goals} / {TOTAL_ROUNDS} GOLS!
          </div>
          <p className="oh-res-note">Pontuação: <strong>{goals * 550} pts</strong></p>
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
