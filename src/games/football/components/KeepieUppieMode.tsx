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

interface FloatingPopup {
  x: number
  y: number
  vy: number
  text: string
  color: string
  age: number
  life: number
}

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
  const [onFire, setOnFire] = useState(false)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as JugPhase,
    ballX: 480,
    ballY: 220,
    vx: 0,
    vy: 0,
    rot: 0,
    spin: 0,
    radius: 26,
    playerX: 480,
    playerVx: 0,
    kickAnim: 0,
    headerTouch: false,
    touches: 0,
    streak: 0,
    bestStreak: 0,
    ringsHit: 0,
    score: 0,
    lives: 3,
    combo: 1,
    bouncingMiss: false,
    respawnTimer: 0,
    ringActive: false,
    ringX: 480,
    ringY: 180,
    ringCooldown: 0,
    ringTouchedThisPass: false,
    windAx: 0,
    popups: [] as FloatingPopup[],
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
    shake: 0,
  })

  const spawnRing = useCallback((w: number, h: number) => {
    const st = stRef.current
    const margin = Math.max(90, w * 0.16)
    st.ringX = margin + Math.random() * Math.max(60, w - margin * 2)
    st.ringY = Math.max(125, h * 0.24) + Math.random() * (h * 0.22)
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
    st.bouncingMiss = false
    st.respawnTimer = 0
    st.ringActive = false
    st.ringCooldown = 0
    st.ballX = st.w * 0.5
    st.ballY = st.h * 0.36
    st.playerX = st.w * 0.5
    st.playerVx = 0
    st.vx = 0
    st.vy = -180
    st.rot = 0
    st.spin = 0
    st.windAx = 0
    st.trail = []
    st.popups = []
    st.particles = []
    setTouches(0)
    setBestStreak(0)
    setRingsHit(0)
    setScore(0)
    setLives(3)
    setCombo(1)
    setOnFire(false)
    setPhase('playing')
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'playing' || st.bouncingMiss || st.respawnTimer > 0) return
    soundEngine.unlock()

    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const dist = Math.hypot(px - st.ballX, py - st.ballY)
    const hitR = st.radius + 32

    if (dist > hitR) return

    const groundY = st.h * 0.86
    const playerH = Math.max(115, Math.min(182, st.h * 0.28))
    const topSafe = Math.max(82, st.h * 0.14)
    const usableH = Math.max(220, groundY - topSafe)
    const gravity = usableH * 2.15
    const sweetTop = groundY - playerH * 1.15
    const sweetBottom = groundY - playerH * 0.18
    const isSweet = st.vy > 0 && st.ballY >= sweetTop && st.ballY <= sweetBottom
    const isHeader = st.ballY < groundY - playerH * 0.72

    // Velocidade calculada para a bola subir ~72–82% da altura útil sem sumir no topo
    const targetRise = usableH * (isSweet ? 0.76 : 0.68)
    st.vy = -Math.sqrt(2 * gravity * targetRise)
    const offset = (st.ballX - px) / Math.max(1, st.radius)
    st.vx = Math.max(-320, Math.min(320, st.vx * 0.25 + offset * 225))
    st.spin = offset * 8
    st.kickAnim = 1
    st.headerTouch = isHeader
    st.ringTouchedThisPass = false

    st.touches += 1
    st.streak += 1
    st.bestStreak = Math.max(st.bestStreak, st.streak)
    const nextCombo = isSweet ? Math.min(5, st.combo + 1) : st.combo
    st.combo = nextCombo
    const fire = st.streak >= 10
    const pts = (isSweet ? 50 : 25) * nextCombo * (fire ? 2 : 1)
    st.score += pts

    if (st.touches >= 3 && !st.ringActive && st.ringCooldown <= 0) {
      spawnRing(st.w, st.h)
    }

    if (st.streak >= 10 && st.streak % 5 === 0) {
      st.windAx = (Math.random() > 0.5 ? 1 : -1) * Math.min(115, 32 + st.streak * 2.2)
    }

    soundEngine.playKick(isHeader ? 'chip' : isSweet ? 'placed' : 'trivela', isSweet)
    if (isSweet) {
      soundEngine.playTacticalChime()
      spawnBurst(st.particles, st.ballX, st.ballY, 16, '#fde047', { speed: 165 })
      st.popups.push({
        x: st.ballX,
        y: st.ballY - st.radius - 8,
        vy: -58,
        text: isHeader ? `CABEÇADA! +${pts}` : `PERFEITO! +${pts}`,
        color: '#fde047',
        age: 0,
        life: 0.78,
      })
    } else {
      spawnBurst(st.particles, st.ballX, st.ballY, 9, fire ? '#fb923c' : '#38bdf8', { speed: 120 })
      st.popups.push({
        x: st.ballX,
        y: st.ballY - st.radius - 8,
        vy: -48,
        text: `+${pts}`,
        color: fire ? '#fb923c' : '#f8fafc',
        age: 0,
        life: 0.58,
      })
    }

    setTouches(st.touches)
    setBestStreak(st.bestStreak)
    setCombo(st.combo)
    setScore(st.score)
    setOnFire(fire)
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
      st.kickAnim = Math.max(0, st.kickAnim - dt * 5.0)
      st.shake = Math.max(0, st.shake - dt * 20)
      st.ringCooldown = Math.max(0, st.ringCooldown - dt)
      st.popups = st.popups
        .map((p) => ({ ...p, y: p.y + p.vy * dt, age: p.age + dt }))
        .filter((p) => p.age < p.life)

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

      const horizonY = h * 0.44
      const groundY = h * 0.86
      const playerH = Math.max(115, Math.min(182, h * 0.28))
      const ballR = Math.max(20, Math.min(30, playerH * 0.165))
      st.radius = ballR
      const topSafe = Math.max(82, h * 0.14)
      const usableH = Math.max(220, groundY - topSafe)
      const gravity = usableH * 2.15

      if (st.phase === 'intro') {
        // Animação viva no fundo da tela de intro!
        const demoX = w * 0.5 + Math.sin(st.time * 1.1) * Math.min(110, w * 0.14)
        const bounce = Math.abs(Math.sin(st.time * 2.9))
        st.ballX = demoX
        st.ballY = groundY - ballR - bounce * usableH * 0.48
        st.rot += dt * 3.8
        st.playerVx = (demoX - st.playerX) * 6
        st.playerX += (demoX - st.playerX) * Math.min(1, dt * 6)
        if (bounce < 0.08) st.kickAnim = 0.8
      } else if (st.phase === 'playing') {
        if (st.respawnTimer > 0) {
          st.respawnTimer -= dt
          if (st.bouncingMiss) {
            st.vy += gravity * dt
            st.ballX += st.vx * dt
            st.ballY += st.vy * dt
            st.rot += st.vx * 0.02 * dt
            if (st.ballY >= groundY - ballR) {
              st.ballY = groundY - ballR
              st.vy = -Math.abs(st.vy) * 0.5
              st.vx *= 0.82
            }
          }
          if (st.respawnTimer <= 0) {
            st.bouncingMiss = false
            st.ballX = w * 0.5
            st.ballY = h * 0.36
            st.vx = 0
            st.vy = -180
            st.trail = []
          }
        } else {
          st.vx += st.windAx * dt
          st.vy += gravity * dt
          st.ballX += st.vx * dt
          st.ballY += st.vy * dt
          st.rot += (st.spin + st.vx * 0.014) * dt

          // Paredes laterais suaves
          if (st.ballX < ballR + 10) {
            st.ballX = ballR + 10
            st.vx = Math.abs(st.vx) * 0.78
          } else if (st.ballX > w - ballR - 10) {
            st.ballX = w - ballR - 10
            st.vx = -Math.abs(st.vx) * 0.78
          }

          st.trail.push({ x: st.ballX, y: st.ballY })
          if (st.trail.length > 14) st.trail.shift()

          // Colisão com Aro Dourado Flutuante
          if (st.ringActive && !st.ringTouchedThisPass) {
            const dRing = Math.hypot(st.ballX - st.ringX, st.ballY - st.ringY)
            if (dRing < 48) {
              st.ringTouchedThisPass = true
              st.ringActive = false
              st.ringCooldown = 1.4
              st.ringsHit += 1
              const bonus = 150 * st.combo * (st.streak >= 10 ? 2 : 1)
              st.score += bonus
              soundEngine.playGoalCheer(true)
              spawnConfetti2D(st.particles, st.ringX, st.ringY, 26)
              st.popups.push({
                x: st.ringX,
                y: st.ringY - 12,
                vy: -55,
                text: `ARO! +${bonus}`,
                color: '#fde047',
                age: 0,
                life: 0.95,
              })
              setRingsHit(st.ringsHit)
              setScore(st.score)
            }
          }

          // Queda no gramado = quique físico + perda de 1 vida
          if (st.ballY >= groundY - ballR) {
            st.ballY = groundY - ballR
            st.vy = -Math.max(240, Math.abs(st.vy) * 0.52)
            st.vx *= 0.75
            st.lives = Math.max(0, st.lives - 1)
            st.streak = 0
            st.combo = 1
            st.windAx = 0
            st.shake = 8
            soundEngine.playWallHit(0.75)
            soundEngine.playMissGroan()
            setLives(st.lives)
            setCombo(1)
            setOnFire(false)
            st.popups.push({
              x: st.ballX,
              y: groundY - ballR - 20,
              vy: -42,
              text: 'CAIU! -1 ❤️',
              color: '#f87171',
              age: 0,
              life: 0.85,
            })
            if (st.lives <= 0) {
              st.phase = 'game_over'
              setPhase('game_over')
              if (!reportedRef.current) {
                reportedRef.current = true
                onFinishScore(st.score)
              }
            } else {
              st.bouncingMiss = true
              st.respawnTimer = 0.82
            }
          }
        }

        const prevPlayerX = st.playerX
        st.playerX += (st.ballX - st.playerX) * Math.min(1, dt * 8.5)
        st.playerVx = (st.playerX - prevPlayerX) / Math.max(0.001, dt)
      }

      // === RENDERIZAÇÃO PROFISSIONAL ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.0 : 0
      ctx.save()
      ctx.translate(sx, sy)

      drawOlympicSky(ctx, w, horizonY, 'day', st.time)
      drawOlympicStands(ctx, w, horizonY, 'day', st.time, Math.min(1, 0.25 + st.streak * 0.045), [
        'EMBAIXADINHA',
        country.code,
        'COMBO!',
        'FREESTYLE',
      ])

      // Gramado amplo (56% da tela!) com faixas cortadas em perspectiva
      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#14532d')
      turf.addColorStop(0.28, '#166534')
      turf.addColorStop(0.68, '#15803d')
      turf.addColorStop(1, '#0f5e2c')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      const bands = 7
      for (let i = 0; i < bands; i++) {
        if (i % 2 === 1) {
          const t0 = i / bands
          const t1 = (i + 1) / bands
          const y0 = horizonY + Math.pow(t0, 1.35) * (h - horizonY)
          const y1 = horizonY + Math.pow(t1, 1.35) * (h - horizonY)
          ctx.fillStyle = 'rgba(255,255,255,0.05)'
          ctx.fillRect(0, y0, w, y1 - y0)
        }
      }

      // Linha branca da grande área ao fundo
      ctx.strokeStyle = 'rgba(255,255,255,0.52)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(0, horizonY + (groundY - horizonY) * 0.28)
      ctx.lineTo(w, horizonY + (groundY - horizonY) * 0.28)
      ctx.stroke()

      // Faixa Sweet Spot sutil na altura do pé/joelho
      if (st.phase === 'playing') {
        const sweetTop = groundY - playerH * 1.15
        const sweetBottom = groundY - playerH * 0.18
        ctx.fillStyle = 'rgba(250, 204, 21, 0.065)'
        ctx.fillRect(0, sweetTop, w, sweetBottom - sweetTop)
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)'
        ctx.setLineDash([8, 8])
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(0, sweetTop)
        ctx.lineTo(w, sweetTop)
        ctx.stroke()
        ctx.setLineDash([])
      }

      // Sombra do aro no gramado + Aro Dourado 3D flutuante
      if (st.ringActive) {
        const pulse = 1 + Math.sin(st.time * 6) * 0.07
        ctx.fillStyle = 'rgba(0,0,0,0.18)'
        ctx.beginPath()
        ctx.ellipse(st.ringX, groundY + 4, 34, 7, 0, 0, Math.PI * 2)
        ctx.fill()

        const glow = ctx.createRadialGradient(st.ringX, st.ringY, 16, st.ringX, st.ringY, 64)
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.34)')
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)')
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(st.ringX, st.ringY, 64, 0, Math.PI * 2)
        ctx.fill()

        ctx.save()
        ctx.strokeStyle = '#facc15'
        ctx.lineWidth = 8
        ctx.beginPath()
        ctx.ellipse(st.ringX, st.ringY, 44 * pulse, 24 * pulse, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = '#fef9c3'
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.ellipse(st.ringX, st.ringY, 44 * pulse, 24 * pulse, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      // Sombra realista da bola e do jogador no chão
      const hRatio = Math.max(0.22, Math.min(1, st.ballY / groundY))
      ctx.fillStyle = `rgba(0,0,0,${(0.16 + hRatio * 0.32).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(st.ballX, groundY + 6, ballR * (0.65 + hRatio * 0.55), 7, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = 'rgba(0,0,0,0.34)'
      ctx.beginPath()
      ctx.ellipse(st.playerX, groundY + 5, playerH * 0.19, 8, 0, 0, Math.PI * 2)
      ctx.fill()

      // Jogador proporcional e animado!
      const moveSpeed = Math.min(1, Math.abs(st.playerVx) / 360)
      const stride = moveSpeed > 0.08 ? Math.sin(st.time * 16) * playerH * 0.075 * moveSpeed : 0
      const tilt = Math.max(-0.14, Math.min(0.14, st.playerVx * 0.00035))
      const jumpLift = st.headerTouch && st.kickAnim > 0 ? Math.sin(st.kickAnim * Math.PI) * 26 : 0

      drawAthleticPlayer(ctx, {
        x: st.playerX,
        y: groundY + 4 - jumpLift,
        height: playerH,
        width: playerH * 0.27,
        view: 'front',
        pose: 'striker',
        jerseyPrimary: country.primary,
        jerseySecondary: country.secondary,
        shortsColor: country.secondary,
        sockColor: country.primary,
        jerseyNumber: 10,
        stride,
        bodyTilt: tilt,
        followKick: st.headerTouch ? 0 : st.kickAnim * 0.78,
        headerReach: st.headerTouch && st.kickAnim > 0,
      })

      // Rastro de fogo/combo
      const fire = st.streak >= 10
      if (st.phase === 'playing' && st.trail.length >= 2) {
        for (let i = 1; i < st.trail.length; i++) {
          const ratio = i / st.trail.length
          ctx.strokeStyle = fire ? '#fb923c' : '#38bdf8'
          ctx.globalAlpha = ratio * (fire ? 0.72 : 0.4)
          ctx.lineWidth = Math.max(2, ballR * 0.88 * ratio)
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(st.trail[i - 1].x, st.trail[i - 1].y)
          ctx.lineTo(st.trail[i].x, st.trail[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      // Bola olímpica 3D
      if (st.phase === 'intro' || !st.bouncingMiss || st.respawnTimer > 0.15) {
        drawOlympicSoccerBall(ctx, st.ballX, st.ballY, ballR, st.rot, {
          spinY: st.spin,
          glowColor: fire ? '#fb923c' : st.combo >= 3 ? '#fde047' : undefined,
        })
      }

      // Popups flutuantes locais (fora do centro da bola!)
      for (const pop of st.popups) {
        const a = Math.max(0, 1 - pop.age / pop.life)
        ctx.save()
        ctx.globalAlpha = a
        ctx.font = '800 18px "Chakra Petch", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillStyle = 'rgba(2, 6, 23, 0.65)'
        ctx.fillText(pop.text, pop.x + 1.5, pop.y + 1.5)
        ctx.fillStyle = pop.color
        ctx.fillText(pop.text, pop.x, pop.y)
        ctx.restore()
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

      {phase === 'playing' && onFire && (
        <div className="oh-float-hud">
          <div className="oh-pill-box oh-glass" style={{ color: '#fb923c', borderColor: '#fb923c' }}>
            🔥 MODO FOGO <strong>2×</strong>
          </div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Embaixadinha Pro</div>
          <p className="oh-res-note">
            Toque na <strong>bola 3D</strong> para mantê-la no ar! Acerte na faixa dourada para subir o <strong>combo ×5</strong> e atravesse os <strong>aros dourados</strong> para bônus.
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
