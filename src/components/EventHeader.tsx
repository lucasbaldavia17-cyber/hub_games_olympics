import { ArrowLeft, Volume2, VolumeX } from 'lucide-react'
import type { Country, SportMeta } from '../shared/types'

interface EventHeaderProps {
  meta: SportMeta
  country: Country
  muted: boolean
  onBack: () => void
  onToggleMute: () => void
  rightExtra?: React.ReactNode
}

export function EventHeader({ meta, country, muted, onBack, onToggleMute, rightExtra }: EventHeaderProps) {
  return (
    <header className="oh-event-header-float">
      <div className="oh-event-left oh-pointer">
        <button className="oh-btn-ghost oh-glass" onClick={onBack}>
          <ArrowLeft size={16} /> Hub
        </button>
        <div className="oh-event-badge oh-glass" style={{ borderLeft: `3px solid ${meta.color}` }}>
          <div className="oh-event-kicker" style={{ color: meta.color }}>
            {country.flag} {country.code}
          </div>
          <div className="oh-event-title">{meta.shortName}</div>
        </div>
      </div>

      <div className="oh-event-targets oh-glass">
        <span className="oh-target-pill bronze">🥉 {meta.bronzeLabel}</span>
        <span className="oh-target-pill silver">🥈 {meta.silverLabel}</span>
        <span className="oh-target-pill gold">🥇 {meta.goldLabel}</span>
        <span className="oh-target-pill or">OR {meta.olympicRecordLabel}</span>
      </div>

      <div className="oh-event-right oh-pointer">
        {rightExtra}
        <button className="oh-icon-btn oh-glass" onClick={onToggleMute} title={muted ? 'Ativar som' : 'Silenciar'}>
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
      </div>
    </header>
  )
}
