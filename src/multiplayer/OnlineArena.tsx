import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRightLeft,
  Check,
  Copy,
  Crown,
  Globe,
  Play,
  Share2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { COUNTRIES, getCountryByCode } from '../shared/countries'
import type { Country } from '../shared/types'
import { FootballOnlineMatch } from '../games/football/online/FootballOnlineMatch'
import { OnlinePenaltyMatch } from '../games/football/online/OnlinePenaltyMatch'
import { OnlineButtonSoccerMatch } from '../games/football/online/OnlineButtonSoccerMatch'
import { OnlineScoreHeroMatch } from '../games/football/online/OnlineScoreHeroMatch'
import { OnlineHeadBallMatch } from '../games/football/online/OnlineHeadBallMatch'
import { OnlineDribbleRushMatch } from '../games/football/online/OnlineDribbleRushMatch'
import { FencingOnlineMatch } from '../games/fencing/FencingOnlineMatch'
import {
  clearSavedOnlineRoom,
  getMultiplayerSocket,
  getOrCreateClientId,
  loadSavedOnlineRoom,
  saveOnlineRoom,
  type ConnStatus,
} from './socketClient'
import {
  CLIENT_ONLINE_SPORTS,
  getOnlineFootballModeMeta,
  ONLINE_FOOTBALL_MODES,
  type ButtonSoccerAimEvent,
  type ButtonSoccerGoalEvent,
  type ButtonSoccerPower,
  type ButtonSoccerShotEvent,
  type DribbleRushInputPayload,
  type DribbleRushMatchState,
  type FencingOnlineAction,
  type FencingOnlineClash,
  type FencingWindupEvent,
  type FootballResolvePayload,
  type FootballRoundResult,
  type FootballRoundSetup,
  type FootballShotPayload,
  type HeadBallInputPayload,
  type HeadBallMatchState,
  type HeadBallPower,
  type OnlineFootballMode,
  type OnlineSportId,
  type PenaltyResolvePayload,
  type PenaltyRoundResult,
  type PenaltyRoundSetup,
  type PenaltyShotPayload,
  type RoomMode,
  type RoomSnapshot,
  type ScoreHeroPlayerProgress,
  type ScoreHeroStageSummary,
  type TeamId,
} from './types'
import './online.css'

const NAME_STORAGE_KEY = 'hub-olimpico-online-name'

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fallback abaixo para HTTP / navegadores móveis restritos
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '0'
    ta.style.left = '-9999px'
    ta.style.fontSize = '16px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

interface OnlineArenaProps {
  country: Country
  muted: boolean
  initialRoomCode?: string
  initialSport?: OnlineSportId
  arenaScope?: 'all' | 'football'
  onToggleMute: () => void
  onSelectCountry: (code: string) => void
  onClearInitialRoomCode?: () => void
  onClose: () => void
}

