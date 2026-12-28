import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, RotateCcw, Wind } from 'lucide-react'
import { EventHeader } from '../../../components/EventHeader'
import { olympicAudio } from '../../../shared/audio'
import { SPORTS } from '../../../shared/sports'
import {
  drawArticulatedAthlete,
  drawOlympicSky,
  drawOlympicStands,
  drawParticles2D,
  drawWindStreaks,
  spawnBurst,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'
import { JAVELIN_GRIPS, simulateJavelinThrow, type JavelinGrip, type JavelinResult } from './physics'

interface JavelinGameProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBack: () => void
  onComplete: (bestDistance: number) => void
}

type Phase = 'ready' | 'run' | 'aim' | 'flying' | 'result' | 'summary'

const JAVELIN_SESSION_KEY = 'hub-olimpico-javelin-session-v1'

interface SavedJavelinSession {
  attempt: number
  marks: Array<number | 'X'>
  grip: JavelinGrip
  windMs: number
}

function loadJavelinSession(): SavedJavelinSession | null {
  try {
    const raw = localStorage.getItem(JAVELIN_SESSION_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<SavedJavelinSession>
    if (typeof p.attempt !== 'number' || !Array.isArray(p.marks)) return null
    return {
      attempt: Math.max(1, Math.min(3, p.attempt)),
      marks: p.marks,
      grip: p.grip === 'power' || p.grip === 'pierce' ? p.grip : 'aero',
      windMs: typeof p.windMs === 'number' ? p.windMs : 0,
    }
  } catch {
    return null
  }
}

export function JavelinGame({ country, muted, onToggleMute, onBack, onComplete }: JavelinGameProps) {
  const initialSession = useRef<SavedJavelinSession | null>(loadJavelinSession())
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [attempt, setAttempt] = useState(initialSession.current?.attempt ?? 1)
  const [marks, setMarks] = useState<Array<number | 'X'>>(initialSession.current?.marks ?? [])
  const [grip, setGrip] = useState<JavelinGrip>(initialSession.current?.grip ?? 'aero')
  const [windMs, setWindMs] = useState<number>(
    () => initialSession.current?.windMs ?? Math.round((Math.random() * 6.4 - 3.2) * 10) / 10
  )
  const [phase, setPhase] = useState<Phase>('ready')
  const [lastResult, setLastResult] = useState<JavelinResult | null>(null)
  const [aimPreview, setAimPreview] = useState({ angle: 35, nose: 3 })
  const [runInfo, setRunInfo] = useState({ speed: 0, line: 18 })

  const stateRef = useRef({
    phase: 'ready' as Phase,
    runX: -18,
    speed: 0,
    grip: 'aero' as JavelinGrip,
    windMs,
    aimAngle: 35,
    aimNose: 3,
    aimSweepDir: 1,
    dragging: false,
    flightT: 0,
    result: null as JavelinResult | null,
    camX: -8,
    excitement: 0,
    shake: 0,
    time: 0,
    runStartTime: 0,
    particles: [] as StageParticle[],
    stuck: false,
    width: 1200,
    height: 700,
  })

  useEffect(() => {
    stateRef.current.grip = grip
  }, [grip])

  useEffect(() => {
    stateRef.current.windMs = windMs
  }, [windMs])

  useEffect(() => {
    try {
      if (phase === 'summary') {
        localStorage.removeItem(JAVELIN_SESSION_KEY)
      } else {
        localStorage.setItem(
          JAVELIN_SESSION_KEY,
          JSON.stringify({ attempt, marks, grip, windMs })
        )
      }
    } catch {
      // ignora
    }
  }, [attempt, marks, grip, windMs, phase])

  const handleBack = useCallback(() => {
    try {
      localStorage.removeItem(JAVELIN_SESSION_KEY)
    } catch {
      // ignora
    }
    onBack()
  }, [onBack])

  const startRun = useCallback(() => {
    olympicAudio.unlock()
    const st = stateRef.current
    if (st.phase !== 'ready') return
    st.phase = 'run'
    st.runX = -18
    st.speed = 3.6
    st.stuck = false
    st.runStartTime = performance.now()
    setPhase('run')
    olympicAudio.playTick(620)
  }, [])

  const stopRunToAim = useCallback(() => {
    const st = stateRef.current
    if (st.phase !== 'run') return
    st.phase = 'aim'
    st.aimAngle = 35
    st.aimNose = st.windMs < -1 ? 3 : 2
    st.dragging = false
    setPhase('aim')
    olympicAudio.playTick(760)
  }, [])

  const launchJavelin = useCallback((angleDeg?: number, noseDeg?: number) => {
    const st = stateRef.current
    if (st.phase !== 'aim') return
    const finalAngle = Math.max(18, Math.min(50, angleDeg ?? st.aimAngle))
    const finalNose = Math.max(-7, Math.min(11, noseDeg ?? st.aimNose))
    const res = simulateJavelinThrow({
      grip: st.grip,
      runSpeed: Math.max(6.2, st.speed),
      foulDistance: -st.runX,
      releaseAngleDeg: finalAngle,
      noseOffsetDeg: finalNose,
      windMs: st.windMs,
    })
    st.aimAngle = finalAngle
    st.aimNose = finalNose
    setAimPreview({ angle: Math.round(finalAngle), nose: Math.round(finalNose) })
    st.result = res
    st.flightT = 0
    st.stuck = false
    st.phase = 'flying'
    setLastResult(res)
    setPhase('flying')
    if (res.foul) olympicAudio.playFoulBuzzer()
    else {
      olympicAudio.playWhoosh()
      st.shake = 5
    }
  }, [])

  const nextAttempt = useCallback(() => {
    if (attempt >= 3) {
      const valid = marks.filter((m): m is number => typeof m === 'number')
      const best = valid.length > 0 ? Math.max(...valid) : 0
      setPhase('summary')
      stateRef.current.phase = 'summary'
      if (best > 0) {
        olympicAudio.playMedalFanfare()
        spawnConfetti2D(stateRef.current.particles, stateRef.current.width, stateRef.current.height * 0.35, 65)
        onComplete(best)
      }
      return
    }
    const nw = Math.round((Math.random() * 6.8 - 3.4) * 10) / 10
    setWindMs(nw)
    stateRef.current.windMs = nw
    stateRef.current.runX = -18
    stateRef.current.speed = 0
    stateRef.current.camX = -8
    stateRef.current.result = null
    stateRef.current.stuck = false
    stateRef.current.phase = 'ready'
    setAttempt((a) => a + 1)
    setRunInfo({ speed: 0, line: 18 })
    setLastResult(null)
    setPhase('ready')
  }, [attempt, marks, onComplete])

  const restartAll = useCallback(() => {
    try {
      localStorage.removeItem(JAVELIN_SESSION_KEY)
    } catch {
      // ignora
    }
    const nw = Math.round((Math.random() * 6.8 - 3.4) * 10) / 10
    setAttempt(1)
    setMarks([])
    setWindMs(nw)
    stateRef.current.windMs = nw
    stateRef.current.runX = -18
    stateRef.current.speed = 0
    stateRef.current.camX = -8
    stateRef.current.result = null
    stateRef.current.stuck = false
    stateRef.current.phase = 'ready'
    setLastResult(null)
    setRunInfo({ speed: 0, line: 18 })
    setPhase('ready')
  }, [])

  // Atalhos de teclado (Espaço segurar/clicar + 1-3 empunhadura)
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        const ph = stateRef.current.phase
        if (ph === 'ready') startRun()
        else if (ph === 'run') stopRunToAim()
        else if (ph === 'aim') launchJavelin()
        else if (ph === 'result') nextAttempt()
        else if (ph === 'summary') restartAll()
      } else if (e.key === '1') setGrip('aero')
      else if (e.key === '2') setGrip('power')
      else if (e.key === '3') setGrip('pierce')
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && stateRef.current.phase === 'run' && stateRef.current.runX > -15) {
        stopRunToAim()
      }
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [startRun, stopRunToAim, launchJavelin, nextAttempt, restartAll])

  // Loop Canvas Full-Viewport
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
      st.excitement = Math.max(0, st.excitement - dt * 0.25)
      st.shake = Math.max(0, st.shake - dt * 18)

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

      if (st.phase === 'run') {
        st.speed = Math.min(10.55, st.speed + dt * 4.5)
        st.runX += st.speed * dt
        setRunInfo({ speed: Math.round(st.speed * 10) / 10, line: Math.round(-st.runX * 100) / 100 })
        if (Math.random() < dt * 18) {
          const groundY = h * 0.72
          const scale = Math.min(12.5, Math.max(8, w / 92))
          const ax = w * 0.34 + (st.runX - st.camX) * scale
          spawnBurst(st.particles, ax - 6, groundY - 2, 1, 'rgba(255,255,255,0.45)', { speed: 45, upBias: 20, size: 3.5, gravity: 120 })
        }
        if (st.runX > 0.6) {
          const res = simulateJavelinThrow({
            grip: st.grip,
            runSpeed: st.speed,
            foulDistance: -st.runX,
            releaseAngleDeg: 35,
            noseOffsetDeg: 3,
            windMs: st.windMs,
          })
          st.result = res
          st.phase = 'result'
          setLastResult(res)
          setMarks((m) => [...m, 'X'])
          setPhase('result')
          olympicAudio.playFoulBuzzer()
          st.shake = 8
        }
      } else if (st.phase === 'aim' && !st.dragging) {
        // Oscilação suave só se o jogador não estiver arrastando diretamente
        st.aimAngle += st.aimSweepDir * dt * 24
        if (st.aimAngle >= 48) { st.aimAngle = 48; st.aimSweepDir = -1 }
        else if (st.aimAngle <= 22) { st.aimAngle = 22; st.aimSweepDir = 1 }
        setAimPreview({ angle: Math.round(st.aimAngle), nose: Math.round(st.aimNose) })
      } else if (st.phase === 'flying' && st.result) {
        st.flightT += dt * 1.15
        if (st.flightT >= st.result.flightTime) {
          st.flightT = st.result.flightTime
          st.phase = 'result'
          st.stuck = true
          setPhase('result')
          setMarks((m) => [...m, st.result!.foul ? 'X' : st.result!.distance])
          const groundY = h * 0.72
          const scale = Math.min(12.5, Math.max(8, w / 92))
          const lastPt = st.result.points[st.result.points.length - 1]
          const landX = w * 0.34 + (lastPt.x - st.camX) * scale
          spawnBurst(st.particles, landX, groundY, 18, '#22c55e', { speed: 120, upBias: 110, size: 5 })
          if (st.result.foul) {
            olympicAudio.playFoulBuzzer()
            st.shake = 7
          } else {
            olympicAudio.playThud(0.85)
            st.shake = 6
            if (st.result.distance >= 84) {
              st.excitement = 1
              olympicAudio.playCrowdCheer()
              spawnConfetti2D(st.particles, w, h * 0.32, 34)
            }
          }
        }
      }

      // Câmera dinâmica com shake
      let targetCamX = -6
      if (st.phase === 'run' || st.phase === 'aim') targetCamX = st.runX + 10
      else if ((st.phase === 'flying' || st.phase === 'result') && st.result) {
        const cur = st.result.points.find((p) => p.t >= st.flightT) ?? st.result.points[st.result.points.length - 1]
        targetCamX = Math.max(10, cur.x - 4)
      }
      st.camX += (targetCamX - st.camX) * Math.min(1, dt * 6.5)

      const sxShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 2 : 0
      const syShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      ctx.save()
      ctx.translate(sxShake, syShake)

      const groundY = h * 0.72
      const scale = Math.min(12.5, Math.max(8, w / 92))
      const toSX = (wx: number) => w * 0.34 + (wx - st.camX) * scale
      const toSY = (wy: number) => groundY - wy * scale

      drawOlympicSky(ctx, w, groundY, 'day', st.time)
      drawOlympicStands(
        ctx,
        w,
        groundY,
        'day',
        st.time,
        st.excitement,
        ['DARDO OLÍMPICO', 'RECORDE 90.57m', 'AERODINÂMICA', 'LEIA O VENTO', 'FINAL'],
        st.camX * 22
      )

      // Pista e gramado
      const lineX = toSX(0)
      ctx.fillStyle = '#b94338'
      ctx.fillRect(0, groundY, Math.max(0, lineX), h - groundY)
      const grass = ctx.createLinearGradient(0, groundY, 0, h)
      grass.addColorStop(0, '#166534')
      grass.addColorStop(1, '#14532d')
      ctx.fillStyle = grass
      ctx.fillRect(Math.max(0, lineX), groundY, w - Math.max(0, lineX), h - groundY)
      for (let m = 0; m < 105; m += 10) {
        if ((m / 10) % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.065)'
          ctx.fillRect(toSX(m), groundY, 10 * scale, h - groundY)
        }
      }

      // Bandeira de vento perto da linha de 0m
      const fx = lineX - 18
      if (fx > -30 && fx < w + 30) {
        ctx.strokeStyle = '#f8fafc'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(fx, groundY)
        ctx.lineTo(fx, groundY - 62)
        ctx.stroke()
        const wDir = Math.sign(st.windMs) || 1
        const wLen = 14 + Math.min(28, Math.abs(st.windMs) * 7)
        const wave = Math.sin(st.time * (5 + Math.abs(st.windMs) * 2)) * 5
        ctx.fillStyle = st.windMs < 0 ? '#38bdf8' : '#4ade80'
        ctx.beginPath()
        ctx.moveTo(fx, groundY - 62)
        ctx.lineTo(fx + wDir * wLen, groundY - 56 + wave)
        ctx.lineTo(fx, groundY - 46)
        ctx.closePath()
        ctx.fill()
      }

      // Linhas de distância
      const marksList = [
        { m: 60, c: 'rgba(255,255,255,0.55)', lbl: '60m' },
        { m: 70, c: 'rgba(255,255,255,0.55)', lbl: '70m' },
        { m: 78, c: '#fb923c', lbl: '🥉 78m' },
        { m: 84, c: '#e2e8f0', lbl: '🥈 84m' },
        { m: 89, c: '#fde047', lbl: '🥇 89m' },
        { m: 90.57, c: '#f43f5e', lbl: 'OR 90.57m' },
      ]
      ctx.font = '700 12px "Chakra Petch", sans-serif'
      ctx.textAlign = 'center'
      for (const dm of marksList) {
        const sx = toSX(dm.m)
        if (sx < -50 || sx > w + 50) continue
        ctx.strokeStyle = dm.c
        ctx.lineWidth = dm.m >= 78 ? 3 : 1.5
        ctx.beginPath()
        ctx.moveTo(sx, groundY)
        ctx.lineTo(sx, groundY + 58)
        ctx.stroke()
        ctx.fillStyle = dm.c
        ctx.fillText(dm.lbl, sx, groundY + 74)
      }

      // Linha branca de falta (0m) + área vermelha
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(lineX - 4, groundY, 8, h - groundY)
      ctx.fillStyle = 'rgba(239,68,68,0.4)'
      ctx.fillRect(lineX + 4, groundY, 10, h - groundY)

      // Atleta articulado
      const ax = toSX(st.runX)
      const athletePose =
        st.phase === 'run'
          ? 'run'
          : st.phase === 'aim'
          ? 'throw'
          : st.phase === 'result' && st.result && !st.result.foul && st.result.distance >= 84
          ? 'celebrate'
          : 'idle'

      drawArticulatedAthlete(ctx, {
        x: ax,
        y: groundY,
        groundY,
        scale: 1.08,
        primary: country.primary,
        secondary: country.secondary,
        accent: country.accent,
        pose: athletePose,
        time: st.time,
        highlight: st.phase === 'ready' || st.phase === 'aim',
      })

      // Guia visual gigante de mira no céu durante `aim`
      if (st.phase === 'aim') {
        const ox = ax + 8
        const oy = groundY - 46
        const arcR = 135
        ctx.save()
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(ox, oy, arcR, (-50 * Math.PI) / 180, (-18 * Math.PI) / 180)
        ctx.stroke()

        // Vetor de lançamento
        const rad = (-st.aimAngle * Math.PI) / 180
        ctx.strokeStyle = '#38bdf8'
        ctx.lineWidth = 3.5
        ctx.setLineDash([7, 7])
        ctx.beginPath()
        ctx.moveTo(ox, oy)
        ctx.lineTo(ox + Math.cos(rad) * (arcR + 18), oy + Math.sin(rad) * (arcR + 18))
        ctx.stroke()
        ctx.setLineDash([])

        // Dardo na mão com inclinação do bico
        drawJavelinSprite(ctx, ox, oy, (-(st.aimAngle + st.aimNose) * Math.PI) / 180, 38)

        // Etiqueta compacta junto ao arco
        const lx = ox + Math.cos(rad) * (arcR + 46)
        const ly = oy + Math.sin(rad) * (arcR + 46)
        ctx.fillStyle = 'rgba(10,17,32,0.86)'
        ctx.beginPath()
        ctx.roundRect(lx - 58, ly - 15, 116, 30, 999)
        ctx.fill()
        ctx.fillStyle = '#fde047'
        ctx.font = '800 12px "Chakra Petch", sans-serif'
        ctx.fillText(`${Math.round(st.aimAngle)}° • BICO ${st.aimNose >= 0 ? '+' : ''}${Math.round(st.aimNose)}°`, lx, ly + 4)
        ctx.restore()
      } else if (st.phase === 'ready' || st.phase === 'run') {
        drawJavelinSprite(ctx, ax + 6, groundY - 48, (-28 * Math.PI) / 180, 34)
      }

      // Trilha e dardo voando
      if ((st.phase === 'flying' || st.phase === 'result') && st.result) {
        const pts = st.result.points.filter((p) => p.t <= st.flightT)
        if (pts.length > 1) {
          ctx.strokeStyle = st.result.foul ? '#f43f5e' : st.result.stalled ? '#fb923c' : '#38bdf8'
          ctx.lineWidth = 4
          ctx.beginPath()
          pts.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(toSX(p.x), toSY(p.y))
            else ctx.lineTo(toSX(p.x), toSY(p.y))
          })
          ctx.stroke()
        }
        const cur = pts[pts.length - 1] ?? st.result.points[0]
        drawJavelinSprite(ctx, toSX(cur.x), toSY(cur.y), (-cur.pitchDeg * Math.PI) / 180, 38)
      }

      drawWindStreaks(ctx, w, h, st.windMs, st.time)
      drawParticles2D(ctx, st.particles)
      ctx.restore()

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.primary, country.secondary, country.accent])

  // Ponteiro direto no canvas: funciona tanto TOQUE-TOQUE quanto SEGURAR-E-SOLTAR!
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    olympicAudio.unlock()
    const st = stateRef.current
    if (st.phase === 'ready') startRun()
    else if (st.phase === 'run' && performance.now() - st.runStartTime > 120) stopRunToAim()
    else if (st.phase === 'aim') {
      st.dragging = true
      updateAimFromPointer(e)
    }
  }

  const updateAimFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current
    if (st.phase !== 'aim') return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const touchLift = e.pointerType === 'touch' ? 30 : 0
    const py = e.clientY - rect.top - touchLift
    const w = st.width
    const h = st.height
    const scale = Math.min(12.5, Math.max(8, w / 92))
    const ox = w * 0.34 + (st.runX - st.camX) * scale + 8
    const oy = h * 0.72 - 46
    const dx = Math.max(20, px - ox)
    const dy = oy - py
    const deg = Math.max(18, Math.min(50, (Math.atan2(dy, dx) * 180) / Math.PI))
    const dist = Math.hypot(dx, dy)
    const nose = Math.max(-5, Math.min(9, (dist - 125) / 16))
    st.aimAngle = deg
    st.aimNose = nose
    setAimPreview({ angle: Math.round(deg), nose: Math.round(nose) })
  }

  const handlePointerUp = () => {
    const st = stateRef.current
    if (st.phase === 'run' && performance.now() - st.runStartTime >= 240) stopRunToAim()
    else if (st.phase === 'aim' && st.dragging) {
      st.dragging = false
      launchJavelin()
    }
  }

  const validMarks = marks.filter((m): m is number => typeof m === 'number')
  const bestMark = validMarks.length > 0 ? Math.max(...validMarks) : 0

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={(e) => stateRef.current.dragging && updateAimFromPointer(e)}
        onPointerUp={handlePointerUp}
      />

      <EventHeader meta={SPORTS.javelin} country={country} muted={muted} onBack={handleBack} onToggleMute={onToggleMute} />

      {/* HUD flutuante leve */}
      <div className="oh-float-hud">
        <div className="oh-pill-box oh-glass">
          <Wind size={15} color={windMs < 0 ? '#38bdf8' : '#4ade80'} />
          <strong>{windMs < 0 ? `${Math.abs(windMs).toFixed(1)} m/s contra` : `${windMs.toFixed(1)} m/s favor`}</strong>
        </div>
        <div className="oh-pill-box oh-glass">
          Lanç. <strong>{attempt}/3</strong> • Melhor: <strong style={{ color: '#fde047' }}>{bestMark > 0 ? `${bestMark.toFixed(2)}m` : '—'}</strong>
        </div>
      </div>

      {/* Dica visual curta por fase */}
      {(phase === 'ready' || phase === 'run' || phase === 'aim') && (
        <div className="oh-float-tip oh-glass">
          {phase === 'ready' && 'TOQUE OU SEGURE NA TELA PARA CORRER'}
          {phase === 'run' && `TOQUE / SOLTE PERTO DE 0.00m • LINHA: ${runInfo.line.toFixed(2)}m`}
          {phase === 'aim' && `ARRASTE E SOLTE PARA LANÇAR • ${aimPreview.angle}° (BICO ${aimPreview.nose >= 0 ? '+' : ''}${aimPreview.nose}°)`}
        </div>
      )}

      {phase === 'result' && lastResult && (
        <div className="oh-center-banner oh-glass">
          <div className={`oh-res-big ${lastResult.foul ? 'foul' : 'good'}`}>
            {lastResult.foul ? 'QUEIMOU (X)' : `${lastResult.distance.toFixed(2)}m`}
          </div>
          <div className={`oh-tactic-pill ${lastResult.rating}`}>{lastResult.tacticalTitle}</div>
          <p className="oh-res-note">{lastResult.tacticalNote}</p>
          <button className="oh-primary-btn" onClick={nextAttempt}>
            {attempt >= 3 ? 'Ver Resultado Final' : 'Próximo Lançamento'} <ChevronRight size={17} />
          </button>
        </div>
      )}

      {phase === 'summary' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">{bestMark > 0 ? `${bestMark.toFixed(2)}m` : 'Sem Marca'}</div>
          <p className="oh-res-note">Marca enviada ao Quadro de Medalhas para {country.flag} {country.name}!</p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={restartAll}><RotateCcw size={16} /> Jogar de Novo</button>
            <button className="oh-btn-ghost" onClick={handleBack}>Hub</button>
          </div>
        </div>
      )}

      {/* Dock flutuante inferior */}
      <div className="oh-float-dock oh-glass">
        <div className="oh-dock-pills">
          {(['aero', 'power', 'pierce'] as JavelinGrip[]).map((g) => (
            <button
              key={g}
              className={`oh-dock-chip ${grip === g ? 'active' : ''}`}
              onClick={() => setGrip(g)}
              disabled={phase !== 'ready'}
              title={JAVELIN_GRIPS[g].hint}
            >
              <span>{JAVELIN_GRIPS[g].name}</span>
            </button>
          ))}
        </div>
        {(phase === 'ready' || phase === 'run' || phase === 'aim') && (
          <button
            className="oh-primary-btn"
            style={{ padding: '6px 14px', fontSize: 11.5 }}
            onClick={() => {
              if (phase === 'ready') startRun()
              else if (phase === 'run') stopRunToAim()
              else if (phase === 'aim') launchJavelin()
            }}
          >
            {phase === 'ready' ? 'Correr' : phase === 'run' ? 'Parar!' : 'Lançar!'}
          </button>
        )}
      </div>
    </div>
  )
}

function drawJavelinSprite(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, halfLen: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rad)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.moveTo(-halfLen, 0)
  ctx.lineTo(halfLen, 0)
  ctx.stroke()
  ctx.fillStyle = '#fde047'
  ctx.beginPath()
  ctx.moveTo(halfLen + 9, 0)
  ctx.lineTo(halfLen - 2, -4)
  ctx.lineTo(halfLen - 2, 4)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#0284c7'
  ctx.fillRect(-4, -3, 9, 6)
  ctx.restore()
}
