import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { soundEngine } from '../game/audio'
import { drawOlympicSoccerBall } from '../game/ballRenderer'
import {
  applyShotPower,
  BUTTON_SOCCER_POWERS,
  createPowerRuntime,
  GOAL_DEPTH,
  GOAL_HALF_H,
  MAX_PULL_DIST,
  MAX_SHOT_SPEED,
  PITCH_H,
  PITCH_W,
  POST_RADIUS_2D,
  stepButtonSoccer,
  type ActivePowerRuntime,
  type ButtonSoccerOrb,
  type ButtonSoccerPower,
  type CapPiece,
  type TableBall,
} from '../game/buttonSoccerPhysics'
import { getJerseyTextColor } from '../game/playerRenderer'
import { getCountryByCode } from '../../../shared/countries'
import {
  drawParticles2D,
  spawnBurst,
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
    particles: [] as StageParticle[],
    shake: 0,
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
      st.dragCapId = null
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
    st.dragCapId = null
    st.simulatingLocal = true
    soundEngine.playTick(560)
  }, [bsShotEvent, showPowerToast])

  useEffect(() => {
    if (!bsGoalEvent || bsGoalEvent.seq === appliedGoalSeqRef.current) return
    appliedGoalSeqRef.current = bsGoalEvent.seq
    const st = stRef.current
    st.shake = 10
    soundEngine.playNetSwish()
    const myTeam = room.players.find((p) => p.id === myId)?.team
    const good = bsGoalEvent.scoredBy === myTeam
    if (good) {
      soundEngine.playGoalCheer(true)
      spawnConfetti2D(st.particles, st.w * 0.5, st.h * 0.35, 42)
    } else {
      soundEngine.playMissGroan()
      spawnBurst(st.particles, st.w * 0.5, st.h * 0.45, 22, '#f87171', { speed: 190 })
    }
    setGoalBanner({
      text: bsGoalEvent.scoredBy === 'A' ? 'GOL DO TIME A!' : 'GOL DO TIME B!',
      sub: `${bsGoalEvent.scoreA} × ${bsGoalEvent.scoreB}`,
      color: bsGoalEvent.scoredBy === 'A' ? '#38bdf8' : '#fb7185',
    })
  }, [bsGoalEvent, myId, room.players])

  const computeTransform = (w: number, h: number): BoardTransform => {
    const rotated = h > w * 1.04
    const padX = rotated ? 16 : 32
    const padTop = rotated ? 108 : 100
    const padBot = rotated ? 86 : 82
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
            onCapHit: (intensity) => {
              if (st.time - st.lastHitSoundAt > 0.05) {
                st.lastHitSoundAt = st.time
                soundEngine.playTick(320 + intensity * 260)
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
                soundEngine.playWallHit(intensity * 0.45)
              }
            },
            onPostHit: (intensity) => {
              soundEngine.playPostClang(Math.min(1, intensity))
              st.shake = 5
            },
            onOrbCollect: (orb) => {
              const meta = getPowerMeta(orb.power)
              st.orb = null
              soundEngine.playTacticalChime()
              if (meta) showPowerToast(`⭐ +1 ${meta.icon} ${meta.label}!`, meta.color)
            },
          },
          false,
          st.activeRuntime ?? undefined
        )
        st.trail.push({ x: st.ball.x, y: st.ball.y })
        if (st.trail.length > 16) st.trail.shift()
        if (res.isSettled) st.simulatingLocal = false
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

      ctx.fillStyle = '#0f172a'
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.roundRect(-GOAL_DEPTH - 12, -16, PITCH_W + GOAL_DEPTH * 2 + 24, PITCH_H + 32, 22)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = '#15803d'
      ctx.fillRect(0, 0, PITCH_W, PITCH_H)
      const sw = PITCH_W / 10
      for (let i = 0; i < 10; i++) {
        if (i % 2 === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)'
          ctx.fillRect(i * sw, 0, sw, PITCH_H)
        }
      }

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
      ctx.strokeRect(0, (PITCH_H - 310) * 0.5, 148, 310)
      ctx.strokeRect(PITCH_W - 148, (PITCH_H - 310) * 0.5, 148, 310)

      const gTop = PITCH_H * 0.5 - GOAL_HALF_H
      const gBot = PITCH_H * 0.5 + GOAL_HALF_H
      for (const gx of [-GOAL_DEPTH, PITCH_W]) {
        ctx.fillStyle = 'rgba(15,23,42,0.44)'
        ctx.fillRect(gx, gTop, GOAL_DEPTH, GOAL_HALF_H * 2)
        ctx.strokeStyle = '#f8fafc'
        ctx.lineWidth = 5
        ctx.strokeRect(gx, gTop, GOAL_DEPTH, GOAL_HALF_H * 2)
      }
      for (const px of [0, PITCH_W]) {
        for (const py of [gTop, gBot]) {
          ctx.fillStyle = '#f8fafc'
          ctx.beginPath()
          ctx.arc(px, py, POST_RADIUS_2D, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Orbe coletável
      if (st.orb) {
        const meta = getPowerMeta(st.orb.power)
        const pulse = 1 + Math.sin(st.time * 6) * 0.14
        ctx.save()
        ctx.translate(st.orb.x, st.orb.y)
        ctx.strokeStyle = meta?.color ?? '#fde047'
        ctx.lineWidth = 3
        ctx.globalAlpha = 0.72
        ctx.beginPath()
        ctx.arc(0, 0, (st.orb.radius + 7) * pulse, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
        ctx.beginPath()
        ctx.arc(0, 0, st.orb.radius, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        if (tf.rotated) ctx.rotate(Math.PI * 0.5)
        ctx.font = '18px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(meta?.icon ?? '⭐', 0, 1)
        ctx.restore()
      }

      // Raio magnético do Imã
      if (st.activeRuntime?.power === 'magnet' && st.activeRuntime.magnetTimeLeft > 0) {
        const targetX = st.activeRuntime.shooterTeam === 'player' ? PITCH_W : 0
        ctx.save()
        ctx.strokeStyle = '#22d3ee'
        ctx.lineWidth = 3.5
        ctx.globalAlpha = 0.75
        ctx.setLineDash([10, 8])
        ctx.beginPath()
        ctx.moveTo(st.ball.x, st.ball.y)
        ctx.lineTo(targetX, PITCH_H * 0.5)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      }

      const isTurboTrail = st.activeRuntime?.power === 'turbo'
      if (st.trail.length > 1) {
        for (let i = 1; i < st.trail.length; i++) {
          const ratio = i / st.trail.length
          ctx.strokeStyle = isTurboTrail ? '#fb923c' : st.activeRuntime?.power === 'magnet' ? '#22d3ee' : '#fef08a'
          ctx.globalAlpha = ratio * (isTurboTrail ? 0.72 : 0.45)
          ctx.lineWidth = st.ball.radius * (isTurboTrail ? 1.55 : 1.15) * ratio
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(st.trail[i - 1].x, st.trail[i - 1].y)
          ctx.lineTo(st.trail[i].x, st.trail[i].y)
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      const drawAimGuide = (
        cap: CapPiece,
        pullX: number,
        pullY: number,
        isRemote: boolean,
        aimPower?: ButtonSoccerPower | null
      ) => {
        const dist = Math.hypot(pullX, pullY)
        if (dist < 16) return
        const power = Math.min(1, dist / MAX_PULL_DIST)
        const pm = getPowerMeta(aimPower)
        const col = pm?.color ?? (isRemote ? '#fbbf24' : power > 0.78 ? '#f43f5e' : power > 0.4 ? '#facc15' : '#4ade80')
        const ux = pullX / dist
        const uy = pullY / dist
        const aimLen = (60 + power * 180) * (aimPower === 'turbo' ? 1.25 : 1)
        ctx.save()
        ctx.strokeStyle = col
        ctx.globalAlpha = isRemote ? 0.6 : 0.92
        ctx.lineWidth = pm ? 6 : isRemote ? 4 : 5
        ctx.setLineDash([12, 8])
        ctx.beginPath()
        ctx.moveTo(cap.x, cap.y)
        ctx.lineTo(cap.x + ux * aimLen, cap.y + uy * aimLen)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      }

      if (st.dragCapId) {
        const cap = st.caps.find((c) => c.id === st.dragCapId)
        if (cap) drawAimGuide(cap, cap.x - st.dragCurrX, cap.y - st.dragCurrY, false, st.selectedPower)
      } else if (m?.phase === 'aiming' && m.activePlayerId !== myIdRef.current && aimEventRef.current) {
        const remote = aimEventRef.current
        if (remote.shooterId === m.activePlayerId) {
          const cap = st.caps.find((c) => c.id === remote.capId)
          if (cap) drawAimGuide(cap, remote.pullX, remote.pullY, true, remote.power)
        }
      }

      const turnCapTeam = m?.turnTeam === 'A' ? 'player' : 'ai'
      const isMyTurn = m?.phase === 'aiming' && m.activePlayerId === myIdRef.current
      const selMeta = getPowerMeta(st.selectedPower)
      for (const c of st.caps) {
        const isTeamA = c.team === 'player'
        const capTeamId: TeamId = isTeamA ? 'A' : 'B'
        const isFrozen = m?.frozenCapId === c.id && m?.frozenForTeam === capTeamId
        const isActiveShooter = st.activeRuntime?.shooterCapId === c.id && st.activeRuntime?.power !== null
        const primary = isTeamA ? teamACountry.primary : teamBCountry.primary
        const secondary = isTeamA ? teamACountry.secondary : teamBCountry.secondary
        const txtCol = getJerseyTextColor(primary)

        if (isActiveShooter && st.activeRuntime?.power) {
          const pm = getPowerMeta(st.activeRuntime.power)
          ctx.strokeStyle = pm?.color ?? '#fde047'
          ctx.lineWidth = 6
          ctx.beginPath()
          ctx.arc(c.x, c.y, c.radius + 7, 0, Math.PI * 2)
          ctx.stroke()
        } else if (m?.phase === 'aiming' && c.team === turnCapTeam && !isFrozen) {
          const p = 0.5 + 0.5 * Math.sin(st.time * 6)
          ctx.strokeStyle =
            isMyTurn && selMeta
              ? selMeta.color
              : isMyTurn
              ? `rgba(253, 224, 71, ${(0.3 + p * 0.45).toFixed(3)})`
              : `rgba(56, 189, 248, ${(0.18 + p * 0.28).toFixed(3)})`
          ctx.lineWidth = isMyTurn ? 4 : 2.5
          ctx.beginPath()
          ctx.arc(c.x, c.y, c.radius + 5 + p * 2.5, 0, Math.PI * 2)
          ctx.stroke()
        }

        ctx.fillStyle = 'rgba(0,0,0,0.42)'
        ctx.beginPath()
        ctx.arc(c.x + 3, c.y + 5, c.radius, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = isFrozen ? '#bae6fd' : '#e2e8f0'
        ctx.strokeStyle = isFrozen ? '#38bdf8' : '#0f172a'
        ctx.lineWidth = isFrozen ? 4 : 2.5
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = primary
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius - 4.5, 0, Math.PI * 2)
        ctx.fill()

        ctx.strokeStyle = secondary
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.radius - 9, 0, Math.PI * 2)
        ctx.stroke()

        if (isFrozen) {
          ctx.fillStyle = 'rgba(147, 197, 253, 0.52)'
          ctx.beginPath()
          ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2)
          ctx.fill()
        }

        ctx.save()
        ctx.translate(c.x, c.y)
        if (tf.rotated) ctx.rotate(Math.PI * 0.5)
        ctx.fillStyle = isFrozen ? '#0c4a6e' : txtCol
        ctx.font = `900 ${c.radius > 34 ? 26 : 18}px "Chakra Petch", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(isFrozen ? '❄️' : String(c.number), 0, 1)
        ctx.restore()
      }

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
