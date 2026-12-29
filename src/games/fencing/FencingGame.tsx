import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Globe, HelpCircle, RotateCcw, Shield, Sparkles, Trophy, Volume2, VolumeX, Wind, Zap } from 'lucide-react'
import { getCountryByCode } from '../../shared/countries'
import type { Country, MedalType } from '../../shared/types'
import { fencingAudio } from './audio'
import { chooseAiDecision, getCoachHint, resolveFencingClash, type CoachHint, type CoachState } from './logic'
import { FencingTutorial, hasSeenFencingTutorial } from './FencingTutorial'
import { renderFencingArena, spawnFencingSparks } from './renderer'
import {
  ENGARDE_X,
  FENCING_TOURNAMENT_STAGES,
  FEINT_REACH,
  LUNGE_REACH,
  MIN_GAP,
  PARRY_ACTIVE_MS,
  PISTE_HALF,
  RECOVERY_MS,
  STEP_DIST,
  type FencerRenderState,
  type FencingAction,
  type FencingPhase,
  type SparkParticle,
} from './types'
import './fencing.css'

type LiveFighterKind = 'idle' | 'windup_lunge' | 'windup_feint' | 'parry' | 'recovery'

interface LiveFighterState {
  kind: LiveFighterKind
  timer: number
  duration: number
  aiReacted: boolean
  aiReactDelay: number
}

const IDLE_LIVE = (): LiveFighterState => ({
  kind: 'idle',
  timer: 0,
  duration: 0,
  aiReacted: false,
  aiReactDelay: 0,
})

const FE_SESSION_KEY = 'hub-olimpico-fencing-session-v1'

interface FencingGameProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToHub: () => void
  onOpenOnline: () => void
  onRecordResult: (score: number, forcedMedal?: MedalType) => void
}

