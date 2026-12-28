import { useCallback, useEffect, useState } from 'react'
import { MedalTableModal } from './components/MedalTableModal'
import { OlympicHub } from './components/OlympicHub'
import { JavelinGame } from './games/athletics/javelin/JavelinGame'
import { TripleJumpGame } from './games/athletics/tripleJump/TripleJumpGame'
import { FootballGame } from './games/football/FootballGame'
import { FencingGame } from './games/fencing/FencingGame'
import { OnlineArena } from './multiplayer/OnlineArena'
import { loadSavedOnlineRoom } from './multiplayer/socketClient'
import type { OnlineSportId } from './multiplayer/types'
import { olympicAudio } from './shared/audio'
import { getCountryByCode } from './shared/countries'
import { loadOlympicSave, recordSportPerformance, saveOlympicSave } from './shared/olympicStore'
import type { MedalType, OlympicSave, ResultNotification, SportId } from './shared/types'

const ACTIVE_SPORT_KEY = 'hub-olimpico-active-sport-v1'

function extractRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    const fromQuery = params.get('room')
    const raw =
      fromQuery ??
      window.location.pathname.match(/^\/sala\/([a-zA-Z0-9]{4,8})\/?$/i)?.[1] ??
      ''
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  } catch {
    return ''
  }
}

function loadSavedSport(): SportId | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SPORT_KEY)
    if (raw === 'football' || raw === 'fencing' || raw === 'javelin' || raw === 'triple_jump') return raw
  } catch {
    // ignora
  }
  return null
}

function saveActiveSport(id: SportId | null): void {
  try {
    if (id) localStorage.setItem(ACTIVE_SPORT_KEY, id)
    else localStorage.removeItem(ACTIVE_SPORT_KEY)
  } catch {
    // ignora
  }
}

export default function App() {
  const [save, setSave] = useState<OlympicSave>(() => loadOlympicSave())
  const [initialRoomCode, setInitialRoomCode] = useState(() => extractRoomCodeFromUrl())
  const [activeSport, setActiveSport] = useState<SportId | null>(() => {
    return extractRoomCodeFromUrl() ? null : loadSavedSport()
  })
  const [medalTableOpen, setMedalTableOpen] = useState(false)
  const [lastNotification, setLastNotification] = useState<ResultNotification | null>(null)
  const [onlineArenaOpen, setOnlineArenaOpen] = useState(() => {
    return Boolean(extractRoomCodeFromUrl()) || loadSavedOnlineRoom() !== null
  })
  const [onlineSport, setOnlineSport] = useState<OnlineSportId>('football')

  useEffect(() => {
    olympicAudio.setMuted(save.muted)
  }, [save.muted])

  useEffect(() => {
    const onPopState = () => {
      const code = extractRoomCodeFromUrl()
      if (code) {
        setInitialRoomCode(code)
        setActiveSport(null)
        setOnlineArenaOpen(true)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const country = getCountryByCode(save.countryCode)

  const handleSelectCountry = useCallback((code: string) => {
    setSave((prev) => {
      const next = { ...prev, countryCode: code }
      saveOlympicSave(next)
      return next
    })
  }, [])

  const handleToggleMute = useCallback(() => {
    setSave((prev) => {
      const next = { ...prev, muted: !prev.muted }
      saveOlympicSave(next)
      return next
    })
  }, [])

  const handleRecordResult = useCallback(
    (sportId: SportId, value: number, forcedMedal?: MedalType) => {
      setSave((prev) => {
        const { next, notification } = recordSportPerformance(prev, sportId, value, forcedMedal)
        setLastNotification(notification)
        return next
      })
    },
    []
  )

  const backToHub = useCallback(() => {
    saveActiveSport(null)
    setActiveSport(null)
  }, [])

  const openOnline = useCallback((sport: OnlineSportId = 'football') => {
    setOnlineSport(sport)
    setOnlineArenaOpen(true)
  }, [])

  const clearRoomFromUrl = useCallback(() => {
    setInitialRoomCode('')
    const url = new URL(window.location.href)
    if (url.searchParams.has('room') || /^\/sala\//i.test(url.pathname)) {
      window.history.replaceState({}, '', '/')
    }
  }, [])

  const closeOnline = useCallback(() => {
    setOnlineArenaOpen(false)
    clearRoomFromUrl()
  }, [clearRoomFromUrl])

  if (onlineArenaOpen) {
    return (
      <OnlineArena
        country={country}
        muted={save.muted}
        initialRoomCode={initialRoomCode}
        initialSport={onlineSport}
        onToggleMute={handleToggleMute}
        onSelectCountry={handleSelectCountry}
        onClearInitialRoomCode={clearRoomFromUrl}
        onClose={closeOnline}
      />
    )
  }

  if (activeSport === 'football') {
    return (
      <FootballGame
        country={country}
        muted={save.muted}
        onBackToHub={backToHub}
        onOpenOnline={() => openOnline('football')}
        onRecordResult={(score, forced) => handleRecordResult('football', score, forced)}
      />
    )
  }

  if (activeSport === 'fencing') {
    return (
      <FencingGame
        country={country}
        muted={save.muted}
        onToggleMute={handleToggleMute}
        onBackToHub={backToHub}
        onOpenOnline={() => openOnline('fencing')}
        onRecordResult={(score, forced) => handleRecordResult('fencing', score, forced)}
      />
    )
  }

  if (activeSport === 'javelin') {
    return (
      <JavelinGame
        country={country}
        muted={save.muted}
        onToggleMute={handleToggleMute}
        onBack={backToHub}
        onComplete={(dist) => handleRecordResult('javelin', dist)}
      />
    )
  }

  if (activeSport === 'triple_jump') {
    return (
      <TripleJumpGame
        country={country}
        muted={save.muted}
        onToggleMute={handleToggleMute}
        onBack={backToHub}
        onComplete={(d) => handleRecordResult('triple_jump', d)}
      />
    )
  }

  return (
    <>
      <OlympicHub
        save={save}
        lastNotification={lastNotification}
        onDismissNotification={() => setLastNotification(null)}
        onSelectCountry={handleSelectCountry}
        onOpenSport={(id) => {
          setLastNotification(null)
          saveActiveSport(id)
          setActiveSport(id)
        }}
        onOpenOnline={() => openOnline('football')}
        onOpenMedalTable={() => setMedalTableOpen(true)}
        onToggleMute={handleToggleMute}
      />
      {medalTableOpen && <MedalTableModal save={save} onClose={() => setMedalTableOpen(false)} />}
    </>
  )
}
