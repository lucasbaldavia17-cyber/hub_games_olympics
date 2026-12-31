import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Heart, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { drawAthleticPlayer } from '../game/playerRenderer'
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

interface KeepieUppieModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type JugPhase = 'intro' | 'playing' | 'game_over'

export function KeepieUppieMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: KeepieUppieModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<JugPhase>('intro')
  const [touches, setTouches] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const [ringsHit, setRingsHit] = useState(0)
  const [score, setScore] = useState(0)
  const [lives, setLives] = useState(3)
  const [combo, setCombo] = useState(1)
  const [callout, setCallout] = useState<{ text: string; color: string; ttl: number } | null>(null)

  const reportedRef = useRef(false)
  const calloutTtlRef = useRef(0)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as JugPhase,
    ballX: 480,
    ballY: 180,
    vx: 0,
    vy: 0,
    rot: 0,
    spin: 0,
    radius: 34,
    playerX: 480,
    kickAnim: 0,
    touches: 0,
    streak: 0,
    bestStreak: 0,
    ringsHit: 0,
    score: 0,
    lives: 3,
    combo: 1,
    respawnTimer: 0,
    ringActive: false,
    ringX: 480,
    ringY: 180,
    ringCooldown: 0,
    ringTouchedThisPass: false,
    windAx: 0,
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
    shake: 0,
  })

  const spawnRing = useCallback((w: number, h: number) => {
    const st = stRef.current
    const margin = Math.max(90, w * 0.16)
    st.ringX = margin + Math.random() * Math.max(40, w - margin * 2)
    st.ringY = Math.max(130, h * 0.24) + Math.random() * (h * 0.22)
    st.ringActive = true
    st.ringTouchedThisPass = false
  }, [])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    const st = stRef.current
    st.phase = 'playing'
    st.touches = 0
    st.streak = 0
    st.bestStreak = 0
    st.ringsHit = 0
    st.score = 0
    st.lives = 3
    st.combo = 1
    st.respawnTimer = 0
    st.ringActive = false
    st.ringCooldown = 0
    st.ballX = st.w * 0.5
    st.ballY = st.h * 0.34
    st.playerX = st.w * 0.5
    st.vx = 0
    st.vy = -220
    st.rot = 0
    st.spin = 0
    st.windAx = 0
    st.trail = []
    st.particles = []
    setTouches(0)
    setBestStreak(0)
    setRingsHit(0)
    setScore(0)
    setLives(3)
    setCombo(1)
    setCallout(null)
    setPhase('playing')
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'playing' || st.respawnTimer > 0) return
    soundEngine.unlock()

    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const dist = Math.hypot(px - st.ballX, py - st.ballY)
    const hitR = st.radius + 26

    if (dist > hitR) return

    const groundY = st.h - 46
    const sweetTop = groundY - st.h * 0.34
    const sweetBottom = groundY - st.h * 0.1
    const isSweet = st.vy > 0 && st.ballY >= sweetTop && st.ballY <= sweetBottom

    // Impulso proporcional à altura da tela
    const jumpBase = Math.max(580, Math.min(780, st.h * 1.16))
    st.vy = -(jumpBase * (isSweet ? 1.04 : 0.94))
    const offset = (st.ballX - px) / Math.max(1, st.radius)
    st.vx = Math.max(-340, Math.min(340, st.vx * 0.25 + offset * 240))
    st.spin = offset * 8
    st.kickAnim = 1
    st.ringTouchedThisPass = false

    st.touches += 1
    st.streak += 1
    st.bestStreak = Math.max(st.bestStreak, st.streak)
    const nextCombo = isSweet ? Math.min(5, st.combo + 1) : st.combo
    st.combo = nextCombo
    const fireBonus = st.streak >= 10 ? 2 : 1
    const pts = (isSweet ? 50 : 25) * nextCombo * fireBonus
    st.score += pts

    if (st.touches >= 3 && !st.ringActive && st.ringCooldown <= 0) {
      spawnRing(st.w, st.h)
    }

    // Brisa lateral suave progressiva a partir de 10 toques
    if (st.streak >= 10 && st.streak % 5 === 0) {
      st.windAx = (Math.random() > 0.5 ? 1 : -1) * Math.min(130, 35 + st.streak * 2.5)
    }

    soundEngine.playKick(isSweet ? 'placed' : 'chip', isSweet)
    if (isSweet) {
      soundEngine.playTacticalChime()
      spawnBurst(st.particles, st.ballX, st.ballY, 16, '#fde047', { speed: 165 })
      calloutTtlRef.current = 0.75
      setCallout({ text: `PERFEITO! +${pts}`, color: '#fde047', ttl: 0.75 })
    } else {
      spawnBurst(st.particles, st.ballX, st.ballY, 9, '#38bdf8', { speed: 120 })
      if (st.streak >= 10) {
        calloutTtlRef.current = 0.55
        setCallout({ text: `🔥 +${pts}`, color: '#fb923c', ttl: 0.55 })
      } else {
        calloutTtlRef.current = 0
        setCallout(null)
      }
    }

    setTouches(st.touches)
    setBestStreak(st.bestStreak)
    setCombo(st.combo)
    setScore(st.score)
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
      st.kickAnim = Math.max(0, st.kickAnim - dt * 5.2)
      st.shake = Math.max(0, st.shake - dt * 20)
      st.ringCooldown = Math.max(0, st.ringCooldown - dt)

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      st.w = w
      st.h = h
      st.radius = Math.max(26, Math.min(38, Math.min(w, h) * 0.068))
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      const groundY = h - 46
      const gravity = Math.max(820, Math.min(1150, h * 1.52))

      if (st.phase === 'playing') {
        if (st.respawnTimer > 0) {
          st.respawnTimer -= dt
          if (st.respawnTimer <= 0) {
            st.ballX = w * 0.5
            st.ballY = h * 0.34
            st.vx = 0
            st.vy = -220
            st.trail = []
          }
        } else {
          st.vx += st.windAx * dt
          st.vy += gravity * dt
          st.ballX += st.vx * dt
          st.ballY += st.vy * dt
          st.rot += (st.spin + st.vx * 0.015) * dt

          // Paredes laterais elásticas
          if (st.ballX < st.radius + 8) {
            st.ballX = st.radius + 8
            st.vx = Math.abs(st.vx) * 0.78
          } else if (st.ballX > w - st.radius - 8) {
            st.ballX = w - st.radius - 8
            st.vx = -Math.abs(st.vx) * 0.78
          }

          // Teto suave
          if (st.ballY < st.radius + 64) {
            st.ballY = st.radius + 64
            st.vy = Math.abs(st.vy) * 0.35
          }

          // Rastro da bola
          st.trail.push({ x: st.ballX, y: st.ballY })
          if (st.trail.length > 14) st.trail.shift()

          // Colisão com Aro Dourado Flutuante
          if (st.ringActive && !st.ringTouchedThisPass) {
            const dRing = Math.hypot(st.ballX - st.ringX, st.ballY - st.ringY)
            if (dRing < 48) {
              st.ringTouchedThisPass = true
              st.ringActive = false
              st.ringCooldown = 1.6
              st.ringsHit += 1
              const fireBonus = st.streak >= 10 ? 2 : 1
              const bonus = 150 * st.combo * fireBonus
              st.score += bonus
              soundEngine.playGoalCheer(true)
              spawnConfetti2D(st.particles, st.ringX, st.ringY, 24)
              setRingsHit(st.ringsHit)
              setScore(st.score)
              calloutTtlRef.current = 0.95
              setCallout({ text: `ARO! +${bonus}`, color: '#fde047', ttl: 0.95 })
            }
          }

          // Queda no gramado = perde 1 vida
          if (st.ballY >= groundY - st.radius) {
            st.ballY = groundY - st.radius
            st.lives = Math.max(0, st.lives - 1)
            st.streak = 0
            st.combo = 1
            st.windAx = 0
            st.shake = 9
            soundEngine.playWallHit(0.75)
            soundEngine.playMissGroan()
            setLives(st.lives)
            setCombo(1)
            if (st.lives <= 0) {
              st.phase = 'game_over'
              setPhase('game_over')
              if (!reportedRef.current) {
                reportedRef.current = true
                onFinishScore(st.score)
              }
            } else {
              st.respawnTimer = 0.75
              calloutTtlRef.current = 0.8
              setCallout({ text: 'CAIU! -1 ❤️', color: '#f87171', ttl: 0.8 })
            }
          }
        }
      }

      // Jogador acompanha suavemente a bola no chão
      st.playerX += (st.ballX - st.playerX) * Math.min(1, dt * 8.5)

      if (calloutTtlRef.current > 0) {
        calloutTtlRef.current -= dt
        if (calloutTtlRef.current <= 0) {
          calloutTtlRef.current = 0
          setCallout(null)
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.0 : 0
      ctx.save()
      ctx.translate(sx, sy)

      const horizonY = groundY - 40
      drawOlympicSky(ctx, w, horizonY, 'day', st.time)
      drawOlympicStands(ctx, w, horizonY, 'day', st.time, Math.min(1, 0.25 + st.streak * 0.04), [
        'EMBAIXADINHA',
        country.code,
        'COMBO!',
        'FREESTYLE',
      ])

      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#15803d')
      turf.addColorStop(0.55, '#166534')
      turf.addColorStop(1, '#052e16')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      // Faixa Sweet Spot sutil
      if (st.phase === 'playing') {
        const sweetTop = groundY - h * 0.34
        const sweetBottom = groundY - h * 0.1
        ctx.fillStyle = 'rgba(250, 204, 21, 0.07)'
        ctx.fillRect(0, sweetTop, w, sweetBottom - sweetTop)
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.22)'
        ctx.setLineDash([8, 8])
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(0, sweetTop)
        ctx.lineTo(w, sweetTop)
        ctx.stroke()
        ctx.setLineDash([])
      }

      // Aro dourado flutuante
      if (st.ringActive) {
        const pulse = 1 + Math.sin(st.time * 6) * 0.08
        ctx.save()
        ctx.strokeStyle = '#fde047'
        ctx.lineWidth = 8
        ctx.beginPath()
        ctx.ellipse(st.ringX, st.ringY, 44 * pulse, 24 * pulse, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.ellipse(st.ringX, st.ringY, 44 * pulse, 24 * pulse, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      // Sombra da bola no chão
      const heightRatio = Math.max(0.25, Math.min(1, st.ballY / groundY))
      ctx.fillStyle = `rgba(0,0,0,${0.18 + heightRatio * 0.28})`
      ctx.beginPath()
      ctx.ellipse(st.ballX, groundY + 4, st.radius * (0.65 + heightRatio * 0.5), 7, 0, 0, Math.PI * 2)
      ctx.fill()

      // Jogador no chão acompanhando a bola
      const pH = Math.max(82, Math.min(126, h * 0.2))
      drawAthleticPlayer(ctx, {
        x: st.playerX,
        y: groundY + 12,
        height: pH,
        width: pH * 0.27,
        view: 'front',
        pose: 'striker',
        jerseyPrimary: country.primary,
        jerseySecondary: country.secondary,
        shortsColor: country.secondary,
        sockColor: country.primary,
        jerseyNumber: 10,
        followKick: st.kickAnim * 0.85,
      })

      // Rastro de fogo/combo
      const onFire = st.streak >= 10
      if (st.trail.length >= 2) {
        for (let i = 1; i < st.trail.length; i++) {
          const ratio = i / st.trail.length
          ctx.strokeStyle = onFire ? '#fb923c' : '#38bdf8'
          ctx.globalAlpha = ratio * (onFire ? 0.72 : 0.42)
          ctx.lineWidth = Math.max(2, st.radius * 0.9 * ratio)
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(st.trail[i - 1].x, st.trail[i - 1].y)
          ctx.lineTo(st.trail[i].x, st.trail[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      // Bola olímpica 3D
      if (st.respawnTimer <= 0 && st.phase !== 'intro') {
        drawOlympicSoccerBall(ctx, st.ballX, st.ballY, st.radius, st.rot, {
          spinY: st.spin,
          glowColor: onFire ? '#fb923c' : st.combo >= 3 ? '#fde047' : undefined,
        })
      }

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.code, country.primary, country.secondary, onFinishScore])

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: 'pointer' }}
        onPointerDown={handlePointerDown}
      />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass">
          <span className="oh-target-pill">Toques <strong>{touches}</strong></span>
          <span className="oh-target-pill" style={{ color: '#fde047' }}>Combo <strong>×{combo}</strong></span>
          <span className="oh-target-pill" style={{ color: '#4ade80' }}><strong>{score}</strong></span>
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            {Array.from({ length: 3 }).map((_, i) => (
              <Heart
                key={i}
                size={13}
                fill={i < lives ? '#f43f5e' : 'transparent'}
                color={i < lives ? '#f43f5e' : '#64748b'}
              />
            ))}
          </span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase === 'playing' && bestStreak >= 10 && (
        <div className="oh-float-hud">
          <div className="oh-pill-box oh-glass" style={{ color: '#fb923c', borderColor: '#fb923c' }}>
            🔥 MODO FOGO <strong>2×</strong>
          </div>
        </div>
      )}

      {callout && phase === 'playing' && (
        <div className="oh-big-flash" style={{ color: callout.color, fontSize: 28, pointerEvents: 'none' }}>
          {callout.text}
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Embaixadinha Pro</div>
          <p className="oh-res-note">
            Toque na <strong>bola 3D</strong> para mantê-la no ar! Acerte na faixa dourada para aumentar o <strong>combo ×5</strong> e mire nos <strong>aros flutuantes</strong> para ganhar pontos extras.
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Embaixadinha
          </button>
        </div>
      )}

      {phase === 'game_over' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">{score} pts</div>
          <p className="oh-res-note">
            <strong>{touches} toques</strong> • melhor seq. <strong>{bestStreak}</strong> • <strong>{ringsHit} aros</strong>! Pontuação enviada ao Hub Olímpico.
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
