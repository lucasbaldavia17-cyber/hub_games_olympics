import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  chooseAiMove,
  createKickoffBoard,
  GOAL_DEPTH,
  GOAL_HALF_H,
  MAX_PULL_DIST,
  MAX_SHOT_SPEED,
  PITCH_H,
  PITCH_W,
  POST_RADIUS_2D,
  stepButtonSoccer,
  type CapPiece,
  type TableBall,
} from '../game/buttonSoccerPhysics'
import { getJerseyTextColor } from '../game/playerRenderer'
import { COUNTRIES } from '../../../shared/countries'
import {
  drawParticles2D,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface ButtonSoccerModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
}

type BsPhase = 'intro' | 'aim' | 'ai_think' | 'moving' | 'goal_pause' | 'finished'

const WIN_GOALS = 3

function pickRival(playerCode: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== playerCode)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

interface BoardTransform {
  rotated: boolean
  ox: number
  oy: number
  scale: number
}

export function ButtonSoccerMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
}: ButtonSoccerModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => pickRival(country.code))
  const [phase, setPhase] = useState<BsPhase>('intro')
  const [turn, setTurn] = useState<'player' | 'ai'>('player')
  const [playerGoals, setPlayerGoals] = useState(0)
  const [aiGoals, setAiGoals] = useState(0)
  const [score, setScore] = useState(0)
  const [banner, setBanner] = useState<{ text: string; sub: string; color: string } | null>(null)

  const reportedRef = useRef(false)

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as BsPhase,
    turn: 'player' as 'player' | 'ai',
    playerGoals: 0,
    aiGoals: 0,
    score: 0,
    caps: createKickoffBoard().caps as CapPiece[],
    ball: createKickoffBoard().ball as TableBall,
    dragCapId: null as string | null,
    dragCurrX: 0,
    dragCurrY: 0,
    aiThinkTimer: 0,
    aiPlanned: null as { capId: string; vx: number; vy: number } | null,
    goalPauseTimer: 0,
    goalScoredThisTurn: null as 'player' | 'ai' | null,
    shake: 0,
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
    tf: { rotated: false, ox: 0, oy: 0, scale: 1 } as BoardTransform,
    lastHitSoundAt: 0,
  })

  const computeTransform = (w: number, h: number): BoardTransform => {
    const rotated = h > w * 1.04
    const padX = rotated ? 18 : 34
    const padTop = rotated ? 96 : 82
    const padBot = rotated ? 32 : 30
    const availW = Math.max(200, w - padX * 2)
    const availH = Math.max(200, h - padTop - padBot)
    const fullW = PITCH_W + GOAL_DEPTH * 2
    const fullH = PITCH_H

    if (rotated) {
      // No celular em pé, gira 90°: seu gol embaixo (x=0 -> bottom), rival em cima (x=PITCH_W -> top)
      const scale = Math.min(availW / fullH, availH / fullW)
      const ox = w * 0.5
      const oy = padTop + availH * 0.5
      return { rotated: true, ox, oy, scale }
    }
    const scale = Math.min(availW / fullW, availH / fullH)
    const ox = w * 0.5
    const oy = padTop + availH * 0.5
    return { rotated: false, ox, oy, scale }
  }

  const screenToBoard = (sx: number, sy: number, tf: BoardTransform): { x: number; y: number } => {
    const dx = (sx - tf.ox) / tf.scale
    const dy = (sy - tf.oy) / tf.scale
    if (tf.rotated) {
      // Inverso da rotação -90° (x->cima, y->direita)
      return { x: PITCH_W * 0.5 - dy, y: PITCH_H * 0.5 + dx }
    }
    return { x: PITCH_W * 0.5 + dx, y: PITCH_H * 0.5 + dy }
  }

  const boardToScreen = (bx: number, by: number, tf: BoardTransform): { x: number; y: number } => {
    const dx = bx - PITCH_W * 0.5
    const dy = by - PITCH_H * 0.5
    if (tf.rotated) {
      return { x: tf.ox + dy * tf.scale, y: tf.oy - dx * tf.scale }
    }
    return { x: tf.ox + dx * tf.scale, y: tf.oy + dy * tf.scale }
  }

  const resetBoard = useCallback((nextTurn: 'player' | 'ai') => {
    const st = stRef.current
    const board = createKickoffBoard()
    st.caps = board.caps
    st.ball = board.ball
    st.trail = []
    st.dragCapId = null
    st.aiPlanned = null
    st.goalScoredThisTurn = null
    st.turn = nextTurn
    setTurn(nextTurn)
    if (nextTurn === 'player') {
      st.phase = 'aim'
      setPhase('aim')
    } else {
      st.aiThinkTimer = 0.65
      st.aiPlanned = chooseAiMove(st.caps, st.ball, 0.66)
      st.phase = 'ai_think'
      setPhase('ai_think')
    }
  }, [])

  const startGame = () => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    setRival(pickRival(country.code))
    const st = stRef.current
    st.playerGoals = 0
    st.aiGoals = 0
    st.score = 0
    st.particles = []
    setPlayerGoals(0)
    setAiGoals(0)
    setScore(0)
    setBanner(null)
    resetBoard('player')
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (st.phase !== 'aim' || st.turn !== 'player') return
    soundEngine.unlock()
    const rect = e.currentTarget.getBoundingClientRect()
    const pos = screenToBoard(e.clientX - rect.left, e.clientY - rect.top, st.tf)

    let closest: CapPiece | null = null
    let bestD = Infinity
    for (const c of st.caps) {
      if (c.team !== 'player') continue
      const d = Math.hypot(c.x - pos.x, c.y - pos.y)
      if (d <= c.radius + 22 && d < bestD) {
        bestD = d
        closest = c
      }
    }
    if (!closest) return
    st.dragCapId = closest.id
    st.dragCurrX = pos.x
    st.dragCurrY = pos.y
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stRef.current
    if (!st.dragCapId) return
    const rect = e.currentTarget.getBoundingClientRect()
    const pos = screenToBoard(e.clientX - rect.left, e.clientY - rect.top, st.tf)
    st.dragCurrX = pos.x
    st.dragCurrY = pos.y
  }

  const handlePointerUp = () => {
    const st = stRef.current
    if (!st.dragCapId) return
    const cap = st.caps.find((c) => c.id === st.dragCapId)
    st.dragCapId = null
    if (!cap || st.phase !== 'aim') return

    const pullX = cap.x - st.dragCurrX
    const pullY = cap.y - st.dragCurrY
    const pullDist = Math.hypot(pullX, pullY)
    if (pullDist < 16) return // cancela se puxar de volta pro centro!

    const power = Math.min(1, pullDist / MAX_PULL_DIST)
    const speed = power * MAX_SHOT_SPEED
    cap.vx = (pullX / pullDist) * speed
    cap.vy = (pullY / pullDist) * speed
    st.goalScoredThisTurn = null
    st.trail = []
    st.phase = 'moving'
    soundEngine.playTick(540 + power * 360)
    setPhase('moving')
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

      // === SIMULAÇÃO ===
      if (st.phase === 'ai_think') {
        st.aiThinkTimer -= dt
        if (st.aiThinkTimer <= 0 && st.aiPlanned) {
          const cap = st.caps.find((c) => c.id === st.aiPlanned?.capId)
          if (cap) {
            cap.vx = st.aiPlanned.vx
            cap.vy = st.aiPlanned.vy
            soundEngine.playTick(480)
          }
          st.aiPlanned = null
          st.goalScoredThisTurn = null
          st.phase = 'moving'
          setPhase('moving')
        }
      } else if (st.phase === 'moving') {
        const res = stepButtonSoccer(
          dt,
          st.caps,
          st.ball,
          {
            onCapHit: (intensity) => {
              if (st.time - st.lastHitSoundAt > 0.05) {
                st.lastHitSoundAt = st.time
                soundEngine.playTick(320 + intensity * 280)
              }
            },
            onBallHit: (intensity) => {
              if (st.time - st.lastHitSoundAt > 0.04) {
                st.lastHitSoundAt = st.time
                soundEngine.playSave(intensity * 0.65)
              }
            },
            onWallHit: (intensity) => {
              if (st.time - st.lastHitSoundAt > 0.06) {
                st.lastHitSoundAt = st.time
                soundEngine.playWallHit(intensity * 0.48)
              }
            },
            onPostHit: (intensity) => {
              soundEngine.playPostClang(Math.min(1, intensity))
              st.shake = 5
            },
            onGoal: (scoredBy) => {
              st.goalScoredThisTurn = scoredBy
              const bp = boardToScreen(st.ball.x, st.ball.y, tf)
              st.shake = 10
              soundEngine.playNetSwish()
              if (scoredBy === 'player') {
                st.playerGoals += 1
                st.score += 600
                setPlayerGoals(st.playerGoals)
                setScore(st.score)
                soundEngine.playGoalCheer(true)
                spawnConfetti2D(st.particles, bp.x, bp.y, 40)
                setBanner({ text: 'GOLAÇO!', sub: `${country.flag} ${st.playerGoals} × ${st.aiGoals} ${rival.flag}`, color: '#4ade80' })
              } else {
                st.aiGoals += 1
                setAiGoals(st.aiGoals)
                soundEngine.playMissGroan()
                spawnBurst(st.particles, bp.x, bp.y, 20, '#f87171', { speed: 180 })
                setBanner({ text: 'GOL DO RIVAL', sub: `${country.flag} ${st.playerGoals} × ${st.aiGoals} ${rival.flag}`, color: '#f87171' })
              }
              st.phase = 'goal_pause'
              st.goalPauseTimer = 1.65
              setPhase('goal_pause')
            },
          },
          st.goalScoredThisTurn !== null
        )

        st.trail.push({ x: st.ball.x, y: st.ball.y })
        if (st.trail.length > 14) st.trail.shift()

        if (st.phase === 'moving' && res.isSettled) {
          const nextTurn = st.turn === 'player' ? 'ai' : 'player'
          st.turn = nextTurn
          setTurn(nextTurn)
          if (nextTurn === 'player') {
            st.phase = 'aim'
            setPhase('aim')
          } else {
            st.aiThinkTimer = 0.6
            st.aiPlanned = chooseAiMove(st.caps, st.ball, 0.62 + st.playerGoals * 0.08)
            st.phase = 'ai_think'
            setPhase('ai_think')
          }
        }
      } else if (st.phase === 'goal_pause') {
        stepButtonSoccer(dt * 0.65, st.caps, st.ball, {}, true)
        st.goalPauseTimer -= dt
        if (st.goalPauseTimer <= 0) {
          setBanner(null)
          if (st.playerGoals >= WIN_GOALS || st.aiGoals >= WIN_GOALS) {
            const won = st.playerGoals >= WIN_GOALS
            const finalScore = won ? st.score + 900 + Math.max(0, 3 - st.aiGoals) * 200 : st.score
            st.score = finalScore
            setScore(finalScore)
            st.phase = 'finished'
            setPhase('finished')
            if (won) spawnConfetti2D(st.particles, w, h * 0.25, 65)
            if (!reportedRef.current) {
              reportedRef.current = true
              onFinishScore(finalScore)
            }
          } else {
            resetBoard(st.goalScoredThisTurn === 'player' ? 'ai' : 'player')
          }
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.6 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.2 : 0
      ctx.save()

      // Fundo de arena olímpica escura com brilho suave
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(0.55, '#0f172a')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      // Transforma para o sistema lógico da mesa (rotacionado 90° em celular em pé!)
      ctx.translate(tf.ox + sx, tf.oy + sy)
      if (tf.rotated) ctx.rotate(-Math.PI * 0.5)
      ctx.scale(tf.scale, tf.scale)
      ctx.translate(-PITCH_W * 0.5, -PITCH_H * 0.5)

      // Moldura externa da mesa
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.beginPath()
      ctx.roundRect(-GOAL_DEPTH - 18, -18, PITCH_W + GOAL_DEPTH * 2 + 36, PITCH_H + 36, 28)
      ctx.fill()

      const frameGrad = ctx.createLinearGradient(0, -16, 0, PITCH_H + 16)
      frameGrad.addColorStop(0, '#334155')
      frameGrad.addColorStop(0.5, '#0f172a')
      frameGrad.addColorStop(1, '#1e293b')
      ctx.fillStyle = frameGrad
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.roundRect(-GOAL_DEPTH - 12, -16, PITCH_W + GOAL_DEPTH * 2 + 24, PITCH_H + 32, 22)
      ctx.fill()
      ctx.stroke()

      // Gramado cortado em faixas
      ctx.fillStyle = '#15803d'
      ctx.fillRect(0, 0, PITCH_W, PITCH_H)
      const stripeCount = 10
      const sw = PITCH_W / stripeCount
      for (let i = 0; i < stripeCount; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)'
          ctx.fillRect(i * sw, 0, sw, PITCH_H)
        }
      }

      // Vinheta sutil no gramado
      const pitchGlow = ctx.createRadialGradient(PITCH_W * 0.5, PITCH_H * 0.5, 40, PITCH_W * 0.5, PITCH_H * 0.5, PITCH_W * 0.62)
      pitchGlow.addColorStop(0, 'rgba(255,255,255,0.06)')
      pitchGlow.addColorStop(1, 'rgba(0,0,0,0.24)')
      ctx.fillStyle = pitchGlow
      ctx.fillRect(0, 0, PITCH_W, PITCH_H)

      // Linhas oficiais
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)'
      ctx.lineWidth = 4
      ctx.strokeRect(2, 2, PITCH_W - 4, PITCH_H - 4)
      ctx.beginPath()
      ctx.moveTo(PITCH_W * 0.5, 0)
      ctx.lineTo(PITCH_W * 0.5, PITCH_H)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(PITCH_W * 0.5, PITCH_H * 0.5, 86, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(248,250,252,0.88)'
      ctx.beginPath()
      ctx.arc(PITCH_W * 0.5, PITCH_H * 0.5, 7, 0, Math.PI * 2)
      ctx.fill()

      // Grandes áreas
      const boxW = 148
      const boxH = 310
      const boxY = (PITCH_H - boxH) * 0.5
      ctx.strokeRect(0, boxY, boxW, boxH)
      ctx.strokeRect(PITCH_W - boxW, boxY, boxW, boxH)
      const sBoxW = 58
      const sBoxH = 166
      const sBoxY = (PITCH_H - sBoxH) * 0.5
      ctx.strokeRect(0, sBoxY, sBoxW, sBoxH)
      ctx.strokeRect(PITCH_W - sBoxW, sBoxY, sBoxW, sBoxH)

      // Gols e redes laterais
      const gTop = PITCH_H * 0.5 - GOAL_HALF_H
      const gBot = PITCH_H * 0.5 + GOAL_HALF_H
      for (const gx of [-GOAL_DEPTH, PITCH_W]) {
        ctx.fillStyle = 'rgba(15,23,42,0.42)'
        ctx.fillRect(gx, gTop, GOAL_DEPTH, GOAL_HALF_H * 2)
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'
        ctx.lineWidth = 1.5
        for (let ny = gTop + 16; ny < gBot; ny += 16) {
          ctx.beginPath()
          ctx.moveTo(gx, ny)
          ctx.lineTo(gx + GOAL_DEPTH, ny)
          ctx.stroke()
        }
        for (let nx = gx + 16; nx < gx + GOAL_DEPTH; nx += 16) {
          ctx.beginPath()
          ctx.moveTo(nx, gTop)
          ctx.lineTo(nx, gBot)
          ctx.stroke()
        }
        ctx.strokeStyle = '#f8fafc'
        ctx.lineWidth = 5
        ctx.strokeRect(gx, gTop, GOAL_DEPTH, GOAL_HALF_H * 2)
      }

      // Traves circulares metálicas
      for (const px of [0, PITCH_W]) {
        for (const py of [gTop, gBot]) {
          ctx.fillStyle = '#f8fafc'
          ctx.strokeStyle = '#0f172a'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(px, py, POST_RADIUS_2D, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
      }

      // Rastro da bola
      if (st.trail.length > 1) {
        for (let i = 1; i < st.trail.length; i++) {
          const ratio = i / st.trail.length
          ctx.strokeStyle = '#fef08a'
          ctx.globalAlpha = ratio * 0.45
          ctx.lineWidth = st.ball.radius * 1.15 * ratio
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(st.trail[i - 1].x, st.trail[i - 1].y)
          ctx.lineTo(st.trail[i].x, st.trail[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      // Guia estilingue do jogador
      if (st.dragCapId) {
        const cap = st.caps.find((c) => c.id === st.dragCapId)
        if (cap) {
          const pullX = cap.x - st.dragCurrX
          const pullY = cap.y - st.dragCurrY
          const dist = Math.hypot(pullX, pullY)
          const power = Math.min(1, dist / MAX_PULL_DIST)
          const col = power > 0.78 ? '#f43f5e' : power > 0.4 ? '#facc15' : '#4ade80'
          if (dist >= 16) {
            const ux = pullX / dist
            const uy = pullY / dist
            const aimLen = 65 + power * 185

            // Anel de força
            ctx.strokeStyle = col
            ctx.lineWidth = 4
            ctx.globalAlpha = 0.65
            ctx.beginPath()
            ctx.arc(cap.x, cap.y, cap.radius + 10 + power * 28, 0, Math.PI * 2)
            ctx.stroke()
            ctx.globalAlpha = 1

            // Linha guia para frente
            ctx.strokeStyle = col
            ctx.lineWidth = 5
            ctx.setLineDash([12, 8])
            ctx.beginPath()
            ctx.moveTo(cap.x, cap.y)
            ctx.lineTo(cap.x + ux * aimLen, cap.y + uy * aimLen)
            ctx.stroke()
            ctx.setLineDash([])

            // Ponta de seta
            const ex = cap.x + ux * aimLen
            const ey = cap.y + uy * aimLen
            const ang = Math.atan2(uy, ux)
            ctx.save()
            ctx.translate(ex, ey)
            ctx.rotate(ang)
            ctx.fillStyle = col
            ctx.beginPath()
            ctx.moveTo(14, 0)
            ctx.lineTo(-8, -9)
            ctx.lineTo(-4, 0)
            ctx.lineTo(-8, 9)
            ctx.closePath()
            ctx.fill()
            ctx.restore()
          }
        }
      }

      // Botões 3D estilizados (com anel pulsante na vez do jogador!)
      for (const c of st.caps) {
        const isMine = c.team === 'player'
        const primary = isMine ? country.primary : rival.primary
        const secondary = isMine ? country.secondary : rival.secondary
        const txtCol = getJerseyTextColor(primary)

        // Destaque de turno
        if (st.phase === 'aim' && isMine) {
          const p = 0.5 + 0.5 * Math.sin(st.time * 6)
          ctx.strokeStyle = `rgba(253, 224, 71, ${(0.25 + p * 0.45).toFixed(3)})`
          ctx.lineWidth = 3.5
          ctx.beginPath()
          ctx.arc(c.x, c.y, c.radius + 5 + p * 3, 0, Math.PI * 2)
          ctx.stroke()
        } else if (st.phase === 'ai_think' && st.aiPlanned?.capId === c.id) {
          const p = 0.5 + 0.5 * Math.sin(st.time * 16)
          ctx.strokeStyle = `rgba(248, 113, 113, ${(0.45 + p * 0.5).toFixed(3)})`
          ctx.lineWidth = 5
          ctx.beginPath()
          ctx.arc(c.x, c.y, c.radius + 7, 0, Math.PI * 2)
          ctx.stroke()
        }

        // Sombra projetada
        ctx.fillStyle = 'rgba(0,0,0,0.42)'
        ctx.beginPath()
        ctx.arc(c.x + 3, c.y + 5, c.radius, 0, Math.PI * 2)
        ctx.fill()

        // Aro metálico externo
        ctx.fillStyle = '#e2e8f0'
        ctx.strokeStyle = '#0f172a'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()

        // Corpo com cor do país
        const capGrad = ctx.createRadialGradient(c.x - 7, c.y - 7, 3, c.x, c.y, c.radius)
        capGrad.addColorStop(0, '#ffffff55')
        capGrad.addColorStop(0.35, primary)
        capGrad.addColorStop(1, primary)
        ctx.fillStyle = capGrad
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius - 4.5, 0, Math.PI * 2)
        ctx.fill()

        // Faixa interna secundária
        ctx.strokeStyle = secondary
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius - 9, 0, Math.PI * 2)
        ctx.stroke()

        // Número sempre em pé mesmo quando o campo rotaciona no celular!
        ctx.save()
        ctx.translate(c.x, c.y)
        if (tf.rotated) ctx.rotate(Math.PI * 0.5)
        ctx.fillStyle = txtCol
        ctx.font = '900 18px "Chakra Petch", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(c.number), 0, 1)
        ctx.restore()
      }

      // Bola olímpica 3D
      ctx.fillStyle = 'rgba(0,0,0,0.4)'
      ctx.beginPath()
      ctx.arc(st.ball.x + 2.5, st.ball.y + 4, st.ball.radius, 0, Math.PI * 2)
      ctx.fill()
      drawOlympicSoccerBall(ctx, st.ball.x, st.ball.y, st.ball.radius, st.ball.rot)

      ctx.restore()
      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.code, country.flag, country.primary, country.secondary, onFinishScore, resetBoard, rival.flag, rival.primary, rival.secondary])

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: phase === 'aim' ? 'grab' : 'default' }}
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
          <span className="oh-target-pill">{country.flag} <strong>{playerGoals}</strong></span>
          <span style={{ opacity: 0.55, fontSize: 11 }}>×</span>
          <span className="oh-target-pill"><strong>{aiGoals}</strong> {rival.flag}</span>
          <span className="oh-target-pill" style={{ color: '#fde047' }}>
            {phase === 'intro' || phase === 'finished' ? 'ATÉ 3' : turn === 'player' ? 'SUA VEZ' : 'RIVAL'}
          </span>
        </div>

        <div className="oh-event-right oh-pointer">
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      {phase === 'aim' && (
        <div className="oh-float-tip oh-glass" style={{ bottom: 18 }}>
          Puxe um botão seu para trás e solte para bater!
        </div>
      )}

      {phase === 'goal_pause' && banner && (
        <div className="oh-big-flash" style={{ color: banner.color, textAlign: 'center' }}>
          <div>{banner.text}</div>
          <div style={{ fontSize: 16, color: '#f8fafc', marginTop: 4 }}>{banner.sub}</div>
        </div>
      )}

      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Futebol de Botão</div>
          <p className="oh-res-note">
            Estilo <strong>Soccer Stars</strong>! Arraste qualquer botão seu para trás para mirar no estilingue, use as tabelas e faça <strong>3 gols</strong> primeiro para vencer.
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Começar Partida
          </button>
        </div>
      )}

      {phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color={playerGoals >= WIN_GOALS ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${playerGoals >= WIN_GOALS ? 'good' : ''}`}>
            {playerGoals >= WIN_GOALS ? 'VITÓRIA!' : 'DERROTA'}
          </div>
          <p className="oh-res-note">
            {country.flag} <strong>{playerGoals}</strong> × <strong>{aiGoals}</strong> {rival.flag} • <strong>{score} pts</strong>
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
