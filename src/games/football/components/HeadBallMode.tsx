import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import {
  chooseHeadBallAiInput,
  getGoalHeightForTeam,
  HB_GOAL_H,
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
import { drawHeadBallArena, drawHeadBallBall, drawProHeadBallPlayer } from '../game/headBallRenderer'
import { HeadBallVfxSystem } from '../game/headBallVfx'
import { CountryFlag } from '../../../shared/CountryFlag'
import { COUNTRIES } from '../../../shared/countries'
import { LandscapeGuard, requestLandscapeMode, trySoftLockLandscape } from '../../../shared/LandscapeGuard'
import { drawOlympicSky, drawOlympicStands } from '../../../shared/stadiumRenderer'
import type { Country } from '../../../shared/types'

interface HeadBallModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishScore: (score: number) => void
  forcedRival?: Country
  aiDifficulty?: number
  matchDurationSec?: number
  stageBadge?: string
  autoStart?: boolean
  onMatchEnd?: (res: { won: boolean; goalsFor: number; goalsAgainst: number; score: number }) => void
}

type HbPhase = 'intro' | 'playing' | 'goal_pause' | 'finished'

const FREEZE_DURATION_MS = 2600
const BIG_GOAL_DURATION_MS = 6000

function pickRival(code: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== code)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

interface PlayerAnimState {
  wasOnGround: boolean
  wasFrozen: boolean
  squashX: number
  squashY: number
}

