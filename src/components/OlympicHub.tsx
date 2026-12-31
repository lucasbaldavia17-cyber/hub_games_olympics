import { useState } from 'react'
import { Award, Globe, Play, Trophy, Volume2, VolumeX } from 'lucide-react'
import { FootballArtwork } from '../games/football/components/FootballArtwork'
import type { OnlineSportId } from '../multiplayer/types'
import { olympicAudio } from '../shared/audio'
import { CountryFlag } from '../shared/CountryFlag'
import { COUNTRIES, getCountryByCode } from '../shared/countries'
import { getPlayerMedalTotals } from '../shared/olympicStore'
import { SPORTS, SPORTS_ORDER } from '../shared/sports'
import type { FootballModeId, HubTab, MedalType, OlympicSave, ResultNotification, SportId } from '../shared/types'
import { HubCanvasBackdrop } from './HubCanvasBackdrop'
import { SportArtwork } from './SportArtwork'

interface OlympicHubProps {
  save: OlympicSave
  activeTab: HubTab
  onChangeTab: (tab: HubTab) => void
  lastNotification: ResultNotification | null
  onDismissNotification: () => void
  onSelectCountry: (code: string) => void
  onOpenSport: (id: SportId) => void
  onOpenFootballMode: (mode: FootballModeId) => void
  onOpenOnline: (sport?: OnlineSportId, scope?: 'all' | 'football') => void
  onOpenMedalTable: () => void
  onToggleMute: () => void
}

interface FootballCardDef {
  id: FootballModeId | 'online'
  title: string
  subtitle: string
  cat: string
  accent: string
  badge?: string
  badgeType?: 'new' | 'online'
}

const FOOTBALL_CARDS: FootballCardDef[] = [
  {
    id: 'freekicks',
    title: 'Cobrança de Faltas',
    subtitle: 'Copas, Alvos & Treino • 5 chutes + efeito Roberto Carlos',
    cat: 'Solo • 20 Fases',
    accent: '#38bdf8',
  },
  {
    id: 'goalkeeper',
    title: 'Modo Goleiro',
    subtitle: 'Duas luvinhas pro • Defenda faltas no mouse ou dedo',
    cat: 'Reflexo • Defesa',
    accent: '#a3e635',
  },
  {
    id: 'penalties',
    title: 'Disputa de Pênaltis',
    subtitle: '5×5 + Morte Súbita • Bata e defenda alternando!',
    cat: 'Duelo • 11m',
    accent: '#facc15',
    badge: 'NOVO',
    badgeType: 'new',
  },
  {
    id: 'button_soccer',
    title: 'Futebol de Botão',
    subtitle: 'Estilo Soccer Stars: mire no estilingue, tabele e faça 3 gols!',
    cat: '5×5 • Física',
    accent: '#fb923c',
    badge: 'NOVO',
    badgeType: 'new',
  },
  {
    id: 'score_hero',
    title: 'Jogada de Mestre',
    subtitle: 'Estilo Score! Hero: desenhe passes e curvas para o golaço!',
    cat: '10 Fases • Tático',
    accent: '#22d3ee',
    badge: 'NOVO',
    badgeType: 'new',
  },
  {
    id: 'head_ball',
    title: 'Cabeçudinhos 2D',
    subtitle: 'Estilo Head Ball: 60s frenéticos com Super Chute, Gelo e Gol Gigante!',
    cat: 'Arcade • Poderes',
    accent: '#f43f5e',
    badge: 'NOVO',
    badgeType: 'new',
  },
  {
    id: 'world_cup',
    title: 'Copa do Mundo',
    subtitle: 'Mata-mata com 16 seleções! Escolha seu país e conquiste a taça!',
    cat: 'Torneio • 16 Seleções',
    accent: '#facc15',
    badge: 'NOVO',
    badgeType: 'new',
  },
  {
    id: 'online',
    title: 'Arena Online Futebol',
    subtitle: '1×1 e 2×2 • Todos os 5 modos de futebol em tempo real!',
    cat: '5 Modos • Online',
    accent: '#4ade80',
    badge: 'ONLINE',
    badgeType: 'online',
  },
]

function medalLabel(m: MedalType): string {
  if (m === 'gold') return '🥇 OURO'
  if (m === 'silver') return '🥈 PRATA'
  if (m === 'bronze') return '🥉 BRONZE'
  return ''
}

