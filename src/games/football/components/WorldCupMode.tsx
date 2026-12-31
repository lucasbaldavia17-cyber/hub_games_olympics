import { useState } from 'react'
import { ArrowLeft, Play, RotateCcw, Trophy, Volume2, VolumeX } from 'lucide-react'
import { ButtonSoccerMode } from './ButtonSoccerMode'
import { HeadBallMode } from './HeadBallMode'
import { PenaltyShootoutMode } from './PenaltyShootoutMode'
import {
  advanceWorldCupAfterPlayerMatch,
  createWorldCupTournament,
  getDifficultyLabel,
  getDisciplineForRound,
  getDisciplineLabel,
  getMatchDifficulty,
  getPlayerCurrentMatch,
  loadWorldCupTrophies,
  recordWorldCupTitle,
  WORLD_CUP_DISCIPLINES,
  WORLD_CUP_ROUNDS,
  type WorldCupDiscipline,
  type WorldCupTournament,
  type WorldCupTrophySave,
} from '../game/worldCupBracket'
import { olympicAudio } from '../../../shared/audio'
import { CountryFlag } from '../../../shared/CountryFlag'
import { COUNTRIES } from '../../../shared/countries'
import type { Country, MedalType } from '../../../shared/types'

interface WorldCupModeProps {
  country: Country
  muted: boolean
  onToggleMute: () => void
  onBackToFootball: () => void
  onFinishTournament: (score: number, forcedMedal?: MedalType) => void
}

type WcView = 'setup' | 'bracket' | 'playing'

