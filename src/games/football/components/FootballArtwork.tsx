import type { FootballModeId } from '../../../shared/types'

interface FootballArtworkProps {
  mode: FootballModeId | 'online'
}

export function FootballArtwork({ mode }: FootballArtworkProps) {
  if (mode === 'goalkeeper') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-gk-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="55%" stopColor="#14532d" />
            <stop offset="100%" stopColor="#052e16" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-gk-bg)" />
        {/* Traves em perspectiva */}
        <path d="M36 106 L46 22 L234 22 L244 106" fill="none" stroke="#f8fafc" strokeWidth="6" strokeLinejoin="round" />
        {/* Rede sutil */}
        <path d="M50 38 H230 M46 56 H234 M42 74 H238 M38 92 H242" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        <path d="M78 24 V104 M110 24 V104 M140 24 V104 M170 24 V104 M202 24 V104" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        {/* Rastro da bola */}
        <path d="M140 26 Q172 48 164 68" fill="none" stroke="#a3e635" strokeWidth="4" strokeDasharray="6 5" opacity="0.7" />
        {/* Bola chegando */}
        <circle cx="164" cy="68" r="10" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
        <polygon points="164,62 169,66 167,72 161,72 159,66" fill="#0f172a" />
        {/* Luvas pro */}
        <g transform="translate(114,76) rotate(-14)">
          <rect x="-12" y="-12" width="24" height="26" rx="8" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          <rect x="-8" y="-8" width="16" height="16" rx="4" fill="#a3e635" />
          <rect x="-10" y="13" width="20" height="8" rx="3" fill="#22c55e" stroke="#0f172a" strokeWidth="1.5" />
        </g>
        <g transform="translate(148,76) rotate(14)">
          <rect x="-12" y="-12" width="24" height="26" rx="8" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
          <rect x="-8" y="-8" width="16" height="16" rx="4" fill="#a3e635" />
          <rect x="-10" y="13" width="20" height="8" rx="3" fill="#22c55e" stroke="#0f172a" strokeWidth="1.5" />
        </g>
      </svg>
    )
  }

  if (mode === 'penalties') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-pen-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0b132b" />
            <stop offset="56%" stopColor="#1e3a5f" />
            <stop offset="57%" stopColor="#166534" />
            <stop offset="100%" stopColor="#052e16" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-pen-bg)" />
        {/* Gol */}
        <path d="M58 72 L58 24 L222 24 L222 72" fill="rgba(255,255,255,0.06)" stroke="#f8fafc" strokeWidth="5" strokeLinejoin="round" />
        {/* Goleiro saltando para esquerda */}
        <g transform="translate(106,52) rotate(-32)">
          <rect x="-8" y="-10" width="16" height="20" rx="5" fill="#84cc16" />
          <circle cx="0" cy="-16" r="5.5" fill="#e0b08a" />
          <line x1="-8" y1="-6" x2="-22" y2="-16" stroke="#84cc16" strokeWidth="5" strokeLinecap="round" />
          <line x1="8" y1="-6" x2="20" y2="-10" stroke="#84cc16" strokeWidth="5" strokeLinecap="round" />
        </g>
        {/* Mira no ângulo direito */}
        <g transform="translate(198,38)">
          <circle cx="0" cy="0" r="11" fill="none" stroke="#facc15" strokeWidth="2.5" />
          <line x1="-15" y1="0" x2="-7" y2="0" stroke="#facc15" strokeWidth="2" />
          <line x1="7" y1="0" x2="15" y2="0" stroke="#facc15" strokeWidth="2" />
          <line x1="0" y1="-15" x2="0" y2="-7" stroke="#facc15" strokeWidth="2" />
          <line x1="0" y1="7" x2="0" y2="15" stroke="#facc15" strokeWidth="2" />
        </g>
        {/* Rastro até o ângulo */}
        <path d="M140 99 Q168 62 194 41" fill="none" stroke="#fde047" strokeWidth="3" strokeDasharray="5 5" opacity="0.85" />
        {/* Marca do pênalti e bola */}
        <ellipse cx="140" cy="102" rx="14" ry="4" fill="rgba(255,255,255,0.45)" />
        <circle cx="140" cy="96" r="8" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.8" />
        <polygon points="140,91 144,94 142,99 138,99 136,94" fill="#0f172a" />
        {/* Bolinhas de placar */}
        <g transform="translate(110,12)">
          <circle cx="0" cy="0" r="4" fill="#4ade80" />
          <circle cx="12" cy="0" r="4" fill="#4ade80" />
          <circle cx="24" cy="0" r="4" fill="#ef4444" />
          <circle cx="36" cy="0" r="4" fill="#4ade80" />
          <circle cx="48" cy="0" r="4" fill="rgba(255,255,255,0.3)" stroke="#fff" strokeWidth="1" />
        </g>
      </svg>
    )
  }

  if (mode === 'volley') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-vol-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="52%" stopColor="#b45309" />
            <stop offset="100%" stopColor="#14532d" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-vol-bg)" />
        {/* Gol distante */}
        <path d="M90 78 L96 34 L242 34 L248 78" fill="none" stroke="rgba(248,250,252,0.78)" strokeWidth="4" />
        {/* Cruzamento em arco vindo da esquerda */}
        <path d="M12 88 Q68 8 134 42" fill="none" stroke="#fde047" strokeWidth="3.5" strokeDasharray="6 5" />
        {/* Anel de timing dourado ao redor da bola */}
        <circle cx="134" cy="42" r="21" fill="none" stroke="#facc15" strokeWidth="3" opacity="0.85" />
        <circle cx="134" cy="42" r="14" fill="none" stroke="#4ade80" strokeWidth="2" opacity="0.7" />
        {/* Bola */}
        <circle cx="134" cy="42" r="8.5" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.8" />
        <polygon points="134,37 138,40 136,45 132,45 130,40" fill="#0f172a" />
        {/* Silhueta de bicicleta */}
        <g transform="translate(122,74) rotate(-52)">
          <circle cx="0" cy="-18" r="6.5" fill="#e0b08a" />
          <rect x="-8" y="-11" width="16" height="22" rx="5" fill="#2563eb" />
          <line x1="-4" y1="10" x2="-12" y2="28" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
          <line x1="5" y1="10" x2="18" y2="-16" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
          <line x1="6" y1="-6" x2="22" y2="8" stroke="#e0b08a" strokeWidth="4" strokeLinecap="round" />
        </g>
        {/* Faísca de impacto */}
        <path d="M150 28 L156 20 M156 36 L166 34 M148 48 L158 52" stroke="#fef08a" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    )
  }

  if (mode === 'juggling') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-jug-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="60%" stopColor="#0e7490" />
            <stop offset="100%" stopColor="#14532d" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-jug-bg)" />
        {/* Faixa de gramado */}
        <rect x="0" y="96" width="280" height="24" fill="#15803d" />
        {/* Aro dourado flutuante */}
        <ellipse cx="204" cy="40" rx="22" ry="12" fill="none" stroke="#fde047" strokeWidth="5" />
        <ellipse cx="204" cy="40" rx="22" ry="12" fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.6" />
        {/* Rastro de fogo/combo */}
        <path d="M98 86 Q118 42 138 38 Q168 32 198 40" fill="none" stroke="#fb923c" strokeWidth="4" strokeDasharray="5 4" opacity="0.85" />
        {/* Ondas de toque */}
        <circle cx="136" cy="40" r="19" fill="none" stroke="#38bdf8" strokeWidth="2" opacity="0.7" />
        <circle cx="136" cy="40" r="27" fill="none" stroke="#38bdf8" strokeWidth="1.4" opacity="0.4" />
        {/* Bola 3D */}
        <circle cx="136" cy="40" r="12" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
        <polygon points="136,33 142,37 140,44 132,44 130,37" fill="#0f172a" />
        {/* Jogador embaixo */}
        <g transform="translate(110,94)">
          <circle cx="0" cy="-34" r="6.5" fill="#e0b08a" />
          <rect x="-8" y="-27" width="16" height="18" rx="5" fill="#22c55e" />
          <line x1="-4" y1="-9" x2="-6" y2="2" stroke="#f8fafc" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="4" y1="-9" x2="14" y2="-16" stroke="#f8fafc" strokeWidth="4.5" strokeLinecap="round" />
        </g>
        {/* Badge x5 */}
        <rect x="26" y="18" width="44" height="22" rx="11" fill="rgba(15,23,42,0.8)" stroke="#facc15" strokeWidth="2" />
        <text x="48" y="33" textAnchor="middle" fill="#fde047" fontSize="12" fontWeight="800" fontFamily="Chakra Petch, sans-serif">
          ×5
        </text>
      </svg>
    )
  }

  if (mode === 'online') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-on-left" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>
          <linearGradient id="fb-on-right" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#16a34a" />
          </linearGradient>
        </defs>
        <polygon points="0,0 156,0 124,120 0,120" fill="url(#fb-on-left)" />
        <polygon points="156,0 280,0 280,120 124,120" fill="url(#fb-on-right)" />
        <line x1="156" y1="0" x2="124" y2="120" stroke="#fde047" strokeWidth="3" />
        {/* Lado esquerdo: batedor */}
        <g transform="translate(70,74)">
          <circle cx="0" cy="-26" r="7" fill="#e0b08a" />
          <rect x="-10" y="-18" width="20" height="24" rx="6" fill="#38bdf8" />
          <line x1="-5" y1="6" x2="-8" y2="24" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
          <line x1="5" y1="6" x2="14" y2="22" stroke="#f8fafc" strokeWidth="5" strokeLinecap="round" />
        </g>
        {/* Lado direito: luvas */}
        <g transform="translate(198,66) rotate(-10)">
          <rect x="-10" y="-12" width="20" height="24" rx="7" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="-7" y="-8" width="14" height="14" rx="4" fill="#a3e635" />
        </g>
        <g transform="translate(226,66) rotate(10)">
          <rect x="-10" y="-12" width="20" height="24" rx="7" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.8" />
          <rect x="-7" y="-8" width="14" height="14" rx="4" fill="#a3e635" />
        </g>
        {/* Faísca VS */}
        <circle cx="140" cy="60" r="18" fill="#0f172a" stroke="#fde047" strokeWidth="2.5" />
        <text x="140" y="65" textAnchor="middle" fill="#fde047" fontSize="13" fontWeight="900" fontFamily="Chakra Petch, sans-serif">
          VS
        </text>
      </svg>
    )
  }

  // freekicks
  return (
    <svg viewBox="0 0 280 120" className="oh-art-svg">
      <defs>
        <linearGradient id="fb-fk-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0c4a6e" />
          <stop offset="56%" stopColor="#0284c7" />
          <stop offset="57%" stopColor="#15803d" />
          <stop offset="100%" stopColor="#052e16" />
        </linearGradient>
      </defs>
      <rect width="280" height="120" fill="url(#fb-fk-bg)" />
      {/* Gol */}
      <path d="M88 68 L88 26 L230 26 L230 68" fill="rgba(255,255,255,0.08)" stroke="#f8fafc" strokeWidth="4" />
      {/* Barreira */}
      {[138, 152, 166].map((bx) => (
        <g key={bx}>
          <rect x={bx} y="54" width="11" height="22" rx="3" fill="#dc2626" />
          <circle cx={bx + 5.5} cy="49" r="4" fill="#e0b08a" />
        </g>
      ))}
      {/* Curva Roberto Carlos por fora da barreira */}
      <path d="M74 96 Q170 68 206 38" fill="none" stroke="#38bdf8" strokeWidth="3.5" strokeDasharray="6 5" />
      <circle cx="206" cy="38" r="5" fill="#fde047" />
      {/* Bola */}
      <circle cx="72" cy="96" r="10" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
      <polygon points="72,90 77,94 75,100 69,100 67,94" fill="#0f172a" />
    </svg>
  )
}
