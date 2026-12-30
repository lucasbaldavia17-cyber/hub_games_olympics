import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Heart, RotateCcw, Shield, Trophy, Volume2, VolumeX, Wind as WindIcon } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { BALL_RADIUS, GOAL_HALF_W, GOAL_HEIGHT, KICK_PROFILES } from '../game/constants'
import { checkGloveSave, createIncomingShot, getGoalkeeperSpeedScale, stepIncomingBall, type IncomingBall } from '../game/goalkeeperPhysics'
import { computeKeeperGoalRect } from '../online/onlinePhysics'
import { createWind } from '../game/physics'
import type { KickType, Wind } from '../game/types'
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

interface GoalkeeperModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootballMenu: () => void
  onBackToHub: () => void
  onFinishScore: (score: number) => void
}

type GkPhase = 'intro' | 'aiming' | 'flying' | 'result' | 'game_over'

const KICK_BADGE_LABELS: Record<KickType, string> = {
  placed: '🎯 COLOCADO',
  trivela: '🌀 TRIVELA!',
  knuckleball: '⚡ FOLHA SECA!',
  chip: '🎈 CAVADINHA',
  low_driven: '🔥 RASTEIRA!',
}

const GK_SESSION_KEY = 'magical-kicks-gk-session-v1'

interface SavedGkSession {
  lives: number
  saves: number
  streak: number
  score: number
  wave: number
}