export function OnlineArena({
  country,
  muted,
  initialRoomCode = '',
  initialSport = 'football',
  arenaScope = 'all',
  onToggleMute,
  onSelectCountry,
  onClearInitialRoomCode,
  onClose,
}: OnlineArenaProps) {
  const isFootballOnly = arenaScope === 'football'
  const [connStatus, setConnStatus] = useState<ConnStatus>('connecting')
  const [clientId] = useState<string>(() => getOrCreateClientId())
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })
  const [sportId, setSportId] = useState<OnlineSportId>(isFootballOnly ? 'football' : initialSport)
  const [footballMode, setFootballMode] = useState<OnlineFootballMode>('freekicks')
  const [createMode, setCreateMode] = useState<RoomMode>('1v1')
  const [createRounds, setCreateRounds] = useState<number>(5)
  const [joinCode, setJoinCode] = useState(initialRoomCode.toUpperCase())
  const [entryTab, setEntryTab] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create')
  const [room, setRoom] = useState<RoomSnapshot | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [copiedCode, setCopiedCode] = useState(false)
  const [joiningInvite, setJoiningInvite] = useState(false)
  const [readyPending, setReadyPending] = useState(false)
  const readyTimeoutRef = useRef<number | null>(null)
  const autoJoinAttemptedRef = useRef('')

  // Eventos em tempo real da partida de futebol (Faltas & Goleiro)
  const [liveGlove, setLiveGlove] = useState({ gx: 0, gy: 1.15 })
  const [roundEvent, setRoundEvent] = useState<FootballRoundSetup | null>(null)
  const [shotEvent, setShotEvent] = useState<FootballShotPayload | null>(null)
  const [resultEvent, setResultEvent] = useState<FootballRoundResult | null>(null)

  // Eventos em tempo real de Pênaltis Online
  const [penLiveGlove, setPenLiveGlove] = useState({ gx: 0, gy: 1.15 })
  const [penRoundEvent, setPenRoundEvent] = useState<PenaltyRoundSetup | null>(null)
  const [penShotEvent, setPenShotEvent] = useState<PenaltyShotPayload | null>(null)
  const [penResultEvent, setPenResultEvent] = useState<PenaltyRoundResult | null>(null)

  // Eventos em tempo real de Futebol de Botão Online
  const [bsAimEvent, setBsAimEvent] = useState<ButtonSoccerAimEvent | null>(null)
  const [bsShotEvent, setBsShotEvent] = useState<ButtonSoccerShotEvent | null>(null)
  const [bsGoalEvent, setBsGoalEvent] = useState<ButtonSoccerGoalEvent | null>(null)

  // Eventos em tempo real de Jogada de Mestre Online
  const [shProgressMap, setShProgressMap] = useState<Record<string, ScoreHeroPlayerProgress>>({})
  const [shStageSummary, setShStageSummary] = useState<ScoreHeroStageSummary | null>(null)

  // Eventos em tempo real de Cabeçudinhos 2D e Drible & Arrancada
  const [hbState, setHbState] = useState<HeadBallMatchState | null>(null)
  const [drState, setDrState] = useState<DribbleRushMatchState | null>(null)

  // Eventos em tempo real da Esgrima Olímpica
  const [feLivePos, setFeLivePos] = useState<{ xA: number; xB: number } | null>(null)
  const [feWindup, setFeWindup] = useState<FencingWindupEvent | null>(null)
  const [feClash, setFeClash] = useState<FencingOnlineClash | null>(null)

  const roomRef = useRef<RoomSnapshot | null>(null)
  roomRef.current = room

  const attemptRejoin = useCallback(
    (codeToJoin: string, playerName: string, playerCountry: string) => {
      const socket = getMultiplayerSocket()
      if (!socket.connected) return
      socket.emit(
        'room:rejoin',
        {
          code: codeToJoin,
          clientId,
          name: playerName,
          countryCode: playerCountry,
        },
        (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
          if (res?.ok && res.room) {
            setRoom(res.room)
            setError('')
            saveOnlineRoom({ code: res.room.code, name: playerName, countryCode: playerCountry })
          } else {
            clearSavedOnlineRoom()
            setRoom(null)
            if (res?.error) setError(res.error)
          }
        }
      )
    },
    [clientId]
  )

  useEffect(() => {
    const socket = getMultiplayerSocket()

    const onConnect = () => {
      setConnStatus('connected')
      // Retoma automaticamente a sala salva (troca de app / WhatsApp / reload da aba!)
      const activeCode = roomRef.current?.code
      if (activeCode) {
        const saved = loadSavedOnlineRoom()
        attemptRejoin(
          activeCode,
          saved?.name || name || 'Atleta',
          saved?.countryCode || country.code
        )
        return
      }
      // Se há convite na URL e ainda não estamos na sala, deixa o effect de autoJoin entrar uma única vez
      if (initialRoomCode) return
      const saved = loadSavedOnlineRoom()
      if (saved?.code) {
        attemptRejoin(saved.code, saved.name || name || 'Atleta', saved.countryCode || country.code)
      }
    }
    const onDisconnect = () => {
      setConnStatus('disconnected')
      setReadyPending(false)
    }
    const onRoomState = (next: RoomSnapshot) => {
      setRoom(next)
      setReadyPending(false)
      if (readyTimeoutRef.current !== null) {
        window.clearTimeout(readyTimeoutRef.current)
        readyTimeoutRef.current = null
      }
      if (next.status === 'lobby') {
        setRoundEvent(null)
        setShotEvent(null)
        setResultEvent(null)
        setPenRoundEvent(null)
        setPenShotEvent(null)
        setPenResultEvent(null)
        setBsAimEvent(null)
        setBsShotEvent(null)
        setBsGoalEvent(null)
        setShProgressMap({})
        setShStageSummary(null)
        setHbState(null)
        setDrState(null)
        setFeLivePos(null)
        setFeWindup(null)
        setFeClash(null)
      }
    }
    const onRoundStart = (r: FootballRoundSetup) => {
      setRoundEvent(r)
      setShotEvent(null)
      setResultEvent(null)
      setLiveGlove({ gx: 0, gy: 1.15 })
    }
    const onGloveUpdate = (g: { gx: number; gy: number }) => {
      setLiveGlove(g)
    }
    const onShotFired = (s: FootballShotPayload) => {
      setShotEvent(s)
    }
    const onRoundResult = (res: FootballRoundResult) => {
      setResultEvent(res)
    }
    const onPenRoundStart = (r: PenaltyRoundSetup) => {
      setPenRoundEvent(r)
      setPenShotEvent(null)
      setPenResultEvent(null)
      setPenLiveGlove({ gx: 0, gy: 1.15 })
    }
    const onPenGloveUpdate = (g: { gx: number; gy: number }) => {
      setPenLiveGlove(g)
    }
    const onPenShotFired = (s: PenaltyShotPayload) => {
      setPenShotEvent(s)
    }
    const onPenRoundResult = (res: PenaltyRoundResult) => {
      setPenResultEvent(res)
    }
    const onBsTurnStart = () => {
      setBsAimEvent(null)
    }
    const onBsAim = (a: ButtonSoccerAimEvent) => {
      setBsAimEvent(a)
    }
    const onBsShotFired = (s: ButtonSoccerShotEvent) => {
      setBsShotEvent(s)
      setBsAimEvent(null)
    }
    const onBsGoal = (g: ButtonSoccerGoalEvent) => {
      setBsGoalEvent(g)
    }
    const onShStageStart = () => {
      setShProgressMap({})
      setShStageSummary(null)
    }
    const onShProgress = (p: { stageIndex: number; player: ScoreHeroPlayerProgress }) => {
      setShProgressMap((prev) => ({ ...prev, [p.player.playerId]: p.player }))
    }
    const onShStageResult = (summary: ScoreHeroStageSummary) => {
      setShStageSummary(summary)
    }
    const onHbState = (state: HeadBallMatchState) => {
      setHbState(state)
    }
    const onDrState = (state: DribbleRushMatchState) => {
      setDrState(state)
    }
    const onFePos = (p: { xA: number; xB: number }) => {
      setFeLivePos(p)
    }
    const onFeWindup = (w: FencingWindupEvent) => {
      setFeWindup(w)
    }
    const onFeClash = (c: FencingOnlineClash) => {
      setFeClash(c)
      setFeLivePos({ xA: c.xA, xB: c.xB })
    }

    const onWakeUp = () => {
      if (document.hidden) return
      const activeCode = roomRef.current?.code
      if (!socket.connected) {
        socket.connect()
        return
      }
      if (activeCode) {
        const saved = loadSavedOnlineRoom()
        attemptRejoin(activeCode, saved?.name || name || 'Atleta', saved?.countryCode || country.code)
        return
      }
      if (initialRoomCode) return
      const saved = loadSavedOnlineRoom()
      if (saved?.code) {
        attemptRejoin(saved.code, saved.name || name || 'Atleta', saved.countryCode || country.code)
      }
    }

    if (socket.connected) {
      onConnect()
    } else {
      setConnStatus('connecting')
    }

    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    socket.on('room:state', onRoomState)
    socket.on('football:round_start', onRoundStart)
    socket.on('football:glove_update', onGloveUpdate)
    socket.on('football:shot_fired', onShotFired)
    socket.on('football:round_result', onRoundResult)
    socket.on('pen:round_start', onPenRoundStart)
    socket.on('pen:glove_update', onPenGloveUpdate)
    socket.on('pen:shot_fired', onPenShotFired)
    socket.on('pen:round_result', onPenRoundResult)
    socket.on('bs:turn_start', onBsTurnStart)
    socket.on('bs:aim', onBsAim)
    socket.on('bs:shot_fired', onBsShotFired)
    socket.on('bs:goal', onBsGoal)
    socket.on('sh:stage_start', onShStageStart)
    socket.on('sh:progress', onShProgress)
    socket.on('sh:stage_result', onShStageResult)
    socket.on('hb:state', onHbState)
    socket.on('dr:state', onDrState)
    socket.on('fe:pos', onFePos)
    socket.on('fe:windup', onFeWindup)
    socket.on('fe:clash', onFeClash)
    document.addEventListener('visibilitychange', onWakeUp)
    window.addEventListener('pageshow', onWakeUp)

    return () => {
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      socket.off('room:state', onRoomState)
      socket.off('football:round_start', onRoundStart)
      socket.off('football:glove_update', onGloveUpdate)
      socket.off('football:shot_fired', onShotFired)
      socket.off('football:round_result', onRoundResult)
      socket.off('pen:round_start', onPenRoundStart)
      socket.off('pen:glove_update', onPenGloveUpdate)
      socket.off('pen:shot_fired', onPenShotFired)
      socket.off('pen:round_result', onPenRoundResult)
      socket.off('bs:turn_start', onBsTurnStart)
      socket.off('bs:aim', onBsAim)
      socket.off('bs:shot_fired', onBsShotFired)
      socket.off('bs:goal', onBsGoal)
      socket.off('sh:stage_start', onShStageStart)
      socket.off('sh:progress', onShProgress)
      socket.off('sh:stage_result', onShStageResult)
      socket.off('hb:state', onHbState)
      socket.off('dr:state', onDrState)
      socket.off('fe:pos', onFePos)
      socket.off('fe:windup', onFeWindup)
      socket.off('fe:clash', onFeClash)
      document.removeEventListener('visibilitychange', onWakeUp)
      window.removeEventListener('pageshow', onWakeUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptRejoin, initialRoomCode])

  const persistName = (raw: string) => {
    const clean = raw.trim() || 'Atleta'
    try {
      localStorage.setItem(NAME_STORAGE_KEY, clean)
    } catch {
      // ignora
    }
    return clean
  }

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode.toUpperCase())
      setEntryTab('join')
    }
  }, [initialRoomCode])

  useEffect(() => {
    const cleanCode = initialRoomCode.trim().toUpperCase()
    if (!cleanCode || connStatus !== 'connected' || room) return
    if (autoJoinAttemptedRef.current === cleanCode) return
    autoJoinAttemptedRef.current = cleanCode

    const saved = loadSavedOnlineRoom()
    if (saved && saved.code !== cleanCode) {
      clearSavedOnlineRoom()
    }

    setJoiningInvite(true)
    setError('')
    const cleanName = persistName(saved?.code === cleanCode ? saved.name || name : name)
    const targetCountry = saved?.code === cleanCode ? saved.countryCode || country.code : country.code
    const socket = getMultiplayerSocket()
    socket.emit(
      'room:join',
      { code: cleanCode, clientId, name: cleanName, countryCode: targetCountry },
      (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
        setJoiningInvite(false)
        if (res?.ok && res.room) {
          setRoom(res.room)
          setError('')
          saveOnlineRoom({ code: res.room.code, name: cleanName, countryCode: targetCountry })
          window.history.replaceState({}, '', `/?room=${res.room.code}`)
        } else {
          setEntryTab('join')
          setJoinCode(cleanCode)
          setError(res?.error || 'Não foi possível entrar na sala do convite.')
        }
      }
    )
  }, [initialRoomCode, connStatus, room, clientId, name, country.code])

  const handleCreateRoom = () => {
    setError('')
    const cleanName = persistName(name)
    const socket = getMultiplayerSocket()
    socket.emit(
      'room:create',
      {
        clientId,
        name: cleanName,
        countryCode: country.code,
        sportId: isFootballOnly ? 'football' : sportId,
        footballMode,
        mode: createMode,
        roundsPerTeam: createRounds,
      },
      (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
        if (!res.ok) {
          setError(res.error || 'Não foi possível criar a sala.')
          return
        }
        if (res.room) {
          setRoom(res.room)
          saveOnlineRoom({ code: res.room.code, name: cleanName, countryCode: country.code })
          window.history.replaceState({}, '', `/?room=${res.room.code}`)
        }
      }
    )
  }

  const handleJoinRoom = (overrideCode?: string) => {
    setError('')
    const code = (overrideCode ?? joinCode).trim().toUpperCase()
    if (!code) {
      setError('Digite o código da sala para entrar.')
      return
    }
    const cleanName = persistName(name)
    const socket = getMultiplayerSocket()
    socket.emit(
      'room:join',
      { code, clientId, name: cleanName, countryCode: country.code },
      (res: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
        if (!res.ok) {
          setError(res.error || 'Não foi possível entrar na sala.')
          return
        }
        if (res.room) {
          setRoom(res.room)
          saveOnlineRoom({ code: res.room.code, name: cleanName, countryCode: country.code })
          window.history.replaceState({}, '', `/?room=${res.room.code}`)
        }
      }
    )
  }

  const handleLeaveRoom = useCallback(() => {
    autoJoinAttemptedRef.current = ''
    setJoiningInvite(false)
    setReadyPending(false)
    if (readyTimeoutRef.current !== null) {
      window.clearTimeout(readyTimeoutRef.current)
      readyTimeoutRef.current = null
    }
    clearSavedOnlineRoom()
    const socket = getMultiplayerSocket()
    socket.emit('room:leave')
    setRoom(null)
    setRoundEvent(null)
    setShotEvent(null)
    setResultEvent(null)
    setPenRoundEvent(null)
    setPenShotEvent(null)
    setPenResultEvent(null)
    setBsAimEvent(null)
    setBsShotEvent(null)
    setBsGoalEvent(null)
    setShProgressMap({})
    setShStageSummary(null)
    setHbState(null)
    setDrState(null)
    setFeLivePos(null)
    setFeWindup(null)
    setFeClash(null)
    setError('')
    onClearInitialRoomCode?.()
    if (window.location.search.includes('room=') || /^\/sala\//i.test(window.location.pathname)) {
      window.history.replaceState({}, '', '/')
    }
  }, [onClearInitialRoomCode])

  const handleCloseArena = () => {
    if (room) handleLeaveRoom()
    onClose()
  }

  const inviteUrl = room ? `${window.location.origin}/?room=${room.code}` : ''

  const handleCopyInvite = async () => {
    if (!room) return
    const ok = await copyTextReliable(inviteUrl)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } else {
      setError('Não foi possível copiar automaticamente. Toque no link acima e copie.')
    }
  }

  const handleCopyCode = async () => {
    if (!room) return
    const ok = await copyTextReliable(room.code)
    if (ok) {
      setCopiedCode(true)
      setTimeout(() => setCopiedCode(false), 2200)
    }
  }

  const handleShareInvite = async () => {
    if (!room) return
    const fbMeta = getOnlineFootballModeMeta(room.footballMode)
    const sportLabel = room.sportId === 'fencing' ? 'Esgrima Olímpica' : `Futebol (${fbMeta.name})`
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Hub Olímpico — Arena Online',
          text: `Vem pro duelo ${room.mode === '2v2' ? '2×2' : '1×1'} de ${sportLabel}! Código: ${room.code}`,
          url: inviteUrl,
        })
        return
      } catch {
        // usuário cancelou ou compartilhamento indisponível
      }
    }
    handleCopyInvite()
  }

  const handleGloveMove = useCallback((gx: number, gy: number) => {
    getMultiplayerSocket().emit('football:glove_move', { gx, gy })
  }, [])

  const handleShoot = useCallback((payload: FootballShotPayload) => {
    getMultiplayerSocket().emit('football:shoot', payload)
  }, [])

  const handleResolveShot = useCallback((payload: FootballResolvePayload) => {
    getMultiplayerSocket().emit('football:resolve_shot', payload)
  }, [])

  const handlePenGloveMove = useCallback((gx: number, gy: number) => {
    getMultiplayerSocket().emit('pen:glove_move', { gx, gy })
  }, [])

  const handlePenShoot = useCallback((payload: PenaltyShotPayload) => {
    getMultiplayerSocket().emit('pen:shoot', payload)
  }, [])

  const handlePenResolveShot = useCallback((payload: PenaltyResolvePayload) => {
    getMultiplayerSocket().emit('pen:resolve_shot', payload)
  }, [])

  const handleBsAim = useCallback((capId: string, pullX: number, pullY: number, power?: ButtonSoccerPower | null) => {
    getMultiplayerSocket().emit('bs:aim', { capId, pullX, pullY, power })
  }, [])

  const handleBsShoot = useCallback(
    (payload: { seq: number; capId: string; vx: number; vy: number; power?: ButtonSoccerPower | null }) => {
      getMultiplayerSocket().emit('bs:shoot', payload)
    },
    []
  )

  const handleShProgress = useCallback((payload: { stageIndex: number; attempts: number; touches: number }) => {
    getMultiplayerSocket().emit('sh:progress', payload)
  }, [])

  const handleShStageComplete = useCallback(
    (payload: {
      stageIndex: number
      scored: boolean
      attempts: number
      touches: number
      stars: number
      beautyScore?: number
      beautyTag?: string
    }) => {
      getMultiplayerSocket().emit('sh:stage_complete', payload)
    },
    []
  )

  const handleHbInput = useCallback((payload: HeadBallInputPayload) => {
    getMultiplayerSocket().emit('hb:input', payload)
  }, [])

  const handleHbPower = useCallback((power: HeadBallPower) => {
    getMultiplayerSocket().emit('hb:power', { power })
  }, [])

  const handleDrInput = useCallback((payload: DribbleRushInputPayload) => {
    getMultiplayerSocket().emit('dr:input', payload)
  }, [])

  const handleRematch = useCallback((returnToLobby: boolean) => {
    getMultiplayerSocket().emit('room:rematch', { returnToLobby })
  }, [])

  const handleFeStep = useCallback((dir: -1 | 1) => {
    getMultiplayerSocket().emit('fe:step', { dir })
  }, [])

  const handleFeDodge = useCallback(() => {
    getMultiplayerSocket().emit('fe:dodge')
  }, [])

  const handleFeAction = useCallback((action: FencingOnlineAction) => {
    getMultiplayerSocket().emit('fe:action', { action })
  }, [])

  // === TELA DE PARTIDA AO VIVO (ESGRIMA OLÍMPICA) ===
  if (room && (room.status === 'playing' || room.status === 'finished') && room.sportId === 'fencing') {
    return (
      <FencingOnlineMatch
        room={room}
        myId={clientId}
        muted={muted}
        livePos={feLivePos}
        windup={feWindup}
        clashEvent={feClash}
        onToggleMute={onToggleMute}
        onStep={handleFeStep}
        onAction={handleFeAction}
        onDodge={handleFeDodge}
        onRematch={handleRematch}
        onLeave={handleLeaveRoom}
      />
    )
  }

  // === TELA DE PARTIDA AO VIVO (FUTEBOL — 4 MODOS!) ===
  if (room && (room.status === 'playing' || room.status === 'finished') && room.sportId === 'football') {
    if (room.footballMode === 'penalties') {
      return (
        <OnlinePenaltyMatch
          room={room}
          myId={clientId}
          muted={muted}
          liveGlove={penLiveGlove}
          roundEvent={penRoundEvent}
          shotEvent={penShotEvent}
          resultEvent={penResultEvent}
          onToggleMute={onToggleMute}
          onGloveMove={handlePenGloveMove}
          onShoot={handlePenShoot}
          onResolveShot={handlePenResolveShot}
          onRematch={handleRematch}
          onLeave={handleLeaveRoom}
        />
      )
    }

    if (room.footballMode === 'button_soccer') {
      return (
        <OnlineButtonSoccerMatch
          room={room}
          myId={clientId}
          muted={muted}
          bsAimEvent={bsAimEvent}
          bsShotEvent={bsShotEvent}
          bsGoalEvent={bsGoalEvent}
          onToggleMute={onToggleMute}
          onAim={handleBsAim}
          onShoot={handleBsShoot}
          onRematch={handleRematch}
          onLeave={handleLeaveRoom}
        />
      )
    }

    if (room.footballMode === 'score_hero') {
      return (
        <OnlineScoreHeroMatch
          room={room}
          myId={clientId}
          muted={muted}
          shProgressMap={shProgressMap}
          shStageSummary={shStageSummary}
          onToggleMute={onToggleMute}
          onProgress={handleShProgress}
          onStageComplete={handleShStageComplete}
          onRematch={handleRematch}
          onLeave={handleLeaveRoom}
        />
      )
    }

    if (room.footballMode === 'head_ball') {
      return (
        <OnlineHeadBallMatch
          room={room}
          myId={clientId}
          muted={muted}
          hbState={hbState}
          onToggleMute={onToggleMute}
          onInput={handleHbInput}
          onPower={handleHbPower}
          onRematch={handleRematch}
          onLeave={handleLeaveRoom}
        />
      )
    }

    if (room.footballMode === 'dribble_rush') {
      return (
        <OnlineDribbleRushMatch
          room={room}
          myId={clientId}
          muted={muted}
          drState={drState}
          onToggleMute={onToggleMute}
          onInput={handleDrInput}
          onRematch={handleRematch}
          onLeave={handleLeaveRoom}
        />
      )
    }

    return (
      <FootballOnlineMatch
        room={room}
        myId={clientId}
        muted={muted}
        liveGlove={liveGlove}
        roundEvent={roundEvent}
        shotEvent={shotEvent}
        resultEvent={resultEvent}
        onToggleMute={onToggleMute}
        onGloveMove={handleGloveMove}
        onShoot={handleShoot}
        onResolveShot={handleResolveShot}
        onRematch={handleRematch}
        onLeave={handleLeaveRoom}
      />
    )
  }

  // === TELA DE LOBBY ===
  if (room && room.status === 'lobby') {
    const isHost = room.hostId === clientId
    const me = room.players.find((p) => p.id === clientId)
    const perTeam = room.mode === '2v2' ? 2 : 1
    const teamA = room.players.filter((p) => p.team === 'A')
    const teamB = room.players.filter((p) => p.team === 'B')
    const canStart =
      isHost &&
      teamA.length === perTeam &&
      teamB.length === perTeam &&
      room.players.every((p) => p.isHost || p.ready)

    const switchTeam = (target: TeamId) => {
      getMultiplayerSocket().emit('room:switch_team', { team: target, code: room.code, clientId })
    }

    const updateConfig = (patch: { mode?: RoomMode; roundsPerTeam?: number; footballMode?: OnlineFootballMode }) => {
      setError('')
      getMultiplayerSocket().emit('room:update_config', patch, (res?: { ok: boolean; error?: string }) => {
        if (res && !res.ok && res.error) setError(res.error)
      })
    }

    const fbMeta = getOnlineFootballModeMeta(room.footballMode)

    const handleToggleReady = () => {
      if (readyPending) return
      if (!me) {
        attemptRejoin(room.code, persistName(name), country.code)
        return
      }
      const nextReady = !me.ready
      const socket = getMultiplayerSocket()
      if (!socket.connected) socket.connect()

      setReadyPending(true)
      setError('')
      if (readyTimeoutRef.current !== null) window.clearTimeout(readyTimeoutRef.current)
      readyTimeoutRef.current = window.setTimeout(() => {
        readyTimeoutRef.current = null
        setReadyPending(false)
        setError('Sem resposta do servidor. Verifique a conexão e toque em "Estou Pronto!" novamente.')
      }, 4000)

      socket.emit(
        'room:toggle_ready',
        { code: room.code, clientId, ready: nextReady },
        (res?: { ok: boolean; room?: RoomSnapshot; error?: string }) => {
          if (readyTimeoutRef.current !== null) {
            window.clearTimeout(readyTimeoutRef.current)
            readyTimeoutRef.current = null
          }
          setReadyPending(false)
          if (res?.ok && res.room) {
            setRoom(res.room)
          } else if (res?.error) {
            setError(res.error)
          }
        }
      )
    }

    const startMatch = () => {
      setError('')
      getMultiplayerSocket().emit(
        'room:start_match',
        { code: room.code, clientId },
        (res?: { ok: boolean; error?: string }) => {
          if (res && !res.ok && res.error) setError(res.error)
        }
      )
    }

    return (
      <div className="on-arena-backdrop">
        <div className="on-arena-shell">
          <div className="on-topbar">
            <button className="oh-btn-ghost oh-glass" onClick={handleLeaveRoom}>
              <ArrowLeft size={16} /> Sair da Sala
            </button>
            <div className={`on-conn-badge ${connStatus}`}>
              {connStatus === 'connected' ? <Wifi size={14} /> : <WifiOff size={14} />}
              {connStatus === 'connected' ? 'Conectado' : 'Reconectando...'}
            </div>
          </div>

          <div className="on-invite-box oh-glass">
            <div className="on-invite-top">
              <div className="on-room-code-wrap">
                <span className="on-room-code-label">
                  Código da Sala • {room.sportId === 'fencing' ? 'Esgrima' : `${fbMeta.icon} ${fbMeta.name}`} • {room.mode === '2v2' ? '2×2' : '1×1'}
                </span>
                <span className="on-room-code">{room.code}</span>
              </div>
              <div className="on-invite-actions">
                <button
                  className={`oh-btn-ghost oh-glass on-copy-btn ${copiedCode ? 'copied' : ''}`}
                  onClick={handleCopyCode}
                >
                  {copiedCode ? <Check size={16} /> : <Copy size={16} />}
                  {copiedCode ? 'Código copiado!' : 'Copiar Código'}
                </button>
                <button className="oh-btn-ghost oh-glass" onClick={handleShareInvite}>
                  <Share2 size={16} /> Compartilhar
                </button>
              </div>
            </div>

            <div className="on-invite-url-row">
              <input
                className="on-invite-url-input"
                type="text"
                readOnly
                value={inviteUrl}
                aria-label="Link de convite da sala"
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.currentTarget.select()}
              />
              <button
                className={`oh-primary-btn on-copy-btn ${copied ? 'copied' : ''}`}
                onClick={handleCopyInvite}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Link Copiado!' : 'Copiar Link'}
              </button>
            </div>

            {(window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && (
              <div className="on-invite-tip">
                ⚠️ Você abriu pelo <strong>localhost</strong> — esse link só funciona neste computador. Para chamar amigos pelo celular ou internet, use o endereço da rede local ou o link publicado no Render.
              </div>
            )}
          </div>

          <div className="on-lobby-profile oh-glass">
            <span className="on-lobby-profile-label">Seu perfil na sala</span>
            <input
              className="on-input"
              maxLength={18}
              placeholder="Seu apelido"
              value={name}
              onChange={(e) => {
                const v = e.target.value
                setName(v)
                persistName(v)
                getMultiplayerSocket().emit('room:update_profile', { name: v.trim() || 'Atleta', code: room.code, clientId })
                saveOnlineRoom({ code: room.code, name: v.trim() || 'Atleta', countryCode: country.code })
              }}
            />
            <select
              className="on-input"
              value={country.code}
              onChange={(e) => {
                const code = e.target.value
                onSelectCountry(code)
                getMultiplayerSocket().emit('room:update_profile', { countryCode: code, code: room.code, clientId })
                saveOnlineRoom({ code: room.code, name: persistName(name), countryCode: code })
              }}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>

          {error && <div className="on-error-bar">{error}</div>}

          {room.sportId === 'football' && (
            <div className="on-fb-lobby-modes oh-glass">
              {ONLINE_FOOTBALL_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={!isHost}
                  className={`on-fb-lobby-mode-btn ${room.footballMode === m.id ? 'active' : ''}`}
                  style={{ opacity: !isHost && room.footballMode !== m.id ? 0.55 : 1, cursor: isHost ? 'pointer' : 'default' }}
                  onClick={() => updateConfig({ footballMode: m.id })}
                >
                  {m.icon} {m.name}
                </button>
              ))}
            </div>
          )}

          <div className="on-teams-grid">
            {(['A', 'B'] as TeamId[]).map((tid) => {
              const list = tid === 'A' ? teamA : teamB
              const canSwitchHere = me && me.team !== tid && list.length < perTeam
              return (
                <div key={tid} className={`on-team-card oh-glass team-${tid.toLowerCase()}`}>
                  <div className="on-team-head">
                    <span style={{ color: tid === 'A' ? '#38bdf8' : '#fb7185' }}>
                      TIME {tid} ({list.length}/{perTeam})
                    </span>
                    {canSwitchHere && (
                      <button className="oh-btn-ghost" onClick={() => switchTeam(tid)} style={{ padding: '4px 10px', fontSize: 12 }}>
                        <ArrowRightLeft size={12} /> Entrar aqui
                      </button>
                    )}
                  </div>
                  {Array.from({ length: perTeam }).map((_, idx) => {
                    const p = list[idx]
                    if (!p) {
                      return (
                        <div key={`empty-${idx}`} className="on-slot empty">
                          Aguardando jogador...
                        </div>
                      )
                    }
                    const pCountry = getCountryByCode(p.countryCode)
                    return (
                      <div key={p.id} className="on-slot">
                        <div className="on-slot-player">
                          <span>{pCountry.flag}</span>
                          <span>{p.name}</span>
                          {p.isHost && <Crown size={14} color="#fde047" />}
                          {p.id === clientId && <span style={{ fontSize: 11, color: '#38bdf8' }}>(você)</span>}
                        </div>
                        <span className={`on-ready-pill ${!p.connected ? '' : p.ready || p.isHost ? 'ready' : ''}`}>
                          {!p.connected ? 'VOLTANDO...' : p.isHost ? 'HOST' : p.ready ? 'PRONTO' : 'ESPERANDO'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          <div className="on-lobby-footer oh-glass">
            {isHost ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <div className="on-seg-group">
                  {(['1v1', '2v2'] as RoomMode[]).map((m) => (
                    <button
                      key={m}
                      className={`on-seg-btn ${room.mode === m ? 'active' : ''}`}
                      onClick={() => updateConfig({ mode: m })}
                    >
                      {m === '1v1' ? '1×1' : '2×2'}
                    </button>
                  ))}
                </div>
                <div className="on-seg-group">
                  {(room.sportId === 'fencing' ? [5, 10, 15] : fbMeta.allowedRounds).map((n) => (
                    <button
                      key={n}
                      className={`on-seg-btn ${room.roundsPerTeam === n ? 'active' : ''}`}
                      onClick={() => updateConfig({ roundsPerTeam: n })}
                    >
                      {room.sportId === 'fencing' ? `${n} toq.` : `${n} ${fbMeta.roundsUnit}`}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                {room.sportId === 'fencing'
                  ? `${room.roundsPerTeam} toques para vencer • ${room.mode === '2v2' ? 'Revezamento 2×2 a cada 2 toques' : 'Duelo 1×1 por reflexo'}`
                  : `${fbMeta.icon} ${fbMeta.name} • ${room.roundsPerTeam} ${fbMeta.roundsUnit} • ${room.mode === '2v2' ? 'Duplas 2×2' : 'Duelo 1×1'}`}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              {!isHost && (
                <button
                  type="button"
                  disabled={readyPending || connStatus !== 'connected'}
                  className={me?.ready ? 'oh-btn-ghost oh-glass' : 'oh-primary-btn'}
                  onClick={handleToggleReady}
                  style={{ opacity: readyPending || connStatus !== 'connected' ? 0.65 : 1 }}
                >
                  {readyPending ? 'Confirmando...' : me?.ready ? '✓ Pronto! (Cancelar)' : 'Estou Pronto!'}
                </button>
              )}
              {isHost && (
                <button className="oh-primary-btn" disabled={!canStart} onClick={startMatch} style={{ opacity: canStart ? 1 : 0.5 }}>
                  <Play size={16} fill="currentColor" /> Iniciar Partida
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // === TELA INICIAL (CRIAR / ENTRAR NA SALA) ===
  return (
    <div className="on-arena-backdrop">
      <div className="on-arena-shell">
        <div className="on-topbar">
          <button className="oh-btn-ghost oh-glass" onClick={handleCloseArena}>
            <ArrowLeft size={16} /> Voltar
          </button>
          <div className={`on-conn-badge ${connStatus}`}>
            {connStatus === 'connected' ? <Wifi size={14} /> : <WifiOff size={14} />}
            {connStatus === 'connected' ? 'Servidor Online' : connStatus === 'connecting' ? 'Conectando...' : 'Offline'}
          </div>
        </div>

        <div className="on-hero-header">
          <h1>
            {isFootballOnly ? (
              <>⚽ Arena Online • Futebol</>
            ) : (
              <><Globe size={30} style={{ verticalAlign: 'middle', marginRight: 8, color: '#38bdf8' }} />Arena Online</>
            )}
          </h1>
          <p>
            {isFootballOnly
              ? 'Escolha um dos 6 modos de futebol, crie sua sala e desafie amigos em 1×1 ou 2×2!'
              : 'Crie uma sala, gere o link de convite e enfrente amigos em tempo real no PC ou celular!'}
          </p>
        </div>

        {joiningInvite && (
          <div className="on-invite-tip" style={{ textAlign: 'center', fontSize: 13.5, fontWeight: 700 }}>
            ⏳ Entrando na sala <strong>{initialRoomCode}</strong>...
          </div>
        )}

        {error && <div className="on-error-bar">{error}</div>}

        <div className="on-profile-card oh-glass">
          <div className="on-field">
            <label>Seu Apelido</label>
            <input
              className="on-input"
              maxLength={18}
              placeholder="Ex: Craque10"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="on-field" style={{ maxWidth: 260 }}>
            <label>Seleção</label>
            <select
              className="on-input"
              value={country.code}
              onChange={(e) => onSelectCountry(e.target.value)}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!isFootballOnly && (
          <div className="on-sports-row">
            {CLIENT_ONLINE_SPORTS.map((sp) => (
              <button
                key={sp.id}
                className={`on-sport-pill ${sportId === sp.id ? 'active' : ''}`}
                disabled={!sp.available}
                onClick={() => {
                  setSportId(sp.id)
                  const fbM = getOnlineFootballModeMeta(footballMode)
                  setCreateRounds(sp.id === 'fencing' ? (createMode === '2v2' ? 10 : 5) : fbM.defaultRounds)
                }}
              >
                <div className="on-sport-pill-head">
                  <span>{sp.shortName}</span>
                  {sp.available ? (
                    <span className="on-live-tag">DISPONÍVEL</span>
                  ) : (
                    <span className="on-soon-tag">EM BREVE</span>
                  )}
                </div>
                <span style={{ fontSize: 12, color: '#cbd5e1' }}>{sp.description}</span>
              </button>
            ))}
          </div>
        )}

        {(isFootballOnly || sportId === 'football') && (
          <div className="on-fb-modes-grid">
            {ONLINE_FOOTBALL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`on-fb-mode-card ${footballMode === m.id ? 'active' : ''}`}
                style={footballMode === m.id ? { borderColor: m.accent } : undefined}
                onClick={() => {
                  setFootballMode(m.id)
                  setCreateRounds(m.defaultRounds)
                }}
              >
                <div className="on-fb-mode-head">
                  <span className="on-fb-mode-title" style={footballMode === m.id ? { color: m.accent } : undefined}>
                    <span>{m.icon}</span> {m.name}
                  </span>
                  <span className={m.badge === 'NOVO' ? 'on-live-tag' : 'on-soon-tag'}>{m.badge}</span>
                </div>
                <span className="on-fb-mode-desc">{m.description}</span>
              </button>
            ))}
          </div>
        )}

        <div className="on-mobile-tabs oh-glass">
          <button
            className={`on-seg-btn ${entryTab === 'create' ? 'active' : ''}`}
            onClick={() => setEntryTab('create')}
          >
            Criar Sala
          </button>
          <button
            className={`on-seg-btn ${entryTab === 'join' ? 'active' : ''}`}
            onClick={() => setEntryTab('join')}
          >
            Entrar com Código
          </button>
        </div>

        <div className={`on-entry-grid tab-${entryTab}`}>
          <div className="on-panel on-panel-create oh-glass">
            <h2><Users size={20} color="#38bdf8" /> Criar Sala</h2>
            <div className="on-field">
              <label>Formato</label>
              <div className="on-seg-group">
                <button
                  className={`on-seg-btn ${createMode === '1v1' ? 'active' : ''}`}
                  onClick={() => setCreateMode('1v1')}
                >
                  1×1 Duelo
                </button>
                <button
                  className={`on-seg-btn ${createMode === '2v2' ? 'active' : ''}`}
                  onClick={() => setCreateMode('2v2')}
                >
                  2×2 Duplas
                </button>
              </div>
            </div>
            <div className="on-field">
              <label>
                {sportId === 'fencing' && !isFootballOnly
                  ? 'Toques para vencer'
                  : getOnlineFootballModeMeta(footballMode).roundsLabel}
              </label>
              <div className="on-seg-group">
                {(sportId === 'fencing' && !isFootballOnly
                  ? [5, 10, 15]
                  : getOnlineFootballModeMeta(footballMode).allowedRounds
                ).map((n) => (
                  <button
                    key={n}
                    className={`on-seg-btn ${createRounds === n ? 'active' : ''}`}
                    onClick={() => setCreateRounds(n)}
                  >
                    {sportId === 'fencing' && !isFootballOnly
                      ? `${n} toq.`
                      : `${n} ${getOnlineFootballModeMeta(footballMode).roundsUnit}`}
                  </button>
                ))}
              </div>
            </div>
            <button
              className="oh-primary-btn"
              disabled={connStatus !== 'connected'}
              onClick={handleCreateRoom}
              style={{ marginTop: 6 }}
            >
              Criar Sala e Gerar Convite
            </button>
          </div>

          <div className="on-panel on-panel-join oh-glass">
            <h2><Globe size={20} color="#4ade80" /> Entrar com Convite</h2>
            <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>
              Cole o código de 5 letras enviado pelo seu amigo (ou abra o link direto).
            </p>
            <div className="on-field">
              <label>Código da Sala</label>
              <input
                className="on-input code"
                maxLength={6}
                placeholder="ABCDE"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
            </div>
            <button
              className="oh-primary-btn"
              disabled={connStatus !== 'connected' || joinCode.trim().length < 4}
              onClick={() => handleJoinRoom()}
              style={{ marginTop: 'auto', opacity: joinCode.trim().length >= 4 && connStatus === 'connected' ? 1 : 0.5 }}
            >
              Entrar na Sala
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
