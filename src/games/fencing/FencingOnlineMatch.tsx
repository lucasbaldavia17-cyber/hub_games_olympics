import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, Shield, Sparkles, Trophy, Volume2, VolumeX, Wind, Zap } from 'lucide-react'
import { getCountryByCode } from '../../shared/countries'
import type {
  FencingOnlineAction,
  FencingOnlineClash,
  FencingWindupEvent,
  FencingWindupState,
  RoomSnapshot,
  TeamId,
} from '../../multiplayer/types'
import { fencingAudio } from './audio'
import { getCoachHint, type CoachHint } from './logic'
import { renderFencingArena, spawnFencingSparks } from './renderer'
import { ENGARDE_X, LUNGE_REACH, type FencerRenderState, type SparkParticle } from './types'
import './fencing.css'

interface FencingOnlineMatchProps {
  room: RoomSnapshot
  myId: string
  muted: boolean
  livePos: { xA: number; xB: number } | null
  windup: FencingWindupEvent | null
  clashEvent: FencingOnlineClash | null
  onToggleMute: () => void
  onStep: (dir: -1 | 1) => void
  onAction: (action: FencingOnlineAction) => void
  onDodge: () => void
  onRematch: (returnToLobby: boolean) => void
  onLeave: () => void
}

interface SideWindupTrack {
  state: FencingWindupState
  startedAt: number
  durationMs: number
}

const EMPTY_TRACK = (): SideWindupTrack => ({ state: 'idle', startedAt: 0, durationMs: 0 })