function loadGkSession(): SavedGkSession | null {
  try {
    const raw = localStorage.getItem(GK_SESSION_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<SavedGkSession>
    if (typeof p.lives !== 'number' || p.lives <= 0) return null
    return {
      lives: Math.max(1, Math.min(3, p.lives)),
      saves: Math.max(0, p.saves ?? 0),
      streak: Math.max(0, p.streak ?? 0),
      score: Math.max(0, p.score ?? 0),
      wave: Math.max(1, p.wave ?? 1),
    }
  } catch {
    return null
  }
}

export function GoalkeeperMode({
  country,
  muted,
  onToggleMute,
  onBackToFootballMenu,
  onBackToHub,
  onFinishScore,
}: GoalkeeperModeProps) {
  const savedInit = useRef<SavedGkSession | null>(loadGkSession())
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [phase, setPhase] = useState<GkPhase>(savedInit.current ? 'aiming' : 'intro')
  const [lives, setLives] = useState(savedInit.current?.lives ?? 3)
  const [saves, setSaves] = useState(savedInit.current?.saves ?? 0)
  const [streak, setStreak] = useState(savedInit.current?.streak ?? 0)
  const [score, setScore] = useState(savedInit.current?.score ?? 0)
  const [wave, setWave] = useState(savedInit.current?.wave ?? 1)
  const [wind, setWind] = useState<Wind>(() => createWind(1.5, 90))
  const [activeKick, setActiveKick] = useState<KickType>('placed')
  const [resultBanner, setResultBanner] = useState<{ text: string; sub: string; good: boolean } | null>(null)

  const stateRef = useRef({
    phase: (savedInit.current ? 'aiming' : 'intro') as GkPhase,
    lives: savedInit.current?.lives ?? 3,
    saves: savedInit.current?.saves ?? 0,
    streak: savedInit.current?.streak ?? 0,
    score: savedInit.current?.score ?? 0,
    wave: savedInit.current?.wave ?? 1,
    wind: createWind(1.5, 90),
    ball: null as IncomingBall | null,
    waitTimer: 0,
    resultTimer: 0,
    // Posição das luvas em coordenadas do gol: x in [-3.4, 3.4], y in [0.22, 2.32]
    gloveX: 0,
    gloveY: 1.15,
    prevGloveX: 0,
    gloveTilt: 0,
    catchAnim: 0,
    parryFlash: 0,
    shake: 0,
    excitement: 0,
    time: 0,
    particles: [] as StageParticle[],
    width: 1200,
    height: 700,
    goalRect: { left: 100, right: 1100, top: 100, bottom: 600 },
  })

  const queueNextShot = useCallback((nextWave: number) => {
    const st = stateRef.current
    const spd = Math.round((Math.min(7.5, 0.8 + nextWave * 0.9) * Math.random()) * 10) / 10
    const ang = (Math.random() * 2 - 1) * 140
    const w = createWind(spd, Math.round(ang))
    st.wind = w
    setWind(w)
    const shot = createIncomingShot(nextWave, w)
    st.ball = shot
    st.ball.active = false
    st.waitTimer = Math.max(0.55, 1.05 - nextWave * 0.05)
    st.phase = 'aiming'
    st.catchAnim = 0
    setActiveKick(shot.kickType)
    setResultBanner(null)
    setPhase('aiming')
  }, [])

  // Retoma partida salva automaticamente ao voltar para a tela/recarregar
  useEffect(() => {
    if (savedInit.current) {
      queueNextShot(savedInit.current.wave)
    }
  }, [queueNextShot])

  useEffect(() => {
    try {
      if (phase === 'intro' || phase === 'game_over' || lives <= 0) {
        localStorage.removeItem(GK_SESSION_KEY)
      } else {
        localStorage.setItem(
          GK_SESSION_KEY,
          JSON.stringify({ lives, saves, streak, score, wave })
        )
      }
    } catch {
      // ignora
    }
  }, [phase, lives, saves, streak, score, wave])

  const clearAndBackToMenu = () => {
    try {
      localStorage.removeItem(GK_SESSION_KEY)
    } catch {
      // ignora
    }
    onBackToFootballMenu()
  }

  const clearAndBackToHub = () => {
    try {
      localStorage.removeItem(GK_SESSION_KEY)
    } catch {
      // ignora
    }
    onBackToHub()
  }

  const startGame = useCallback(() => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    try {
      localStorage.removeItem(GK_SESSION_KEY)
    } catch {
      // ignora
    }
    const st = stateRef.current
    st.lives = 3
    st.saves = 0
    st.streak = 0
    st.score = 0
    st.wave = 1
    st.particles = []
    setLives(3)
    setSaves(0)
    setStreak(0)
    setScore(0)
    setWave(1)
    queueNextShot(1)
  }, [queueNextShot])

  const advanceAfterResult = useCallback(() => {
    const st = stateRef.current
    if (st.phase !== 'result') return
    if (st.lives <= 0) {
      st.phase = 'game_over'
      setPhase('game_over')
      if (st.score > 0) onFinishScore(st.score)
      return
    }
    const nextWave = 1 + Math.floor(st.saves / 3)
    st.wave = nextWave
    setWave(nextWave)
    queueNextShot(nextWave)
  }, [queueNextShot, onFinishScore])

  // Projeção da perspectiva do goleiro (olhando DE DENTRO do gol para o campo!)
  const projectFromKeeper = (wx: number, wy: number, wz: number) => {
    // Plano da linha do gol (wz = 0) ocupa ~78% da largura e ~62% da altura
    const gr = stateRef.current.goalRect
    const gxCenter = (gr.left + gr.right) * 0.5
    const gWidth = gr.right - gr.left
    const gHeight = gr.bottom - gr.top

    const scaleAtGoalX = gWidth / (GOAL_HALF_W * 2)
    const scaleAtGoalY = gHeight / GOAL_HEIGHT

    // Quanto mais longe (wz > 0), menor em direção ao ponto de fuga (centro do horizonte)
    const vanishY = gr.top + gHeight * 0.36
    const focal = 6.2
    const persp = focal / (focal + Math.max(-0.5, wz))

    const x = gxCenter + wx * scaleAtGoalX * persp
    const yGoal = gr.bottom - wy * scaleAtGoalY
    const y = vanishY + (yGoal - vanishY) * persp
    return { x, y, scale: ((scaleAtGoalX + scaleAtGoalY) * 0.5) * persp }
  }

  // Loop de jogo 60fps
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()

    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000))
      last = ts
      const st = stateRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 22)
      st.excitement = Math.max(0, st.excitement - dt * 0.25)
      st.parryFlash = Math.max(0, st.parryFlash - dt * 3.5)

      const w = window.innerWidth
      const h = window.innerHeight
      st.width = w
      st.height = h
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr
        canvas.height = h * dpr
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      updateParticles(st.particles, dt)

      // Define o quadro do gol em primeiro plano (adaptado para PC e celular!)
      const gr = computeKeeperGoalRect(w, h)
      const gW = gr.right - gr.left
      const gH = gr.bottom - gr.top
      const { left, top, bottom } = gr
      st.goalRect = gr

      // Inclinação suave das luvas conforme velocidade lateral
      const gxVel = (st.gloveX - st.prevGloveX) / dt
      st.prevGloveX = st.gloveX
      st.gloveTilt += (Math.max(-0.32, Math.min(0.32, gxVel * 0.032)) - st.gloveTilt) * Math.min(1, dt * 14)

      // Lógica de tempo do batedor rival
      if (st.phase === 'aiming' && st.ball) {
        st.waitTimer -= dt
        if (st.waitTimer <= 0) {
          st.ball.active = true
          st.phase = 'flying'
          setPhase('flying')
          soundEngine.playKick(st.ball.kickType, false)
        }
      }

      if (st.phase === 'flying' && st.ball) {
        const prevX = st.ball.pos.x
        const prevY = st.ball.pos.y
        const prevZ = st.ball.pos.z
        stepIncomingBall(dt, st.ball, st.wind)
        const b = st.ball
        if (b.blockedByWall) {
          soundEngine.playWallHit(0.9)
          const wp = projectFromKeeper(b.pos.x, b.pos.y, b.wallZ)
          spawnBurst(st.particles, wp.x, wp.y, 14, '#fde047', { speed: 150 })
          st.shake = 7
          setResultBanner({ text: 'NA BARREIRA!', sub: 'Seus zagueiros bloquearam a cobrança!', good: true })
          st.phase = 'result'
          st.resultTimer = 1.15
          setPhase('result')
        }
        // Verifica defesa varrida nos planos z=0.10 e z=0.0 (zero tunneling em chutes rápidos / lag no celular!)
        if (!b.blockedByWall && !b.saved && b.vel.z < 0 && prevZ > -0.25 && b.pos.z <= 0.72) {
          const denom = Math.max(1e-5, prevZ - b.pos.z)
          let hit: 'catch' | 'parry' | 'miss' = 'miss'
          for (const sampleZ of [0.1, 0.0]) {
            const t =
              prevZ > sampleZ && b.pos.z <= sampleZ
                ? Math.max(0, Math.min(1, (prevZ - sampleZ) / denom))
                : b.pos.z <= 0.72 && b.pos.z >= -0.25
                ? 1
                : -1
            if (t < 0) continue
            const samplePos = {
              x: prevX + (b.pos.x - prevX) * t,
              y: prevY + (b.pos.y - prevY) * t,
              z: sampleZ,
            }
            const res = checkGloveSave(samplePos, st.gloveX, st.gloveY, 0.76, 0.54)
            if (res === 'catch') {
              hit = 'catch'
              break
            }
            if (res === 'parry') hit = 'parry'
          }
          if (hit !== 'miss') {
            b.saved = true
            b.saveType = hit
            st.saves++
            st.streak++
            const pts = (hit === 'catch' ? 150 : 100) + st.streak * 25
            st.score += pts
            setSaves(st.saves)
            setStreak(st.streak)
            setScore(st.score)
            st.excitement = 1
            st.parryFlash = 1
            st.shake = hit === 'catch' ? 6 : 10
            const gp = projectFromKeeper(st.gloveX, st.gloveY, 0)
            spawnBurst(st.particles, gp.x, gp.y, 18, hit === 'catch' ? '#4ade80' : '#fde047', { speed: 180 })
            if (hit === 'catch') {
              b.active = false
              st.catchAnim = 1
              soundEngine.playSave(0.9)
              soundEngine.playGoalCheer(false)
              setResultBanner({ text: 'ENCAIXOU!', sub: `+${pts} pts • Defesa firme!`, good: true })
            } else {
              b.vel.x = (b.pos.x >= st.gloveX ? 1 : -1) * 7.5
              b.vel.y = 4.5
              b.vel.z = 8.0
              soundEngine.playSave(1.0)
              soundEngine.playGoalCheer(false)
              setResultBanner({ text: 'ESPALMOU!', sub: `+${pts} pts • Defesaça na ponta da luva!`, good: true })
            }
            if (st.streak % 3 === 0) spawnConfetti2D(st.particles, w, h * 0.3, 30)
            st.phase = 'result'
            st.resultTimer = 1.25
            setPhase('result')
          }
        }

        // Bola passou da linha do gol = GOL DO RIVAL!
        if (b.pos.z <= -0.35 && !b.saved) {
          b.active = false
          st.lives = Math.max(0, st.lives - 1)
          st.streak = 0
          setLives(st.lives)
          setStreak(0)
          st.shake = 10
          soundEngine.playNetSwish()
          soundEngine.playMissGroan()
          setResultBanner({
            text: st.lives <= 0 ? 'FIM DE JOGO!' : 'GOL DO RIVAL!',
            sub: st.lives <= 0 ? `Você defendeu ${st.saves} faltas!` : `${KICK_BADGE_LABELS[b.kickType]} • ${b.speedKmh} km/h`,
            good: false,
          })
          st.phase = 'result'
          st.resultTimer = 1.35
          setPhase('result')
        }
      } else if (st.phase === 'result') {
        if (st.ball && st.ball.active && st.ball.saveType === 'parry') {
          stepIncomingBall(dt, st.ball, st.wind)
        }
        st.resultTimer -= dt
        if (st.resultTimer <= 0) {
          advanceAfterResult()
        }
      }

      // === RENDERIZAÇÃO ===
      const sxShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 2 : 0
      const syShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      ctx.save()
      ctx.translate(sxShake, syShake)

      const horizonY = top + gH * 0.36
      drawOlympicSky(ctx, w, horizonY, 'night', st.time)
      drawOlympicStands(ctx, w, horizonY, 'night', st.time, st.excitement, [
        'MODO GOLEIRO',
        'DEFENDA!',
        country.code,
        'MAGICAL KICKS',
      ])

      // Gramado em perspectiva saindo do gol
      const turf = ctx.createLinearGradient(0, horizonY, 0, h)
      turf.addColorStop(0, '#0d3f1d')
      turf.addColorStop(0.5, '#166534')
      turf.addColorStop(1, '#14532d')
      ctx.fillStyle = turf
      ctx.fillRect(0, horizonY, w, h - horizonY)

      // Faixas do gramado e linhas da grande área
      for (let z = 0; z < 28; z += 4) {
        if ((z / 4) % 2 === 1) {
          const p0 = projectFromKeeper(-18, 0, z)
          const p1 = projectFromKeeper(18, 0, z)
          const p2 = projectFromKeeper(18, 0, z + 4)
          const p3 = projectFromKeeper(-18, 0, z + 4)
          ctx.fillStyle = 'rgba(255,255,255,0.05)'
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.lineTo(p3.x, p3.y)
          ctx.closePath()
          ctx.fill()
        }
      }

      // Linhas brancas da pequena e grande área
      ctx.strokeStyle = 'rgba(255,255,255,0.68)'
      ctx.lineWidth = 2.5
      const drawLine3D = (x1: number, z1: number, x2: number, z2: number) => {
        const a = projectFromKeeper(x1, 0, z1)
        const b = projectFromKeeper(x2, 0, z2)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
      drawLine3D(-9.16, 0, -9.16, 5.5)
      drawLine3D(9.16, 0, 9.16, 5.5)
      drawLine3D(-9.16, 5.5, 9.16, 5.5)
      drawLine3D(-14, 16.5, 14, 16.5)

      // Batedor rival + Barreira sólida com profundidade 3D real!
      if (st.ball) {
        const b = st.ball
        const profile = KICK_PROFILES[b.kickType]

        // 1. Batedor rival atrás da barreira
        const kickerP = projectFromKeeper(b.startX, 0, b.startZ)
        const ks = Math.max(0.28, kickerP.scale * 0.04)
        ctx.fillStyle = '#dc2626'
        ctx.fillRect(kickerP.x - 10 * ks, kickerP.y - 36 * ks, 20 * ks, 24 * ks)
        ctx.fillStyle = '#f8fafc'
        ctx.fillRect(kickerP.x - 9 * ks, kickerP.y - 14 * ks, 18 * ks, 14 * ks)
        ctx.fillStyle = '#e0b08a'
        ctx.beginPath()
        ctx.arc(kickerP.x, kickerP.y - 43 * ks, 8 * ks, 0, Math.PI * 2)
        ctx.fill()

        const drawTrailSegmentRange = (behindWall: boolean) => {
          if (b.trail.length <= 1) return
          ctx.strokeStyle = profile.color
          for (let i = 1; i < b.trail.length; i++) {
            const t0 = b.trail[i - 1]
            const t1 = b.trail[i]
            const midZ = (t0.z + t1.z) * 0.5
            const isBehind = midZ > b.wallZ
            if (isBehind !== behindWall) continue
            const p0 = projectFromKeeper(t0.x, t0.y, t0.z)
            const p1 = projectFromKeeper(t1.x, t1.y, t1.z)
            const ratio = i / b.trail.length
            ctx.globalAlpha = ratio * 0.72
            ctx.lineWidth = Math.max(2, BALL_RADIUS * p1.scale * 1.1 * ratio)
            ctx.beginPath()
            ctx.moveTo(p0.x, p0.y)
            ctx.lineTo(p1.x, p1.y)
            ctx.stroke()
          }
          ctx.globalAlpha = 1
        }

        const drawBallShadow = () => {
          if (st.phase === 'flying' && !b.saved) {
            const eta = Math.max(0, Math.min(1, 1 - b.pos.z / Math.max(1, b.startZ)))
            const shadowP = projectFromKeeper(b.pos.x, 0, b.pos.z)
            ctx.fillStyle = 'rgba(0,0,0,0.42)'
            ctx.beginPath()
            ctx.ellipse(shadowP.x, shadowP.y, Math.max(4, BALL_RADIUS * shadowP.scale * (1 + eta * 0.2)), 4, 0, 0, Math.PI * 2)
            ctx.fill()
          }
        }

        const drawBallNow = () => {
          if (st.catchAnim === 0) {
            const bp = projectFromKeeper(b.pos.x, b.pos.y, b.pos.z)
            const r = Math.max(6, BALL_RADIUS * bp.scale)
            drawSoccerBall(ctx, bp.x, bp.y, r, b.rotAngle)
          }
        }

        const ballBehindWall = b.pos.z > b.wallZ

        // 2. Rastro + bola quando ainda estão ATRÁS da barreira
        drawTrailSegmentRange(true)
        if (ballBehindWall) {
          drawBallShadow()
          drawBallNow()
        }

        // 3. BARREIRA SÓLIDA E OPACA (esconde o batedor e a saída da bola até passar por cima/lado/baixo!)
        if (b.wallCount > 0) {
          const jerseys = [4, 5, 2, 8, 6]
          const firstX = b.wallX - ((b.wallCount - 1) / 2) * 0.62
          const lastX = b.wallX + ((b.wallCount - 1) / 2) * 0.62
          const sprayA = projectFromKeeper(firstX - 0.35, 0, b.wallZ)
          const sprayB = projectFromKeeper(lastX + 0.35, 0, b.wallZ)
          ctx.save()
          ctx.strokeStyle = 'rgba(255,255,255,0.58)'
          ctx.lineWidth = Math.max(2, sprayA.scale * 0.06)
          ctx.setLineDash([7, 5])
          ctx.beginPath()
          ctx.moveTo(sprayA.x, sprayA.y)
          ctx.lineTo(sprayB.x, sprayB.y)
          ctx.stroke()
          ctx.restore()

          for (let wi = 0; wi < b.wallCount; wi++) {
            const ox = (wi - (b.wallCount - 1) / 2) * 0.62
            const dx = b.wallX + ox
            const groundP = projectFromKeeper(dx, 0, b.wallZ)
            const feetP = projectFromKeeper(dx, b.wallJumpY, b.wallZ)
            const headP = projectFromKeeper(dx, b.wallJumpY + 1.84, b.wallZ)
            const defH = Math.max(26, feetP.y - headP.y)
            const defW = defH * 0.31

            // Sombra no gramado
            ctx.fillStyle = `rgba(0,0,0,${Math.max(0.18, 0.42 - b.wallJumpY * 0.25)})`
            ctx.beginPath()
            ctx.ellipse(groundP.x, groundP.y, defW * 0.56, Math.max(3, defW * 0.14), 0, 0, Math.PI * 2)
            ctx.fill()

            const fx = feetP.x
            const fy = feetP.y

            // Chuteiras e pernas
            ctx.fillStyle = '#0f172a'
            ctx.fillRect(fx - defW * 0.34, fy - defH * 0.43, defW * 0.27, defH * 0.43)
            ctx.fillRect(fx + defW * 0.07, fy - defH * 0.43, defW * 0.27, defH * 0.43)
            // Meiões
            ctx.fillStyle = country.secondary
            ctx.fillRect(fx - defW * 0.34, fy - defH * 0.24, defW * 0.27, defH * 0.2)
            ctx.fillRect(fx + defW * 0.07, fy - defH * 0.24, defW * 0.27, defH * 0.2)

            // Calção
            ctx.fillStyle = '#0f172a'
            ctx.beginPath()
            ctx.roundRect(fx - defW * 0.46, fy - defH * 0.56, defW * 0.92, defH * 0.18, defW * 0.12)
            ctx.fill()

            // Camisa da barreira (cores do seu país, totalmente opaca!)
            ctx.fillStyle = country.primary
            ctx.beginPath()
            ctx.roundRect(fx - defW * 0.54, fy - defH * 0.85, defW * 1.08, defH * 0.35, defW * 0.16)
            ctx.fill()
            ctx.strokeStyle = 'rgba(15,23,42,0.55)'
            ctx.lineWidth = 1.5
            ctx.stroke()

            // Faixa nos ombros
            ctx.fillStyle = country.secondary
            ctx.fillRect(fx - defW * 0.52, fy - defH * 0.83, defW * 0.2, defH * 0.12)
            ctx.fillRect(fx + defW * 0.32, fy - defH * 0.83, defW * 0.2, defH * 0.12)

            // Número nas costas (visão do goleiro!)
            ctx.fillStyle = country.primary === '#f8fafc' || country.primary === '#facc15' ? '#0f172a' : '#f8fafc'
            ctx.font = `900 ${Math.max(8, Math.round(defH * 0.13))}px "Chakra Petch", sans-serif`
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(String(jerseys[wi % jerseys.length]), fx, fy - defH * 0.68)

            // Cabeça e cabelo
            ctx.fillStyle = '#d8a47c'
            ctx.beginPath()
            ctx.arc(fx, fy - defH * 0.92, defH * 0.088, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#1c1917'
            ctx.beginPath()
            ctx.arc(fx, fy - defH * 0.945, defH * 0.085, Math.PI, Math.PI * 2)
            ctx.fill()
          }
        }

        // 4. Rastro + bola DEPOIS que emergem à frente da barreira rumo às luvas!
        drawTrailSegmentRange(false)
        if (!ballBehindWall) {
          drawBallShadow()
          drawBallNow()
        }
      }

      // Moldura branca do gol (primeiro plano!)
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)'
      ctx.lineWidth = 10
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(left, bottom)
      ctx.lineTo(left, top)
      ctx.lineTo(left + gW, top)
      ctx.lineTo(left + gW, bottom)
      ctx.stroke()

      // Desenha AS DUAS LUVINHAS DO GOLEIRO!
      const gloveScreen = projectFromKeeper(st.gloveX, st.gloveY, 0)
      const gloveScale = w < h ? Math.max(0.76, Math.min(1.16, gW / 500)) : Math.max(0.78, Math.min(1.22, gW / 760))
      if (w < h) {
        ctx.save()
        ctx.strokeStyle = st.parryFlash > 0.1 ? 'rgba(253, 224, 71, 0.7)' : 'rgba(163, 230, 53, 0.32)'
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(gloveScreen.x, gloveScreen.y, 44 * gloveScale, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      drawKeeperGloves(
        ctx,
        gloveScreen.x,
        gloveScreen.y,
        gloveScale,
        st.gloveTilt,
        country.primary,
        st.parryFlash > 0.1,
        st.catchAnim > 0
      )

      if (st.catchAnim > 0) {
        drawSoccerBall(ctx, gloveScreen.x, gloveScreen.y, 26 * gloveScale, st.time * 0.6)
      }

      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [advanceAfterResult, country.code, country.primary, country.secondary])

  // Movimento 1:1 com mouse (PC) e arraste com offset pro dedo não cobrir as luvas (Celular!)
  const updateGlovesFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const touchLift = e.pointerType === 'touch' ? 52 : 0
    const py = e.clientY - rect.top - touchLift

    const gr = st.goalRect
    const uX = (px - gr.left) / Math.max(1, gr.right - gr.left)
    const uY = (gr.bottom - py) / Math.max(1, gr.bottom - gr.top)

    st.gloveX = Math.max(-GOAL_HALF_W + 0.25, Math.min(GOAL_HALF_W - 0.25, (uX * 2 - 1) * GOAL_HALF_W))
    st.gloveY = Math.max(0.24, Math.min(GOAL_HEIGHT - 0.14, uY * GOAL_HEIGHT))
  }

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ cursor: 'none' }}
        onPointerMove={updateGlovesFromPointer}
        onPointerDown={(e) => {
          soundEngine.unlock()
          try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
          updateGlovesFromPointer(e)
          if (phase === 'result') advanceAfterResult()
        }}
      />

      {/* Topbar */}
      <div className="oh-event-header-float">
        <div className="oh-event-left oh-pointer">
          <button className="oh-btn-ghost oh-glass" onClick={clearAndBackToMenu} style={{ padding: '7px 11px' }}>
            <ArrowLeft size={15} />
          </button>
          <button className="oh-btn-ghost oh-glass" onClick={clearAndBackToHub} style={{ padding: '7px 11px' }}>
            {country.flag}
          </button>
        </div>

        <div className="oh-gk-stats oh-glass">
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <Shield size={13} color="#a3e635" /> <strong>{saves}</strong>
          </span>
          <span className="oh-target-pill gold">🔥<strong>{streak}</strong></span>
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

      {/* Vento + Tipo de chute rival */}
      {phase !== 'intro' && phase !== 'game_over' && (
        <div className="oh-float-hud">
          <div className="oh-pill-box oh-glass">
            {(() => {
              const wk = Math.round(wind.speed * 3.6)
              const wc = wk >= 25 ? '#f87171' : wk >= 12 ? '#fbbf24' : '#38bdf8'
              return (
                <>
                  <span className="on-wind-compass" style={{ borderColor: `${wc}aa` }}>
                    <ArrowRight
                      size={12}
                      strokeWidth={2.8}
                      style={{ color: wc, transform: `rotate(${90 - wind.angleDeg}deg)` }}
                    />
                  </span>
                  <WindIcon size={14} color={wc} /> <strong>{wk} km/h</strong>
                </>
              )
            })()}
          </div>
          <div
            className="oh-pill-box oh-glass"
            style={{ borderColor: KICK_PROFILES[activeKick].color, color: KICK_PROFILES[activeKick].accent, fontWeight: 800 }}
          >
            {KICK_BADGE_LABELS[activeKick]}
          </div>
          <div className="oh-pill-box oh-glass">
            Nível <strong>{wave}</strong>
            {wave >= 2 && (() => {
              const sc = getGoalkeeperSpeedScale(wave)
              return (
                <span style={{ color: sc >= 1.7 ? '#f87171' : '#fbbf24', fontWeight: 800, marginLeft: 4 }}>
                  • ⚡ {sc.toFixed(2)}×
                </span>
              )
            })()}
          </div>
        </div>
      )}

      {/* Intro */}
      {phase === 'intro' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">Modo Goleiro</div>
          <p className="oh-res-note">
            Mova as <strong>duas luvinhas</strong> com o <strong>mouse</strong> (no PC) ou <strong>dedo</strong> (no celular) para encaixar ou espalmar as faltas!
          </p>
          <button className="oh-primary-btn" onClick={startGame}>
            Entrar no Gol
          </button>
        </div>
      )}

      {/* Callout rápido de defesa/gol */}
      {phase === 'result' && resultBanner && (
        <div className="oh-big-flash" style={{ color: resultBanner.good ? '#4ade80' : '#f87171', textAlign: 'center' }}>
          <div>{resultBanner.text}</div>
          <div style={{ fontSize: 15, color: '#f8fafc', marginTop: 4 }}>{resultBanner.sub}</div>
        </div>
      )}

      {/* Game Over */}
      {phase === 'game_over' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={48} color="#fde047" />
          <div className="oh-res-big good">{score} pts</div>
          <p className="oh-res-note">
            Você fez <strong>{saves} defesas</strong> e chegou ao nível <strong>{wave}</strong>! Pontuação enviada ao Hub Olímpico.
          </p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={startGame}>
              <RotateCcw size={16} /> Jogar de Novo
            </button>
            <button className="oh-btn-ghost" onClick={clearAndBackToMenu}>Menu Futebol</button>
          </div>
        </div>
      )}
    </div>
  )
}

function drawSoccerBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save()
  ctx.translate(x, y)
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.7, '#e2e8f0')
  grad.addColorStop(1, '#64748b')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.clip()
  ctx.rotate(rot)
  ctx.fillStyle = '#0f172a'
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.24, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.restore()
}

function drawKeeperGloves(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tilt: number,
  accent: string,
  flash: boolean,
  catching: boolean
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.scale(scale, scale)

  const spread = catching ? 20 : 28
  const palmColor = flash ? '#fef08a' : '#f8fafc'
  const gripColor = flash ? '#fde047' : '#a3e635'

  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(side * spread, 0)
    ctx.scale(side, 1)

    // Sombra suave
    ctx.fillStyle = 'rgba(0,0,0,0.34)'
    ctx.beginPath()
    ctx.roundRect(-14, -20, 32, 46, 12)
    ctx.fill()

    // Dedos (4)
    ctx.fillStyle = palmColor
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 2
    const fX = [-12, -4, 4, 12]
    const fH = [22, 26, 25, 20]
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.roundRect(fX[i] - 3.5, -28 - (fH[i] - 20) * 0.5, 7.5, fH[i], 4)
      ctx.fill()
      ctx.stroke()
    }

    // Polegar apontando para dentro
    ctx.save()
    ctx.translate(-15, -2)
    ctx.rotate(-0.55)
    ctx.beginPath()
    ctx.roundRect(-4.5, -14, 9, 18, 4.5)
    ctx.fill()
    ctx.stroke()
    ctx.restore()

    // Palma principal
    ctx.fillStyle = palmColor
    ctx.beginPath()
    ctx.roundRect(-16, -16, 32, 34, 9)
    ctx.fill()
    ctx.stroke()

    // Área aderente verde-limão
    ctx.fillStyle = gripColor
    ctx.beginPath()
    ctx.roundRect(-11, -11, 22, 22, 6)
    ctx.fill()

    // Munhequeira com cor do país
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(-14, 16, 28, 12, 4)
    ctx.fill()
    ctx.stroke()

    ctx.restore()
  }

  ctx.restore()
}
