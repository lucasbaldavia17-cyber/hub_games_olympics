import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import { GOAL_HALF_W, GOAL_HEIGHT } from '../game/constants'
import { drawAthleticGoalkeeper, drawAthleticPlayer } from '../game/playerRenderer'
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

interface VolleyChallengeModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type CrossKind = 'VOLEIO' | 'BICICLETA' | 'CABEÇADA' | 'DE PRIMEIRA'
type VolleyPhase = 'intro' | 'cross' | 'strike' | 'result' | 'finished'

const TOTAL_BALLS = 10

const CROSS_STYLES: Record<CrossKind, { color: string; apex: number; duration: number; callout: string }> = {
  VOLEIO: { color: '#38bdf8', apex: 92, duration: 1.28, callout: '⚡ VOLEIO NA GAVETA!' },
  BICICLETA: { color: '#facc15', apex: 165, duration: 1.52, callout: '🔥 BICICLETA ÉPICA!' },
  CABEÇADA: { color: '#10b981', apex: 145, duration: 1.44, callout: '🎯 CABEÇADA CERTEIRA!' },
  'DE PRIMEIRA': { color: '#f43f5e', apex: 48, duration: 1.12, callout: '💥 DE PRIMEIRA!' },
}

export function VolleyChallengeMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: VolleyChallengeModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<VolleyPhase>('intro')
  const [ballIndex, setBallIndex] = useState(1)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [goals, setGoals] = useState(0)
  const [perfects, setPerfects] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [crossKind, setCrossKind] = useState<CrossKind>('VOLEIO')
  const [banner, setBanner] = useState<{ text: string; sub: string; color: string } | null>(null)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as VolleyPhase,
    ballIndex: 1,
    score: 0,
    combo: 0,
    goals: 0,
    perfects: 0,
    bestCombo: 0,
    crossKind: 'VOLEIO' as CrossKind,
    crossSide: -1 as -1 | 1,
    crossProgress: 0,
    crossDuration: 1.3,
    // Strikers & ball
    strikeProgress: 0,
    strikeStartX: 0,
    strikeStartY: 0,
    strikeTargetX: 0,
    strikeTargetY: 0,
    strikeQuality: 'good' as 'perfect' | 'good' | 'early' | 'late',
    strikeWillMiss: false,
    slowMoTimer: 0,
    strikerAnim: 0,
    // Keeper
    keeperX: 0,
    keeperDiveDir: 0,
    keeperDiveProgress: 0,
    // Result
    resultTimer: 0,
    shake: 0,
    excitement: 0.3,
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
  })

  const getGoalRect = (w: number, h: number) => {
    const portrait = w < h
    const gW = portrait ? Math.min(w * 0.9, 520) : Math.min(w * 0.68, 680)
    const gH = gW * (GOAL_HEIGHT / (GOAL_HALF_W * 2))
    const left = (w - gW) * 0.5
    const top = portrait ? Math.max(122, h * 0.24) : Math.max(92, h * 0.19)
    return { left, right: left + gW, top, bottom: top + gH, gW, gH }
  }

  const spawnNextCross = useCallback((nextIdx: number) => {
    const st = stRef.current
    const kinds: CrossKind[] = nextIdx <= 2 ? ['VOLEIO', 'DE PRIMEIRA'] : ['VOLEIO', 'BICICLETA', 'CABEÇADA', 'DE PRIMEIRA']
    const kind = kinds[Math.floor(Math.random() * kinds.length)]
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1
    const speedFactor = 1 + (nextIdx - 1) * 0.025

    st.ballIndex = nextIdx
    st.crossKind = kind
    st.crossSide = side
    st.crossProgress = 0
    st.crossDuration = CROSS_STYLES[kind].duration / speedFactor
    st.strikeProgress = 0
    st.strikerAnim = 0
    st.keeperDiveDir = 0
    st.keeperDiveProgress = 0
    st.slowMoTimer = 0
    st.trail = []
    st.phase = 'cross'

    setBallIndex(nextIdx)
    setCrossKind(kind)
    setBanner(null)
    setPhase('cross')
  }, [])

  const finishGame = useCallback(() => {
    const st = stRef.current
    st.phase = 'finished'
    setPhase('finished')
    if (st.goals >= 6) {
      soundEngine.playGoalCheer(true)
      spawnConfetti2D(st.particles, st.w, st.h * 0.25, 50)
    }
    if (!reportedRef.current) {
      reportedRef.current = true
      onFinishScore(st.score)
    }
  }, [onFinishScore])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    const st = stRef.current
    st.score = 0
    st.combo = 0
    st.goals = 0
    st.perfects = 0
    st.bestCombo = 0
    st.particles = []
    setScore(0)
    setCombo(0)
    setGoals(0)
    setPerfects(0)
    setBestCombo(0)
    spawnNextCross(1)
  }

  const getCrossBallPos = (w: number, h: number, p: number, side: -1 | 1, kind: CrossKind) => {
    const gr = getGoalRect(w, h)
    const startX = side < 0 ? Math.max(18, w * 0.04) : Math.min(w - 18, w * 0.96)
    const startY = gr.bottom + (h - gr.bottom) * 0.34
    const targetX = w * 0.5
    const targetY =
      kind === 'BICICLETA'
        ? gr.bottom + (h - gr.bottom) * 0.2
        : kind === 'CABEÇADA'
        ? gr.bottom + (h - gr.bottom) * 0.16
        : kind === 'DE PRIMEIRA'
        ? gr.bottom + (h - gr.bottom) * 0.42
        : gr.bottom + (h - gr.bottom) * 0.3
    const endX = side < 0 ? w * 0.92 : w * 0.08
    const apex = CROSS_STYLES[kind].apex

    if (p <= 0.78) {
      const u = p / 0.78
      const x = startX + (targetX - startX) * u
      const y = startY + (targetY - startY) * u - Math.sin(u * Math.PI) * apex
      return { x, y, targetX, targetY }
    }
    const u = (p - 0.78) / 0.22
    const x = targetX + (endX - targetX) * u
    const y = targetY + u * 28
    return { x, y, targetX, targetY }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'cross') return
    soundEngine.unlock()

    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    const gr = getGoalRect(st.w, st.h)

    // Distância temporal da janela ideal (p = 0.78)
    const diff = st.crossProgress - 0.78
    const absDiff = Math.abs(diff)
    let quality: 'perfect' | 'good' | 'early' | 'late' = 'good'
    if (absDiff <= 0.075) quality = 'perfect'
    else if (absDiff <= 0.165) quality = 'good'
    else quality = diff < 0 ? 'early' : 'late'

    const ball = getCrossBallPos(st.w, st.h, st.crossProgress, st.crossSide, st.crossKind)
    st.strikeStartX = ball.x
    st.strikeStartY = ball.y

    // Alvo normalizado dentro do gol onde o usuário tocou
    const clampedX = Math.max(gr.left + 14, Math.min(gr.right - 14, px))
    const clampedY = Math.max(gr.top + 14, Math.min(gr.bottom - 12, py))

    st.strikeQuality = quality
    st.strikeTargetX = quality === 'early' ? clampedX + (Math.random() - 0.5) * 140 : clampedX
    st.strikeTargetY = quality === 'late' ? gr.top - 58 : clampedY
    st.strikeWillMiss = quality === 'early' || quality === 'late'
    st.strikeProgress = 0
    st.strikerAnim = 1
    st.trail = []

    if (quality === 'perfect') {
      st.slowMoTimer = 0.28
      soundEngine.playTacticalChime()
    }
    soundEngine.playKick(st.crossKind === 'BICICLETA' ? 'trivela' : st.crossKind === 'CABEÇADA' ? 'chip' : 'low_driven', quality === 'perfect')

    const goalCenter = (gr.left + gr.right) * 0.5
    st.keeperDiveDir = st.strikeTargetX < goalCenter - 25 ? -1 : st.strikeTargetX > goalCenter + 25 ? 1 : 0
    st.keeperDiveProgress = 0
    st.phase = 'strike'
    setPhase('strike')
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let last = performance.now()

    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = stRef.current
      let timeScale = 1
      if (st.slowMoTimer > 0) {
        st.slowMoTimer = Math.max(0, st.slowMoTimer - rawDt)
        timeScale = 0.38
      }
      const dt = rawDt * timeScale
      st.time += rawDt
      st.shake = Math.max(0, st.shake - rawDt * 24)
      st.excitement = Math.max(0.28, st.excitement - rawDt * 0.25)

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
      updateParticles(st.particles, rawDt)

      const gr = getGoalRect(w, h)

      // Movimento lateral suave do goleiro rival
      if (st.phase === 'cross') {
        st.keeperX = Math.sin(st.time * (1.25 + st.ballIndex * 0.08)) * (gr.gW * 0.24)
        st.crossProgress += dt / st.crossDuration
        if (st.crossProgress >= 1) {
          st.combo = 0
          setCombo(0)
          setBanner({ text: 'PASSOU DIRETO!', sub: 'Toque no gol quando o anel ficar verde/dourado', color: '#f87171' })
          st.phase = 'result'
          st.resultTimer = 1.1
          setPhase('result')
        }
      } else if (st.phase === 'strike') {
        const flySpeed = st.strikeQuality === 'perfect' ? 3.2 : st.strikeQuality === 'good' ? 2.5 : 2.1
        st.strikeProgress = Math.min(1, st.strikeProgress + dt * flySpeed)
        st.keeperDiveProgress = Math.min(1, st.keeperDiveProgress + dt * 2.5)
        const bx = st.strikeStartX + (st.strikeTargetX - st.strikeStartX) * st.strikeProgress
        const by = st.strikeStartY + (st.strikeTargetY - st.strikeStartY) * st.strikeProgress - Math.sin(st.strikeProgress * Math.PI) * 26
        st.trail.push({ x: bx, y: by })
        if (st.trail.length > 16) st.trail.shift()

        if (st.strikeProgress >= 1) {
          const keeperScreenX = w * 0.5 + st.keeperX + st.keeperDiveDir * st.keeperDiveProgress * gr.gW * 0.24
          const distKeeper = Math.abs(st.strikeTargetX - keeperScreenX)
          const saved =
            !st.strikeWillMiss &&
            st.strikeQuality === 'good' &&
            distKeeper < gr.gW * 0.14 &&
            st.strikeTargetY > gr.top + 18

          if (!st.strikeWillMiss && !saved) {
            const nextCombo = st.combo + 1
            const basePts = st.strikeQuality === 'perfect' ? 300 : 160
            const pts = basePts * Math.min(5, nextCombo)
            st.score += pts
            st.combo = nextCombo
            st.bestCombo = Math.max(st.bestCombo, nextCombo)
            st.goals += 1
            if (st.strikeQuality === 'perfect') st.perfects += 1
            st.excitement = 1
            st.shake = st.strikeQuality === 'perfect' ? 10 : 6
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(st.strikeQuality === 'perfect')
            spawnBurst(st.particles, st.strikeTargetX, st.strikeTargetY, st.strikeQuality === 'perfect' ? 28 : 16, st.strikeQuality === 'perfect' ? '#fde047' : '#4ade80', { speed: 210 })
            setBanner({
              text: st.strikeQuality === 'perfect' ? CROSS_STYLES[st.crossKind].callout : 'GOLAÇO!',
              sub: `+${pts} pts${nextCombo >= 2 ? ` • Combo ×${nextCombo}` : ''}`,
              color: st.strikeQuality === 'perfect' ? '#fde047' : '#4ade80',
            })
          } else if (saved) {
            st.combo = 0
            st.shake = 6
            soundEngine.playSave(0.95)
            soundEngine.playMissGroan()
            spawnBurst(st.particles, st.strikeTargetX, st.strikeTargetY, 14, '#38bdf8', { speed: 150 })
            setBanner({ text: 'DEFENDEU!', sub: 'Timing perfeito evita o goleiro!', color: '#38bdf8' })
          } else {
            st.combo = 0
            st.shake = 5
            soundEngine.playMissGroan()
            setBanner({
              text: st.strikeQuality === 'early' ? 'CHUTE MASCADO!' : 'ISOLOU!',
              sub: st.strikeQuality === 'early' ? 'Você bateu cedo demais' : 'Você bateu tarde demais',
              color: '#f87171',
            })
          }
          setScore(st.score)
          setCombo(st.combo)
          setGoals(st.goals)
          setPerfects(st.perfects)
          setBestCombo(st.bestCombo)
          st.phase = 'result'
          st.resultTimer = 1.25
          setPhase('result')
        }
      } else if (st.phase === 'result') {
        st.resultTimer -= rawDt
        if (st.resultTimer <= 0) {
          if (st.ballIndex >= TOTAL_BALLS) finishGame()
          else spawnNextCross(st.ballIndex + 1)
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.6 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.2 : 0
      ctx.save()
      ctx.translate(sx, sy)

      const horizonY = gr.bottom - 14
      drawOlympicSky(ctx, w, horizonY, 'night', st.time)
      drawOlympicStands(ctx, w, horizonY, 'night', st.time, st.excitement, ['VOLEIO', 'BICICLETA', country.code, 'SHOW!'])

      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#14532d')
      turf.addColorStop(0.5, '#166534')
      turf.addColorStop(1, '#0d3f1d')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      // Rede
      ctx.fillStyle = 'rgba(15,23,42,0.34)'
      ctx.fillRect(gr.left, gr.top, gr.gW, gr.gH)
      ctx.strokeStyle = 'rgba(248,250,252,0.16)'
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
      const keeperDrawX = w * 0.5 + st.keeperX + st.keeperDiveDir * st.keeperDiveProgress * gr.gW * 0.24
      drawAthleticGoalkeeper(ctx, {
        x: keeperDrawX,
        y: gr.bottom,
        h: kH,
        w: kW,
        diveAngle: st.keeperDiveDir * st.keeperDiveProgress * 1.05,
        diveDir: st.keeperDiveDir,
        diving: st.keeperDiveProgress > 0.08,
        time: st.time,
        gloveFlash: 0,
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

      // Ponta que cruza na lateral
      const wingerX = st.crossSide < 0 ? Math.max(24, w * 0.06) : Math.min(w - 24, w * 0.94)
      const wingerY = gr.bottom + (h - gr.bottom) * 0.42
      drawAthleticPlayer(ctx, {
        x: wingerX,
        y: wingerY,
        height: Math.max(58, Math.min(92, h * 0.14)),
        width: Math.max(17, Math.min(26, h * 0.04)),
        view: 'front',
        pose: 'striker',
        jerseyPrimary: country.primary,
        jerseySecondary: country.secondary,
        shortsColor: country.secondary,
        sockColor: country.primary,
        jerseyNumber: st.crossSide < 0 ? 11 : 7,
        followKick: st.phase === 'cross' && st.crossProgress < 0.25 ? 0.7 : 0,
      })

      // Atacante #9 na marca do pênalti (com animação de bicicleta/cabeçada!)
      const strikerH = Math.max(78, Math.min(134, (h - gr.bottom) * 0.65))
      const strikerBaseY = Math.min(h - 22, gr.bottom + (h - gr.bottom) * 0.62)
      const bicycleTilt = st.crossKind === 'BICICLETA' && st.strikerAnim > 0 ? -0.95 * Math.sin(Math.min(1, st.strikeProgress * 1.4) * Math.PI) : 0
      const jumpLift = st.strikerAnim > 0 ? Math.sin(Math.min(1, st.strikeProgress * 1.5) * Math.PI) * (st.crossKind === 'BICICLETA' ? 42 : st.crossKind === 'CABEÇADA' ? 36 : 16) : 0
      drawAthleticPlayer(ctx, {
        x: w * 0.5 - 12,
        y: strikerBaseY - jumpLift,
        height: strikerH,
        width: strikerH * 0.27,
        view: 'back',
        pose: 'teammate',
        jerseyPrimary: country.primary,
        jerseySecondary: country.secondary,
        shortsColor: country.secondary,
        sockColor: country.primary,
        jerseyNumber: 9,
        headerReach: st.crossKind === 'CABEÇADA' && st.strikerAnim > 0,
        bodyTilt: bicycleTilt,
        followKick: st.strikerAnim > 0 ? 0.9 : 0,
      })

      // Rastro do chute
      if (st.trail.length >= 2) {
        const tc = st.strikeQuality === 'perfect' ? '#fde047' : CROSS_STYLES[st.crossKind].color
        for (let i = 1; i < st.trail.length; i++) {
          const ratio = i / st.trail.length
          ctx.strokeStyle = tc
          ctx.globalAlpha = ratio * 0.72
          ctx.lineWidth = Math.max(2, 10 * ratio)
          ctx.beginPath()
          ctx.moveTo(st.trail[i - 1].x, st.trail[i - 1].y)
          ctx.lineTo(st.trail[i].x, st.trail[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      // Bola + anel de timing
      if (st.phase === 'cross') {
        const bp = getCrossBallPos(w, h, st.crossProgress, st.crossSide, st.crossKind)
        const diff = Math.abs(st.crossProgress - 0.78)
        const ringColor = diff <= 0.075 ? '#fde047' : diff <= 0.165 ? '#4ade80' : st.crossProgress > 0.78 ? '#ef4444' : '#38bdf8'
        const ringR = Math.max(18, 18 + (1 - Math.min(1, st.crossProgress / 0.78)) * 58)

        // Alvo sutil no ponto ideal
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'
        ctx.lineWidth = 2
        ctx.setLineDash([5, 4])
        ctx.beginPath()
        ctx.arc(bp.targetX, bp.targetY, 24, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])

        // Anel que contrai na bola
        ctx.strokeStyle = ringColor
        ctx.lineWidth = diff <= 0.075 ? 4.5 : 3
        ctx.beginPath()
        ctx.arc(bp.x, bp.y, ringR, 0, Math.PI * 2)
        ctx.stroke()

        drawOlympicSoccerBall(ctx, bp.x, bp.y, 18, st.time * 10, { glowColor: ringColor })
      } else if (st.phase === 'strike' || st.phase === 'result') {
        const t = st.phase === 'result' ? 1 : st.strikeProgress
        const bx = st.strikeStartX + (st.strikeTargetX - st.strikeStartX) * t
        const by = st.strikeStartY + (st.strikeTargetY - st.strikeStartY) * t - Math.sin(t * Math.PI) * 26
        drawOlympicSoccerBall(ctx, bx, by, Math.max(9, 18 * (1 - t * 0.45)), st.time * 18, {
          glowColor: st.strikeQuality === 'perfect' ? '#fde047' : undefined,
        })
      }

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.code, country.primary, country.secondary, finishGame, spawnNextCross])

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: phase === 'cross' ? 'crosshair' : 'default' }}
        onPointerDown={handlePointerDown}
      />

      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball} style={{ padding: '7px 12px', fontSize: 12 }}>
            <ArrowLeft size={16} /> <span className="oh-btn-label">Futebol</span>
          </button>
        </div>

        <div className="oh-gk-stats oh-glass">
          <span className="oh-target-pill">Bola <strong>{ballIndex}/{TOTAL_BALLS}</strong></span>
          <span className="oh-target-pill">Gols <strong>{goals}</strong></span>
          <span className="oh-target-pill" style={{ color: '#fde047' }}>Combo <strong>×{Math.max(1, combo)}</strong></span>
          <span className="oh-target-pill" style={{ color: '#4ade80' }}><strong>{score}</strong></span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase !== 'intro' && phase !== 'finished' && (
        <div className="oh-float-hud">
          <div
            className="oh-pill-box oh-glass"
            style={{ borderColor: CROSS_STYLES[crossKind].color, color: CROSS_STYLES[crossKind].color, fontWeight: 800 }}
          >
            {crossKind}
          </div>
          {combo >= 2 && (
            <div className="oh-pill-box oh-glass" style={{ color: '#fde047' }}>
              🔥 ×{Math.min(5, combo)}
            </div>
          )}
        </div>
      )}

      {phase === 'cross' && (
        <div className="oh-float-tip oh-glass">
          Toque no canto do gol quando o anel ficar <strong>VERDE</strong> ou <strong>DOURADO</strong>!
        </div>
      )}

      {phase === 'result' && banner && (
        <div className="oh-big-flash" style={{ color: banner.color, textAlign: 'center' }}>
          <div>{banner.text}</div>
          <div style={{ fontSize: 15, color: '#f8fafc', marginTop: 4 }}>{banner.sub}</div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Voleio &amp; Bicicleta</div>
          <p className="oh-res-note">
            <strong>10 cruzamentos</strong> na grande área! Toque no canto do gol no instante em que o anel ficar <strong>verde</strong> ou <strong>dourado</strong> para soltar voleios e bicicletas indefensáveis.
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Desafio
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">{score} pts</div>
          <p className="oh-res-note">
            <strong>{goals}/{TOTAL_BALLS} gols</strong> • <strong>{perfects} perfeitos</strong> • melhor combo <strong>×{Math.max(1, bestCombo)}</strong>!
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
