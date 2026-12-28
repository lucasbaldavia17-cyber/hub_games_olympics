import { useState } from 'react'
import { Award, Globe, Play, Trophy, Volume2, VolumeX } from 'lucide-react'
import { olympicAudio } from '../shared/audio'
import { COUNTRIES, getCountryByCode } from '../shared/countries'
import { getPlayerMedalTotals } from '../shared/olympicStore'
import { SPORTS, SPORTS_ORDER } from '../shared/sports'
import type { MedalType, OlympicSave, ResultNotification, SportId } from '../shared/types'
import { HubCanvasBackdrop } from './HubCanvasBackdrop'
import { SportArtwork } from './SportArtwork'

interface OlympicHubProps {
  save: OlympicSave
  lastNotification: ResultNotification | null
  onDismissNotification: () => void
  onSelectCountry: (code: string) => void
  onOpenSport: (id: SportId) => void
  onOpenOnline: () => void
  onOpenMedalTable: () => void
  onToggleMute: () => void
}

function medalLabel(m: MedalType): string {
  if (m === 'gold') return '🥇 OURO'
  if (m === 'silver') return '🥈 PRATA'
  if (m === 'bronze') return '🥉 BRONZE'
  return ''
}

export function OlympicHub({
  save,
  lastNotification,
  onDismissNotification,
  onSelectCountry,
  onOpenSport,
  onOpenOnline,
  onOpenMedalTable,
  onToggleMute,
}: OlympicHubProps) {
  const [countryPickerOpen, setCountryPickerOpen] = useState(false)

  const country = getCountryByCode(save.countryCode)
  const totals = getPlayerMedalTotals(save)

  const handleOpen = (id: SportId) => {
    olympicAudio.unlock()
    olympicAudio.playTick(760)
    onOpenSport(id)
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
              <span className="flag">{country.flag}</span>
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
                    <span>{c.flag}</span>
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
          <h1 className="oh-hero-title">JOGOS OLÍMPICOS</h1>
          <div className="oh-hero-ribbon">
            {country.flag} {country.name.toUpperCase()} • PC &amp; CELULAR
          </div>
        </div>
      </section>

      <div
        className="oh-online-banner oh-glass"
        onClick={() => {
          olympicAudio.unlock()
          olympicAudio.playTick(820)
          onOpenOnline()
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

      <main className="oh-sports-grid">
        {SPORTS_ORDER.map((id) => {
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
    </div>
  )
}
