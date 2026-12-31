import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  chooseHeadBallAiInput,
  getGoalHeightForTeam,
  HB_BALL_R,
  HB_GOAL_W,
  HB_GROUND_Y,
  HB_H,
  HB_HEAD_R,
  HB_POWER_COOLDOWN_MS,
  HB_W,
  stepHeadBallPhysics,
  type HeadBallBall,
  type HeadBallEntity,
  type HeadBallInput,
  type HeadBallPower,
} from '../game/headBallPhysics'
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

interface HeadBallModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type HbPhase = 'intro' | 'playing' | 'goal_pause' | 'finished'

function pickRival(code: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== code)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

export function drawHeadBallCharacter(
  ctx: CanvasRenderingContext2D,
  p: {
    x: number
    y: number
    facing: -1 | 1
    primary: string
    secondary: string
    kickTimer: number
    frozen: boolean
    fireReady: boolean
    label?: string
  }
) {
  ctx.save()
  ctx.translate(p.x, p.y)

  // Sombra no chão
  ctx.fillStyle = 'rgba(0,0,0,0.34)'
  ctx.beginPath()
  ctx.ellipse(0, HB_HEAD_R - 2, 24, 6, 0, 0, Math.PI * 2)
  ctx.fill()

  // Aura de super chute pronto
  if (p.fireReady) {
    ctx.strokeStyle = '#fb923c'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.arc(0, -4, HB_HEAD_R + 7, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Chuteira (anima no chute!)
  const kickAngle = p.kickTimer > 0 ? p.facing * -0.9 : 0
  ctx.save()
  ctx.translate(p.facing * 8, 22)
  ctx.rotate(kickAngle)
  ctx.fillStyle = '#0f172a'
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(p.facing > 0 ? -4 : -22, -5, 26, 12, 5)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  // Camisa pequena
  ctx.fillStyle = p.primary
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.roundRect(-14, 10, 28, 16, 6)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.secondary
  ctx.fillRect(-12, 16, 24, 4)

  // Cabeção expressivo
  ctx.fillStyle = '#f2c097'
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(0, -6, HB_HEAD_R - 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Cabelo / faixa da seleção
  ctx.fillStyle = p.primary
  ctx.beginPath()
  ctx.arc(0, -9, HB_HEAD_R - 3, Math.PI * 1.08, Math.PI * 1.92)
  ctx.closePath()
  ctx.fill()

  // Olho
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(p.facing * 11, -7, 6.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(p.facing * 13, -7, 3.2, 0, Math.PI * 2)
  ctx.fill()

  // Sobrancelha competitiva
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(p.facing * 5, -16)
  ctx.lineTo(p.facing * 18, -13)
  ctx.stroke()

  // Bloco de gelo se congelado
  if (p.frozen) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.45)'
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(-HB_HEAD_R - 4, -HB_HEAD_R - 8, HB_HEAD_R * 2 + 8, HB_HEAD_R * 2 + 10, 12)
    ctx.fill()
    ctx.stroke()
  }

  if (p.label) {
    ctx.fillStyle = 'rgba(15,23,42,0.75)'
    ctx.beginPath()
    ctx.roundRect(-34, -HB_HEAD_R - 28, 68, 17, 6)
    ctx.fill()
    ctx.fillStyle = '#f8fafc'
    ctx.font = '700 10px "Chakra Petch", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(p.label.slice(0, 10), 0, -HB_HEAD_R - 19)
  }

  ctx.restore()
}

export function HeadBallMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: HeadBallModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => pickRival(country.code))
  const [phase, setPhase] = useState<HbPhase>('intro')
  const [scoreA, setScoreA] = useState(0)
  const [scoreB, setScoreB] = useState(0)
  const [timeLeft, setTimeLeft] = useState(60)
  const [isGoldenGoal, setIsGoldenGoal] = useState(false)
  const [goalBanner, setGoalBanner] = useState<string | null>(null)
  const [powerToast, setPowerToast] = useState<string | null>(null)
  const [cooldownLeft, setCooldownLeft] = useState(0)

  const inputRef = useRef<HeadBallInput>({ move: 0, jump: false, kick: false })
  const reportedRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((txt: string) => {
    setPowerToast(txt)
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setPowerToast(null), 1600)
  }, [])

  const stRef = useRef({
    time: 0,
    phase: 'intro' as HbPhase,
    timeLeft: 60,
    isGoldenGoal: false,
    scoreA: 0,
    scoreB: 0,
    goalPause: 0,
    powerCooldownUntil: 0,
    bigGoalForTeam: null as 'A' | 'B' | null,
    bigGoalUntil: 0,
    players: [
      { id: 'me', team: 'A', x: 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: 1, kickTimer: 0, frozenUntil: 0, fireReady: false },
      { id: 'ai', team: 'B', x: HB_W - 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: -1, kickTimer: 0, frozenUntil: 0, fireReady: false },
    ] as HeadBallEntity[],
    ball: { x: HB_W * 0.5, y: 170, vx: 0, vy: 0, rot: 0, isFire: false } as HeadBallBall,
    particles: [] as StageParticle[],
    shake: 0,
  })

  const resetPositions = () => {
    const st = stRef.current
    st.players[0] = { id: 'me', team: 'A', x: 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: 1, kickTimer: 0, frozenUntil: 0, fireReady: false }
    st.players[1] = { id: 'ai', team: 'B', x: HB_W - 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: -1, kickTimer: 0, frozenUntil: 0, fireReady: false }
    st.ball = { x: HB_W * 0.5, y: 165, vx: 0, vy: 0, rot: 0, isFire: false }
    st.bigGoalForTeam = null
  }

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    setRival(pickRival(country.code))
    const st = stRef.current
    st.scoreA = 0
    st.scoreB = 0
    st.timeLeft = 60
    st.isGoldenGoal = false
    st.powerCooldownUntil = 0
    st.particles = []
    resetPositions()
    setScoreA(0)
    setScoreB(0)
    setTimeLeft(60)
    setIsGoldenGoal(false)
    setGoalBanner(null)
    setCooldownLeft(0)
    st.phase = 'playing'
    setPhase('playing')
  }

  const activatePower = (power: HeadBallPower) => {
    const st = stRef.current
    if (st.phase !== 'playing') return
    const now = performance.now()
    if (now < st.powerCooldownUntil) return
    soundEngine.unlock()
    soundEngine.playTacticalChime()
    st.powerCooldownUntil = now + HB_POWER_COOLDOWN_MS
    if (power === 'fire') {
      st.players[0].fireReady = true
      showToast('🔥 SUPER CHUTE PRONTO!')
    } else if (power === 'freeze') {
      st.players[1].frozenUntil = now + 2600
      showToast('❄️ RIVAL CONGELADO!')
    } else {
      st.bigGoalForTeam = 'B'
      st.bigGoalUntil = now + 6000
      showToast('🥅 GOL DO RIVAL GIGANTE!')
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.move = -1
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.move = 1
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = true
      if (e.code === 'Space' || e.code === 'KeyK') inputRef.current.kick = true
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && inputRef.current.move === -1) inputRef.current.move = 0
      if ((e.code === 'ArrowRight' || e.code === 'KeyD') && inputRef.current.move === 1) inputRef.current.move = 0
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.jump = false
      if (e.code === 'Space' || e.code === 'KeyK') inputRef.current.kick = false
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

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
        if (!st.isGoldenGoal) {
          st.timeLeft = Math.max(0, st.timeLeft - dt)
          setTimeLeft(Math.ceil(st.timeLeft))
          if (st.timeLeft <= 0) {
            if (st.scoreA === st.scoreB) {
              st.isGoldenGoal = true
              setIsGoldenGoal(true)
              showToast('⚡ GOL DE OURO!')
            } else {
              st.phase = 'finished'
              setPhase('finished')
              if (!reportedRef.current) {
                reportedRef.current = true
                const won = st.scoreA > st.scoreB
                onFinishScore(st.scoreA * 400 + (won ? 900 : 0))
              }
            }
          }
        }

        setCooldownLeft(Math.max(0, Math.ceil((st.powerCooldownUntil - now) / 1000)))
        const aiInp = chooseHeadBallAiInput(st.players[1], st.ball)
        const scoredBy = stepHeadBallPhysics(
          dt,
          st.players,
          st.ball,
          { me: inputRef.current, ai: aiInp },
          st.bigGoalForTeam,
          st.bigGoalUntil,
          now,
          {
            onKick: (isFire) => {
              soundEngine.playKick(isFire ? 'knuckleball' : 'placed', isFire)
              if (isFire) st.shake = 7
            },
            onBounce: (intensity) => {
              if (intensity > 0.35) soundEngine.playTick(280 + intensity * 180)
            },
            onPost: () => {
              soundEngine.playPostClang(0.8)
              st.shake = 6
            },
          }
        )

        if (scoredBy) {
          st.shake = 10
          soundEngine.playNetSwish()
          if (scoredBy === 'A') {
            st.scoreA += 1
            setScoreA(st.scoreA)
            soundEngine.playGoalCheer(true)
            spawnConfetti2D(st.particles, w * 0.72, h * 0.35, 38)
            setGoalBanner('GOLAÇO!')
          } else {
            st.scoreB += 1
            setScoreB(st.scoreB)
            soundEngine.playMissGroan()
            spawnBurst(st.particles, w * 0.28, h * 0.35, 22, '#f87171', { speed: 180 })
            setGoalBanner('GOL DO RIVAL')
          }

          if (st.isGoldenGoal) {
            st.phase = 'finished'
            setPhase('finished')
            if (!reportedRef.current) {
              reportedRef.current = true
              onFinishScore(st.scoreA * 400 + (scoredBy === 'A' ? 950 : 0))
            }
          } else {
            st.phase = 'goal_pause'
            st.goalPause = 1.45
            setPhase('goal_pause')
          }
        }
      } else if (st.phase === 'goal_pause') {
        st.goalPause -= dt
        if (st.goalPause <= 0) {
          setGoalBanner(null)
          resetPositions()
          st.phase = 'playing'
          setPhase('playing')
        }
      }

      // === RENDERIZAÇÃO ===
      const padTop = 64
      const padBot = h < 540 ? 96 : 112
      const scale = Math.min((w - 16) / HB_W, Math.max(0.25, (h - padTop - padBot) / HB_H))
      const ox = (w - HB_W * scale) * 0.5
      const oy = padTop + (h - padTop - padBot - HB_H * scale) * 0.5

      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0

      // Limpa e repinta 100% da tela para nunca deixar rastro fantasma!
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#07111f'
      ctx.fillRect(0, 0, w, h)

      const horizonY = Math.max(110, oy + HB_GROUND_Y * scale)
      drawOlympicSky(ctx, w, horizonY, 'night', st.time)
      drawOlympicStands(ctx, w, horizonY, 'night', st.time, 0.45, ['HEAD BALL', country.code, 'VS', rival.code])

      // Gramado de ponta a ponta abaixo do horizonte
      ctx.fillStyle = '#14532d'
      ctx.fillRect(0, horizonY, w, Math.max(0, h - horizonY))

      ctx.save()
      ctx.translate(ox + sx, oy + sy)
      ctx.scale(scale, scale)

      // Gramado
      ctx.fillStyle = '#15803d'
      ctx.fillRect(0, HB_GROUND_Y, HB_W, HB_H - HB_GROUND_Y + 40)
      for (let i = 0; i < 10; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)'
          ctx.fillRect(i * (HB_W / 10), HB_GROUND_Y, HB_W / 10, HB_H - HB_GROUND_Y + 40)
        }
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(0, HB_GROUND_Y)
      ctx.lineTo(HB_W, HB_GROUND_Y)
      ctx.stroke()

      // Gols (com altura dinâmica para Gol Gigante!)
      const gHA = getGoalHeightForTeam('A', st.bigGoalForTeam, st.bigGoalUntil, now)
      const gHB = getGoalHeightForTeam('B', st.bigGoalForTeam, st.bigGoalUntil, now)
      for (const side of ['A', 'B'] as const) {
        const gh = side === 'A' ? gHA : gHB
        const gx = side === 'A' ? 0 : HB_W - HB_GOAL_W
        const top = HB_GROUND_Y - gh
        ctx.fillStyle = 'rgba(15,23,42,0.45)'
        ctx.fillRect(gx, top, HB_GOAL_W, gh)
        ctx.strokeStyle = 'rgba(255,255,255,0.2)'
        ctx.lineWidth = 1.5
        for (let ny = top + 20; ny < HB_GROUND_Y; ny += 20) {
          ctx.beginPath()
          ctx.moveTo(gx, ny)
          ctx.lineTo(gx + HB_GOAL_W, ny)
          ctx.stroke()
        }
        ctx.strokeStyle = st.bigGoalForTeam === side && now < st.bigGoalUntil ? '#facc15' : '#f8fafc'
        ctx.lineWidth = 7
        ctx.strokeRect(gx, top, HB_GOAL_W, gh)
      }

      // Personagens
      drawHeadBallCharacter(ctx, {
        x: st.players[0].x,
        y: st.players[0].y,
        facing: st.players[0].facing,
        primary: country.primary,
        secondary: country.secondary,
        kickTimer: st.players[0].kickTimer,
        frozen: now < st.players[0].frozenUntil,
        fireReady: st.players[0].fireReady,
      })
      drawHeadBallCharacter(ctx, {
        x: st.players[1].x,
        y: st.players[1].y,
        facing: st.players[1].facing,
        primary: rival.primary,
        secondary: rival.secondary,
        kickTimer: st.players[1].kickTimer,
        frozen: now < st.players[1].frozenUntil,
        fireReady: st.players[1].fireReady,
      })

      // Bola
      drawOlympicSoccerBall(ctx, st.ball.x, st.ball.y, HB_BALL_R, st.ball.rot, {
        glowColor: st.ball.isFire ? '#fb923c' : undefined,
      })

      ctx.restore()
      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.code, country.primary, country.secondary, onFinishScore, rival.code, rival.primary, rival.secondary, showToast])

  return (
    <div className="oh-full-game">
      <canvas ref={canvasRef} className="oh-full-canvas" style={{ touchAction: 'none' }} />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass" style={{ gap: 10 }}>
          <span className="oh-target-pill">{country.flag} <strong>{scoreA}</strong></span>
          <span className="oh-target-pill" style={{ color: isGoldenGoal ? '#facc15' : '#38bdf8' }}>
            {isGoldenGoal ? '⚡ OURO' : `${timeLeft}s`}
          </span>
          <span className="oh-target-pill"><strong>{scoreB}</strong> {rival.flag}</span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {powerToast && <div className="bs-power-toast">{powerToast}</div>}

      {phase === 'goal_pause' && goalBanner && (
        <div className="oh-big-flash" style={{ color: goalBanner === 'GOLAÇO!' ? '#4ade80' : '#f87171' }}>
          {goalBanner}
        </div>
      )}

      {phase !== 'intro' && phase !== 'finished' && (
        <>
          <div className="hb-power-strip">
            <button
              type="button"
              disabled={cooldownLeft > 0}
              className={`hb-pw-btn ${cooldownLeft === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#fb923c' }}
              onClick={() => activatePower('fire')}
            >
              🔥 Super {cooldownLeft > 0 ? `${cooldownLeft}s` : ''}
            </button>
            <button
              type="button"
              disabled={cooldownLeft > 0}
              className={`hb-pw-btn ${cooldownLeft === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#38bdf8' }}
              onClick={() => activatePower('freeze')}
            >
              ❄️ Gelo
            </button>
            <button
              type="button"
              disabled={cooldownLeft > 0}
              className={`hb-pw-btn ${cooldownLeft === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#facc15' }}
              onClick={() => activatePower('big_goal')}
            >
              🥅 Golão
            </button>
          </div>

          <div className="hb-controls-bar">
            <div className="hb-dpad">
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.move = -1 }}
                onPointerUp={() => { if (inputRef.current.move === -1) inputRef.current.move = 0 }}
                onPointerLeave={() => { if (inputRef.current.move === -1) inputRef.current.move = 0 }}
                onPointerCancel={() => { inputRef.current.move = 0 }}
              >
                ◀
              </button>
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.move = 1 }}
                onPointerUp={() => { if (inputRef.current.move === 1) inputRef.current.move = 0 }}
                onPointerLeave={() => { if (inputRef.current.move === 1) inputRef.current.move = 0 }}
                onPointerCancel={() => { inputRef.current.move = 0 }}
              >
                ▶
              </button>
            </div>
            <div className="hb-actions">
              <button
                type="button"
                className="hb-touch-btn"
                onPointerDown={() => { inputRef.current.jump = true }}
                onPointerUp={() => { inputRef.current.jump = false }}
                onPointerLeave={() => { inputRef.current.jump = false }}
                onPointerCancel={() => { inputRef.current.jump = false }}
              >
                ⬆<span>PULAR</span>
              </button>
              <button
                type="button"
                className="hb-touch-btn kick"
                onPointerDown={() => { inputRef.current.kick = true }}
                onPointerUp={() => { inputRef.current.kick = false }}
                onPointerLeave={() => { inputRef.current.kick = false }}
                onPointerCancel={() => { inputRef.current.kick = false }}
              >
                ⚡<span>CHUTE</span>
              </button>
            </div>
          </div>
        </>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Cabeçudinhos 2D</div>
          <p className="oh-res-note">
            Estilo <strong>Head Ball</strong>! 60 segundos frenéticos com cabeçadas, chute forte e 3 poderes (🔥 Super Chute, ❄️ Gelo e 🥅 Golão). Funciona por toque ou setas + Espaço!
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Partida
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color={scoreA > scoreB ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${scoreA > scoreB ? 'good' : ''}`}>
            {scoreA > scoreB ? 'VITÓRIA!' : 'FIM DE JOGO'}
          </div>
          <p className="oh-res-note">
            {country.flag} <strong>{scoreA}</strong> × <strong>{scoreB}</strong> {rival.flag}
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={startGame}>
              <RotateCcw size={16} /> Revanche
            </button>
            <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}