export function FencingOnlineMatch({
  room,
  myId,
  muted,
  livePos,
  windup,
  clashEvent,
  onToggleMute,
  onStep,
  onAction,
  onDodge,
  onRematch,
  onLeave,
}: FencingOnlineMatchProps) {
  const match = room.fencingMatch
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [banner, setBanner] = useState<{ title: string; sub: string; color: string } | null>(null)
  const [coach, setCoach] = useState<CoachHint | null>(null)
  const [dodgeCool, setDodgeCool] = useState(false)
  const coachKeyRef = useRef('')

  const doDodge = () => {
    if (dodgeCool) return
    setDodgeCool(true)
    setTimeout(() => setDodgeCool(false), 900)
    fencingAudio.playSwish()
    onDodge()
  }
  const me = room.players.find((p) => p.id === myId)
  const myTeam: TeamId = me?.team ?? 'A'
  const matchRef = useRef(match)
  const livePosRef = useRef(livePos)
  const myIdRef = useRef(myId)
  myIdRef.current = myId
  matchRef.current = match
  livePosRef.current = livePos

  const stateRef = useRef({
    time: 0,
    shake: 0,
    sparks: [] as SparkParticle[],
    width: 1200,
    height: 700,
    trackA: EMPTY_TRACK(),
    trackB: EMPTY_TRACK(),
    left: {
      x: -ENGARDE_X,
      facing: 1,
      action: 'idle',
      animTimer: 0,
      windupProgress: 0,
      countryCode: 'BRA',
      primaryColor: '#facc15',
      secondaryColor: '#16a34a',
      name: 'A',
      isLocal: false,
      hitFlash: 0,
      lampColor: 'off',
    } as FencerRenderState,
    right: {
      x: ENGARDE_X,
      facing: -1,
      action: 'idle',
      animTimer: 0,
      windupProgress: 0,
      countryCode: 'FRA',
      primaryColor: '#2563eb',
      secondaryColor: '#ef4444',
      name: 'B',
      isLocal: false,
      hitFlash: 0,
      lampColor: 'off',
    } as FencerRenderState,
  })

  useEffect(() => {
    fencingAudio.setMuted(muted)
  }, [muted])

  useEffect(() => {
    if (!match) return
    const cA = getCountryByCode(match.activeACountry)
    const cB = getCountryByCode(match.activeBCountry)
    stateRef.current.left.countryCode = cA.code
    stateRef.current.left.primaryColor = cA.primary
    stateRef.current.left.secondaryColor = cA.secondary
    stateRef.current.left.name = match.activeAName
    stateRef.current.left.isLocal = match.activeAId === myId
    stateRef.current.right.countryCode = cB.code
    stateRef.current.right.primaryColor = cB.primary
    stateRef.current.right.secondaryColor = cB.secondary
    stateRef.current.right.name = match.activeBName
    stateRef.current.right.isLocal = match.activeBId === myId
    if (match.phase === 'engarde') {
      fencingAudio.playEnGarde()
      stateRef.current.trackA = EMPTY_TRACK()
      stateRef.current.trackB = EMPTY_TRACK()
      stateRef.current.left.action = 'idle'
      stateRef.current.right.action = 'idle'
      stateRef.current.left.windupProgress = 0
      stateRef.current.right.windupProgress = 0
      stateRef.current.left.lampColor = 'off'
      stateRef.current.right.lampColor = 'off'
      setBanner({ title: 'EN GARDE!', sub: `${match.activeAName} × ${match.activeBName}`, color: '#c4b5fd' })
    } else if (match.phase === 'fighting') {
      setBanner({ title: 'ALLEZ!', sub: '', color: '#4ade80' })
      setTimeout(() => setBanner((b) => (b?.title === 'ALLEZ!' ? null : b)), 550)
    }
  }, [match?.phase, match?.activeAId, match?.activeBId, match?.activeACountry, match?.activeBCountry, match?.activeAName, match?.activeBName, myId])

  useEffect(() => {
    if (!windup) return
    const st = stateRef.current
    const target = windup.side === 'A' ? st.left : st.right
    const track = windup.side === 'A' ? st.trackA : st.trackB
    track.state = windup.state
    track.startedAt = performance.now()
    track.durationMs = windup.durationMs
    target.action = windup.state
    target.windupProgress = 0
    target.animTimer = windup.durationMs / 1000

    if (windup.state === 'windup_lunge') {
      fencingAudio.playTelegraphLunge()
    } else if (windup.state === 'windup_feint') {
      fencingAudio.playTelegraphFeint()
    } else if (windup.state === 'parry') {
      fencingAudio.playSwish()
    }
  }, [windup])

  useEffect(() => {
    if (!clashEvent) return
    const st = stateRef.current
    if (clashEvent.actA) { st.left.action = clashEvent.actA; st.left.animTimer = 0.48; st.left.windupProgress = 0 }
    if (clashEvent.actB) { st.right.action = clashEvent.actB; st.right.animTimer = 0.48; st.right.windupProgress = 0 }
    st.left.lampColor = clashEvent.lampA
    st.right.lampColor = clashEvent.lampB
    if (clashEvent.isSpark) {
      fencingAudio.playClang()
      spawnFencingSparks(st.sparks, st.width * 0.5, st.height * (st.width < st.height ? 0.5 : 0.55), 24)
      st.shake = 10
    } else {
      fencingAudio.playSwish()
    }
    if (clashEvent.addA > 0 || clashEvent.addB > 0) {
      st.trackA = EMPTY_TRACK()
      st.trackB = EMPTY_TRACK()
      st.left.windupProgress = 0
      st.right.windupProgress = 0
      fencingAudio.playTouchBeep(clashEvent.outcome === 'double_touch')
      if (clashEvent.addA > 0 && clashEvent.addB === 0) {
        st.right.action = 'hit'
        st.right.hitFlash = 1
      } else if (clashEvent.addB > 0 && clashEvent.addA === 0) {
        st.left.action = 'hit'
        st.left.hitFlash = 1
      }
      setBanner({
        title: clashEvent.label,
        sub: clashEvent.legRotated ? `${clashEvent.sublabel} • TROCA DE DUPLA!` : clashEvent.sublabel,
        color:
          clashEvent.addA > clashEvent.addB
            ? myTeam === 'A' ? '#4ade80' : '#f87171'
            : clashEvent.addB > clashEvent.addA
            ? myTeam === 'B' ? '#4ade80' : '#f87171'
            : '#fde047',
      })
    } else if (clashEvent.label) {
      setBanner({ title: clashEvent.label, sub: clashEvent.sublabel, color: '#fde047' })
      setTimeout(() => setBanner((b) => (b?.title === clashEvent.label ? null : b)), 650)
    }
  }, [clashEvent, myTeam])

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
      const m = matchRef.current
      st.time += dt
      st.shake = Math.max(0, st.shake - dt * 24)

      const w = window.innerWidth
      const h = window.innerHeight
      st.width = w
      st.height = h
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Interpola posições autoritativas do servidor
      const txA = livePosRef.current?.xA ?? m?.xA ?? -ENGARDE_X
      const txB = livePosRef.current?.xB ?? m?.xB ?? ENGARDE_X
      st.left.x += (txA - st.left.x) * Math.min(1, dt * 16)
      st.right.x += (txB - st.right.x) * Math.min(1, dt * 16)

      // Anima o anel de reflexo (windupProgress 0 -> 1) suavemente em 60fps
      for (const [f, tr] of [
        [st.left, st.trackA],
        [st.right, st.trackB],
      ] as const) {
        f.hitFlash = Math.max(0, f.hitFlash - dt * 3.0)
        if (tr.state === 'windup_lunge' || tr.state === 'windup_feint') {
          const elapsed = ts - tr.startedAt
          f.windupProgress = tr.durationMs > 0 ? Math.max(0, Math.min(1, elapsed / tr.durationMs)) : 0
          if (f.action !== tr.state && m?.phase === 'fighting') f.action = tr.state
        } else if (tr.state === 'parry' || tr.state === 'vulnerable') {
          f.windupProgress = 0
          if (m?.phase === 'fighting') f.action = tr.state
        } else {
          f.windupProgress = 0
          if (f.animTimer > 0) {
            f.animTimer -= dt
            if (f.animTimer <= 0 && m?.phase === 'fighting') f.action = 'idle'
          }
        }
      }

      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const p = st.sparks[i]
        p.life -= dt
        if (p.life <= 0) { st.sparks.splice(i, 1); continue }
        p.vy += 420 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }

      const dist = Math.abs(st.right.x - st.left.x)
      if (m && m.phase === 'fighting') {
        const meIsA = m.activeAId === myIdRef.current
        const meIsB = m.activeBId === myIdRef.current
        if (meIsA || meIsB) {
          const mine = meIsA ? st.trackA.state : st.trackB.state
          const theirs = meIsA ? st.trackB.state : st.trackA.state
          const hint = getCoachHint(mine, theirs, dist <= LUNGE_REACH)
          if (hint.key !== coachKeyRef.current) {
            coachKeyRef.current = hint.key
            setCoach(hint)
          }
        }
      } else if (coachKeyRef.current !== '') {
        coachKeyRef.current = ''
        setCoach(null)
      }
      renderFencingArena(ctx, {
        width: w,
        height: h,
        time: st.time,
        left: st.left,
        right: st.right,
        lampA: m?.lampA ?? 'off',
        lampB: m?.lampB ?? 'off',
        sparks: st.sparks,
        shake: st.shake,
        inRange: dist <= LUNGE_REACH,
      })

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  if (!match) return null

  const isActiveFighter = match.activeAId === myId || match.activeBId === myId
  const isHost = room.hostId === myId
  const someoneDisconnected = room.players.some((p) => !p.connected)
  const didIWin = match.winnerTeam !== null && match.winnerTeam === myTeam
  const curXA = livePos?.xA ?? match.xA
  const curXB = livePos?.xB ?? match.xB
  const dist = Math.abs(curXB - curXA)
  const inRange = dist <= LUNGE_REACH
  const canAct = isActiveFighter && match.phase === 'fighting'

  return (
    <div className="fe-app">
      <canvas ref={canvasRef} className="fe-canvas" />

      <div className="fe-top-stack">
        <div className="fe-topbar">
          <button className="oh-icon-btn oh-glass" onClick={onLeave} title="Sair">
            <ArrowLeft size={16} />
          </button>

          <div className="fe-scoreboard oh-glass">
            <div className="fe-score-side">
              <span className={`fe-lamp-dot ${match.lampA}`} />
              <span>{getCountryByCode(match.activeACountry).flag}</span>
              <span className="fe-score-num">{match.scoreA}</span>
            </div>
            <div className="fe-score-mid">
              <span>{room.mode === '2v2' ? `REVEZ. 2×2` : '1×1'}</span>
              <span>ATÉ {match.targetTouches}</span>
            </div>
            <div className="fe-score-side">
              <span className="fe-score-num">{match.scoreB}</span>
              <span>{getCountryByCode(match.activeBCountry).flag}</span>
              <span className={`fe-lamp-dot ${match.lampB}`} />
            </div>
          </div>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className={`fe-status-pill oh-glass coach ${isActiveFighter && match.phase === 'fighting' && coach ? coach.tone : ''}`}>
          {!isActiveFighter
            ? `👁️ ${match.activeAName} × ${match.activeBName} • VOCÊ ENTRA NA PRÓXIMA TROCA!`
            : match.phase === 'engarde'
            ? 'EN GARDE... prepare-se!'
            : coach
            ? coach.text
            : '⚔️ Lute!'}
        </div>
      </div>

      {banner && match.phase !== 'finished' && (
        <div className="fe-banner" style={{ color: banner.color }}>
          <div className="fe-banner-title">{banner.title}</div>
          {banner.sub && <div className="fe-banner-sub">{banner.sub}</div>}
        </div>
      )}

      {isActiveFighter && match.phase !== 'finished' && (
        <div className="fe-controls">
          <div className="fe-step-row">
            <button className="fe-step-btn" disabled={!canAct} onClick={() => onStep(-1)}>
              <ChevronLeft size={18} /> Recuar
            </button>
            <span className={`fe-dist-badge ${inRange ? 'hot' : ''}`}>{dist.toFixed(1)}m</span>
            <button className={`fe-step-btn ${coach?.highlight === 'advance' ? 'hint' : ''}`} disabled={!canAct} onClick={() => onStep(1)}>
              Avançar <ChevronRight size={18} />
            </button>
          </div>
          <div className="fe-actions-row">
            <button className={`fe-action-btn lunge ${coach?.highlight === 'lunge' ? 'hint' : ''}`} disabled={!canAct} onClick={() => onAction('lunge')}>
              <Zap size={18} />
              <span className="fe-action-label">ESTOCADA</span>
              <span className="fe-action-sub">Ataque</span>
            </button>
            <button className={`fe-action-btn parry ${coach?.highlight === 'parry' ? 'hint' : ''}`} disabled={!canAct} onClick={() => onAction('parry')}>
              <Shield size={18} />
              <span className="fe-action-label">APARAR</span>
              <span className="fe-action-sub">Defesa</span>
            </button>
            <button className={`fe-action-btn feint ${coach?.highlight === 'feint' ? 'hint' : ''}`} disabled={!canAct} onClick={() => onAction('feint')}>
              <Sparkles size={18} />
              <span className="fe-action-label">FINTA</span>
              <span className="fe-action-sub">Engano</span>
            </button>
            <button
              className={`fe-action-btn dodge ${dodgeCool ? 'cooling' : ''} ${coach?.highlight === 'dodge' ? 'hint' : coach?.alsoDodge ? 'hint-soft' : ''}`}
              disabled={!canAct}
              onClick={doDodge}
            >
              <Wind size={18} />
              <span className="fe-action-label">ESQUIVAR</span>
              <span className="fe-action-sub">Fuga</span>
            </button>
          </div>
        </div>
      )}

      {someoneDisconnected && match.phase !== 'finished' && (
        <div
          className="on-shot-chip oh-glass"
          style={{
            position: 'fixed',
            bottom: 'calc(max(12px, var(--sab)) + 128px)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 40,
            borderColor: 'rgba(253, 224, 71, 0.55)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            pointerEvents: 'auto',
          }}
        >
          <span>⏳ Aguardando {room.players.find((p) => !p.connected)?.name ?? 'jogador'} voltar...</span>
          <button className="oh-btn-ghost" style={{ padding: '3px 9px', fontSize: 10 }} onClick={() => onRematch(true)}>
            Lobby
          </button>
        </div>
      )}

      {match.phase === 'finished' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={52} color={didIWin ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${didIWin ? 'good' : ''}`}>
            {match.winnerTeam === 'A' ? 'TIME A VENCEU!' : 'TIME B VENCEU!'}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 42, fontWeight: 900, color: '#fde047' }}>
            {match.scoreA} × {match.scoreB}
          </div>
          <div className="oh-btn-row">
            {isHost ? (
              <button className="oh-primary-btn" onClick={() => onRematch(false)}>
                <RotateCcw size={16} /> Revanche
              </button>
            ) : (
              <span style={{ fontSize: 13, color: '#94a3b8' }}>Aguardando host...</span>
            )}
            <button className="oh-btn-ghost" onClick={() => onRematch(true)}>Lobby</button>
            <button className="oh-btn-ghost" onClick={onLeave}>Sair</button>
          </div>
        </div>
      )}
    </div>
  )
}