export function FencingGame({
  country,
  muted,
  onToggleMute,
  onBackToHub,
  onOpenOnline,
  onRecordResult,
}: FencingGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [screen, setScreen] = useState<'menu' | 'play'>(() => {
    try {
      return localStorage.getItem(FE_SESSION_KEY) ? 'play' : 'menu'
    } catch {
      return 'menu'
    }
  })
  const [mode, setMode] = useState<'tournament' | 'quick'>('tournament')
  const [stageIdx, setStageIdx] = useState(0)
  const [scoreA, setScoreA] = useState(0)
  const [scoreB, setScoreB] = useState(0)
  const [phase, setPhase] = useState<FencingPhase>('engarde')
  const [lampA, setLampA] = useState<'green' | 'white' | 'off'>('off')
  const [lampB, setLampB] = useState<'red' | 'white' | 'off'>('off')
  const [distLabel, setDistLabel] = useState(4.0)
  const [banner, setBanner] = useState<{ title: string; sub: string; color: string } | null>(null)
  const [winner, setWinner] = useState<'A' | 'B' | null>(null)
  const [totalPts, setTotalPts] = useState(0)
  const [coach, setCoach] = useState<CoachHint | null>(null)
  const [dodgeCool, setDodgeCool] = useState(false)
  const [showTutorial, setShowTutorial] = useState(false)
  const pendingStartRef = useRef<(() => void) | null>(null)
  const coachKeyRef = useRef('')

  const requestStart = (fn: () => void) => {
    if (hasSeenFencingTutorial()) {
      fn()
    } else {
      pendingStartRef.current = fn
      setShowTutorial(true)
    }
  }

  const closeTutorial = () => {
    setShowTutorial(false)
    const fn = pendingStartRef.current
    pendingStartRef.current = null
    fn?.()
  }
  const stateRef = useRef({
    screen: 'menu' as 'menu' | 'play',
    mode: 'tournament' as 'tournament' | 'quick',
    stageIdx: 0,
    targetTouches: 5,
    aiSkill: 0.36,
    scoreA: 0,
    scoreB: 0,
    totalPts: 0,
    phase: 'engarde' as FencingPhase,
    phaseTimer: 0,
    aiTimer: 0.7,
    cooldown: 0,
    dodgeCd: 0,    playerHistory: [] as FencingAction[],
    lampA: 'off' as 'green' | 'white' | 'off',
    lampB: 'off' as 'red' | 'white' | 'off',
    sparks: [] as SparkParticle[],
    shake: 0,
    time: 0,
    width: 1200,
    height: 700,
    swipeStartX: null as number | null,
    liveA: IDLE_LIVE(),
    liveB: IDLE_LIVE(),
    left: {
      x: -ENGARDE_X,
      facing: 1,
      action: 'idle',
      animTimer: 0,
      windupProgress: 0,
      countryCode: country.code,
      primaryColor: country.primary,
      secondaryColor: country.secondary,
      name: 'Você',
      isLocal: true,
      hitFlash: 0,
      lampColor: 'off',
    } as FencerRenderState,
    right: {
      x: ENGARDE_X,
      facing: -1,
      action: 'idle',
      animTimer: 0,
      windupProgress: 0,
      countryCode: 'ESP',
      primaryColor: '#dc2626',
      secondaryColor: '#facc15',
      name: 'ESP',
      isLocal: false,
      hitFlash: 0,
      lampColor: 'off',
    } as FencerRenderState,
  })

  useEffect(() => {
    fencingAudio.setMuted(muted)
  }, [muted])

  const saveSession = useCallback(() => {
    const st = stateRef.current
    if (st.screen !== 'play' || st.phase === 'match_over') return
    try {
      localStorage.setItem(
        FE_SESSION_KEY,
        JSON.stringify({
          mode: st.mode,
          stageIdx: st.stageIdx,
          scoreA: st.scoreA,
          scoreB: st.scoreB,
          totalPts: st.totalPts,
        })
      )
    } catch {
      // ignora
    }
  }, [])

  const startBout = useCallback(
    (
      nextMode: 'tournament' | 'quick',
      nextStageIdx: number,
      resume?: { scoreA: number; scoreB: number; totalPts: number }
    ) => {
      const stage = FENCING_TOURNAMENT_STAGES[Math.min(FENCING_TOURNAMENT_STAGES.length - 1, nextStageIdx)]
      const oppCountry = getCountryByCode(nextMode === 'tournament' ? stage.opponentCode : 'FRA')
      const st = stateRef.current

      st.screen = 'play'
      st.mode = nextMode
      st.stageIdx = nextStageIdx
      st.targetTouches = nextMode === 'tournament' ? stage.targetTouches : 5
      st.aiSkill = nextMode === 'tournament' ? stage.aiSkill : 0.5
      st.scoreA = resume?.scoreA ?? 0
      st.scoreB = resume?.scoreB ?? 0
      st.totalPts = resume?.totalPts ?? 0
      st.playerHistory = []
      st.left = {
        ...st.left,
        x: -ENGARDE_X,
        action: 'idle',
        animTimer: 0,
        windupProgress: 0,
        countryCode: country.code,
        primaryColor: country.primary,
        secondaryColor: country.secondary,
        hitFlash: 0,
        lampColor: 'off',
      }
      st.right = {
        ...st.right,
        x: ENGARDE_X,
        action: 'idle',
        animTimer: 0,
        windupProgress: 0,
        countryCode: oppCountry.code,
        primaryColor: oppCountry.primary,
        secondaryColor: oppCountry.secondary,
        name: oppCountry.code,
        hitFlash: 0,
        lampColor: 'off',
      }
      st.liveA = IDLE_LIVE()
      st.liveB = IDLE_LIVE()
      st.lampA = 'off'
      st.lampB = 'off'
      st.phase = 'engarde'
      st.phaseTimer = 1.05
      st.aiTimer = 0.7
      st.sparks = []

      setScreen('play')
      setMode(nextMode)
      setStageIdx(nextStageIdx)
      setScoreA(st.scoreA)
      setScoreB(st.scoreB)
      setTotalPts(st.totalPts)
      setLampA('off')
      setLampB('off')
      setWinner(null)
      setPhase('engarde')
      setBanner({ title: 'EN GARDE!', sub: 'Prepare-se...', color: '#c4b5fd' })
      fencingAudio.unlock()
      fencingAudio.playEnGarde()
    },
    [country]
  )

  useEffect(() => {
    try {
      const raw = localStorage.getItem(FE_SESSION_KEY)
      if (raw) {
        const p = JSON.parse(raw) as { mode: 'tournament' | 'quick'; stageIdx: number; scoreA: number; scoreB: number; totalPts: number }
        startBout(p.mode || 'tournament', p.stageIdx || 0, p)
      }
    } catch {
      // ignora
    }
  }, [startBout])

  const applyClash = useCallback(
    (actA: FencingAction | null, actB: FencingAction | null, customSublabel?: string) => {
      const st = stateRef.current
      if (st.phase !== 'fighting') return
      const dist = Math.abs(st.right.x - st.left.x)
      const res = resolveFencingClash(actA, actB, dist)

      if (actA) {
        st.left.action = actA
        st.left.animTimer = 0.45
        st.left.windupProgress = 0
      }
      if (actB) {
        st.right.action = actB
        st.right.animTimer = 0.45
        st.right.windupProgress = 0
      }

      if (res.isSpark) {
        fencingAudio.playClang()
        spawnFencingSparks(st.sparks, st.width * 0.5, st.height * (st.width < st.height ? 0.5 : 0.55), 22)
        st.shake = 10
      } else {
        fencingAudio.playSwish()
      }

      if (res.addA > 0 || res.addB > 0) {
        st.liveA = IDLE_LIVE()
        st.liveB = IDLE_LIVE()
        fencingAudio.playTouchBeep(res.outcome === 'double_touch')
        st.scoreA += res.addA
        st.scoreB += res.addB
        if (res.addA > 0) st.totalPts += 200
        st.lampA = res.lampA
        st.lampB = res.lampB
        st.left.lampColor = res.lampA
        st.right.lampColor = res.lampB
        if (res.addA > 0 && res.addB === 0) {
          st.right.action = 'hit'
          st.right.hitFlash = 1
        } else if (res.addB > 0 && res.addA === 0) {
          st.left.action = 'hit'
          st.left.hitFlash = 1
        }
        setScoreA(st.scoreA)
        setScoreB(st.scoreB)
        setTotalPts(st.totalPts)
        setLampA(res.lampA)
        setLampB(res.lampB)
        setBanner({
          title: res.label,
          sub: customSublabel ?? res.sublabel,
          color: res.addA > res.addB ? '#4ade80' : res.addB > res.addA ? '#f87171' : '#fde047',
        })

        // Checa vitória (se empatar no match point por toque duplo, morte súbita!)
        const aWins = st.scoreA >= st.targetTouches && st.scoreA > st.scoreB
        const bWins = st.scoreB >= st.targetTouches && st.scoreB > st.scoreA
        if (aWins || bWins) {
          const wTeam: 'A' | 'B' = aWins ? 'A' : 'B'
          st.phase = 'match_over'
          setWinner(wTeam)
          setPhase('match_over')
          try { localStorage.removeItem(FE_SESSION_KEY) } catch {}
          if (wTeam === 'A') {
            st.left.action = 'celebrate'
            fencingAudio.playVictory()
            const stage = FENCING_TOURNAMENT_STAGES[st.stageIdx]
            const pts = st.totalPts + (st.mode === 'tournament' ? stage.bonusPts : 200)
            st.totalPts = pts
            setTotalPts(pts)
            const forced: MedalType | undefined =
              st.mode === 'tournament'
                ? st.stageIdx >= 3 ? 'gold' : st.stageIdx >= 2 ? 'silver' : st.stageIdx >= 1 ? 'bronze' : undefined
                : undefined
            onRecordResult(pts, forced)
          } else {
            st.right.action = 'celebrate'
          }
          return
        }

        st.phase = 'clash_pause'
        st.phaseTimer = 1.35
        setPhase('clash_pause')
        saveSession()
      } else {
        if (res.pushback > 0) {
          st.left.x = Math.max(-PISTE_HALF + 0.3, st.left.x - res.pushback * 0.5)
          st.right.x = Math.min(PISTE_HALF - 0.3, st.right.x + res.pushback * 0.5)
        }
        if (res.label) {
          setBanner({ title: res.label, sub: customSublabel ?? res.sublabel, color: '#fde047' })
          setTimeout(() => setBanner((b) => (b?.title === res.label ? null : b)), 650)
        }
        st.cooldown = 0.25
      }
    },
    [onRecordResult, saveSession]
  )

  const handlePlayerStep = useCallback((dir: -1 | 1) => {
    const st = stateRef.current
    if (st.phase !== 'fighting') return
    if (st.liveA.kind !== 'idle') return
    fencingAudio.unlock()
    const nextX = st.left.x + dir * STEP_DIST
    if (nextX < -PISTE_HALF) {
      // Saiu da pista!
      st.liveA = IDLE_LIVE()
      st.liveB = IDLE_LIVE()
      st.scoreB++
      st.lampB = 'red'
      setScoreB(st.scoreB)
      setLampB('red')
      setBanner({ title: 'SAÍDA DE PISTA!', sub: 'Ponto para o adversário!', color: '#f87171' })
      fencingAudio.playTouchBeep(false)
      if (st.scoreB >= st.targetTouches && st.scoreB > st.scoreA) {
        st.phase = 'match_over'
        setWinner('B')
        setPhase('match_over')
        try { localStorage.removeItem(FE_SESSION_KEY) } catch {}
      } else {
        st.phase = 'clash_pause'
        st.phaseTimer = 1.35
        setPhase('clash_pause')
      }
      return
    }
    st.left.x = Math.min(st.right.x - MIN_GAP, nextX)
    fencingAudio.playSwish()
  }, [])

  const handlePlayerDodge = useCallback(() => {
    const st = stateRef.current
    if (st.phase !== 'fighting' || st.liveA.kind !== 'idle' || st.dodgeCd > 0) return
    fencingAudio.unlock()
    st.dodgeCd = 0.9
    setDodgeCool(true)
    setTimeout(() => setDodgeCool(false), 900)
    st.left.x = Math.max(-PISTE_HALF + 0.3, st.left.x - STEP_DIST * 2)
    fencingAudio.playSwish()
  }, [])

  const handlePlayerAction = useCallback(
    (action: FencingAction) => {
      const st = stateRef.current
      if (st.phase !== 'fighting' || st.cooldown > 0) return
      if (st.liveA.kind !== 'idle') return
      fencingAudio.unlock()
      st.playerHistory.push(action)
      const dist = Math.abs(st.right.x - st.left.x)
      const aiKind = st.liveB.kind

      // === REAÇÕES DE REFLEXO IMEDIATAS CONTRA O ESTADO ATUAL DA IA ===
      if (action === 'parry') {
        if (aiKind === 'windup_lunge' && dist <= LUNGE_REACH + 0.35) {
          applyClash('parry', 'lunge', 'Reflexo perfeito! Riposte!')
          return
        }
        if (aiKind === 'windup_feint' && dist <= FEINT_REACH) {
          applyClash('parry', 'feint', 'Caiu na finta!')
          return
        }
        // Levanta escudo ciano por 380ms
        st.liveA = { kind: 'parry', timer: PARRY_ACTIVE_MS / 1000, duration: PARRY_ACTIVE_MS / 1000, aiReacted: false, aiReactDelay: 0 }
        st.left.action = 'parry'
        st.left.animTimer = PARRY_ACTIVE_MS / 1000
        st.left.windupProgress = 0
        fencingAudio.playSwish()
        return
      }

      if (action === 'lunge') {
        if (aiKind === 'recovery' && dist <= LUNGE_REACH) {
          applyClash('lunge', null, 'Puniu o erro!')
          return
        }
        if (aiKind === 'windup_feint' && dist <= LUNGE_REACH) {
          applyClash('lunge', 'feint', 'Reflexo! Cortou a finta!')
          return
        }
        if (aiKind === 'windup_lunge' && dist <= LUNGE_REACH) {
          applyClash('lunge', 'lunge')
          return
        }
        if (aiKind === 'parry' && dist <= LUNGE_REACH + 0.35) {
          applyClash('lunge', 'parry')
          return
        }
        // Inicia preparação rápida da estocada (320ms) — IA pode tentar reagir!
        const dur = 0.32
        st.liveA = {
          kind: 'windup_lunge',
          timer: dur,
          duration: dur,
          aiReacted: false,
          aiReactDelay: 0.14 + Math.random() * 0.09,
        }
        st.left.action = 'windup_lunge'
        st.left.windupProgress = 0
        fencingAudio.playTelegraphLunge()
        return
      }

      if (action === 'feint') {
        if (aiKind === 'recovery' && dist <= FEINT_REACH) {
          applyClash('feint', null, 'Puniu o erro!')
          return
        }
        if (aiKind === 'parry' && dist <= FEINT_REACH) {
          applyClash('feint', 'parry', 'Finta perfeita!')
          return
        }
        const dur = 0.36
        st.liveA = {
          kind: 'windup_feint',
          timer: dur,
          duration: dur,
          aiReacted: false,
          aiReactDelay: 0.16 + Math.random() * 0.1,
        }
        st.left.action = 'windup_feint'
        st.left.windupProgress = 0
        fencingAudio.playTelegraphFeint()
      }
    },
    [applyClash]
  )

  // Loop 60fps
  useEffect(() => {
    if (screen !== 'play') return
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
      st.shake = Math.max(0, st.shake - dt * 24)
      st.cooldown = Math.max(0, st.cooldown - dt)
      st.dodgeCd = Math.max(0, st.dodgeCd - dt)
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

      // Animações
      for (const f of [st.left, st.right]) {
        f.hitFlash = Math.max(0, f.hitFlash - dt * 3.0)
        if (f.animTimer > 0) {
          f.animTimer -= dt
          if (f.animTimer <= 0 && st.phase === 'fighting') {
            if (f.action !== 'windup_lunge' && f.action !== 'windup_feint' && f.action !== 'parry' && f.action !== 'vulnerable') {
              f.action = 'idle'
            }
          }
        }
      }

      // Faíscas
      for (let i = st.sparks.length - 1; i >= 0; i--) {
        const p = st.sparks[i]
        p.life -= dt
        if (p.life <= 0) { st.sparks.splice(i, 1); continue }
        p.vy += 420 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
      }

      if (st.phase === 'engarde') {
        st.phaseTimer -= dt
        if (st.phaseTimer <= 0) {
          st.phase = 'fighting'
          setPhase('fighting')
          setBanner({ title: 'ALLEZ!', sub: '', color: '#4ade80' })
          setTimeout(() => setBanner((b) => (b?.title === 'ALLEZ!' ? null : b)), 550)
        }
      } else if (st.phase === 'clash_pause') {
        st.phaseTimer -= dt
        if (st.phaseTimer <= 0) {
          st.left.x = -ENGARDE_X
          st.right.x = ENGARDE_X
          st.left.action = 'idle'
          st.right.action = 'idle'
          st.left.windupProgress = 0
          st.right.windupProgress = 0
          st.left.lampColor = 'off'
          st.right.lampColor = 'off'
          st.liveA = IDLE_LIVE()
          st.liveB = IDLE_LIVE()
          st.lampA = 'off'
          st.lampB = 'off'
          setLampA('off')
          setLampB('off')
          st.phase = 'engarde'
          st.phaseTimer = 0.85
          setPhase('engarde')
          setBanner({ title: 'EN GARDE!', sub: '', color: '#c4b5fd' })
          fencingAudio.playEnGarde()
        }
      } else if (st.phase === 'fighting') {
        const distNow = Math.abs(st.right.x - st.left.x)

        // === Atualiza estado live do JOGADOR (A) ===
        if (st.liveA.kind === 'windup_lunge' || st.liveA.kind === 'windup_feint') {
          st.liveA.timer -= dt
          st.left.windupProgress = Math.max(0, Math.min(1, 1 - st.liveA.timer / Math.max(0.01, st.liveA.duration)))

          // IA tenta ler o brilho do jogador (chance 0.18..0.62, maior se jogador repetir o mesmo golpe!)
          if (!st.liveA.aiReacted && st.liveB.kind === 'idle' && distNow <= LUNGE_REACH + 0.35) {
            st.liveA.aiReactDelay -= dt
            if (st.liveA.aiReactDelay <= 0) {
              st.liveA.aiReacted = true
              const recent = st.playerHistory.slice(-4)
              const targetAct: FencingAction = st.liveA.kind === 'windup_lunge' ? 'lunge' : 'feint'
              const spamCount = recent.filter((a) => a === targetAct).length
              const reactChance = Math.min(0.62, 0.18 + st.stageIdx * 0.11 + (spamCount >= 2 ? 0.18 : 0))
              if (Math.random() < reactChance) {
                const counter: FencingAction = st.liveA.kind === 'windup_lunge' ? 'parry' : 'lunge'
                applyClash(targetAct, counter, counter === 'parry' ? 'IA aparou seu golpe!' : 'IA cortou sua finta!')
              }
            }
          }

          if (st.phase === 'fighting' && st.liveA.timer <= 0) {
            const pAct: FencingAction = st.liveA.kind === 'windup_lunge' ? 'lunge' : 'feint'
            const maxR = pAct === 'lunge' ? LUNGE_REACH : FEINT_REACH
            st.left.windupProgress = 0
            if (st.liveB.kind === 'parry' && distNow <= maxR + 0.35) {
              applyClash(pAct, 'parry')
            } else if (distNow <= maxR) {
              applyClash(pAct, null)
            } else {
              // No vazio! Entra em recuperação vulnerável!
              st.liveA = { kind: 'recovery', timer: RECOVERY_MS / 1000, duration: RECOVERY_MS / 1000, aiReacted: false, aiReactDelay: 0 }
              st.left.action = 'vulnerable'
              fencingAudio.playSwish()
              setBanner({ title: 'NO VAZIO!', sub: 'Cuidado: guarda aberta!', color: '#fde047' })
              setTimeout(() => setBanner((b) => (b?.title === 'NO VAZIO!' ? null : b)), 520)
            }
          }
        } else if (st.liveA.kind === 'parry') {
          st.liveA.timer -= dt
          if (st.liveA.timer <= 0) {
            st.liveA = { kind: 'recovery', timer: 0.36, duration: 0.36, aiReacted: false, aiReactDelay: 0 }
            st.left.action = 'vulnerable'
          }
        } else if (st.liveA.kind === 'recovery') {
          st.liveA.timer -= dt
          if (st.liveA.timer <= 0) {
            st.liveA = IDLE_LIVE()
            st.left.action = 'idle'
          }
        }

        // === Atualiza estado live da IA (B) ===
        if (st.phase === 'fighting') {
          if (st.liveB.kind === 'windup_lunge' || st.liveB.kind === 'windup_feint') {
            st.liveB.timer -= dt
            st.right.windupProgress = Math.max(0, Math.min(1, 1 - st.liveB.timer / Math.max(0.01, st.liveB.duration)))
            if (st.liveB.timer <= 0) {
              const aiAct: FencingAction = st.liveB.kind === 'windup_lunge' ? 'lunge' : 'feint'
              const maxR = aiAct === 'lunge' ? LUNGE_REACH : FEINT_REACH
              st.right.windupProgress = 0
              if (st.liveA.kind === 'parry' && distNow <= maxR + 0.35) {
                applyClash('parry', aiAct, aiAct === 'lunge' ? 'Aparou na hora certa!' : 'Caiu na finta!')
              } else if (distNow <= maxR) {
                applyClash(null, aiAct)
              } else {
                // Jogador esquivou recuando! IA fica ! ABERTO ! por 560ms!
                st.liveB = { kind: 'recovery', timer: 0.56, duration: 0.56, aiReacted: false, aiReactDelay: 0 }
                st.right.action = 'vulnerable'
                fencingAudio.playSwish()
                setBanner({ title: 'ESQUIVA!', sub: 'Rival ! ABERTO ! — ataque!', color: '#38bdf8' })
                setTimeout(() => setBanner((b) => (b?.title === 'ESQUIVA!' ? null : b)), 580)
              }
            }
          } else if (st.liveB.kind === 'parry') {
            st.liveB.timer -= dt
            if (st.liveB.timer <= 0) {
              st.liveB = { kind: 'recovery', timer: 0.36, duration: 0.36, aiReacted: false, aiReactDelay: 0 }
              st.right.action = 'vulnerable'
            }
          } else if (st.liveB.kind === 'recovery') {
            st.liveB.timer -= dt
            if (st.liveB.timer <= 0) {
              st.liveB = IDLE_LIVE()
              st.right.action = 'idle'
            }
          } else {
            // IA livre: decide avançar, recuar ou iniciar ataque COM TELÉGRAFO!
            st.aiTimer -= dt
            if (st.aiTimer <= 0) {
              const decision = chooseAiDecision(distNow, st.aiSkill, st.playerHistory, st.right.x)
              if (decision.kind === 'step_in') {
                st.right.x = Math.max(st.left.x + MIN_GAP, st.right.x - STEP_DIST)
              } else if (decision.kind === 'step_back') {
                st.right.x = Math.min(PISTE_HALF - 0.3, st.right.x + STEP_DIST)
              } else if (decision.kind === 'lunge') {
                const dur = Math.max(0.37, (580 - st.stageIdx * 70) / 1000)
                st.liveB = { kind: 'windup_lunge', timer: dur, duration: dur, aiReacted: false, aiReactDelay: 0 }
                st.right.action = 'windup_lunge'
                st.right.windupProgress = 0
                fencingAudio.playTelegraphLunge()
              } else if (decision.kind === 'feint') {
                const dur = Math.max(0.425, (620 - st.stageIdx * 65) / 1000)
                st.liveB = { kind: 'windup_feint', timer: dur, duration: dur, aiReacted: false, aiReactDelay: 0 }
                st.right.action = 'windup_feint'
                st.right.windupProgress = 0
                fencingAudio.playTelegraphFeint()
              } else if (decision.kind === 'parry') {
                const dur = PARRY_ACTIVE_MS / 1000
                st.liveB = { kind: 'parry', timer: dur, duration: dur, aiReacted: false, aiReactDelay: 0 }
                st.right.action = 'parry'
                st.right.animTimer = dur
                st.right.windupProgress = 0
                fencingAudio.playSwish()
              }
              st.aiTimer = Math.max(0.55, 1.35 - st.aiSkill * 0.55) + Math.random() * 0.35
            }
          }
        }
      }

      const dist = Math.abs(st.right.x - st.left.x)
      setDistLabel(Math.round(dist * 10) / 10)

      if (st.phase === 'fighting') {
        const oppState: CoachState = st.liveB.kind === 'recovery' ? 'vulnerable' : st.liveB.kind
        const meState: CoachState = st.liveA.kind === 'recovery' ? 'vulnerable' : st.liveA.kind
        const hint = getCoachHint(meState, oppState, dist <= LUNGE_REACH)
        if (hint.key !== coachKeyRef.current) {
          coachKeyRef.current = hint.key
          setCoach(hint)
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
        lampA: st.lampA,
        lampB: st.lampB,
        sparks: st.sparks,
        shake: st.shake,
        inRange: dist <= LUNGE_REACH,
      })

      raf = requestAnimationFrame(loop)
    }

    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [screen, applyClash])

  // Atalhos opcionais no PC
  useEffect(() => {
    if (screen !== 'play') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'a' || e.key === 'ArrowLeft') handlePlayerStep(-1)
      else if (e.key === 'd' || e.key === 'ArrowRight') handlePlayerStep(1)
      else if (e.key === 'j' || e.key === '1') handlePlayerAction('lunge')
      else if (e.key === 'k' || e.key === '2') handlePlayerAction('parry')
      else if (e.key === 'l' || e.key === '3') handlePlayerAction('feint')
      else if (e.key === 'e' || e.key === '4') handlePlayerDodge()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [screen, handlePlayerStep, handlePlayerAction, handlePlayerDodge])

  const exitToHub = () => {
    try { localStorage.removeItem(FE_SESSION_KEY) } catch {}
    onBackToHub()
  }

  if (screen === 'menu') {
    return (
      <div className="mk-app">
        <div className="mk-overlay-center">
          <div className="mk-hero-panel mk-glass">
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button className="oh-btn-ghost" onClick={exitToHub} style={{ padding: '6px 12px', fontSize: 12 }}>
                <ArrowLeft size={14} /> {country.flag} Hub
              </button>
              <div className="mk-eyebrow" style={{ color: '#c4b5fd', borderColor: 'rgba(168,85,247,0.45)' }}>
                Grand Palais • Espada
              </div>
            </div>
            <h1 className="mk-title" style={{ background: 'linear-gradient(180deg, #fff, #e9d5ff, #a855f7)', WebkitBackgroundClip: 'text', backgroundClip: 'text' }}>
              Esgrima Olímpica
            </h1>
            <p className="mk-subtitle">
              Reflexo + leitura! <strong>⚡ Brilho Vermelho → APARAR!</strong> • <strong>🎭 Brilho Roxo → ESTOCADA!</strong> • Recue p/ esquivar e punir <strong>! ABERTO !</strong>
            </p>
            <div className="mk-mode-grid">
              <button className="mk-mode-card primary" onClick={() => requestStart(() => startBout('tournament', 0))}>
                <div className="mk-mode-name"><Trophy size={18} color="#fde047" /> Torneio Olímpico</div>
                <div className="mk-mode-desc">4 combates (Oitavas → Final no Grand Palais) valendo medalhas!</div>
              </button>
              <button className="mk-mode-card" onClick={() => requestStart(() => startBout('quick', 1))}>
                <div className="mk-mode-name"><Zap size={18} color="#a855f7" /> Duelo Rápido</div>
                <div className="mk-mode-desc">Combate direto até 5 toques contra a IA!</div>
              </button>
              <button
                className="mk-mode-card"
                onClick={() => requestStart(onOpenOnline)}
                style={{
                  gridColumn: '1 / -1',
                  borderColor: 'rgba(56, 189, 248, 0.72)',
                  background: 'linear-gradient(135deg, rgba(14,165,233,0.22), rgba(168,85,247,0.18))',
                }}
              >
                <div className="mk-mode-name"><Globe size={18} color="#38bdf8" /> Online 1×1 &amp; Revezamento 2×2</div>
                <div className="mk-mode-desc">Crie sala e duele com amigos ao vivo — no 2×2 a equipe reveza a cada 2 toques!</div>
              </button>
              <button
                className="mk-mode-card"
                onClick={() => { pendingStartRef.current = null; setShowTutorial(true) }}
                style={{ gridColumn: '1 / -1' }}
              >
                <div className="mk-mode-name"><HelpCircle size={18} color="#fde047" /> Como jogar</div>
                <div className="mk-mode-desc">Veja em 3 telas como ler o brilho do rival e reagir!</div>
              </button>
            </div>
          </div>
        </div>
        {showTutorial && <FencingTutorial onClose={closeTutorial} />}
      </div>
    )
  }

  const stage = FENCING_TOURNAMENT_STAGES[Math.min(FENCING_TOURNAMENT_STAGES.length - 1, stageIdx)]
  const oppFlag = getCountryByCode(mode === 'tournament' ? stage.opponentCode : 'FRA').flag
  const inRange = distLabel <= LUNGE_REACH

  return (
    <div className="fe-app">
      <canvas
        ref={canvasRef}
        className="fe-canvas"
        onPointerDown={(e) => {
          fencingAudio.unlock()
          stateRef.current.swipeStartX = e.clientX
        }}
        onPointerUp={(e) => {
          const sx = stateRef.current.swipeStartX
          stateRef.current.swipeStartX = null
          if (sx === null) return
          const dx = e.clientX - sx
          if (dx > 45) handlePlayerAction('lunge')
          else if (dx < -45) handlePlayerStep(-1)
        }}
      />

      <div className="fe-top-stack">
        <div className="fe-topbar">
          <button
            className="oh-icon-btn oh-glass"
            onClick={() => {
              try { localStorage.removeItem(FE_SESSION_KEY) } catch {}
              setScreen('menu')
              stateRef.current.screen = 'menu'
            }}
          >
            <ArrowLeft size={16} />
          </button>

          <div className="fe-scoreboard oh-glass">
            <div className="fe-score-side">
              <span className={`fe-lamp-dot ${lampA}`} />
              <span>{country.flag}</span>
              <span className="fe-score-num">{scoreA}</span>
            </div>
            <div className="fe-score-mid">
              <span>{mode === 'tournament' ? stage.name.toUpperCase() : 'DUELO'}</span>
              <span>ATÉ {stateRef.current.targetTouches}</span>
            </div>
            <div className="fe-score-side">
              <span className="fe-score-num">{scoreB}</span>
              <span>{oppFlag}</span>
              <span className={`fe-lamp-dot ${lampB}`} />
            </div>
          </div>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className={`fe-status-pill oh-glass coach ${phase === 'fighting' && coach ? coach.tone : ''}`}>
          {phase === 'engarde'
            ? 'EN GARDE... prepare-se!'
            : coach
            ? coach.text
            : inRange
            ? '⚔️ Em alcance!'
            : '↔️ Toque AVANÇAR'}
        </div>
      </div>

      {banner && phase !== 'match_over' && (
        <div className="fe-banner" style={{ color: banner.color }}>
          <div className="fe-banner-title">{banner.title}</div>
          {banner.sub && <div className="fe-banner-sub">{banner.sub}</div>}
        </div>
      )}

      {phase !== 'match_over' && (
        <div className="fe-controls">
          <div className="fe-step-row">
            <button className="fe-step-btn" disabled={phase !== 'fighting'} onClick={() => handlePlayerStep(-1)}>
              <ChevronLeft size={18} /> Recuar
            </button>
            <span className={`fe-dist-badge ${inRange ? 'hot' : ''}`}>{distLabel.toFixed(1)}m</span>
            <button className={`fe-step-btn ${coach?.highlight === 'advance' ? 'hint' : ''}`} disabled={phase !== 'fighting'} onClick={() => handlePlayerStep(1)}>
              Avançar <ChevronRight size={18} />
            </button>
          </div>
          <div className="fe-actions-row">
            <button className={`fe-action-btn lunge ${coach?.highlight === 'lunge' ? 'hint' : ''}`} disabled={phase !== 'fighting'} onClick={() => handlePlayerAction('lunge')}>
              <Zap size={18} />
              <span className="fe-action-label">ESTOCADA</span>
              <span className="fe-action-sub">Ataque</span>
            </button>
            <button className={`fe-action-btn parry ${coach?.highlight === 'parry' ? 'hint' : ''}`} disabled={phase !== 'fighting'} onClick={() => handlePlayerAction('parry')}>
              <Shield size={18} />
              <span className="fe-action-label">APARAR</span>
              <span className="fe-action-sub">Defesa</span>
            </button>
            <button className={`fe-action-btn feint ${coach?.highlight === 'feint' ? 'hint' : ''}`} disabled={phase !== 'fighting'} onClick={() => handlePlayerAction('feint')}>
              <Sparkles size={18} />
              <span className="fe-action-label">FINTA</span>
              <span className="fe-action-sub">Engano</span>
            </button>
            <button
              className={`fe-action-btn dodge ${dodgeCool ? 'cooling' : ''} ${coach?.highlight === 'dodge' ? 'hint' : coach?.alsoDodge ? 'hint-soft' : ''}`}
              disabled={phase !== 'fighting'}
              onClick={handlePlayerDodge}
            >
              <Wind size={18} />
              <span className="fe-action-label">ESQUIVAR</span>
              <span className="fe-action-sub">Fuga</span>
            </button>
          </div>
        </div>
      )}

      {phase === 'match_over' && (
        <div className="oh-center-banner oh-glass">
          <Trophy size={52} color={winner === 'A' ? '#fde047' : '#94a3b8'} />
          <div className={`oh-res-big ${winner === 'A' ? 'good' : 'foul'}`}>
            {winner === 'A' ? 'VITÓRIA!' : 'DERROTA'}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 38, fontWeight: 900, color: '#fff' }}>
            {scoreA} × {scoreB}
          </div>
          <p className="oh-res-note">
            {winner === 'A'
              ? `Combate vencido! +${totalPts} pontos enviados ao Hub Olímpico.`
              : 'Quase lá! Leia o padrão do rival e contra-ataque.'}
          </p>
          <div className="oh-btn-row">
            {winner === 'A' && mode === 'tournament' && stageIdx < FENCING_TOURNAMENT_STAGES.length - 1 ? (
              <button className="oh-primary-btn" onClick={() => startBout('tournament', stageIdx + 1)}>
                Próxima Fase <ChevronRight size={16} />
              </button>
            ) : (
              <button className="oh-primary-btn" onClick={() => startBout(mode, mode === 'tournament' && winner === 'A' ? 0 : stageIdx)}>
                <RotateCcw size={16} /> Jogar de Novo
              </button>
            )}
            <button className="oh-btn-ghost" onClick={exitToHub}>Hub</button>
          </div>
        </div>
      )}
    </div>
  )
}
