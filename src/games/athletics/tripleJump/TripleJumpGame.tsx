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
import { simulateTripleJump, type TripleJumpResult } from './physics'

interface TripleJumpGameProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBack: () => void
  onComplete: (bestDistance: number) => void
}

type Phase = 'ready' | 'run' | 'hop' | 'step' | 'jump' | 'flying' | 'result' | 'summary'

const TJ_SESSION_KEY = 'hub-olimpico-triplejump-session-v1'

interface SavedTJSession {
  attempt: number
  marks: Array<number | 'X'>
  windMs: number
}

function loadTJSession(): SavedTJSession | null {
  try {
    const raw = localStorage.getItem(TJ_SESSION_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as Partial<SavedTJSession>
    if (typeof p.attempt !== 'number' || !Array.isArray(p.marks)) return null
    return {
      attempt: Math.max(1, Math.min(3, p.attempt)),
      marks: p.marks,
      windMs: typeof p.windMs === 'number' ? p.windMs : 0,
    }
  } catch {
    return null
  }
}

export function TripleJumpGame({ country, muted, onToggleMute, onBack, onComplete }: TripleJumpGameProps) {
  const initialSession = useRef<SavedTJSession | null>(loadTJSession())
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [attempt, setAttempt] = useState(initialSession.current?.attempt ?? 1)
  const [marks, setMarks] = useState<Array<number | 'X'>>(initialSession.current?.marks ?? [])
  const [windMs, setWindMs] = useState<number>(
    () => initialSession.current?.windMs ?? Math.round((Math.random() * 3.6 - 1.8) * 10) / 10
  )
  const [phase, setPhase] = useState<Phase>('ready')
  const [liveAng, setLiveAng] = useState(18)
  const [hopAng, setHopAng] = useState(18)
  const [stepAng, setStepAng] = useState(20)
  const [jumpAng, setJumpAng] = useState(26)
  const [runInfo, setRunInfo] = useState({ speed: 0, board: 16 })
  const [lastResult, setLastResult] = useState<TripleJumpResult | null>(null)

  const stateRef = useRef({
    phase: 'ready' as Phase,
    runX: -16,
    speed: 0,
    angle: 18,
    angleDir: 1,
    hopAng: 18,
    stepAng: 20,
    jumpAng: 26,
    boardOffset: 0,
    windMs,
    result: null as TripleJumpResult | null,
    flightProgress: 0,
    camX: -6,
    excitement: 0,
    shake: 0,
    time: 0,
    runStartTime: 0,
    particles: [] as StageParticle[],
    width: 1200,
    height: 700,
  })

  const startRun = useCallback(() => {
    olympicAudio.unlock()
    const st = stateRef.current
    if (st.phase !== 'ready') return
    st.phase = 'run'
    st.runX = -16
    st.speed = 3.8
    st.runStartTime = performance.now()
    setPhase('run')
    olympicAudio.playTick(620)
  }, [])

  const triggerStep = useCallback(() => {
    olympicAudio.unlock()
    const st = stateRef.current
    if (st.phase === 'ready') {
      startRun()
    } else if (st.phase === 'run') {
      st.boardOffset = -st.runX
      st.angle = 13
      st.angleDir = 1
      st.phase = 'hop'
      setPhase('hop')
      olympicAudio.playTick(700)
    } else if (st.phase === 'hop') {
      st.hopAng = Math.round(st.angle)
      setHopAng(st.hopAng)
      st.angle = 14
      st.angleDir = 1
      st.phase = 'step'
      setPhase('step')
      olympicAudio.playTick(790)
    } else if (st.phase === 'step') {
      st.stepAng = Math.round(st.angle)
      setStepAng(st.stepAng)
      st.angle = 18
      st.angleDir = 1
      st.phase = 'jump'
      setPhase('jump')
      olympicAudio.playTick(870)
    } else if (st.phase === 'jump') {
      st.jumpAng = Math.round(st.angle)
      setJumpAng(st.jumpAng)
      const res = simulateTripleJump({
        runSpeed: Math.max(6.8, st.speed),
        boardOffsetM: st.boardOffset,
        hopAngleDeg: st.hopAng,
        stepAngleDeg: st.stepAng,
        jumpAngleDeg: st.jumpAng,
        windMs: st.windMs,
      })
      st.result = res
      st.flightProgress = 0
      st.phase = 'flying'
      setLastResult(res)
      setPhase('flying')
      olympicAudio.playWhoosh()
    }
  }, [startRun])

  const nextAttempt = useCallback(() => {
    if (attempt >= 3) {
      const valid = marks.filter((m): m is number => typeof m === 'number')
      const best = valid.length > 0 ? Math.max(...valid) : 0
      setPhase('summary')
      stateRef.current.phase = 'summary'
      if (best > 0) {
        olympicAudio.playMedalFanfare()
        spawnConfetti2D(stateRef.current.particles, stateRef.current.width, stateRef.current.height * 0.34, 60)
        onComplete(best)
      }
      return
    }
    const nw = Math.round((Math.random() * 3.6 - 1.8) * 10) / 10
    setWindMs(nw)
    stateRef.current.windMs = nw
    stateRef.current.runX = -16
    stateRef.current.speed = 0
    stateRef.current.camX = -6
    stateRef.current.result = null
    stateRef.current.phase = 'ready'
    setAttempt((a) => a + 1)
    setRunInfo({ speed: 0, board: 16 })
    setLastResult(null)
    setPhase('ready')
  }, [attempt, marks, onComplete])

  useEffect(() => {
    try {
      if (phase === 'summary') {
        localStorage.removeItem(TJ_SESSION_KEY)
      } else {
        localStorage.setItem(TJ_SESSION_KEY, JSON.stringify({ attempt, marks, windMs }))
      }
    } catch {
      // ignora
    }
  }, [attempt, marks, windMs, phase])

  const handleBack = useCallback(() => {
    try {
      localStorage.removeItem(TJ_SESSION_KEY)
    } catch {
      // ignora
    }
    onBack()
  }, [onBack])

  const restartAll = useCallback(() => {
    try {
      localStorage.removeItem(TJ_SESSION_KEY)
    } catch {
      // ignora
    }
    const nw = Math.round((Math.random() * 3.6 - 1.8) * 10) / 10
    setAttempt(1)
    setMarks([])
    setWindMs(nw)
    stateRef.current.windMs = nw
    stateRef.current.runX = -16
    stateRef.current.speed = 0
    stateRef.current.camX = -6
    stateRef.current.result = null
    stateRef.current.phase = 'ready'
    setLastResult(null)
    setRunInfo({ speed: 0, board: 16 })
    setPhase('ready')
  }, [])

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        if (stateRef.current.phase === 'result') nextAttempt()
        else if (stateRef.current.phase === 'summary') restartAll()
        else triggerStep()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && stateRef.current.phase === 'run' && stateRef.current.runX > -12) triggerStep()
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [triggerStep, nextAttempt, restartAll])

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
        setRunInfo({ speed: Math.round(st.speed * 10) / 10, board: Math.round(-st.runX * 100) / 100 })
        if (st.runX > 0.5) {
          const res = simulateTripleJump({
            runSpeed: st.speed,
            boardOffsetM: -st.runX,
            hopAngleDeg: 18,
            stepAngleDeg: 20,
            jumpAngleDeg: 26,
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
      } else if (st.phase === 'hop' || st.phase === 'step' || st.phase === 'jump') {
        const minA = st.phase === 'jump' ? 16 : 11
        const maxA = st.phase === 'jump' ? 35 : 30
        st.angle += st.angleDir * dt * 26
        if (st.angle >= maxA) { st.angle = maxA; st.angleDir = -1 }
        else if (st.angle <= minA) { st.angle = minA; st.angleDir = 1 }
        setLiveAng(Math.round(st.angle))
      } else if (st.phase === 'flying' && st.result) {
        st.flightProgress += dt * 0.62
        if (st.flightProgress >= 1) {
          st.flightProgress = 1
          st.phase = 'result'
          setPhase('result')
          setMarks((m) => [...m, st.result!.foul ? 'X' : st.result!.totalDist])
          const groundY = h * 0.74
          const pxPerM = Math.min(34, Math.max(22, w / 34))
          const landSX = w * 0.44 + (st.result.totalDist - st.camX) * pxPerM
          spawnBurst(st.particles, landSX, groundY, 26, '#e5c07b', { speed: 145, upBias: 120, size: 5.5 })
          if (st.result.foul) {
            olympicAudio.playFoulBuzzer()
            st.shake = 7
          } else {
            olympicAudio.playSandLand()
            st.shake = 6
            if (st.result.totalDist >= 17.2) {
              st.excitement = 1
              olympicAudio.playCrowdCheer()
              spawnConfetti2D(st.particles, w, h * 0.34, 38)
            }
          }
        }
      }

      const groundY = h * 0.74
      const pxPerM = Math.min(34, Math.max(22, w / 34))
      const targetCam = st.phase === 'run' || st.phase === 'ready' ? st.runX + 8 : 9.4
      st.camX += (targetCam - st.camX) * Math.min(1, dt * 5)
      const toSX = (wx: number) => w * 0.44 + (wx - st.camX) * pxPerM
      const toSY = (wy: number) => groundY - wy * pxPerM

      const sxShake = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 2 : 0
      ctx.save()
      ctx.translate(sxShake, 0)

      drawOlympicSky(ctx, w, groundY, 'sunset', st.time)
      drawOlympicStands(ctx, w, groundY, 'sunset', st.time, st.excitement, [
        'SALTO TRIPLO',
        'HOP • STEP • JUMP',
        'OR 18.09m',
        'CAIXA DE AREIA',
      ])

      const sandX = toSX(12.2)
      ctx.fillStyle = '#b94338'
      ctx.fillRect(0, groundY, Math.max(0, sandX), h - groundY)
      const sandGrad = ctx.createLinearGradient(0, groundY, 0, h)
      sandGrad.addColorStop(0, '#e2c288')
      sandGrad.addColorStop(1, '#c9a363')
      ctx.fillStyle = sandGrad
      ctx.fillRect(Math.max(0, sandX), groundY, w - Math.max(0, sandX), h - groundY)

      const bx = toSX(0)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(bx - 16, groundY, 16, 16)
      ctx.fillStyle = '#ef4444'
      ctx.fillRect(bx, groundY, 8, 16)

      const mList = [
        { m: 16.6, lbl: '🥉 16.60', c: '#cd7f32' },
        { m: 17.25, lbl: '🥈 17.25', c: '#f8fafc' },
        { m: 17.75, lbl: '🥇 17.75', c: '#fde047' },
        { m: 18.09, lbl: 'OR 18.09', c: '#f43f5e' },
      ]
      ctx.font = '800 11px "Chakra Petch", sans-serif'
      ctx.textAlign = 'center'
      for (const mk of mList) {
        const sx = toSX(mk.m)
        ctx.strokeStyle = mk.c
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.moveTo(sx, groundY)
        ctx.lineTo(sx, groundY + 42)
        ctx.stroke()
        ctx.fillStyle = '#0f172a'
        ctx.fillText(mk.lbl, sx, groundY + 56)
      }

      let axWorld = st.runX
      let ayWorld = 0
      if ((st.phase === 'flying' || st.phase === 'result') && st.result) {
        const allPts = st.result.arcs.flatMap((a) => a.points.map((p) => ({ ...p, phase: a.phase })))
        const maxIdx = Math.max(1, Math.floor(allPts.length * st.flightProgress))
        const colors: Record<string, string> = { hop: '#38bdf8', step: '#f59e0b', jump: '#10b981' }
        for (let i = 1; i < maxIdx; i++) {
          ctx.strokeStyle = colors[allPts[i].phase]
          ctx.lineWidth = 4
          ctx.beginPath()
          ctx.moveTo(toSX(allPts[i - 1].x), toSY(allPts[i - 1].y))
          ctx.lineTo(toSX(allPts[i].x), toSY(allPts[i].y))
          ctx.stroke()
        }
        const cur = allPts[Math.min(allPts.length - 1, maxIdx - 1)]
        axWorld = cur.x
        ayWorld = cur.y
      }

      const ax = toSX(axWorld)
      const ay = toSY(ayWorld)

      if (st.phase === 'hop' || st.phase === 'step' || st.phase === 'jump') {
        const color = st.phase === 'hop' ? '#38bdf8' : st.phase === 'step' ? '#f59e0b' : '#10b981'
        const rad = (-st.angle * Math.PI) / 180
        ctx.save()
        ctx.strokeStyle = 'rgba(255,255,255,0.28)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(ax, ay - 20, 108, (-36 * Math.PI) / 180, (-10 * Math.PI) / 180)
        ctx.stroke()
        ctx.strokeStyle = color
        ctx.lineWidth = 4
        ctx.setLineDash([6, 6])
        ctx.beginPath()
        ctx.moveTo(ax, ay - 20)
        ctx.lineTo(ax + Math.cos(rad) * 118, ay - 20 + Math.sin(rad) * 118)
        ctx.stroke()
        ctx.setLineDash([])

        const lx = ax + Math.cos(rad) * 145
        const ly = ay - 20 + Math.sin(rad) * 145
        ctx.fillStyle = 'rgba(10,17,32,0.88)'
        ctx.beginPath()
        ctx.roundRect(lx - 48, ly - 14, 96, 28, 999)
        ctx.fill()
        ctx.fillStyle = color
        ctx.font = '800 12px "Chakra Petch", sans-serif'
        ctx.fillText(`${st.phase.toUpperCase()} ${Math.round(st.angle)}°`, lx, ly + 4)
        ctx.restore()
      }

      drawArticulatedAthlete(ctx, {
        x: ax,
        y: ay,
        groundY,
        scale: 1.0,
        primary: country.primary,
        secondary: country.secondary,
        accent: country.accent,
        pose:
          st.phase === 'run'
            ? 'run'
            : st.phase === 'flying'
            ? 'jump'
            : st.phase === 'result' && st.result && !st.result.foul && st.result.totalDist >= 17.2
            ? 'celebrate'
            : 'idle',
        time: st.time,
        highlight: st.phase === 'ready',
      })

      drawWindStreaks(ctx, w, h, st.windMs, st.time)
      drawParticles2D(ctx, st.particles)
      ctx.restore()
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.primary, country.secondary, country.accent])

  const valid = marks.filter((m): m is number => typeof m === 'number')
  const best = valid.length > 0 ? Math.max(...valid) : 0

  return (
    <div className="oh-full-game">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        onPointerDown={() => {
          const st = stateRef.current
          if (st.phase === 'run' && performance.now() - st.runStartTime <= 120) return
          triggerStep()
        }}
        onPointerUp={() => {
          const st = stateRef.current
          if (st.phase === 'run' && performance.now() - st.runStartTime >= 240) triggerStep()
        }}
      />

      <EventHeader meta={SPORTS.triple_jump} country={country} muted={muted} onBack={handleBack} onToggleMute={onToggleMute} />

      <div className="oh-float-hud">
        <div className="oh-pill-box oh-glass">
          <Wind size={14} color="#38bdf8" /> <strong>{windMs >= 0 ? `+${windMs.toFixed(1)}` : windMs.toFixed(1)} m/s</strong>
        </div>
        <div className="oh-pill-box oh-glass">
          Salto <strong>{attempt}/3</strong> • Melhor: <strong style={{ color: '#fde047' }}>{best > 0 ? `${best.toFixed(2)}m` : '—'}</strong>
        </div>
      </div>

      {(phase === 'ready' || phase === 'run' || phase === 'hop' || phase === 'step' || phase === 'jump') && (
        <div className="oh-float-tip oh-glass">
          {phase === 'ready' && 'TOQUE OU SEGURE NA TELA PARA CORRER'}
          {phase === 'run' && `TOQUE / SOLTE NA TÁBUA BRANCA • ${runInfo.board.toFixed(2)}m`}
          {phase === 'hop' && `TOQUE P/ 1º HOP (${liveAng}°) • IDEAL 15-21°`}
          {phase === 'step' && `TOQUE P/ 2º STEP (${liveAng}°) • IDEAL 17-23°`}
          {phase === 'jump' && `TOQUE P/ 3º JUMP (${liveAng}°) • IDEAL 23-30°`}
        </div>
      )}

      {phase === 'result' && lastResult && (
        <div className="oh-center-banner oh-glass">
          <div className={`oh-res-big ${lastResult.foul ? 'foul' : 'good'}`}>
            {lastResult.foul ? 'QUEIMOU (X)' : `${lastResult.totalDist.toFixed(2)}m`}
          </div>
          <div className={`oh-tactic-pill ${lastResult.rating}`}>{lastResult.tacticalTitle}</div>
          <p className="oh-res-note">{lastResult.tacticalNote}</p>
          <div className="oh-res-meta">
            <span style={{ color: '#38bdf8' }}>Hop {lastResult.hopDist.toFixed(2)}m ({hopAng}°)</span> •{' '}
            <span style={{ color: '#f59e0b' }}>Step {lastResult.stepDist.toFixed(2)}m ({stepAng}°)</span> •{' '}
            <span style={{ color: '#10b981' }}>Jump {lastResult.jumpDist.toFixed(2)}m ({jumpAng}°)</span>
          </div>
          <button className="oh-primary-btn" onClick={nextAttempt}>
            {attempt >= 3 ? 'Resultado Final' : 'Próximo Salto'} <ChevronRight size={17} />
          </button>
        </div>
      )}

      {phase === 'summary' && (
        <div className="oh-center-banner oh-glass">
          <div className="oh-res-big good">{best > 0 ? `${best.toFixed(2)}m` : 'Sem Marca'}</div>
          <p className="oh-res-note">Melhor salto registrado no Quadro de Medalhas!</p>
          <div className="oh-btn-row">
            <button className="oh-primary-btn" onClick={restartAll}><RotateCcw size={16} /> Jogar de Novo</button>
            <button className="oh-btn-ghost" onClick={handleBack}>Hub</button>
          </div>
        </div>
      )}

      <div className="oh-float-dock oh-glass">
        <div className="oh-dock-pills">
          <span className="oh-dock-chip" style={{ borderColor: '#38bdf8' }}>Hop: {hopAng}°</span>
          <span className="oh-dock-chip" style={{ borderColor: '#f59e0b' }}>Step: {stepAng}°</span>
          <span className="oh-dock-chip" style={{ borderColor: '#10b981' }}>Jump: {jumpAng}°</span>
        </div>
        {(phase === 'ready' || phase === 'run' || phase === 'hop' || phase === 'step' || phase === 'jump') && (
          <button
            className="oh-primary-btn"
            style={{ padding: '6px 14px', fontSize: 11.5 }}
            onClick={triggerStep}
          >
            {phase === 'ready' ? 'Correr' : phase === 'run' ? 'Impulsionar!' : 'Saltar!'}
          </button>
        )}
      </div>
    </div>
  )
}
