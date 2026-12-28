import { useEffect, useRef } from 'react'
import { GameEngine } from '../game/engine'
import type { GameSnapshot } from '../game/types'

interface GameCanvasProps {
  onSnapshot: (snap: GameSnapshot) => void
  onEngineReady: (engine: GameEngine) => void
}

export function GameCanvas({ onSnapshot, onEngineReady }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const snapshotRef = useRef(onSnapshot)
  snapshotRef.current = onSnapshot

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const engine = new GameEngine(canvas, (snap) => snapshotRef.current(snap))
    onEngineReady(engine)
    engine.start()
    return () => {
      engine.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="mk-canvas-wrap">
      <canvas ref={canvasRef} className="mk-canvas" />
    </div>
  )
}
