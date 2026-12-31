import type { FootballModeId } from '../../../shared/types'

interface FootballArtworkProps {
  mode: FootballModeId | 'online'
}

export function FootballArtwork({ mode }: FootballArtworkProps) {
  if (mode === 'world_cup') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-wc-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0b132b" />
            <stop offset="50%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#422006" />
          </linearGradient>
          <linearGradient id="fb-wc-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#facc15" />
            <stop offset="100%" stopColor="#a16207" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-wc-bg)" />
        {/* Linhas de chaveamento mata-mata */}
        <g stroke="rgba(250,204,21,0.38)" strokeWidth="2" fill="none">
          <path d="M18 28 H56 V48 H92" />
          <path d="M18 68 H56 V48" />
          <path d="M18 96 H56 V84 H92 V60 H112" />
          <path d="M262 28 H224 V48 H188" />
          <path d="M262 68 H224 V48" />
          <path d="M262 96 H224 V84 H188 V60 H168" />
        </g>
        {/* Brilho atrás da taça */}
        <circle cx="140" cy="56" r="38" fill="rgba(250,204,21,0.18)" />
        {/* Taça Dourada */}
        <g transform="translate(140,60)">
          <path d="M-22 36 H22 L16 26 H-16 Z" fill="url(#fb-wc-gold)" stroke="#713f12" strokeWidth="1.5" />
          <rect x="-8" y="10" width="16" height="17" rx="3" fill="url(#fb-wc-gold)" stroke="#713f12" strokeWidth="1.5" />
          <path d="M-20 -26 C-24 0 -12 12 0 12 C12 12 24 0 20 -26 Z" fill="url(#fb-wc-gold)" stroke="#713f12" strokeWidth="1.5" />
          <circle cx="0" cy="-24" r="14" fill="url(#fb-wc-gold)" stroke="#713f12" strokeWidth="1.5" />
          <path d="M-6 -28 Q0 -34 6 -28" stroke="#ffffff" strokeWidth="2" fill="none" opacity="0.7" />
        </g>
        {/* Estrelinhas */}
        <g fill="#fef08a">
          <circle cx="106" cy="24" r="2.2" />
          <circle cx="174" cy="24" r="2.2" />
          <circle cx="96" cy="40" r="1.6" />
          <circle cx="184" cy="40" r="1.6" />
        </g>
      </svg>
    )
  }

  if (mode === 'head_ball') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-hb-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="32%" stopColor="#312e81" />
            <stop offset="68%" stopColor="#4338ca" />
            <stop offset="69%" stopColor="#16a34a" />
            <stop offset="100%" stopColor="#052e16" />
          </linearGradient>
          <radialGradient id="fb-hb-light-l" cx="0.18" cy="0.06" r="0.58">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#fde047" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fb-hb-light-r" cx="0.82" cy="0.06" r="0.58">
            <stop offset="0%" stopColor="#bae6fd" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fb-hb-fire" x1="0" y1="0.5" x2="1" y2="0.5">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0" />
            <stop offset="45%" stopColor="#f97316" stopOpacity="0.72" />
            <stop offset="85%" stopColor="#facc15" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#fef9c3" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="fb-hb-ball-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#f97316" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-hb-bg)" />
        {/* Holofotes vívidos do estádio */}
        <polygon points="34,0 132,90 0,90" fill="url(#fb-hb-light-l)" />
        <polygon points="246,0 280,90 148,90" fill="url(#fb-hb-light-r)" />
        <circle cx="46" cy="10" r="3.5" fill="#fef9c3" />
        <circle cx="56" cy="10" r="3" fill="#fef08a" opacity="0.85" />
        <circle cx="234" cy="10" r="3.5" fill="#e0f2fe" />
        <circle cx="224" cy="10" r="3" fill="#bae6fd" opacity="0.85" />
        {/* Faixas do gramado e linha de meio-campo */}
        <rect x="0" y="82" width="280" height="38" fill="#15803d" opacity="0.45" />
        {[0, 70, 140, 210].map((x) => (
          <rect key={x} x={x} y="82" width="35" height="38" fill="rgba(255,255,255,0.06)" />
        ))}
        <line x1="0" y1="83" x2="280" y2="83" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
        {/* Traves laterais com rede sutil */}
        <path d="M6 88 V34 H28 V88" fill="rgba(255,255,255,0.08)" stroke="none" />
        <path d="M6 88 V34 H28" fill="none" stroke="#f8fafc" strokeWidth="4" strokeLinejoin="round" />
        <path d="M274 88 V34 H252 V88" fill="rgba(255,255,255,0.08)" stroke="none" />
        <path d="M274 88 V34 H252" fill="none" stroke="#f8fafc" strokeWidth="4" strokeLinejoin="round" />
        {/* Detalhe de gelo (cristais & brilho ciano no lado direito) */}
        <g transform="translate(226,48)" opacity="0.95">
          <line x1="-8" y1="0" x2="8" y2="0" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
          <line x1="0" y1="-8" x2="0" y2="8" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" />
          <line x1="-5.5" y1="-5.5" x2="5.5" y2="5.5" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="5.5" y1="-5.5" x2="-5.5" y2="5.5" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="0" cy="0" r="2.2" fill="#e0f2fe" />
        </g>
        <g transform="translate(210,30) scale(0.65)" opacity="0.85">
          <polygon points="0,-8 2,-2 8,0 2,2 0,8 -2,2 -8,0 -2,-2" fill="#bae6fd" />
        </g>
        <circle cx="240" cy="36" r="2.2" fill="#7dd3fc" opacity="0.9" />
        {/* Sombras dos jogadores */}
        <ellipse cx="86" cy="94" rx="18" ry="4.5" fill="rgba(0,0,0,0.38)" />
        <ellipse cx="194" cy="93" rx="18" ry="4.5" fill="rgba(0,0,0,0.38)" />
        {/* Cabeçudinho A (expressivo, pulando para chutar) */}
        <g transform="translate(86,65) rotate(-5)">
          <rect x="-11" y="10" width="22" height="15" rx="5.5" fill="#facc15" stroke="#0f172a" strokeWidth="2" />
          <text x="0" y="21" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="900">10</text>
          <circle cx="0" cy="-5" r="20" fill="#f2c097" stroke="#0f172a" strokeWidth="2.5" />
          <path d="M-19,-11 Q-8,-28 6,-24 Q16,-22 19,-10 Q6,-18 -19,-11 Z" fill="#1e293b" />
          {/* Olho animado + sobrancelha determinada */}
          <ellipse cx="7.5" cy="-5" rx="4.2" ry="4.6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="9" cy="-5" r="2.3" fill="#0f172a" />
          <circle cx="9.8" cy="-6" r="0.8" fill="#ffffff" />
          <line x1="2" y1="-12" x2="12" y2="-9" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
          {/* Sorriso competitivo */}
          <path d="M4,4 Q10,8 14,2" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" strokeLinecap="round" />
          {/* Chuteira levantada */}
          <rect x="6" y="20" width="16" height="8" rx="3.5" fill="#0f172a" stroke="#facc15" strokeWidth="1.2" />
        </g>
        {/* Cabeçudinho B (expressivo, focado na defesa) */}
        <g transform="translate(194,63) rotate(5)">
          <rect x="-11" y="10" width="22" height="15" rx="5.5" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
          <text x="0" y="21" textAnchor="middle" fill="#0f172a" fontSize="8.5" fontWeight="900">9</text>
          <circle cx="0" cy="-5" r="20" fill="#c68e63" stroke="#0f172a" strokeWidth="2.5" />
          <path d="M-19,-11 Q-6,-27 10,-23 Q18,-20 19,-10 Q4,-16 -19,-11 Z" fill="#3f2718" />
          {/* Olho + sobrancelha focada */}
          <ellipse cx="-7.5" cy="-5" rx="4.2" ry="4.6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
          <circle cx="-9" cy="-5" r="2.3" fill="#0f172a" />
          <circle cx="-8.2" cy="-6" r="0.8" fill="#ffffff" />
          <line x1="-2" y1="-12" x2="-12" y2="-9" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
          {/* Expressão surpresa/concentrada */}
          <ellipse cx="-9" cy="4.5" rx="3.4" ry="2.6" fill="#0f172a" />
          {/* Chuteira */}
          <rect x="-22" y="20" width="16" height="8" rx="3.5" fill="#0f172a" stroke="#7dd3fc" strokeWidth="1.2" />
        </g>
        {/* Bola cometa de fogo */}
        <path d="M88 46 Q114 26 142 29 Q120 42 94 52 Z" fill="url(#fb-hb-fire)" />
        <path d="M98 40 Q120 26 138 28" fill="none" stroke="#fef08a" strokeWidth="2.6" strokeLinecap="round" opacity="0.9" />
        <circle cx="143" cy="30" r="22" fill="url(#fb-hb-ball-glow)" />
        <circle cx="143" cy="30" r="11.5" fill="#f8fafc" stroke="#f97316" strokeWidth="3" />
        <polygon points="143,23.5 148.5,27.5 146.5,34 139.5,34 137.5,27.5" fill="#0f172a" />
        {/* Faíscas do cometa */}
        <circle cx="109" cy="31" r="2" fill="#fde047" />
        <circle cx="122" cy="42" r="1.8" fill="#fb923c" />
        <circle cx="102" cy="48" r="1.5" fill="#facc15" opacity="0.85" />
      </svg>
    )
  }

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

  if (mode === 'button_soccer') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-bs-bg" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#14532d" />
            <stop offset="50%" stopColor="#166534" />
            <stop offset="100%" stopColor="#14532d" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-bs-bg)" />
        {/* Faixas verticais do gramado */}
        {[40, 120, 200].map((x) => (
          <rect key={x} x={x} y="0" width="40" height="120" fill="rgba(255,255,255,0.05)" />
        ))}
        {/* Linhas de mesa */}
        <rect x="14" y="10" width="252" height="100" rx="10" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" />
        <line x1="140" y1="10" x2="140" y2="110" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        <circle cx="140" cy="60" r="22" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" />
        {/* Traves esquerda/direita */}
        <rect x="4" y="38" width="12" height="44" rx="2" fill="rgba(255,255,255,0.16)" stroke="#f8fafc" strokeWidth="2" />
        <rect x="264" y="38" width="12" height="44" rx="2" fill="rgba(255,255,255,0.16)" stroke="#f8fafc" strokeWidth="2" />
        {/* Vetor estilingue de mira */}
        <line x1="58" y1="74" x2="132" y2="62" stroke="#fde047" strokeWidth="3.5" strokeDasharray="6 4" strokeLinecap="round" />
        <circle cx="94" cy="68" r="18" fill="none" stroke="rgba(250,204,21,0.5)" strokeWidth="2" />
        {/* Botões do jogador (esquerdo) */}
        <g transform="translate(94,68)">
          <circle r="13" fill="#0f172a" opacity="0.35" cy="3" />
          <circle r="13" fill="#facc15" stroke="#ffffff" strokeWidth="2.5" />
          <circle r="8.5" fill="none" stroke="#15803d" strokeWidth="2" />
          <text y="3.5" textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="900" fontFamily="Chakra Petch, sans-serif">10</text>
        </g>
        <g transform="translate(54,36)">
          <circle r="11" fill="#facc15" stroke="#ffffff" strokeWidth="2" />
          <text y="3.5" textAnchor="middle" fill="#0f172a" fontSize="8" fontWeight="900" fontFamily="Chakra Petch, sans-serif">9</text>
        </g>
        {/* Botões rivais (direito) */}
        <g transform="translate(194,54)">
          <circle r="13" fill="#0f172a" opacity="0.35" cy="3" />
          <circle r="13" fill="#ef4444" stroke="#ffffff" strokeWidth="2.5" />
          <text y="3.5" textAnchor="middle" fill="#ffffff" fontSize="9" fontWeight="900" fontFamily="Chakra Petch, sans-serif">4</text>
        </g>
        <g transform="translate(228,84)">
          <circle r="11" fill="#ef4444" stroke="#ffffff" strokeWidth="2" />
          <text y="3.5" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="900" fontFamily="Chakra Petch, sans-serif">5</text>
        </g>
        {/* Bola central */}
        <circle cx="140" cy="60" r="9" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.8" />
        <polygon points="140,55 144.5,58.5 142.8,64 137.2,64 135.5,58.5" fill="#0f172a" />
      </svg>
    )
  }

  if (mode === 'score_hero') {
    return (
      <svg viewBox="0 0 280 120" className="oh-art-svg">
        <defs>
          <linearGradient id="fb-sh-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="30%" stopColor="#14532d" />
            <stop offset="100%" stopColor="#166534" />
          </linearGradient>
        </defs>
        <rect width="280" height="120" fill="url(#fb-sh-bg)" />
        {/* Gol no topo */}
        <path d="M98 32 L98 10 L182 10 L182 32" fill="rgba(255,255,255,0.08)" stroke="#f8fafc" strokeWidth="3.5" />
        {/* Grande área */}
        <rect x="46" y="32" width="188" height="62" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2" />
        {/* Seta de corrida do atacante */}
        <path d="M188 76 L176 48" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 3" />
        {/* Curva desenhada (Score! Hero!) */}
        <path d="M64 94 Q124 84 182 62 Q196 34 156 19" fill="none" stroke="#fde047" strokeWidth="4" strokeLinecap="round" />
        <polygon points="150,17 160,14 158,24" fill="#fde047" />
        {/* Defensores vermelhos */}
        <circle cx="118" cy="54" r="8" fill="#dc2626" stroke="#fff" strokeWidth="1.5" />
        <circle cx="152" cy="48" r="8" fill="#dc2626" stroke="#fff" strokeWidth="1.5" />
        {/* Jogador inicial e companheiro */}
        <circle cx="64" cy="94" r="9" fill="#38bdf8" stroke="#fde047" strokeWidth="2.5" />
        <circle cx="182" cy="62" r="8.5" fill="#38bdf8" stroke="#fff" strokeWidth="2" />
        {/* Bola */}
        <circle cx="64" cy="94" r="4.5" fill="#f8fafc" />
        {/* 3 Estrelas */}
        <g transform="translate(216,18)" fill="#fde047">
          <text fontSize="14" fontWeight="900">★★★</text>
        </g>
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
