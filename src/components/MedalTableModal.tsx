import { Award, Trophy, X } from 'lucide-react'
import { computeMedalTable } from '../shared/olympicStore'
import { SPORTS, SPORTS_ORDER } from '../shared/sports'
import type { OlympicSave } from '../shared/types'

interface MedalTableModalProps {
  save: OlympicSave
  onClose: () => void
}

export function MedalTableModal({ save, onClose }: MedalTableModalProps) {
  const rows = computeMedalTable(save)

  return (
    <div className="oh-modal-backdrop" onClick={onClose}>
      <div className="oh-modal-card oh-glass" onClick={(e) => e.stopPropagation()}>
        <div className="oh-modal-head">
          <div className="oh-modal-title">
            <Trophy size={22} color="#fde047" />
            <span>Quadro de Medalhas &amp; Recordes</span>
          </div>
          <button className="oh-icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="oh-table-wrap">
          <table className="oh-medal-table">
            <thead>
              <tr>
                <th>#</th>
                <th>País</th>
                <th>🥇</th>
                <th>🥈</th>
                <th>🥉</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.code} className={r.isPlayer ? 'is-player' : ''}>
                  <td className="num">{i + 1}</td>
                  <td className="country-cell">
                    <span className="flag">{r.flag}</span>
                    <span>{r.name}</span>
                    {r.isPlayer && <span className="you-tag">VOCÊ</span>}
                  </td>
                  <td className="num gold">{r.gold}</td>
                  <td className="num silver">{r.silver}</td>
                  <td className="num bronze">{r.bronze}</td>
                  <td className="num strong">{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="oh-records-head">
          <Award size={16} color="#38bdf8" /> Seus Recordes por Modalidade
        </div>
        <div className="oh-records-grid">
          {SPORTS_ORDER.map((id) => {
            const meta = SPORTS[id]
            const rec = save.records[id]
            return (
              <div key={id} className="oh-record-item">
                <div>
                  <div className="oh-rec-name">{meta.shortName}</div>
                  <div className="oh-rec-or">OR: {meta.olympicRecordLabel}</div>
                </div>
                <div className="oh-rec-right">
                  <div className="oh-rec-best">{rec.bestLabel}</div>
                  <div className="oh-rec-medal">
                    {rec.medal === 'gold'
                      ? '🥇 Ouro'
                      : rec.medal === 'silver'
                      ? '🥈 Prata'
                      : rec.medal === 'bronze'
                      ? '🥉 Bronze'
                      : '—'}
                    {rec.olympicRecordBroken ? ' • OR!' : ''}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