export function WorldCupMode({
  country,
  muted,
  onToggleMute,
  onBackToFootball,
  onFinishTournament,
}: WorldCupModeProps) {
  const [selectedCountry, setSelectedCountry] = useState<Country>(country)
  const [discipline, setDiscipline] = useState<WorldCupDiscipline>('mixed')
  const [tournament, setTournament] = useState<WorldCupTournament | null>(null)
  const [view, setView] = useState<WcView>('setup')
  const [trophies, setTrophies] = useState<WorldCupTrophySave>(() => loadWorldCupTrophies())

  const handleStartTournament = () => {
    olympicAudio.unlock()
    olympicAudio.playTick(820)
    const t = createWorldCupTournament(selectedCountry, discipline)
    setTournament(t)
    setView('bracket')
  }

  const handleMatchEnd = (res: { won: boolean; goalsFor: number; goalsAgainst: number; score: number }) => {
    if (!tournament) return
    const { next, medal } = advanceWorldCupAfterPlayerMatch(tournament, res)
    setTournament(next)
    setView('bracket')

    if (next.status === 'champion') {
      const updated = recordWorldCupTitle(selectedCountry.code)
      setTrophies(updated)
      onFinishTournament(next.totalScore, 'gold')
    } else if (next.status === 'eliminated') {
      onFinishTournament(next.totalScore, medal !== 'none' ? medal : undefined)
    }
  }

  // === PARTIDA AO VIVO DA COPA ===
  if (view === 'playing' && tournament) {
    const active = getPlayerCurrentMatch(tournament)
    if (active) {
      const roundMeta = WORLD_CUP_ROUNDS[tournament.currentRoundIndex]
      const roundDisc = getDisciplineForRound(tournament.discipline, tournament.currentRoundIndex)
      const diff = getMatchDifficulty(active.rival, tournament.currentRoundIndex)
      const badge = `🏆 ${roundMeta.shortName}`

      if (roundDisc === 'penalties') {
        return (
          <PenaltyShootoutMode
            key={active.match.id}
            country={tournament.playerCountry}
            muted={muted}
            onToggleMute={onToggleMute}
            onBackToFootball={() => setView('bracket')}
            onFinishScore={() => {}}
            forcedRival={active.rival}
            aiDifficulty={diff}
            stageBadge={badge}
            autoStart
            onMatchEnd={handleMatchEnd}
          />
        )
      }

      if (roundDisc === 'button_soccer') {
        return (
          <ButtonSoccerMode
            key={active.match.id}
            country={tournament.playerCountry}
            muted={muted}
            onToggleMute={onToggleMute}
            onBackToFootball={() => setView('bracket')}
            onFinishScore={() => {}}
            forcedRival={active.rival}
            aiDifficulty={diff}
            stageBadge={badge}
            autoStart
            onMatchEnd={handleMatchEnd}
          />
        )
      }

      return (
        <HeadBallMode
          key={active.match.id}
          country={tournament.playerCountry}
          muted={muted}
          onToggleMute={onToggleMute}
          onBackToFootball={() => setView('bracket')}
          onFinishScore={() => {}}
          forcedRival={active.rival}
          aiDifficulty={diff}
          matchDurationSec={45}
          stageBadge={badge}
          autoStart
          onMatchEnd={handleMatchEnd}
        />
      )
    }
  }

  // === TELA DE CHAVEAMENTO MATA-MATA ===
  if (view === 'bracket' && tournament) {
    const active = getPlayerCurrentMatch(tournament)
    const roundMeta = WORLD_CUP_ROUNDS[tournament.currentRoundIndex]
    const roundDisc = getDisciplineForRound(tournament.discipline, tournament.currentRoundIndex)

    return (
      <div className="wc-backdrop">
        <div className="wc-shell">
          <div className="wc-topbar">
            <button className="oh-btn-ghost oh-glass" onClick={() => setView('setup')}>
              <ArrowLeft size={16} /> Nova Copa
            </button>
            <div className="wc-title-badge">
              <Trophy size={15} /> <CountryFlag code={tournament.playerCountry.code} size={20} /> {tournament.playerCountry.name}
            </div>
            <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>

          {tournament.status === 'active' && active && (() => {
            const matchDiff = getMatchDifficulty(active.rival, tournament.currentRoundIndex)
            const diffMeta = getDifficultyLabel(matchDiff)
            return (
              <div className="wc-match-banner">
                <div className="wc-section-label" style={{ margin: 0 }}>
                  {roundMeta.name} • {getDisciplineLabel(roundDisc)} •{' '}
                  <span style={{ color: diffMeta.color }}>{diffMeta.label}</span>
                </div>
                <div className="wc-match-versus">
                  <div className="wc-vs-team">
                    <CountryFlag code={tournament.playerCountry.code} size={54} />
                    <span className="wc-vs-name">{tournament.playerCountry.name}</span>
                    <span style={{ fontSize: 11, color: '#fde047', fontWeight: 800 }}>OVR {tournament.playerCountry.rating}</span>
                  </div>
                  <span className="wc-vs-x">×</span>
                  <div className="wc-vs-team">
                    <CountryFlag code={active.rival.code} size={54} />
                    <span className="wc-vs-name">{active.rival.name}</span>
                    <span style={{ fontSize: 11, color: diffMeta.color, fontWeight: 800 }}>OVR {active.rival.rating}</span>
                  </div>
                </div>
                <button
                  className="oh-primary-btn"
                  onClick={() => {
                    olympicAudio.unlock()
                    olympicAudio.playTick(840)
                    setView('playing')
                  }}
                >
                  <Play size={16} fill="currentColor" /> Jogar {roundMeta.shortName}!
                </button>
              </div>
            )
          })()}

          {tournament.status !== 'active' && (
            <div className="wc-match-banner">
              <Trophy
                size={52}
                color={tournament.status === 'champion' ? '#facc15' : '#94a3b8'}
              />
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 28,
                  fontWeight: 900,
                  color: tournament.status === 'champion' ? '#fde047' : '#f8fafc',
                }}
              >
                {tournament.placementLabel}
              </div>
              <div style={{ fontSize: 13.5, color: '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                <CountryFlag code={tournament.playerCountry.code} size={22} /> {tournament.playerCountry.name} • Gols{' '}
                <strong>{tournament.goalsFor}</strong> pró / <strong>{tournament.goalsAgainst}</strong> contra •{' '}
                <strong>{tournament.totalScore} pts</strong>
              </div>
              <div className="oh-btn-row">
                <button className="oh-primary-btn" onClick={handleStartTournament}>
                  <RotateCcw size={16} /> Jogar Outra Copa
                </button>
                <button className="oh-btn-ghost" onClick={() => setView('setup')}>
                  Trocar Seleção
                </button>
                <button className="oh-btn-ghost" onClick={onBackToFootball}>
                  ← Futebol
                </button>
              </div>
            </div>
          )}

          <div className="wc-bracket-scroll">
            <div className="wc-bracket-grid">
              {WORLD_CUP_ROUNDS.map((rm) => {
                const slots = tournament.rounds[rm.index]
                const isCur = tournament.status === 'active' && tournament.currentRoundIndex === rm.index
                return (
                  <div key={rm.index} className="wc-round-col">
                    <div className={`wc-round-head ${isCur ? 'active' : ''}`}>
                      {rm.shortName}
                    </div>
                    <div className="wc-round-slots">
                      {slots.map((m) => {
                        const aWon = m.winner && m.teamA && m.winner.code === m.teamA.code
                        const bWon = m.winner && m.teamB && m.winner.code === m.teamB.code
                        return (
                          <div key={m.id} className={`wc-slot-card ${m.isPlayerMatch ? 'player' : ''}`}>
                            <div className="wc-slot-row">
                              <span className={`wc-slot-team ${aWon ? 'winner' : bWon ? 'loser' : ''}`}>
                                {m.teamA ? (
                                  <>
                                    <CountryFlag code={m.teamA.code} size={18} />
                                    <span>{m.teamA.code}</span>
                                    <span style={{ opacity: 0.65, fontSize: 10 }}>{m.teamA.rating}</span>
                                  </>
                                ) : (
                                  '— A definir'
                                )}
                              </span>
                              <span className="wc-slot-score">{m.scoreA !== null ? m.scoreA : ''}</span>
                            </div>
                            <div className="wc-slot-row">
                              <span className={`wc-slot-team ${bWon ? 'winner' : aWon ? 'loser' : ''}`}>
                                {m.teamB ? (
                                  <>
                                    <CountryFlag code={m.teamB.code} size={18} />
                                    <span>{m.teamB.code}</span>
                                    <span style={{ opacity: 0.65, fontSize: 10 }}>{m.teamB.rating}</span>
                                  </>
                                ) : (
                                  '— A definir'
                                )}
                              </span>
                              <span className="wc-slot-score">{m.scoreB !== null ? m.scoreB : ''}</span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // === TELA DE SETUP (ESCOLHA SUA SELEÇÃO & ESTILO) ===
  return (
    <div className="wc-backdrop">
      <div className="wc-shell">
        <div className="wc-topbar">
          <button className="oh-btn-ghost oh-glass" onClick={onBackToFootball}>
            <ArrowLeft size={16} /> Futebol
          </button>
          <div className="wc-title-badge">
            <Trophy size={15} /> {trophies.totalTitles} {trophies.totalTitles === 1 ? 'Título' : 'Títulos'}
          </div>
          <button className="oh-icon-btn oh-glass" onClick={onToggleMute}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </div>

        <div className="wc-hero">
          <h1>🏆 COPA DO MUNDO</h1>
          <p>Mata-mata com 16 seleções: Oitavas → Quartas → Semifinal → Grande Final!</p>
        </div>

        <div>
          <div className="wc-section-label">1. Escolha sua seleção</div>
          <div className="wc-countries-grid">
            {COUNTRIES.map((c) => {
              const titles = trophies.byCountry[c.code] ?? 0
              const active = selectedCountry.code === c.code
              return (
                <button
                  key={c.code}
                  type="button"
                  className={`wc-country-card ${active ? 'active' : ''}`}
                  onClick={() => {
                    olympicAudio.playTick(700)
                    setSelectedCountry(c)
                  }}
                >
                  <CountryFlag code={c.code} size={38} />
                  <span className="wc-country-name">{c.name}</span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      color: c.rating >= 90 ? '#fde047' : c.rating >= 85 ? '#38bdf8' : c.rating >= 78 ? '#cbd5e1' : '#94a3b8',
                    }}
                  >
                    OVR {c.rating}
                  </span>
                  <span
                    className="wc-kit-bar"
                    style={{ background: `linear-gradient(90deg, ${c.primary} 50%, ${c.secondary} 50%)` }}
                  />
                  {titles > 0 && <span className="wc-stars">{'★'.repeat(Math.min(5, titles))} {titles > 5 ? `(${titles})` : ''}</span>}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="wc-section-label">2. Estilo do torneio</div>
          <div className="wc-disciplines-grid">
            {WORLD_CUP_DISCIPLINES.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`wc-disc-card ${discipline === d.id ? 'active' : ''}`}
                style={{ ['--wc-accent' as string]: d.accent }}
                onClick={() => {
                  olympicAudio.playTick(740)
                  setDiscipline(d.id)
                }}
              >
                <span className="wc-disc-title" style={discipline === d.id ? { color: d.accent } : undefined}>
                  {d.icon} {d.name}
                </span>
                <span className="wc-disc-desc">{d.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
          <button className="oh-primary-btn" style={{ padding: '13px 28px', fontSize: 16 }} onClick={handleStartTournament}>
            <Trophy size={18} /> Sortear Chave &amp; Iniciar Copa
          </button>
        </div>
      </div>
    </div>
  )
}
