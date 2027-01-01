import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import {
  applyShotPower,
  BUTTON_SOCCER_POWERS,
  chooseAiMove,
  createInitialPowerCounts,
  createKickoffBoard,
  createPowerRuntime,
  GOAL_DEPTH,
  MAX_POWER_CHARGES,
  MAX_PULL_DIST,
  MAX_SHOT_SPEED,
  PITCH_H,
  PITCH_W,
  resolveFrozenCapAfterShot,
  restoreCapSizes,
  spawnMidfieldOrb,
  stepButtonSoccer,
  type ActivePowerRuntime,
  type ButtonSoccerOrb,
  type ButtonSoccerPower,
  type ButtonSoccerPowerCounts,
  type CapPiece,
  type TableBall,
} from '../game/buttonSoccerPhysics'
import {
  drawButtonSoccerTable,
  drawProButtonCap,
  drawProPowerOrb,
  drawProSlingshotAim,
  drawProTableBall,
} from '../game/buttonSoccerRenderer'
import { ButtonSoccerVfxSystem } from '../game/buttonSoccerVfx'
import { CountryFlag } from '../../../shared/CountryFlag'
import { COUNTRIES } from '../../../shared/countries'
import {
  drawParticles2D,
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
  forcedRival?: Country
  aiDifficulty?: number
  stageBadge?: string
  autoStart?: boolean
  onMatchEnd?: (res: { won: boolean; goalsFor: number; goalsAgainst: number; score: number }) => void
}

type BsPhase = 'intro' | 'aim' | 'ai_think' | 'moving' | 'goal_pause' | 'finished'

const WIN_GOALS = 3

function pickRival(playerCode: string): Country {
  const pool = COUNTRIES.filter((c) => c.code !== playerCode)
  return pool[Math.floor(Math.random() * pool.length)] ?? COUNTRIES[0]
}

