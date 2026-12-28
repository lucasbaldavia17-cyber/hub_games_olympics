import type { SportId } from '../shared/types'

interface SportArtworkProps {
  id: SportId
}

export function SportArtwork({ id }: SportArtworkProps) {
  if (id === 'fencing') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="art-fe-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="65%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#art-fe-bg)" />
        {/* Arcos do Grand Palais */}
        <path d="M20 90 Q140 -10 260 90" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="3" />
        <path d="M60 90 Q140 16 220 90" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="2" />
        {/* Pista metálica */}
        <polygon points="10,118 40,86 240,86 270,118" fill="#334155" stroke="#cbd5e1" strokeWidth="1.5" />
        {/* Luzes olímpicas verde & vermelha */}
        <rect x="92" y="14" width="38" height="12" rx="4" fill="#22c55e" />
        <rect x="150" y="14" width="38" height="12" rx="4" fill="#ef4444" />
        {/* Lâminas cruzadas + faísca */}
        <line x1="94" y1="62" x2="178" y2="48" stroke="#f8fafc" strokeWidth="3" strokeLinecap="round" />
        <line x1="186" y1="62" x2="104" y2="48" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
        <circle cx="140" cy="54" r="6" fill="#fef08a" />
        {/* Esgrimista esquerdo */}
        <g transform="translate(86,74)">
          <circle cx="0" cy="-26" r="7" fill="#f8fafc" stroke="#22c55e" strokeWidth="2" />
          <path d="M0 -18 L4 4 M4 4 L-12 22 M4 4 L20 22 M2 -12 L18 -14" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
        </g>
        {/* Esgrimista direito */}
        <g transform="translate(194,74)">
          <circle cx="0" cy="-26" r="7" fill="#f8fafc" stroke="#ef4444" strokeWidth="2" />
          <path d="M0 -18 L-4 4 M-4 4 L12 22 M-4 4 L-20 22 M-2 -12 L-18 -14" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
        </g>
      </svg>
    )
  }
  if (id === 'javelin') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="art-jav" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="70%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#bae6fd" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#art-jav)" />
        <path d="M0 88 Q140 78 280 88 L280 120 L0 120 Z" fill="#15803d" />
        <path d="M0 95 L72 95 L56 120 L0 120 Z" fill="#b94338" />
        <path d="M55 74 Q145 12 248 56" fill="none" stroke="#fff" strokeWidth="2.5" strokeDasharray="6 6" opacity="0.85" />
        <g transform="translate(178,34) rotate(12)">
          <line x1="-42" y1="0" x2="42" y2="0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
          <polygon points="48,0 36,-4 36,4" fill="#fde047" />
          <rect x="-6" y="-3" width="12" height="6" rx="2" fill="#0369a1" />
        </g>
        <circle cx="54" cy="70" r="6" fill="#fef08a" />
        <path d="M54 76 L50 96 M54 80 L66 72" stroke="#0f172a" strokeWidth="4" strokeLinecap="round" />
      </svg>
    )
  }
  if (id === 'triple_jump') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="art-tj" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" />
            <stop offset="100%" stopColor="#5eead4" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#art-tj)" />
        <rect x="0" y="90" width="185" height="30" fill="#b94338" />
        <rect x="185" y="90" width="95" height="30" fill="#e5c07b" />
        <rect x="44" y="90" width="10" height="8" fill="#fff" />
        <rect x="54" y="90" width="5" height="8" fill="#ef4444" />
        <path d="M48 88 Q82 54 114 88" fill="none" stroke="#38bdf8" strokeWidth="4" />
        <path d="M114 88 Q144 50 174 88" fill="none" stroke="#f59e0b" strokeWidth="4" />
        <path d="M174 88 Q210 38 246 90" fill="none" stroke="#10b981" strokeWidth="4" />
        <circle cx="246" cy="90" r="6" fill="#fef08a" opacity="0.7" />
      </svg>
    )
  }
  // football
  return (
    <svg viewBox="0 0 280 120" className="oh-art-svg">
      <defs>
        <linearGradient id="art-fb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0b1630" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>
      <rect width="280" height="120" fill="url(#art-fb)" />
      <rect x="0" y="72" width="280" height="48" fill="#15803d" />
      <rect x="74" y="26" width="132" height="52" fill="none" stroke="#fff" strokeWidth="4" />
      <path d="M122 114 Q198 76 190 36" fill="none" stroke="#38bdf8" strokeWidth="4" strokeDasharray="6 5" />
      <circle cx="190" cy="36" r="8" fill="#fff" stroke="#0f172a" strokeWidth="2" />
      <g transform="translate(110,60)">
        <rect x="-12" y="-10" width="10" height="16" rx="4" fill="#a3e635" stroke="#0f172a" strokeWidth="1.5" />
        <rect x="2" y="-10" width="10" height="16" rx="4" fill="#a3e635" stroke="#0f172a" strokeWidth="1.5" />
      </g>
    </svg>
  )
}
