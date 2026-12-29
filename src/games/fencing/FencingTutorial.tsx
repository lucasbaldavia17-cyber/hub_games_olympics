import { useState } from 'react'
import { ChevronRight, Shield, Sparkles, Wind, Zap } from 'lucide-react'

export const FE_TUTORIAL_KEY = 'hub-olimpico-fencing-tutorial-v1'

export function hasSeenFencingTutorial(): boolean {
  try {
    return localStorage.getItem(FE_TUTORIAL_KEY) === '1'
  } catch {
    return true
  }
}

export function markFencingTutorialSeen(): void {
  try {
    localStorage.setItem(FE_TUTORIAL_KEY, '1')
  } catch {
    // ignora
  }
}

interface FencingTutorialProps {
  onClose: () => void
}

export function FencingTutorial({ onClose }: FencingTutorialProps) {
  const [page, setPage] = useState(0)

  const finish = () => {
    markFencingTutorialSeen()
    onClose()
  }

  const pages = [
    {
      title: 'Objetivo',
      body: (
        <>
          <p className="fe-tut-lead">Marque toques no rival antes que ele marque em você!</p>
          <div className="fe-tut-row"><span className="fe-tut-ico">↔️</span><span><b>Avançar / Recuar</b> para ficar a uma boa distância. Só acerta quem está <b>em alcance</b> (a pista fica amarela).</span></div>
          <div className="fe-tut-row"><span className="fe-tut-ico">👀</span><span>O rival <b>avisa</b> antes de atacar com um <b>brilho</b> na espada. Seu reflexo decide a luta!</span></div>
        </>
      ),
    },
    {
      title: 'Leia o brilho do rival',
      body: (
        <>
          <div className="fe-tut-card red">
            <b>⚡ Brilho VERMELHO = Estocada</b>
            <span>Toque <b>APARAR</b> (contra-ataque!) ou <b>ESQUIVAR</b> (ele erra no vazio).</span>
          </div>
          <div className="fe-tut-card purple">
            <b>🎭 Brilho ROXO = Finta</b>
            <span>Não aparar! Toque <b>ESTOCADA</b> para cortar o golpe dele.</span>
          </div>
          <div className="fe-tut-card yellow">
            <b>! ABERTO ! = Rival vulnerável</b>
            <span>Ele errou ou baixou a guarda. <b>ESTOCADA</b> agora!</span>
          </div>
        </>
      ),
    },
    {
      title: 'Seus 4 botões',
      body: (
        <>
          <div className="fe-tut-row"><span className="fe-tut-ico red"><Zap size={18} /></span><span><b>ESTOCADA</b> — ataque direto. Corta finta e pune rival aberto.</span></div>
          <div className="fe-tut-row"><span className="fe-tut-ico blue"><Shield size={18} /></span><span><b>APARAR</b> — escudo curto. Se acertar o momento do ⚡, vira contra-ataque.</span></div>
          <div className="fe-tut-row"><span className="fe-tut-ico purple"><Sparkles size={18} /></span><span><b>FINTA</b> — engana e fura o escudo do rival.</span></div>
          <div className="fe-tut-row"><span className="fe-tut-ico green"><Wind size={18} /></span><span><b>ESQUIVAR</b> — pulo rápido para trás. O golpe erra e o rival fica aberto! (recarrega rápido)</span></div>
          <p className="fe-tut-tip">💡 A faixa no topo sempre diz o que fazer, e o botão certo pisca!</p>
        </>
      ),
    },
  ]

  const last = page === pages.length - 1
  const p = pages[page]

  return (
    <div className="fe-tut-backdrop" role="dialog" aria-modal="true">
      <div className="fe-tut-card-main oh-glass">
        <div className="fe-tut-dots">
          {pages.map((_, i) => (
            <span key={i} className={i === page ? 'on' : ''} />
          ))}
        </div>
        <h2 className="fe-tut-title">{p.title}</h2>
        <div className="fe-tut-body">{p.body}</div>
        <div className="fe-tut-actions">
          <button type="button" className="oh-btn-ghost" onClick={finish}>Pular</button>
          <button type="button" className="oh-primary-btn" onClick={() => (last ? finish() : setPage(page + 1))}>
            {last ? 'Começar!' : 'Próximo'} <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