export function HeadBallMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishScore,
  forcedRival,
  aiDifficulty = 0.72,
  matchDurationSec = 60,
  stageBadge,
  autoStart = false,
  onMatchEnd,
}: HeadBallModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => forcedRival ?? pickRival(country.code))
  const [phase, setPhase] = useState<HbPhase>('intro')
  const [scoreA, setScoreA] = useState(0)
  const [scoreB, setScoreB] = useState(0)
  const [timeLeft, setTimeLeft] = useState(matchDurationSec)
  const [isGoldenGoal, setIsGoldenGoal] = useState(false)
  const [goalBanner, setGoalBanner] = useState<string | null>(null)
  const [powerToast, setPowerToast] = useState<string | null>(null)
  const [cooldownRatio, setCooldownRatio] = useState(0)
  const [cooldownLeft, setCooldownLeft] = useState(0)

  const inputRef = useRef<HeadBallInput>({ move: 0, jump: false, kick: false })
  const reportedRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)
  const vfxRef = useRef<HeadBallVfxSystem>(new HeadBallVfxSystem())

  useEffect(() => {
    trySoftLockLandscape()
  }, [])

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
    lastScorer: null as 'A' | 'B' | null,
    goalPause: 0,
    powerCooldownUntil: 0,
    bigGoalForTeam: null as 'A' | 'B' | null,
    bigGoalUntil: 0,
    goalHeightA: HB_GOAL_H,
    goalHeightB: HB_GOAL_H,
    netShakeA: 0,
    netShakeB: 0,
    goalFlash: 0,
    players: [
      { id: 'me', team: 'A', x: 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: 1, kickTimer: 0, frozenUntil: 0, fireReady: false },
      { id: 'ai', team: 'B', x: HB_W - 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: -1, kickTimer: 0, frozenUntil: 0, fireReady: false },
    ] as HeadBallEntity[],
    anim: {
      me: { wasOnGround: true, wasFrozen: false, squashX: 1, squashY: 1 },
      ai: { wasOnGround: true, wasFrozen: false, squashX: 1, squashY: 1 },
    } as Record<string, PlayerAnimState>,
    ball: { x: HB_W * 0.5, y: 170, vx: 0, vy: 0, rot: 0, isFire: false } as HeadBallBall,
    trail: [] as Array<{ x: number; y: number }>,
    shake: 0,
    lastUiUpdate: 0,
  })

  const resetPositions = () => {
    const st = stRef.current
    st.players[0] = { id: 'me', team: 'A', x: 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: 1, kickTimer: 0, frozenUntil: 0, fireReady: false }
    st.players[1] = { id: 'ai', team: 'B', x: HB_W - 240, y: HB_GROUND_Y - HB_HEAD_R, vx: 0, vy: 0, facing: -1, kickTimer: 0, frozenUntil: 0, fireReady: false }
    st.anim.me = { wasOnGround: true, wasFrozen: false, squashX: 1, squashY: 1 }
    st.anim.ai = { wasOnGround: true, wasFrozen: false, squashX: 1, squashY: 1 }
    st.ball = { x: HB_W * 0.5, y: 165, vx: 0, vy: 0, rot: 0, isFire: false }
    st.trail = []
    st.bigGoalForTeam = null
    st.lastScorer = null
  }

  const startGame = useCallback(() => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    const isMobileTouch =
      (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) &&
      Math.min(window.innerWidth, window.innerHeight) <= 760
    if (isMobileTouch) {
      void requestLandscapeMode()
    }
    reportedRef.current = false
    setRival(forcedRival ?? pickRival(country.code))
    const st = stRef.current
    st.scoreA = 0
    st.scoreB = 0
    st.timeLeft = matchDurationSec
    st.isGoldenGoal = false
    st.powerCooldownUntil = 0
    st.goalHeightA = HB_GOAL_H
    st.goalHeightB = HB_GOAL_H
    st.netShakeA = 0
    st.netShakeB = 0
    st.goalFlash = 0
    vfxRef.current.clear()
    resetPositions()
    setScoreA(0)
    setScoreB(0)
    setTimeLeft(matchDurationSec)
    setIsGoldenGoal(false)
    setGoalBanner(null)
    setCooldownLeft(0)
    setCooldownRatio(0)
    st.phase = 'playing'
    setPhase('playing')
  }, [country.code, forcedRival, matchDurationSec])

  useEffect(() => {
    if (autoStart) startGame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, forcedRival?.code])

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
      vfxRef.current.emitKickImpact(st.players[0].x, st.players[0].y, st.players[0].facing, true)
      showToast('🔥 SUPER CHUTE PRONTO!')
    } else if (power === 'freeze') {
      st.players[1].frozenUntil = now + FREEZE_DURATION_MS
      st.anim.ai.wasFrozen = true
      vfxRef.current.emitFreezeCast(st.players[0].x, st.players[0].y - 6, st.players[1].x, st.players[1].y - 6)
      showToast('❄️ RIVAL CONGELADO!')
    } else {
      st.bigGoalForTeam = 'B'
      st.bigGoalUntil = now + BIG_GOAL_DURATION_MS
      st.netShakeB = 0.85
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
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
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
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
      last = now
      const st = stRef.current
      const vfx = vfxRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 24)
      st.netShakeA = Math.max(0, st.netShakeA - dt * 1.45)
      st.netShakeB = Math.max(0, st.netShakeB - dt * 1.45)
      st.goalFlash = Math.max(0, st.goalFlash - dt * 1.8)

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth || window.innerWidth
      const h = canvas.clientHeight || window.innerHeight
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      vfx.update(dt)

      // Interpolação suave da altura dos gols (efeito elástico no Gol Gigante!)
      const targetHA = getGoalHeightForTeam('A', st.bigGoalForTeam, st.bigGoalUntil, now)
      const targetHB = getGoalHeightForTeam('B', st.bigGoalForTeam, st.bigGoalUntil, now)
      st.goalHeightA += (targetHA - st.goalHeightA) * Math.min(1, dt * 8.5)
      st.goalHeightB += (targetHB - st.goalHeightB) * Math.min(1, dt * 8.5)

      if (st.phase === 'playing') {
        if (!st.isGoldenGoal) {
          st.timeLeft = Math.max(0, st.timeLeft - dt)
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

        // Atualiza UI de relógio e cooldown a ~15Hz
        if (now - st.lastUiUpdate > 65) {
          st.lastUiUpdate = now
          setTimeLeft(Math.ceil(st.timeLeft))
          const remMs = Math.max(0, st.powerCooldownUntil - now)
          setCooldownLeft(Math.ceil(remMs / 1000))
          setCooldownRatio(remMs / HB_POWER_COOLDOWN_MS)
        }

        const aiInp = chooseHeadBallAiInput(st.players[1], st.ball, aiDifficulty)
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
              vfx.emitKickImpact(st.ball.x, st.ball.y, st.ball.vx >= 0 ? 1 : -1, isFire)
              if (isFire) st.shake = 9
            },
            onBounce: (intensity) => {
              if (intensity > 0.35) soundEngine.playTick(280 + intensity * 180)
            },
            onPost: () => {
              soundEngine.playPostClang(0.8)
              vfx.emitPostSparks(st.ball.x, st.ball.y)
              if (st.ball.x < HB_W * 0.5) st.netShakeA = Math.max(st.netShakeA, 0.7)
              else st.netShakeB = Math.max(st.netShakeB, 0.7)
              st.shake = 6
            },
          }
        )

        // Rastro suave da bola + brasas quando em chamas
        st.trail.push({ x: st.ball.x, y: st.ball.y })
        if (st.trail.length > 14) st.trail.shift()
        if (st.ball.isFire) {
          vfx.emitFireTrail(st.ball.x, st.ball.y, st.ball.vx, st.ball.vy)
        }

        if (scoredBy) {
          st.lastScorer = scoredBy
          st.goalFlash = 1
          st.shake = 12
          if (scoredBy === 'A') {
            st.scoreA += 1
            st.netShakeB = 1
            setScoreA(st.scoreA)
            soundEngine.playNetSwish()
            soundEngine.playGoalCheer(true)
            setGoalBanner('GOLAÇO!')
          } else {
            st.scoreB += 1
            st.netShakeA = 1
            setScoreB(st.scoreB)
            soundEngine.playNetSwish()
            soundEngine.playMissGroan()
            setGoalBanner('GOL DO RIVAL')
          }
          vfx.emitGoalCelebration(st.ball.x, st.ball.y, scoredBy)

          if (st.isGoldenGoal) {
            st.phase = 'finished'
            setPhase('finished')
            if (!reportedRef.current) {
              reportedRef.current = true
              onFinishScore(st.scoreA * 400 + (scoredBy === 'A' ? 950 : 0))
            }
          } else {
            st.phase = 'goal_pause'
            st.goalPause = 1.5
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

      // Squash & stretch + detecção de salto/pouso/descongelamento
      for (const p of st.players) {
        const a = st.anim[p.id]
        const onGround = p.y >= HB_GROUND_Y - HB_HEAD_R - 2.5
        if (a.wasOnGround && !onGround && p.vy < -180) {
          a.squashX = 0.84
          a.squashY = 1.2
          vfx.emitJumpDust(p.x, HB_GROUND_Y)
        } else if (!a.wasOnGround && onGround) {
          a.squashX = 1.24
          a.squashY = 0.78
          vfx.emitLandDust(p.x, HB_GROUND_Y)
        }
        a.wasOnGround = onGround
        a.squashX += (1 - a.squashX) * Math.min(1, dt * 11)
        a.squashY += (1 - a.squashY) * Math.min(1, dt * 11)

        const isFrozen = now < p.frozenUntil
        if (a.wasFrozen && !isFrozen) {
          vfx.emitIceShatter(p.x, p.y - 4)
        }
        a.wasFrozen = isFrozen
      }

      // === RENDERIZAÇÃO TELA CHEIA REAL (ZERO BORDAS MORTAS) ===
      const playableH = h <= 560 ? HB_GROUND_Y + 34 : HB_H
      const scale = Math.min(w / HB_W, Math.max(0.25, h / playableH))
      const ox = (w - HB_W * scale) * 0.5
      const oy = h - playableH * scale
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.4 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0

      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#07111f'
      ctx.fillRect(0, 0, w, h)

      const horizonY = Math.max(60, oy + HB_GROUND_Y * scale)
      drawOlympicSky(ctx, w, horizonY, 'night', st.time)
      drawOlympicStands(ctx, w, horizonY, 'night', st.time, 0.45 + st.goalFlash * 0.5, [
        'HEAD BALL',
        country.code,
        'VS',
        rival.code,
      ])
      ctx.fillStyle = '#14532d'
      ctx.fillRect(0, horizonY, w, Math.max(0, h - horizonY))

      ctx.save()
      ctx.translate(ox + sx, oy + sy)
      ctx.scale(scale, scale)

      const activeBigGoal = st.bigGoalForTeam && now < st.bigGoalUntil ? st.bigGoalForTeam : null
      drawHeadBallArena(ctx, {
        leftCode: country.code,
        rightCode: rival.code,
        goalHeightA: st.goalHeightA,
        goalHeightB: st.goalHeightB,
        bigGoalTeam: activeBigGoal,
        netShakeA: st.netShakeA,
        netShakeB: st.netShakeB,
        goalFlash: st.goalFlash,
        time: st.time,
        bannerText: st.isGoldenGoal ? 'GOL DE OURO' : 'HEAD BALL PRO',
      })

      if (activeBigGoal) {
        const remRatio = Math.max(0, Math.min(1, (st.bigGoalUntil - now) / BIG_GOAL_DURATION_MS))
        vfx.drawBigGoalAura(
          ctx,
          activeBigGoal,
          activeBigGoal === 'A' ? st.goalHeightA : st.goalHeightB,
          remRatio,
          st.time
        )
      }

      // Personagens com auras de fogo / prisão de cristal de gelo
      for (let idx = 0; idx < st.players.length; idx++) {
        const p = st.players[idx]
        const a = st.anim[p.id]
        const isMe = idx === 0
        const cInfo = isMe ? country : rival
        const frozen = now < p.frozenUntil

        if (p.fireReady) {
          vfx.drawFireAura(ctx, p.x, p.y - 4, st.time)
        }

        drawProHeadBallPlayer(ctx, {
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          facing: p.facing,
          primary: cInfo.primary,
          secondary: cInfo.secondary,
          kickTimer: p.kickTimer,
          frozen,
          fireReady: p.fireReady,
          celebrating: st.phase === 'goal_pause' && st.lastScorer === p.team,
          ballX: st.ball.x,
          ballY: st.ball.y,
          time: st.time,
          slot: idx,
          squashX: a.squashX,
          squashY: a.squashY,
        })

        if (frozen) {
          const remainRatio = Math.max(0, Math.min(1, (p.frozenUntil - now) / FREEZE_DURATION_MS))
          vfx.drawIceCrystalPrison(ctx, p.x, p.y - 4, HB_HEAD_R + 7, remainRatio, st.time)
        }
      }

      // Bola com cauda de fogo/velocidade + partículas
      drawHeadBallBall(ctx, {
        x: st.ball.x,
        y: st.ball.y,
        vx: st.ball.vx,
        vy: st.ball.vy,
        rot: st.ball.rot,
        isFire: st.ball.isFire,
        time: st.time,
        trail: st.trail,
      })

      vfx.draw(ctx)
      ctx.restore()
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
          {stageBadge && <span className="oh-target-pill" style={{ color: '#fde047' }}>{stageBadge}</span>}
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CountryFlag code={country.code} size={20} /> <strong>{scoreA}</strong></span>
          <span className="oh-target-pill" style={{ color: isGoldenGoal ? '#facc15' : '#38bdf8' }}>
            {isGoldenGoal ? '⚡ OURO' : `${timeLeft}s`}
          </span>
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><strong>{scoreB}</strong> <CountryFlag code={rival.code} size={20} /></span>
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
              <span className="hb-pw-fill" style={{ width: `${Math.round(cooldownRatio * 100)}%` }} />
              🔥 Super {cooldownLeft > 0 ? `${cooldownLeft}s` : ''}
            </button>
            <button
              type="button"
              disabled={cooldownLeft > 0}
              className={`hb-pw-btn ${cooldownLeft === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#38bdf8' }}
              onClick={() => activatePower('freeze')}
            >
              <span className="hb-pw-fill" style={{ width: `${Math.round(cooldownRatio * 100)}%` }} />
              ❄️ Gelo
            </button>
            <button
              type="button"
              disabled={cooldownLeft > 0}
              className={`hb-pw-btn ${cooldownLeft === 0 ? 'ready' : ''}`}
              style={{ ['--pw-col' as string]: '#facc15' }}
              onClick={() => activatePower('big_goal')}
            >
              <span className="hb-pw-fill" style={{ width: `${Math.round(cooldownRatio * 100)}%` }} />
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
          <p className="oh-res-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <CountryFlag code={country.code} size={22} /> <strong>{scoreA}</strong> × <strong>{scoreB}</strong> <CountryFlag code={rival.code} size={22} />
          </p>
          <div className="oh-btn-row">
            {onMatchEnd ? (
              <button
                className="oh-primary-btn"
                onClick={() =>
                  onMatchEnd({
                    won: scoreA > scoreB,
                    goalsFor: scoreA,
                    goalsAgainst: scoreB,
                    score: scoreA * 400 + (scoreA > scoreB ? 900 : 0),
                  })
                }
              >
                Continuar na Copa →
              </button>
            ) : (
              <>
                <button className="oh-primary-btn" onClick={startGame}>
                  <RotateCcw size={16} /> Revanche
                </button>
                <button className="oh-btn-ghost" onClick={onBackToFootball}>← Futebol</button>
              </>
            )}
          </div>
        </div>
      )}
      <LandscapeGuard required onExit={onBackToFootball} />
    </div>
  )
}