function getPowerMeta(power: ButtonSoccerPower | null) {
  return BUTTON_SOCCER_POWERS.find((p) => p.id === power) ?? null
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
  forcedRival,
  aiDifficulty = 0.66,
  stageBadge,
  autoStart = false,
  onMatchEnd,
}: ButtonSoccerModeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [rival, setRival] = useState<Country>(() => forcedRival ?? pickRival(country.code))
  const [phase, setPhase] = useState<BsPhase>('intro')
  const [turn, setTurn] = useState<'player' | 'ai'>('player')
  const [playerGoals, setPlayerGoals] = useState(0)
  const [aiGoals, setAiGoals] = useState(0)
  const [score, setScore] = useState(0)
  const [banner, setBanner] = useState<{ text: string; sub: string; color: string } | null>(null)
  const [playerPowers, setPlayerPowers] = useState<ButtonSoccerPowerCounts>(() => createInitialPowerCounts())
  const [selectedPower, setSelectedPower] = useState<ButtonSoccerPower | null>(null)
  const [powerToast, setPowerToast] = useState<{ text: string; color: string } | null>(null)

  const reportedRef = useRef(false)
  const toastTimerRef = useRef<number | null>(null)

  const showPowerToast = useCallback((text: string, color: string) => {
    setPowerToast({ text, color })
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setPowerToast(null), 1700)
  }, [])

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    phase: 'intro' as BsPhase,
    turn: 'player' as 'player' | 'ai',
    turnCount: 1,
    playerGoals: 0,
    aiGoals: 0,
    score: 0,
    caps: createKickoffBoard().caps as CapPiece[],
    ball: createKickoffBoard().ball as TableBall,
    playerPowers: createInitialPowerCounts() as ButtonSoccerPowerCounts,
    aiPowers: createInitialPowerCounts() as ButtonSoccerPowerCounts,
    selectedPower: null as ButtonSoccerPower | null,
    activeRuntime: null as ActivePowerRuntime | null,
    frozenCapId: null as string | null,
    frozenForTeam: null as 'player' | 'ai' | null,
    orb: null as ButtonSoccerOrb | null,
    dragCapId: null as string | null,
    dragCurrX: 0,
    dragCurrY: 0,
    aiThinkTimer: 0,
    aiThinkDuration: 0.45,
    aiPlanned: null as { capId: string; vx: number; vy: number; power: ButtonSoccerPower | null } | null,
    goalPauseTimer: 0,
    goalScoredThisTurn: null as 'player' | 'ai' | null,
    shake: 0,
    netShakeLeft: 0,
    netShakeRight: 0,
    postFlash: 0,
    goalFlash: 0,
    goalFlashColor: '#fde047',
    lastWallCalloutAt: 0,
    vfx: new ButtonSoccerVfxSystem(),
    capTrails: {} as Record<string, Array<{ x: number; y: number }>>,
    particles: [] as StageParticle[],
    trail: [] as Array<{ x: number; y: number }>,
    tf: { rotated: false, ox: 0, oy: 0, scale: 1 } as BoardTransform,
    lastHitSoundAt: 0,
  })

  useEffect(() => {
    stRef.current.selectedPower = selectedPower
  }, [selectedPower])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const computeTransform = (w: number, h: number): BoardTransform => {
    const rotated = h > w * 1.04
    const compact = !rotated && h <= 520
    const padX = rotated ? 18 : compact ? 16 : 34
    const padTop = rotated ? 92 : compact ? 46 : 76
    const padBot = rotated ? 86 : compact ? 48 : 82
    const availW = Math.max(200, w - padX * 2)
    const availH = Math.max(200, h - padTop - padBot)
    const fullW = PITCH_W + GOAL_DEPTH * 2
    const fullH = PITCH_H

    if (rotated) {
      const scale = Math.min(availW / fullH, availH / fullW)
      return { rotated: true, ox: w * 0.5, oy: padTop + availH * 0.5, scale }
    }
    const scale = Math.min(availW / fullW, availH / fullH)
    return { rotated: false, ox: w * 0.5, oy: padTop + availH * 0.5, scale }
  }

  const screenToBoard = (sx: number, sy: number, tf: BoardTransform): { x: number; y: number } => {
    const dx = (sx - tf.ox) / tf.scale
    const dy = (sy - tf.oy) / tf.scale
    if (tf.rotated) return { x: PITCH_W * 0.5 - dy, y: PITCH_H * 0.5 + dx }
    return { x: PITCH_W * 0.5 + dx, y: PITCH_H * 0.5 + dy }
  }

  const boardToScreen = (bx: number, by: number, tf: BoardTransform): { x: number; y: number } => {
    const dx = bx - PITCH_W * 0.5
    const dy = by - PITCH_H * 0.5
    if (tf.rotated) return { x: tf.ox + dy * tf.scale, y: tf.oy - dx * tf.scale }
    return { x: tf.ox + dx * tf.scale, y: tf.oy + dy * tf.scale }
  }

  const pickAiPower = (st: typeof stRef.current): ButtonSoccerPower | null => {
    const avail = BUTTON_SOCCER_POWERS.map((p) => p.id).filter((id) => st.aiPowers[id] > 0)
    const chance = 0.18 + aiDifficulty * 0.45
    if (avail.length === 0 || Math.random() > chance) return null
    return avail[Math.floor(Math.random() * avail.length)]
  }

  const resetBoard = useCallback((nextTurn: 'player' | 'ai') => {
    const st = stRef.current
    const board = createKickoffBoard()
    st.caps = board.caps
    st.ball = board.ball
    st.trail = []
    st.capTrails = {}
    st.dragCapId = null
    st.aiPlanned = null
    st.activeRuntime = null
    st.frozenCapId = null
    st.frozenForTeam = null
    st.goalScoredThisTurn = null
    st.netShakeLeft = 0
    st.netShakeRight = 0
    st.postFlash = 0
    st.goalFlash = 0
    st.selectedPower = null
    setSelectedPower(null)
    st.turn = nextTurn
    setTurn(nextTurn)
    if (nextTurn === 'player') {
      st.phase = 'aim'
      setPhase('aim')
    } else {
      st.aiThinkDuration = 0.45
      st.aiThinkTimer = 0.45
      const move = chooseAiMove(st.caps, st.ball, aiDifficulty)
      st.aiPlanned = { ...move, power: pickAiPower(st) }
      st.phase = 'ai_think'
      setPhase('ai_think')
    }
  }, [aiDifficulty])

  const startGame = useCallback(() => {
    soundEngine.unlock()
    soundEngine.playWhistle()
    reportedRef.current = false
    setRival(forcedRival ?? pickRival(country.code))
    const st = stRef.current
    st.playerGoals = 0
    st.aiGoals = 0
    st.score = 0
    st.turnCount = 1
    st.playerPowers = createInitialPowerCounts()
    st.aiPowers = createInitialPowerCounts()
    st.orb = null
    st.particles = []
    st.vfx.clear()
    st.capTrails = {}
    setPlayerPowers({ ...st.playerPowers })
    setPlayerGoals(0)
    setAiGoals(0)
    setScore(0)
    setBanner(null)
    setPowerToast(null)
    resetBoard('player')
  }, [country.code, forcedRival, resetBoard])

  useEffect(() => {
    if (autoStart) startGame()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, forcedRival?.code])

  const handleTogglePower = (id: ButtonSoccerPower) => {
    const st = stRef.current
    if (st.phase !== 'aim' || st.turn !== 'player') return
    if (st.playerPowers[id] <= 0) return
    soundEngine.unlock()
    soundEngine.playTick(760)
    setSelectedPower((prev) => (prev === id ? null : id))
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
    if (st.frozenForTeam === 'player' && st.frozenCapId === closest.id) {
      soundEngine.playWallHit(0.5)
      showPowerToast('❄️ Botão congelado neste turno!', '#93c5fd')
      return
    }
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
    if (pullDist < 16) return

    const power = Math.min(1, pullDist / MAX_PULL_DIST)
    const speed = power * MAX_SHOT_SPEED
    let activePow = st.selectedPower
    if (activePow && st.playerPowers[activePow] > 0) {
      st.playerPowers[activePow] -= 1
      setPlayerPowers({ ...st.playerPowers })
      const meta = getPowerMeta(activePow)
      if (meta) showPowerToast(`${meta.icon} ${meta.label.toUpperCase()} ATIVADO!`, meta.color)
    } else {
      activePow = null
    }
    st.selectedPower = null
    setSelectedPower(null)

    const baseVx = (pullX / pullDist) * speed
    const baseVy = (pullY / pullDist) * speed
    const applied = applyShotPower(cap, baseVx, baseVy, activePow)
    cap.vx = applied.vx
    cap.vy = applied.vy

    st.activeRuntime = createPowerRuntime(activePow, 'player', cap.id, st.orb)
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
      st.netShakeLeft = Math.max(0, st.netShakeLeft - dt * 1.4)
      st.netShakeRight = Math.max(0, st.netShakeRight - dt * 1.4)
      st.postFlash = Math.max(0, st.postFlash - dt * 2.8)
      st.goalFlash = Math.max(0, st.goalFlash - dt * 1.2)
      st.vfx.update(dt)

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
            let activePow = st.aiPlanned.power
            if (activePow && st.aiPowers[activePow] > 0) {
              st.aiPowers[activePow] -= 1
              const meta = getPowerMeta(activePow)
              if (meta) showPowerToast(`${meta.icon} RIVAL USOU ${meta.label.toUpperCase()}!`, meta.color)
            } else {
              activePow = null
            }
            const applied = applyShotPower(cap, st.aiPlanned.vx, st.aiPlanned.vy, activePow)
            cap.vx = applied.vx
            cap.vy = applied.vy
            st.activeRuntime = createPowerRuntime(activePow, 'ai', cap.id, st.orb)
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
            onCapHit: (intensity, x, y) => {
              st.vfx.emitCapCollision(x, y, intensity)
              if (st.time - st.lastHitSoundAt > 0.05) {
                st.lastHitSoundAt = st.time
                soundEngine.playTick(320 + intensity * 280)
              }
            },
            onBallHit: (intensity, x, y) => {
              const pow = st.activeRuntime?.power ?? null
              st.vfx.emitBallStrike(x, y, intensity, pow)
              if (pow === 'turbo' && intensity > 0.35) {
                st.vfx.spawnCallout(x, y, '💥 TURBO!', '#fb923c')
              }
              if (st.time - st.lastHitSoundAt > 0.04) {
                st.lastHitSoundAt = st.time
                soundEngine.playSave(intensity * 0.65)
              }
            },
            onWallHit: (intensity, x, y) => {
              st.vfx.emitWallBounce(x, y, intensity)
              if (intensity > 0.55 && st.time - st.lastWallCalloutAt > 0.85) {
                st.lastWallCalloutAt = st.time
                st.vfx.spawnCallout(x, y, '⚡ TABELA!', '#fde047')
              }
              if (st.time - st.lastHitSoundAt > 0.06) {
                st.lastHitSoundAt = st.time
                soundEngine.playWallHit(intensity * 0.48)
              }
            },
            onPostHit: (intensity, x, y) => {
              st.vfx.emitPostClang(x, y)
              st.postFlash = 1
              st.vfx.spawnCallout(x, y, '🔔 TRAVE!', '#f8fafc')
              soundEngine.playPostClang(Math.min(1, intensity))
              st.shake = 6
            },
            onOrbCollect: (orb) => {
              const meta = getPowerMeta(orb.power)
              const collector = st.activeRuntime?.shooterTeam ?? st.turn
              const bag = collector === 'player' ? st.playerPowers : st.aiPowers
              bag[orb.power] = Math.min(MAX_POWER_CHARGES, bag[orb.power] + 1)
              if (collector === 'player') setPlayerPowers({ ...st.playerPowers })
              st.orb = null
              st.vfx.emitOrbPickup(orb.x, orb.y, meta?.color ?? '#fde047')
              st.vfx.spawnCallout(orb.x, orb.y, '⭐ PODER!', meta?.color ?? '#fde047')
              soundEngine.playTacticalChime()
              if (meta) {
                showPowerToast(
                  collector === 'player' ? `⭐ +1 ${meta.icon} ${meta.label}!` : `Rival pegou ${meta.icon} ${meta.label}`,
                  meta.color
                )
              }
            },
            onGoal: (scoredBy) => {
              st.goalScoredThisTurn = scoredBy
              const bp = boardToScreen(st.ball.x, st.ball.y, tf)
              st.shake = 11
              st.goalFlash = 1
              soundEngine.playNetSwish()
              if (scoredBy === 'player') {
                st.playerGoals += 1
                st.score += 600
                st.netShakeRight = 1
                st.goalFlashColor = '#4ade80'
                st.vfx.emitGoalExplosion(st.ball.x, st.ball.y, country.primary)
                setPlayerGoals(st.playerGoals)
                setScore(st.score)
                soundEngine.playGoalCheer(true)
                spawnConfetti2D(st.particles, bp.x, bp.y, 40)
                setBanner({ text: 'GOLAÇO!', sub: `${country.flag} ${st.playerGoals} × ${st.aiGoals} ${rival.flag}`, color: '#4ade80' })
              } else {
                st.aiGoals += 1
                st.netShakeLeft = 1
                st.goalFlashColor = '#f87171'
                st.vfx.emitGoalExplosion(st.ball.x, st.ball.y, rival.primary)
                setAiGoals(st.aiGoals)
                soundEngine.playMissGroan()
                setBanner({ text: 'GOL DO RIVAL', sub: `${country.flag} ${st.playerGoals} × ${st.aiGoals} ${rival.flag}`, color: '#f87171' })
              }
              st.phase = 'goal_pause'
              st.goalPauseTimer = 1.65
              setPhase('goal_pause')
            },
          },
          st.goalScoredThisTurn !== null,
          st.activeRuntime ?? undefined
        )

        st.trail.push({ x: st.ball.x, y: st.ball.y })
        if (st.trail.length > 18) st.trail.shift()
        for (const c of st.caps) {
          const spd = Math.hypot(c.vx, c.vy)
          const arr = st.capTrails[c.id] ?? (st.capTrails[c.id] = [])
          if (spd > 90) {
            arr.push({ x: c.x, y: c.y })
            if (arr.length > 9) arr.shift()
          } else if (arr.length > 0) {
            arr.shift()
          }
        }

        if (st.phase === 'moving' && res.isSettled) {
          const rt = st.activeRuntime
          const nextTurn = st.turn === 'player' ? 'ai' : 'player'
          const nextFrozen = rt
            ? resolveFrozenCapAfterShot(rt.power, rt.shooterTeam, rt.frozenTargetCapId, st.caps, st.ball)
            : null
          restoreCapSizes(st.caps)
          st.activeRuntime = null
          st.capTrails = {}
          st.turnCount += 1

          if (nextFrozen) {
            st.frozenCapId = nextFrozen
            st.frozenForTeam = nextTurn
            const fc = st.caps.find((c) => c.id === nextFrozen)
            if (fc) {
              st.vfx.emitOrbPickup(fc.x, fc.y, '#93c5fd')
              st.vfx.spawnCallout(fc.x, fc.y, '❄️ CONGELADO!', '#93c5fd')
            }
          } else {
            st.frozenCapId = null
            st.frozenForTeam = null
          }

          if (!st.orb && st.turnCount >= 2 && st.turnCount % 2 === 0) {
            st.orb = spawnMidfieldOrb(st.caps, st.ball, st.turnCount)
          }

          st.turn = nextTurn
          setTurn(nextTurn)
          if (nextTurn === 'player') {
            st.phase = 'aim'
            setPhase('aim')
          } else {
            st.aiThinkDuration = 0.45
            st.aiThinkTimer = 0.45
            const move = chooseAiMove(
              st.caps,
              st.ball,
              0.62 + st.playerGoals * 0.08,
              st.frozenForTeam === 'ai' ? st.frozenCapId : null
            )
            st.aiPlanned = { ...move, power: pickAiPower(st) }
            st.phase = 'ai_think'
            setPhase('ai_think')
          }
        }
      } else if (st.phase === 'goal_pause') {
        stepButtonSoccer(dt * 0.65, st.caps, st.ball, {}, true)
        st.goalPauseTimer -= dt
        if (st.goalPauseTimer <= 0) {
          setBanner(null)
          restoreCapSizes(st.caps)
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
            // Comeback: quem sofreu o gol ganha +1 recarga aleatória
            const conceded = st.goalScoredThisTurn === 'player' ? 'ai' : 'player'
            const bag = conceded === 'player' ? st.playerPowers : st.aiPowers
            const avail = BUTTON_SOCCER_POWERS.map((p) => p.id).filter((id) => bag[id] < MAX_POWER_CHARGES)
            if (avail.length > 0) {
              const gift = avail[Math.floor(Math.random() * avail.length)]
              bag[gift] += 1
              if (conceded === 'player') {
                setPlayerPowers({ ...st.playerPowers })
                const meta = getPowerMeta(gift)
                if (meta) showPowerToast(`Recarga de virada: +1 ${meta.icon} ${meta.label}!`, meta.color)
              }
            }
            resetBoard(conceded)
          }
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.6 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.2 : 0
      ctx.save()

      const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.12, w * 0.5, h * 0.5, Math.max(w, h) * 0.72)
      bg.addColorStop(0, '#1e293b')
      bg.addColorStop(0.55, '#0f172a')
      bg.addColorStop(1, '#020617')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, w, h)

      ctx.translate(tf.ox + sx, tf.oy + sy)
      if (tf.rotated) ctx.rotate(-Math.PI * 0.5)
      ctx.scale(tf.scale, tf.scale)
      ctx.translate(-PITCH_W * 0.5, -PITCH_H * 0.5)

      drawButtonSoccerTable(ctx, {
        time: st.time,
        activeTurnSide:
          st.phase === 'aim'
            ? 'left'
            : st.phase === 'ai_think'
            ? 'right'
            : st.phase === 'moving'
            ? st.turn === 'player'
              ? 'left'
              : 'right'
            : null,
        leftColor: country.primary,
        rightColor: rival.primary,
        netShakeLeft: st.netShakeLeft,
        netShakeRight: st.netShakeRight,
        postFlash: st.postFlash,
        goalFlash: st.goalFlash,
        goalFlashColor: st.goalFlashColor,
      })

      if (st.orb) {
        drawProPowerOrb(ctx, {
          orb: st.orb,
          time: st.time,
          rotated: tf.rotated,
        })
      }

      // Mira inteligente do jogador (com tabela + impacto na bola!)
      if (st.dragCapId) {
        const cap = st.caps.find((c) => c.id === st.dragCapId)
        if (cap) {
          drawProSlingshotAim(ctx, {
            cap,
            pullX: cap.x - st.dragCurrX,
            pullY: cap.y - st.dragCurrY,
            ball: st.ball,
            power: st.selectedPower,
            isRemote: false,
            time: st.time,
            rotated: tf.rotated,
          })
        }
      } else if (st.phase === 'ai_think' && st.aiPlanned) {
        const cap = st.caps.find((c) => c.id === st.aiPlanned?.capId)
        if (cap) {
          const tNorm = Math.min(1, 1 - st.aiThinkTimer / Math.max(0.01, st.aiThinkDuration))
          const eased = 1 - Math.pow(1 - tNorm, 3)
          const spd = Math.hypot(st.aiPlanned.vx, st.aiPlanned.vy) || 1
          const pullMag = Math.min(MAX_PULL_DIST, (spd / MAX_SHOT_SPEED) * MAX_PULL_DIST) * eased
          drawProSlingshotAim(ctx, {
            cap,
            pullX: (st.aiPlanned.vx / spd) * pullMag,
            pullY: (st.aiPlanned.vy / spd) * pullMag,
            ball: st.ball,
            power: st.aiPlanned.power,
            isRemote: true,
            time: st.time,
            rotated: tf.rotated,
          })
        }
      }

      // Botões 2.5D acrílicos com aura, trilha, coroa (#10) e luva (#1)
      for (const c of st.caps) {
        const isMine = c.team === 'player'
        const isFrozen = st.frozenCapId === c.id && st.frozenForTeam === c.team
        const isActiveShooter = st.activeRuntime?.shooterCapId === c.id && st.activeRuntime?.power !== null
        drawProButtonCap(ctx, {
          cap: c,
          primary: isMine ? country.primary : rival.primary,
          secondary: isMine ? country.secondary : rival.secondary,
          time: st.time,
          rotated: tf.rotated,
          isActiveTurnPiece: st.phase === 'aim' && isMine && !isFrozen,
          isSelectedTurn: st.dragCapId === c.id,
          isFrozen,
          activePower: isActiveShooter ? st.activeRuntime?.power ?? null : null,
          selectedPower: isMine && st.phase === 'aim' ? st.selectedPower : null,
          isAiPlanned: st.phase === 'ai_think' && st.aiPlanned?.capId === c.id,
          trail: st.capTrails[c.id],
        })
      }

      drawProTableBall(ctx, {
        ball: st.ball,
        trail: st.trail,
        activePower: st.activeRuntime?.power ?? null,
        magnetActive: st.activeRuntime?.power === 'magnet' && (st.activeRuntime?.magnetTimeLeft ?? 0) > 0,
        magnetTargetX: st.activeRuntime?.shooterTeam === 'player' ? PITCH_W : 0,
        time: st.time,
      })

      st.vfx.draw(ctx, tf.rotated)

      ctx.restore()
      drawParticles2D(ctx, st.particles)
      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [country.code, country.flag, country.primary, country.secondary, onFinishScore, resetBoard, rival.flag, rival.primary, rival.secondary, showPowerToast])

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
          {stageBadge && <span className="oh-target-pill" style={{ color: '#fde047' }}>{stageBadge}</span>}
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><CountryFlag code={country.code} size={20} /> <strong>{playerGoals}</strong></span>
          <span style={{ opacity: 0.55, fontSize: 11 }}>×</span>
          <span className="oh-target-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><strong>{aiGoals}</strong> <CountryFlag code={rival.code} size={20} /></span>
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

      {powerToast && (
        <div className="bs-power-toast" style={{ borderColor: powerToast.color }}>
          {powerToast.text}
        </div>
      )}

      {phase !== 'intro' && phase !== 'finished' && (
        <div className="bs-power-dock">
          {BUTTON_SOCCER_POWERS.map((pw) => {
            const count = playerPowers[pw.id]
            const active = selectedPower === pw.id
            const disabled = phase !== 'aim' || turn !== 'player' || count <= 0
            return (
              <button
                key={pw.id}
                type="button"
                disabled={disabled}
                className={`bs-power-btn ${active ? 'active' : ''} ${count <= 0 ? 'empty' : ''}`}
                style={{ ['--pw-color' as string]: pw.color }}
                title={pw.desc}
                onClick={() => handleTogglePower(pw.id)}
              >
                <span className="bs-power-icon">{pw.icon}</span>
                <span>{pw.label}</span>
                <span className="bs-power-badge" style={{ background: count > 0 ? pw.color : '#475569', color: count > 0 ? '#0f172a' : '#e2e8f0' }}>
                  {count}
                </span>
              </button>
            )
          })}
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
            Arraste seu botão no estilingue, use os <strong>PODERZINHOS</strong> (💥 Turbo, 🛡️ Gigante, 🧲 Imã e ❄️ Gelo), pegue orbes no campo e faça <strong>3 gols</strong> primeiro!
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
          <p className="oh-res-note" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <CountryFlag code={country.code} size={22} /> <strong>{playerGoals}</strong> × <strong>{aiGoals}</strong> <CountryFlag code={rival.code} size={22} /> • <strong>{score} pts</strong>
          </p>
          <div className="oh-btn-row">
            {onMatchEnd ? (
              <button
                className="oh-primary-btn"
                onClick={() =>
                  onMatchEnd({
                    won: playerGoals >= WIN_GOALS,
                    goalsFor: playerGoals,
                    goalsAgainst: aiGoals,
                    score,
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
    </div>
  )
}