export function OlympicHub({
  save,
  activeTab,
  onChangeTab,
  lastNotification,
  onDismissNotification,
  onSelectCountry,
  onOpenSport,
  onOpenFootballMode,
  onOpenOnline,
  onOpenMedalTable,
  onToggleMute,
}: OlympicHubProps) {
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)

  const country = getCountryByCode(save.countryCode)
  const totals = getPlayerMedalTotals(save)
  const footballRec = save.records.football
  const footballMeta = SPORTS.football
  const olympicSports = SPORTS_ORDER.filter((id) => id !== 'football')

  const handleOpen = (id: SportId) => {
    olympicAudio.unlock()
    olympicAudio.playTick(760)
    onOpenSport(id)
  }

  const handleOpenFootballCard = (id: FootballModeId | 'online') => {
    olympicAudio.unlock()
    olympicAudio.playTick(800)
    if (id === 'online') onOpenOnline('football', 'football')
    else onOpenFootballMode(id)
  }

  return (
    <div className="oh-hub">
      <HubCanvasBackdrop />

      {lastNotification && (
        <div className="oh-toast oh-glass" onClick={onDismissNotification}>
          <Award size={20} color="#fde047" />
          <div>
            <strong>{SPORTS[lastNotification.sportId].shortName}</strong>: {lastNotification.label}
            {lastNotification.medal !== 'none' && ` • ${medalLabel(lastNotification.medal)}`}
            {lastNotification.isNewOR && ' • NOVO OR!'}
          </div>
        </div>
      )}

      <div className="oh-hub-topbar">
        <div className="oh-brand oh-glass">
          <div className="oh-rings" aria-hidden="true">
            <span style={{ borderColor: '#38bdf8' }} />
            <span style={{ borderColor: '#facc15' }} />
            <span style={{ borderColor: '#f8fafc' }} />
            <span style={{ borderColor: '#4ade80' }} />
            <span style={{ borderColor: '#f43f5e' }} />
          </div>
          <span className="oh-brand-title">Jogos Olímpicos</span>
        </div>

        <div className="oh-hub-actions">
          <div className="oh-country-wrap">
            <button
              className="oh-country-btn oh-glass"
              onClick={() => {
                olympicAudio.playTick(640)
                setCountryPickerOpen((v) => !v)
              }}
            >
              <CountryFlag code={country.code} size={22} />
              <span>{country.code}</span>
              <span
                className="oh-kit-dot"
                style={{ background: `linear-gradient(135deg, ${country.primary} 50%, ${country.secondary} 50%)` }}
              />
            </button>
            {countryPickerOpen && (
              <div className="oh-country-menu oh-glass">
                {COUNTRIES.map((c) => (
                  <button
                    key={c.code}
                    className={`oh-country-option ${c.code === country.code ? 'active' : ''}`}
                    onClick={() => {
                      olympicAudio.playTick(720)
                      onSelectCountry(c.code)
                      setCountryPickerOpen(false)
                    }}
                  >
                    <CountryFlag code={c.code} size={20} />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            className="oh-medals-btn oh-glass"
            onClick={() => {
              olympicAudio.playTick(680)
              onOpenMedalTable()
            }}
          >
            <Trophy size={15} color="#fde047" />
            <span>🥇 {totals.gold}</span>
            <span>🥈 {totals.silver}</span>
            <span>🥉 {totals.bronze}</span>
          </button>

          <button className="oh-icon-btn oh-glass" onClick={onToggleMute} title={save.muted ? 'Ativar som' : 'Silenciar'}>
            {save.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      </div>

      <section className="oh-hero">
        <div className="oh-game-emblem">
          <h1 className="oh-hero-title">
            {activeTab === 'football' ? 'ARENA FUTEBOL' : 'JOGOS OLÍMPICOS'}
          </h1>
          <div className="oh-hero-ribbon">
            {country.flag} {country.name.toUpperCase()} • PC &amp; CELULAR
          </div>
        </div>

        <nav className="oh-tabs oh-glass" aria-label="Abas do Hub">
          <button
            type="button"
            className={`oh-tab ${activeTab === 'olympic' ? 'active' : ''}`}
            onClick={() => {
              olympicAudio.playTick(680)
              onChangeTab('olympic')
            }}
          >
            🏅 Jogos Olímpicos
          </button>
          <button
            type="button"
            className={`oh-tab oh-tab-football ${activeTab === 'football' ? 'active' : ''}`}
            onClick={() => {
              olympicAudio.playTick(780)
              onChangeTab('football')
            }}
          >
            ⚽ Futebol
            <span className="oh-tab-count">8 MODOS</span>
          </button>
        </nav>
      </section>

      {activeTab === 'olympic' ? (
        <>
          <div
            className="oh-online-banner oh-glass"
            onClick={() => {
              olympicAudio.unlock()
              olympicAudio.playTick(820)
              onOpenOnline('fencing')
            }}
          >
            <div className="oh-online-banner-left">
              <div className="oh-online-icon">
                <Globe size={24} />
              </div>
              <div>
                <div className="oh-online-title">
                  Arena Online • 1×1 &amp; 2×2
                  <span className="on-live-tag">NOVO</span>
                </div>
                <div className="oh-online-sub">
                  Futebol e Esgrima disponíveis (1×1 e 2×2) • Atletismo em breve
                </div>
              </div>
            </div>
            <button className="oh-online-cta" type="button">
              <Play size={14} fill="currentColor" /> Criar / Entrar na Sala
            </button>
          </div>

          <main className="oh-sports-grid oh-grid-3">
            {olympicSports.map((id) => {
              const meta = SPORTS[id]
              const rec = save.records[id]
              return (
                <article
                  key={id}
                  className="oh-poster-card oh-glass"
                  style={{ ['--card-accent' as string]: meta.color }}
                  onClick={() => handleOpen(id)}
                >
                  <div className="oh-poster-art">
                    <SportArtwork id={id} />
                    {rec.medal !== 'none' && (
                      <span className={`oh-ribbon-medal ${rec.medal}`}>{medalLabel(rec.medal)}</span>
                    )}
                    <span className="oh-poster-cat">{meta.categoryLabel.replace('Atletismo • ', '')}</span>
                    <div className="oh-poster-play-overlay">
                      <span className="oh-poster-play-circle" style={{ background: meta.color }}>
                        <Play size={22} fill="#050b16" color="#050b16" />
                      </span>
                    </div>
                  </div>

                  <div className="oh-poster-body">
                    <h2 className="oh-poster-title">{meta.name}</h2>
                    <div className="oh-poster-meta">
                      <span className="pb">PB: <strong>{rec.bestLabel}</strong></span>
                      <span className="or">🥇 {meta.goldLabel}</span>
                    </div>
                  </div>
                </article>
              )
            })}
          </main>
        </>
      ) : (
        <>
          <div className="oh-football-strip oh-glass">
            <div className="oh-football-strip-left">
              <span className="oh-fb-ball">⚽</span>
              <div>
                <div className="oh-fb-strip-title">Recorde Geral do Futebol</div>
                <div className="oh-fb-strip-sub">Todos os modos somam pontos para sua medalha olímpica!</div>
              </div>
            </div>
            <div className="oh-football-strip-stats">
              <span className="oh-fb-stat">PB: <strong>{footballRec.bestLabel}</strong></span>
              <span className="oh-fb-stat">🥇 <strong>{footballMeta.goldLabel}</strong></span>
              {footballRec.medal !== 'none' && (
                <span className={`oh-ribbon-medal inline ${footballRec.medal}`}>{medalLabel(footballRec.medal)}</span>
              )}
            </div>
          </div>

          <main className="oh-sports-grid oh-football-grid">
            {FOOTBALL_CARDS.map((card) => (
              <article
                key={card.id}
                className="oh-poster-card oh-glass"
                style={{ ['--card-accent' as string]: card.accent }}
                onClick={() => handleOpenFootballCard(card.id)}
              >
                <div className="oh-poster-art">
                  <FootballArtwork mode={card.id} />
                  {card.badge && (
                    <span className={`oh-new-badge ${card.badgeType ?? 'new'}`}>{card.badge}</span>
                  )}
                  <span className="oh-poster-cat">{card.cat}</span>
                  <div className="oh-poster-play-overlay">
                    <span className="oh-poster-play-circle" style={{ background: card.accent }}>
                      <Play size={22} fill="#050b16" color="#050b16" />
                    </span>
                  </div>
                </div>

                <div className="oh-poster-body">
                  <h2 className="oh-poster-title">{card.title}</h2>
                  <p className="oh-poster-sub">{card.subtitle}</p>
                </div>
              </article>
            ))}
          </main>
        </>
      )}
    </div>
  )
}
