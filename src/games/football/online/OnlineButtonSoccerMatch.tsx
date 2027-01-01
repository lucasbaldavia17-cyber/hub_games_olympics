import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import {
  applyShotPower,
  BUTTON_SOCCER_POWERS,
  createPowerRuntime,
  GOAL_DEPTH,
  MAX_PULL_DIST,
  MAX_SHOT_SPEED,
  PITCH_H,
  PITCH_W,
  stepButtonSoccer,
  type ActivePowerRuntime,
  type ButtonSoccerOrb,
  type ButtonSoccerPower,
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
import { getCountryByCode } from '../../../shared/countries'
import {
  drawParticles2D,
  spawnConfetti2D,
  updateParticles,
  type StageParticle,
} from '../../../shared/stadiumRenderer'
import type {
  ButtonSoccerAimEvent,
  ButtonSoccerGoalEvent,
  ButtonSoccerShotEvent,
  OnlineCapPiece,
  RoomSnapshot,
  TeamId,
} from '../../../multiplayer/types'

interface OnlineButtonSoccerMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  bsAimEvent: ButtonSoccerAimEvent | null
  bsShotEvent: ButtonSoccerShotEvent | null
  bsGoalEvent: ButtonSoccerGoalEvent | null
  onToggleMute: () => void
  onAim: (capId: string, pullX: number, pullY: number, power?: ButtonSoccerPower | null) => void
  onShoot: (payload: {
    seq: number
    capId: string
    vx: number
    vy: number
    power?: ButtonSoccerPower | null
  }) => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

interface BoardTransform {
  rotated: boolean
  ox: number
  oy: number
  scale: number
}

function getPowerMeta(power: ButtonSoccerPower | null | undefined) {
  return BUTTON_SOCCER_POWERS.find((p) => p.id === power) ?? null
}

function toLocalCaps(list: OnlineCapPiece[]): CapPiece[] {
  return list.map((c) => ({
    ...c,
    team: c.team === 'A' ? 'player' : 'ai',
  }))
}

export function OnlineButtonSoccerMatch({
  room,
  myId,
  muted,
  bsAimEvent,
  bsShotEvent,
  bsGoalEvent,
  onToggleMute,
  onAim,
  onShoot,
  onRematch,
  onLeave,
}: OnlineButtonSoccerMatchProps) {
  const match = room.buttonSoccerMatch
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [clockSec, setClockSec] = useState(20)
  const [goalBanner, setGoalBanner] = useState<{ text: string; sub: string; color: string } | null>(null)
  const [selectedPower, setSelectedPower] = useState<ButtonSoccerPower | null>(null)
  const [powerToast, setPowerToast] = useState<{ text: string; color: string } | null>(null)

  const matchRef = useRef(match)
  const myIdRef = useRef(myId)
  const aimEventRef = useRef(bsAimEvent)
  const onAimRef = useRef(onAim)
  const onShootRef = useRef(onShoot)
  const lastAimEmitRef = useRef(0)
  const appliedShotSeqRef = useRef(0)
  const appliedGoalSeqRef = useRef(0)
  const toastTimerRef = useRef<number | null>(null)

  matchRef.current = match
  myIdRef.current = myId
  aimEventRef.current = bsAimEvent
  onAimRef.current = onAim
  onShootRef.current = onShoot

  const showPowerToast = useCallback((text: string, color: string) => {
    setPowerToast({ text, color })
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setPowerToast(null), 1800)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const teamACountry = getCountryByCode(room.players.find((p) => p.team === 'A')?.countryCode ?? 'BRA')
  const teamBCountry = getCountryByCode(room.players.find((p) => p.team === 'B')?.countryCode ?? 'ARG')

  const stRef = useRef({
    w: 960,
    h: 540,
    time: 0,
    caps: match ? toLocalCaps(match.caps) : ([] as CapPiece[]),
    ball: match
      ? ({ ...match.ball } as TableBall)
      : ({ x: PITCH_W * 0.5, y: PITCH_H * 0.5, vx: 0, vy: 0, radius: 16, mass: 1, rot: 0 } as TableBall),
    orb: match?.orb ? ({ ...match.orb } as ButtonSoccerOrb) : (null as ButtonSoccerOrb | null),
    selectedPower: null as ButtonSoccerPower | null,
    activeRuntime: null as ActivePowerRuntime | null,
    simulatingLocal: false,
    dragCapId: null as string | null,
    dragCurrX: 0,
    dragCurrY: 0,
    trail: [] as Array<{ x: number; y: number }>,
    capTrails: {} as Record<string, Array<{ x: number; y: number }>>,
    particles: [] as StageParticle[],
    vfx: new ButtonSoccerVfxSystem(),
    shake: 0,
    netShakeLeft: 0,
    netShakeRight: 0,
    postFlash: 0,
    goalFlash: 0,
    goalFlashColor: '#fde047',
    lastWallCalloutAt: 0,
    tf: { rotated: false, ox: 0, oy: 0, scale: 1 } as BoardTransform,
    lastHitSoundAt: 0,
  })

  useEffect(() => {
    stRef.current.selectedPower = selectedPower
  }, [selectedPower])

  useEffect(() => {
    if (!match || match.phase !== 'aiming') return
    const update = () => {
      const elapsed = Date.now() - match.turnStartedAt
      setClockSec(Math.max(0, Math.ceil((match.turnClockMs - elapsed) / 1000)))
    }
    update()
    const id = setInterval(update, 250)
    return () => clearInterval(id)
  }, [match?.seq, match?.phase, match?.turnStartedAt, match?.turnClockMs])

  useEffect(() => {
    if (!match) return
    if (match.phase === 'aiming') {
      const st = stRef.current
      st.caps = toLocalCaps(match.caps)
      st.ball = { ...match.ball }
      st.orb = match.orb ? { ...match.orb } : null
      st.activeRuntime = null
      st.simulatingLocal = false
      st.trail = []
      st.capTrails = {}
      st.dragCapId = null
      st.netShakeLeft = 0
      st.netShakeRight = 0
      st.postFlash = 0
      st.goalFlash = 0
      st.selectedPower = null
      setSelectedPower(null)
      setGoalBanner(null)
    }
  }, [match?.seq, match?.phase])

  // Disparo ao vivo vindo do servidor
  useEffect(() => {
    if (!bsShotEvent || bsShotEvent.seq === appliedShotSeqRef.current) return
    appliedShotSeqRef.current = bsShotEvent.seq
    const st = stRef.current
    st.caps = toLocalCaps(bsShotEvent.startCaps)
    st.ball = { ...bsShotEvent.startBall }
    st.orb = bsShotEvent.orb ? { ...bsShotEvent.orb } : null
    const cap = st.caps.find((c) => c.id === bsShotEvent.capId)
    if (cap) {
      const applied = applyShotPower(cap, bsShotEvent.vx, bsShotEvent.vy, bsShotEvent.power)
      cap.vx = applied.vx
      cap.vy = applied.vy
    }
    const shooterLocal = bsShotEvent.shooterTeam === 'A' ? 'player' : 'ai'
    st.activeRuntime = createPowerRuntime(bsShotEvent.power, shooterLocal, bsShotEvent.capId, st.orb)
    if (bsShotEvent.power) {
      const meta = getPowerMeta(bsShotEvent.power)
      if (meta) {
        showPowerToast(
          `${meta.icon} TIME ${bsShotEvent.shooterTeam} USOU ${meta.label.toUpperCase()}!`,
          meta.color
        )
      }
    }
    st.trail = []
    st.capTrails = {}
    st.dragCapId = null
    st.simulatingLocal = true
    soundEngine.playTick(560)
  }, [bsShotEvent, showPowerToast])

  useEffect(() => {
    if (!bsGoalEvent || bsGoalEvent.seq === appliedGoalSeqRef.current) return
    appliedGoalSeqRef.current = bsGoalEvent.seq
    const st = stRef.current
    st.shake = 11
    st.goalFlash = 1
    if (bsGoalEvent.scoredBy === 'A') {
      st.netShakeRight = 1
      st.goalFlashColor = '#38bdf8'
      st.vfx.emitGoalExplosion(PITCH_W + 24, PITCH_H * 0.5, teamACountry.primary)
    } else {
      st.netShakeLeft = 1
      st.goalFlashColor = '#fb7185'
      st.vfx.emitGoalExplosion(-24, PITCH_H * 0.5, teamBCountry.primary)
    }
    soundEngine.playNetSwish()
    const myTeam = room.players.find((p) => p.id === myId)?.team
    const good = bsGoalEvent.scoredBy === myTeam
    if (good) {
      soundEngine.playGoalCheer(true)
      spawnConfetti2D(st.particles, st.w * 0.5, st.h * 0.35, 42)
    } else {
      soundEngine.playMissGroan()
    }
    setGoalBanner({
      text: bsGoalEvent.scoredBy === 'A' ? 'GOL DO TIME A!' : 'GOL DO TIME B!',
      sub: `${bsGoalEvent.scoreA} × ${bsGoalEvent.scoreB}`,
      color: bsGoalEvent.scoredBy === 'A' ? '#38bdf8' : '#fb7185',
    })
  }, [bsGoalEvent, myId, room.players, teamACountry.primary, teamBCountry.primary])

  const computeTransform = (w: number, h: number): BoardTransform => {
    const rotated = h > w * 1.04
    const compact = !rotated && h <= 520
    const padX = rotated ? 16 : compact ? 16 : 32
    const padTop = rotated ? 108 : compact ? 64 : 100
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

  const screenToBoard = (sx: number, sy: number, tf: BoardTransform) => {
    const dx = (sx - tf.ox) / tf.scale
    const dy = (sy - tf.oy) / tf.scale
    if (tf.rotated) return { x: PITCH_W * 0.5 - dy, y: PITCH_H * 0.5 + dx }
    return { x: PITCH_W * 0.5 + dx, y: PITCH_H * 0.5 + dy }
  }

  const handleTogglePower = (id: ButtonSoccerPower) => {
    const m = matchRef.current
    if (!m || m.phase !== 'aiming' || m.activePlayerId !== myIdRef.current) return
    const bag = m.turnTeam === 'A' ? m.powersA : m.powersB
    if ((bag?.[id] ?? 0) <= 0) return
    soundEngine.unlock()
    soundEngine.playTick(760)
    setSelectedPower((prev) => (prev === id ? null : id))
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const m = matchRef.current
    if (!m || m.phase !== 'aiming' || m.activePlayerId !== myIdRef.current) return
    soundEngine.unlock()
    const st = stRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const pos = screenToBoard(e.clientX - rect.left, e.clientY - rect.top, st.tf)
    const myCapTeam = m.turnTeam === 'A' ? 'player' : 'ai'

    let closest: CapPiece | null = null
    let bestD = Infinity
    for (const c of st.caps) {
      if (c.team !== myCapTeam) continue
      const d = Math.hypot(c.x - pos.x, c.y - pos.y)
      if (d <= c.radius + 24 && d < bestD) {
        bestD = d
        closest = c
      }
    }
    if (!closest) return
    if (m.frozenForTeam === m.turnTeam && m.frozenCapId === closest.id) {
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

    const cap = st.caps.find((c) => c.id === st.dragCapId)
    const now = performance.now()
    if (cap && now - lastAimEmitRef.current >= 48) {
      lastAimEmitRef.current = now
      onAimRef.current(cap.id, cap.x - pos.x, cap.y - pos.y, st.selectedPower)
    }
  }

  const handlePointerUp = () => {
    const m = matchRef.current
    const st = stRef.current
    if (!st.dragCapId) return
    const capId = st.dragCapId
    const cap = st.caps.find((c) => c.id === capId)
    st.dragCapId = null
    if (!cap || !m || m.phase !== 'aiming' || m.activePlayerId !== myIdRef.current) return

    const pullX = cap.x - st.dragCurrX
    const pullY = cap.y - st.dragCurrY
    const pullDist = Math.hypot(pullX, pullY)
    if (pullDist < 16) return

    const power = Math.min(1, pullDist / MAX_PULL_DIST)
    const speed = power * MAX_SHOT_SPEED
    onShootRef.current({
      seq: m.seq,
      capId,
      vx: (pullX / pullDist) * speed,
      vy: (pullY / pullDist) * speed,
      power: st.selectedPower,
    })
    st.selectedPower = null
    setSelectedPower(null)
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
      const m = matchRef.current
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

      if (st.simulatingLocal) {
        const res = stepButtonSoccer(
          dt,
          st.caps,
          st.ball,
          {
            onCapHit: (intensity, x, y) => {
              st.vfx.emitCapCollision(x, y, intensity)
              if (st.time - st.lastHitSoundAt > 0.05) {
                st.lastHitSoundAt = st.time
                soundEngine.playTick(320 + intensity * 260)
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
                soundEngine.playWallHit(intensity * 0.45)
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
              st.orb = null
              st.vfx.emitOrbPickup(orb.x, orb.y, meta?.color ?? '#fde047')
              st.vfx.spawnCallout(orb.x, orb.y, '⭐ PODER!', meta?.color ?? '#fde047')
              soundEngine.playTacticalChime()
              if (meta) showPowerToast(`⭐ +1 ${meta.icon} ${meta.label}!`, meta.color)
            },
          },
          false,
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
        if (res.isSettled) {
          st.simulatingLocal = false
          st.capTrails = {}
        }
      }

      // === RENDERIZAÇÃO ===
      const sx = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.5 : 0
      const sy = st.shake > 0 ? (Math.random() - 0.5) * st.shake * 1.1 : 0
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
          m?.phase === 'aiming'
            ? m.turnTeam === 'A'
              ? 'left'
              : 'right'
            : null,
        leftColor: teamACountry.primary,
        rightColor: teamBCountry.primary,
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
      } else if (m?.phase === 'aiming' && m.activePlayerId !== myIdRef.current && aimEventRef.current) {
        const remote = aimEventRef.current
        if (remote.shooterId === m.activePlayerId) {
          const cap = st.caps.find((c) => c.id === remote.capId)
          if (cap) {
            drawProSlingshotAim(ctx, {
              cap,
              pullX: remote.pullX,
              pullY: remote.pullY,
              ball: st.ball,
              power: remote.power ?? null,
              isRemote: true,
              time: st.time,
              rotated: tf.rotated,
            })
          }
        }
      }

      const turnCapTeam = m?.turnTeam === 'A' ? 'player' : 'ai'
      const isMyTurn = m?.phase === 'aiming' && m.activePlayerId === myIdRef.current
      for (const c of st.caps) {
        const isTeamA = c.team === 'player'
        const capTeamId: TeamId = isTeamA ? 'A' : 'B'
        const isFrozen = m?.frozenCapId === c.id && m?.frozenForTeam === capTeamId
        const isActiveShooter = st.activeRuntime?.shooterCapId === c.id && st.activeRuntime?.power !== null
        drawProButtonCap(ctx, {
          cap: c,
          primary: isTeamA ? teamACountry.primary : teamBCountry.primary,
          secondary: isTeamA ? teamACountry.secondary : teamBCountry.secondary,
          time: st.time,
          rotated: tf.rotated,
          isActiveTurnPiece: m?.phase === 'aiming' && c.team === turnCapTeam && !isFrozen,
          isSelectedTurn: st.dragCapId === c.id,
          isFrozen,
          activePower: isActiveShooter ? st.activeRuntime?.power ?? null : null,
          selectedPower: isMyTurn && c.team === turnCapTeam ? st.selectedPower : null,
          isAiPlanned: false,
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
  }, [showPowerToast, teamACountry.primary, teamACountry.secondary, teamBCountry.primary, teamBCountry.secondary])

  if (!match) return null

  const isMyTurn = match.phase === 'aiming' && match.activePlayerId === myId
  const isHost = room.hostId === myId
  const myTeam: TeamId | undefined = room.players.find((p) => p.id === myId)?.team
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const myPowers = myTeam === 'B' ? match.powersB : match.powersA

  return (
    <div className="on-match-root">
      <canvas
        ref={canvasRef}
        className="oh-full-canvas"
        style={{ touchAction: 'none', cursor: isMyTurn ? 'grab' : 'default' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      <div className="on-top-stack">
        <div className="on-scoreboard-bar">
          <button className="oh-icon-btn oh-glass" onClick={onLeave} title="Sair da sala">
            <ArrowLeft size={16} />
          </button>

          <div className="on-scoreboard oh-glass">
            <div className="on-sb-team left">
              <div className="on-sb-flags">{teamACountry.flag}</div>
              <div className="on-sb-info">
                <span className="on-sb-name">TIME A</span>
              </div>
              <strong className="on-sb-score">{match.scoreA}</strong>
            </div>

            <div className="on-sb-center">
              <span className="on-round-tag">ATÉ {match.targetGoals} GOLS</span>
              <span className={`on-clock ${clockSec <= 5 ? 'urgent' : ''}`}>
                {match.phase === 'simulating' ? '⚽ EM JOGO' : `${clockSec}s`}
              </span>
            </div>

            <div className="on-sb-team right">
              <strong className="on-sb-score">{match.scoreB}</strong>
              <div className="on-sb-info">
                <span className="on-sb-name">TIME B</span>
              </div>
              <div className="on-sb-flags">{teamBCountry.flag}</div>
            </div>
          </div>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="on-turn-strip">
          <div className={`on-role-pill oh-glass ${isMyTurn ? 'kicker' : 'spec'}`}>
            {isMyTurn
              ? '🎯 SUA VEZ! Escolha um poder ou puxe'
              : `⏳ Vez de ${match.activePlayerName} (Time ${match.turnTeam})`}
          </div>
        </div>
      </div>

      {powerToast && (
        <div className="bs-power-toast" style={{ borderColor: powerToast.color }}>
          {powerToast.text}
        </div>
      )}

      {match.phase !== 'finished' && (
        <div className="bs-power-dock">
          {BUTTON_SOCCER_POWERS.map((pw) => {
            const count = myPowers?.[pw.id] ?? 0
            const active = selectedPower === pw.id
            const disabled = !isMyTurn || count <= 0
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
                <span
                  className="bs-power-badge"
                  style={{
                    background: count > 0 ? pw.color : '#475569',
                    color: count > 0 ? '#0f172a' : '#e2e8f0',
                  }}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {goalBanner && match.phase !== 'finished' && (
        <div className="oh-big-flash" style={{ textAlign: 'center', color: goalBanner.color }}>
          <div>{goalBanner.text}</div>
          <div style={{ fontSize: 18, color: '#f8fafc', marginTop: 4 }}>{goalBanner.sub}</div>
        </div>
      )}

      {match.phase === 'finished' && (
        <div className="oh-center-banner oh-glass on-podium">
          <Trophy size={54} color={didIWin ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${didIWin ? 'good' : ''}`}>
            {match.winnerTeam === 'A' ? 'TIME A VENCEU!' : 'TIME B VENCEU!'}
          </div>
          <div className="on-final-score">
            <span>{match.scoreA}</span>
            <span className="x">×</span>
            <span>{match.scoreB}</span>
          </div>
          <div className="oh-btn-row">
            {isHost && (
              <button className="oh-primary-btn" onClick={() => onRematch(false)}>
                <RotateCcw size={16} /> Revanche
              </button>
            )}
            <button className="oh-btn-ghost" onClick={() => onRematch(true)}>
              Voltar ao Lobby
            </button>
            <button className="oh-btn-ghost" onClick={onLeave}>
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
