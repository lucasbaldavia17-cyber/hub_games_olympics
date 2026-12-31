interface CountryFlagProps {
  code: string
  size?: number
  className?: string
  title?: string
}

/**
 * Bandeiras vetoriais SVG nítidas das 16 seleções (funcionam em qualquer SO,
 * inclusive Windows onde emojis de bandeira aparecem como letras "BR", "AR").
 */
export function CountryFlag({ code, size = 24, className, title }: CountryFlagProps) {
  const c = code.toUpperCase()
  const h = Math.round((size * 2) / 3)

  const renderArt = () => {
    switch (c) {
      case 'BRA':
        return (
          <>
            <rect width="30" height="20" fill="#16a34a" />
            <polygon points="15,2.5 27,10 15,17.5 3,10" fill="#facc15" />
            <circle cx="15" cy="10" r="4.3" fill="#1d4ed8" />
            <path d="M10.9 9.5 Q15 8.1 19.1 10.6" stroke="#ffffff" strokeWidth="1.15" fill="none" />
          </>
        )
      case 'ARG':
        return (
          <>
            <rect width="30" height="20" fill="#74acdf" />
            <rect y="6.66" width="30" height="6.68" fill="#ffffff" />
            <circle cx="15" cy="10" r="2.2" fill="#f6b40e" stroke="#b45309" strokeWidth="0.4" />
          </>
        )
      case 'FRA':
        return (
          <>
            <rect width="10" height="20" fill="#002395" />
            <rect x="10" width="10" height="20" fill="#ffffff" />
            <rect x="20" width="10" height="20" fill="#ed2939" />
          </>
        )
      case 'ITA':
        return (
          <>
            <rect width="10" height="20" fill="#009246" />
            <rect x="10" width="10" height="20" fill="#ffffff" />
            <rect x="20" width="10" height="20" fill="#ce2b37" />
          </>
        )
      case 'GER':
        return (
          <>
            <rect width="30" height="6.67" fill="#111827" />
            <rect y="6.67" width="30" height="6.66" fill="#dd0000" />
            <rect y="13.33" width="30" height="6.67" fill="#ffce00" />
          </>
        )
      case 'ESP':
        return (
          <>
            <rect width="30" height="20" fill="#aa151b" />
            <rect y="5" width="30" height="10" fill="#f1bf00" />
            <rect x="6.2" y="7.8" width="3.2" height="4.4" rx="1" fill="#aa151b" />
            <circle cx="7.8" cy="7.3" r="1.1" fill="#f59e0b" />
          </>
        )
      case 'POR':
        return (
          <>
            <rect width="12" height="20" fill="#046a38" />
            <rect x="12" width="18" height="20" fill="#da291c" />
            <circle cx="12" cy="10" r="3.4" fill="#ffe900" stroke="#92400e" strokeWidth="0.4" />
            <rect x="10.4" y="8.4" width="3.2" height="3.2" rx="0.8" fill="#ffffff" stroke="#da291c" strokeWidth="0.7" />
          </>
        )
      case 'NED':
        return (
          <>
            <rect width="30" height="6.67" fill="#ae1c28" />
            <rect y="6.67" width="30" height="6.66" fill="#ffffff" />
            <rect y="13.33" width="30" height="6.67" fill="#21468b" />
          </>
        )
      case 'URU':
        return (
          <>
            <rect width="30" height="20" fill="#ffffff" />
            <rect y="2.2" width="30" height="2.2" fill="#0038a8" />
            <rect y="6.6" width="30" height="2.2" fill="#0038a8" />
            <rect y="11" width="30" height="2.2" fill="#0038a8" />
            <rect y="15.4" width="30" height="2.2" fill="#0038a8" />
            <rect width="11" height="10" fill="#ffffff" />
            <circle cx="5.5" cy="5" r="2.7" fill="#fcd116" stroke="#b45309" strokeWidth="0.5" />
          </>
        )
      case 'CRO':
        return (
          <>
            <rect width="30" height="6.67" fill="#ff0000" />
            <rect y="6.67" width="30" height="6.66" fill="#ffffff" />
            <rect y="13.33" width="30" height="6.67" fill="#171796" />
            <rect x="12" y="6.6" width="6" height="6.8" fill="#ffffff" stroke="#171796" strokeWidth="0.5" />
            <rect x="12" y="6.6" width="2" height="2.2" fill="#ff0000" />
            <rect x="16" y="6.6" width="2" height="2.2" fill="#ff0000" />
            <rect x="14" y="8.8" width="2" height="2.2" fill="#ff0000" />
            <rect x="12" y="11" width="2" height="2.4" fill="#ff0000" />
            <rect x="16" y="11" width="2" height="2.4" fill="#ff0000" />
          </>
        )
      case 'GBR':
        return (
          <>
            <rect width="30" height="20" fill="#012169" />
            <path d="M0,0 L30,20 M30,0 L0,20" stroke="#ffffff" strokeWidth="4" />
            <path d="M0,0 L30,20 M30,0 L0,20" stroke="#c8102e" strokeWidth="1.8" />
            <path d="M15,0 V20 M0,10 H30" stroke="#ffffff" strokeWidth="5.4" />
            <path d="M15,0 V20 M0,10 H30" stroke="#c8102e" strokeWidth="3.2" />
          </>
        )
      case 'USA':
        return (
          <>
            <rect width="30" height="20" fill="#ffffff" />
            {[0, 3.08, 6.16, 9.24, 12.32, 15.4, 18.46].map((y) => (
              <rect key={y} y={y} width="30" height="1.54" fill="#b22234" />
            ))}
            <rect width="12.5" height="10.8" fill="#3c3b6e" />
            {[2.2, 5.2, 8.2].map((y) =>
              [2.2, 5.2, 8.2, 10.6].map((x) => (
                <circle key={`${x}-${y}`} cx={x} cy={y} r="0.65" fill="#ffffff" />
              ))
            )}
          </>
        )
      case 'JPN':
        return (
          <>
            <rect width="30" height="20" fill="#ffffff" />
            <circle cx="15" cy="10" r="5.5" fill="#bc002d" />
          </>
        )
      case 'SWE':
        return (
          <>
            <rect width="30" height="20" fill="#006aa7" />
            <rect x="9" width="4" height="20" fill="#fecc00" />
            <rect y="8" width="30" height="4" fill="#fecc00" />
          </>
        )
      case 'JAM':
        return (
          <>
            <rect width="30" height="20" fill="#009b3a" />
            <polygon points="0,0 15,10 0,20" fill="#111827" />
            <polygon points="30,0 15,10 30,20" fill="#111827" />
            <path d="M0,0 L30,20 M30,0 L0,20" stroke="#fed100" strokeWidth="3.4" />
          </>
        )
      case 'KEN':
      default:
        return (
          <>
            <rect width="30" height="5.8" fill="#111827" />
            <rect y="5.8" width="30" height="1.2" fill="#ffffff" />
            <rect y="7" width="30" height="6" fill="#bb0000" />
            <rect y="13" width="30" height="1.2" fill="#ffffff" />
            <rect y="14.2" width="30" height="5.8" fill="#006600" />
            <ellipse cx="15" cy="10" rx="2.6" ry="5" fill="#bb0000" stroke="#ffffff" strokeWidth="0.7" />
            <ellipse cx="15" cy="10" rx="1" ry="4.5" fill="#111827" />
          </>
        )
    }
  }

  return (
    <svg
      viewBox="0 0 30 20"
      width={size}
      height={h}
      className={className}
      role="img"
      aria-label={title ?? c}
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        borderRadius: Math.max(2, Math.round(size * 0.12)),
        boxShadow: '0 0 0 1px rgba(255,255,255,0.22)',
        flexShrink: 0,
      }}
    >
      {renderArt()}
    </svg>
  )
}
