import assert from 'node:assert/strict'
import { io, type Socket } from 'socket.io-client'
import { createKickoffBoard, simulateShotToCompletion } from '../server/src/sports/buttonSoccerSim.ts'
import { evaluateGoalBeauty } from '../src/games/football/game/scoreHeroLevels.ts'
import { HB_BALL_R, HB_GOAL_H, HB_GOAL_W, HB_GROUND_Y, HB_W, stepHeadBallPhysics } from '../src/games/football/game/headBallPhysics.ts'
import { COUNTRIES } from '../src/shared/countries.ts'
import {
  advanceWorldCupAfterPlayerMatch,
  createWorldCupTournament,
  getDisciplineForRound,
  getMatchDifficulty,
  getPlayerCurrentMatch,
  simulateAiMatch,
} from '../src/games/football/game/worldCupBracket.ts'

const SERVER_URL = 'http://localhost:3001'

function connectClient(label: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(SERVER_URL, { transports: ['websocket'], reconnection: false })
    const timer = setTimeout(() => {
      s.close()
      reject(new Error(`Timeout conectando ${label}`))
    }, 5000)
    s.on('connect', () => {
      clearTimeout(timer)
      resolve(s)
    })
    s.on('connect_error', (err) => {
      clearTimeout(timer)
      reject(err)
    })
  })
}

function emitAck<T = any>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout em ${event}`)), 5000)
    const cb = (res: T) => {
      clearTimeout(timer)
      resolve(res)
    }
    if (payload === undefined) socket.emit(event, cb)
    else socket.emit(event, payload, cb)
  })
}

function waitForEvent<T = any>(socket: Socket, event: string, timeoutMs = 6000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler)
      reject(new Error(`Timeout aguardando evento ${event}`))
    }, timeoutMs)
    const handler = (data: T) => {
      clearTimeout(timer)
      resolve(data)
    }
    socket.once(event, handler)
  })
}

async function setupTwoPlayerRoom(
  a: Socket,
  b: Socket,
  idA: string,
  idB: string,
  footballMode: 'freekicks' | 'penalties' | 'button_soccer' | 'score_hero' | 'head_ball',
  roundsPerTeam?: number
) {
  const created = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:create', {
    clientId: idA,
    name: 'CraqueA',
    countryCode: 'BRA',
    sportId: 'football',
    footballMode,
    mode: '1v1',
    roundsPerTeam,
  })
  assert.equal(created.ok, true, `room:create falhou: ${created.error}`)
  assert.equal(created.room.footballMode, footballMode)
  const code = created.room.code

  const joined = await emitAck<{ ok: boolean; room?: any; error?: string }>(b, 'room:join', {
    code,
    clientId: idB,
    name: 'RivalB',
    countryCode: 'ARG',
  })
  assert.equal(joined.ok, true, `room:join falhou: ${joined.error}`)

  const ready = await emitAck<{ ok: boolean; room?: any; error?: string }>(b, 'room:toggle_ready', {
    code,
    clientId: idB,
    ready: true,
  })
  assert.equal(ready.ok, true, `room:toggle_ready falhou: ${ready.error}`)

  return created.room
}

async function run() {
  // 0. Teste unitário da simulação de gol no servidor (Futebol de Botão)
  {
    const { caps, ball } = createKickoffBoard()
    // Posiciona botão A-5 logo atrás da bola alinhado com o gol da direita
    const striker = caps.find((c) => c.id === 'A-5')!
    const keeperB = caps.find((c) => c.id === 'B-1')!
    striker.x = 450
    striker.y = 310
    keeperB.y = 120
    ball.x = 500
    ball.y = 310
    const sim = simulateShotToCompletion(caps, ball, 'A-5', 1050, 0)
    assert.equal(sim.scoredBy, 'A', 'Era esperado gol do Time A no chute reto livre')
    console.log(`✓ [UNIT] Simulação servidor Futebol de Botão detectou GOL do Time A em ${sim.durationMs}ms`)
  }

  // 0.05 Testes unitários dos 4 poderzinhos do Futebol de Botão
  {
    // Turbo: deve ser mais rápido / marcar mais cedo
    const b1 = createKickoffBoard()
    b1.caps.find((c) => c.id === 'A-5')!.x = 450
    b1.caps.find((c) => c.id === 'A-5')!.y = 310
    b1.caps.find((c) => c.id === 'B-1')!.y = 120
    const b2 = createKickoffBoard()
    b2.caps.find((c) => c.id === 'A-5')!.x = 450
    b2.caps.find((c) => c.id === 'A-5')!.y = 310
    b2.caps.find((c) => c.id === 'B-1')!.y = 120
    const normalSim = simulateShotToCompletion(b1.caps, b1.ball, 'A-5', 700, 0, 'A', null)
    const turboSim = simulateShotToCompletion(b2.caps, b2.ball, 'A-5', 700, 0, 'A', 'turbo')
    assert.ok(turboSim.durationMs < normalSim.durationMs, 'Turbo deveria chegar ao gol mais rápido!')

    // Gigante: restaura raio normal após a simulação e empurra rival mais longe
    const g1 = createKickoffBoard()
    g1.caps.find((c) => c.id === 'A-5')!.x = 480
    g1.caps.find((c) => c.id === 'A-5')!.y = 310
    g1.caps.find((c) => c.id === 'B-5')!.x = 560
    g1.caps.find((c) => c.id === 'B-5')!.y = 310
    const giantRes = simulateShotToCompletion(g1.caps, g1.ball, 'A-5', 600, 0, 'A', 'giant')
    assert.equal(giantRes.finalCaps.find((c) => c.id === 'A-5')!.radius, 27, 'Raio deveria restaurar para 27')

    // Imã: curva a bola para o centro do gol adversário (campo livre para medir curva pura)
    const m1 = createKickoffBoard()
    const mA5 = m1.caps.find((c) => c.id === 'A-5')!
    m1.caps = [{ ...mA5, x: 450, y: 310 }]
    m1.ball.x = 500
    m1.ball.y = 310
    const m2 = createKickoffBoard()
    const m2A5 = m2.caps.find((c) => c.id === 'A-5')!
    m2.caps = [{ ...m2A5, x: 450, y: 310 }]
    m2.ball.x = 500
    m2.ball.y = 310
    const noMag = simulateShotToCompletion(m1.caps, m1.ball, 'A-5', 850, -140, 'A', null)
    const mag = simulateShotToCompletion(m2.caps, m2.ball, 'A-5', 850, -140, 'A', 'magnet')
    assert.ok(
      Math.abs(mag.finalBall.y - 310) < Math.abs(noMag.finalBall.y - 310),
      `Imã deveria puxar a bola para o centro do gol (magY=${mag.finalBall.y.toFixed(1)} vs noMagY=${noMag.finalBall.y.toFixed(1)})`
    )

    // Gelo: sempre escolhe um botão rival
    const f1 = createKickoffBoard()
    const freezeRes = simulateShotToCompletion(f1.caps, f1.ball, 'A-5', 500, 0, 'A', 'freeze')
    assert.ok(freezeRes.frozenCapId?.startsWith('B-'), 'Gelo deveria congelar um botão do Time B')
    console.log(`✓ [UNIT] Poderzinhos Futebol de Botão OK: Turbo(${turboSim.durationMs}ms<${normalSim.durationMs}ms), Gigante, Imã, Gelo(${freezeRes.frozenCapId})!`)
  }

  // 0.1 Teste unitário de beleza do gol (Jogada de Mestre)
  {
    const straightGoal = evaluateGoalBeauty(
      [[{ x: 270, y: 200 }, { x: 270, y: 64 }]],
      270,
      2,
      2
    )
    const masterclassGoal = evaluateGoalBeauty(
      [
        [{ x: 130, y: 600 }, { x: 250, y: 500 }, { x: 380, y: 420 }],
        [{ x: 380, y: 420 }, { x: 310, y: 310 }, { x: 210, y: 260 }],
        [{ x: 210, y: 260 }, { x: 290, y: 150 }, { x: 200, y: 64 }],
      ],
      200,
      1,
      2
    )
    assert.ok(
      masterclassGoal.beautyScore > straightGoal.beautyScore + 90,
      `Jogada elaborada (${masterclassGoal.beautyScore}) deveria pontuar muito acima do chute reto (${straightGoal.beautyScore})`
    )
    console.log(
      `✓ [UNIT] Beleza do Gol: simples=${straightGoal.beautyScore} (${straightGoal.beautyTag}) vs elaborada=${masterclassGoal.beautyScore} (${masterclassGoal.beautyTag})`
    )
  }

  // 0.2 Testes unitários da Copa do Mundo (16 seleções, chaveamento, campeão e eliminação)
  {
    assert.equal(COUNTRIES.length, 16, 'Copa do Mundo exige exatamente 16 seleções')
    const bra = COUNTRIES.find((c) => c.code === 'BRA')!
    let cup = createWorldCupTournament(bra, 'mixed')
    assert.equal(cup.rounds[0].length, 8, 'Oitavas deve ter 8 confrontos')
    assert.equal(cup.rounds[1].length, 4, 'Quartas deve ter 4 confrontos')
    assert.equal(cup.rounds[2].length, 2, 'Semifinal deve ter 2 confrontos')
    assert.equal(cup.rounds[3].length, 1, 'Final deve ter 1 confronto')
    const uniqueCodes = new Set<string>()
    for (const m of cup.rounds[0]) {
      uniqueCodes.add(m.teamA!.code)
      uniqueCodes.add(m.teamB!.code)
    }
    assert.equal(uniqueCodes.size, 16, 'Todas as 16 seleções devem ser únicas nas Oitavas')
    assert.equal(getDisciplineForRound('mixed', 0), 'penalties')
    assert.equal(getDisciplineForRound('mixed', 1), 'button_soccer')
    assert.equal(getDisciplineForRound('mixed', 2), 'head_ball')
    assert.equal(getDisciplineForRound('mixed', 3), 'head_ball')

    // Caminho até Campeão Mundial
    let lastMedal = 'none'
    for (let r = 0; r < 4; r++) {
      const cur = getPlayerCurrentMatch(cup)
      assert.ok(cur, `Deveria existir jogo do jogador na fase ${r}`)
      const adv = advanceWorldCupAfterPlayerMatch(cup, { won: true, goalsFor: 3, goalsAgainst: 1, score: 600 })
      cup = adv.next
      lastMedal = adv.medal
      for (const slot of cup.rounds[r]) {
        assert.ok(slot.winner, `Todos os jogos da fase ${r} devem ter vencedor`)
        assert.notEqual(slot.scoreA, slot.scoreB, 'Jogos da IA não podem terminar empatados')
      }
    }
    assert.equal(cup.status, 'champion')
    assert.equal(lastMedal, 'gold')

    // Eliminação na semifinal -> bronze
    let cupSemi = createWorldCupTournament(bra, 'head_ball')
    cupSemi = advanceWorldCupAfterPlayerMatch(cupSemi, { won: true, goalsFor: 2, goalsAgainst: 0, score: 400 }).next
    cupSemi = advanceWorldCupAfterPlayerMatch(cupSemi, { won: true, goalsFor: 2, goalsAgainst: 1, score: 400 }).next
    const semiLoss = advanceWorldCupAfterPlayerMatch(cupSemi, { won: false, goalsFor: 1, goalsAgainst: 2, score: 200 })
    assert.equal(semiLoss.next.status, 'eliminated')
    assert.equal(semiLoss.medal, 'bronze')

    // Força realista: Argentina (94) deve vencer Quênia (68) na grande maioria das simulações (>75%)
    const arg = COUNTRIES.find((c) => c.code === 'ARG')!
    const ken = COUNTRIES.find((c) => c.code === 'KEN')!
    assert.ok(
      getMatchDifficulty(arg, 3) > getMatchDifficulty(ken, 0) + 0.45,
      'Dificuldade contra Argentina na Final deve ser muito maior que contra Quênia nas Oitavas'
    )
    let argWins = 0
    for (let i = 0; i < 200; i++) {
      if (simulateAiMatch(arg, ken).winner.code === 'ARG') argWins++
    }
    assert.ok(argWins >= 150, `ARG (94) deveria vencer KEN (68) em >= 75% (obteve ${argWins}/200)`)
    console.log(`✓ [UNIT] Copa do Mundo 16 seleções OK: ARG vs KEN=${argWins}/200 vitórias, dificuldade realista & troféus!`)
  }

  const a = await connectClient('A')
  const b = await connectClient('B')
  const idA = `test-a-${Date.now()}`
  const idB = `test-b-${Date.now()}`

  try {
    // 1. Teste E2E: Pênaltis Online
    {
      await setupTwoPlayerRoom(a, b, idA, idB, 'penalties', 3)
      const penStartP = waitForEvent(a, 'pen:round_start')
      const started = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:start_match')
      assert.equal(started.ok, true, `pen start failed: ${started.error}`)
      const round = await penStartP
      assert.equal(round.kickerId, idA)
      assert.equal(round.keeperId, idB)

      const gloveP = waitForEvent<{ gx: number; gy: number }>(a, 'pen:glove_update')
      b.emit('pen:glove_move', { gx: 1.4, gy: 1.2 })
      const glove = await gloveP
      assert.ok(Math.abs(glove.gx - 1.4) < 0.05)

      const shotP = waitForEvent(b, 'pen:shot_fired')
      a.emit('pen:shoot', {
        roundIndex: round.roundIndex,
        style: 'panenka',
        targetX: 0.2,
        targetY: 1.5,
        vel: { x: 0.5, y: 6.2, z: -15.5 },
        speedKmh: 62,
        accuracy: 0.95,
      })
      const shot = await shotP
      assert.equal(shot.style, 'panenka')

      const resP = waitForEvent(a, 'pen:round_result')
      b.emit('pen:resolve_shot', {
        roundIndex: round.roundIndex,
        outcome: 'goal',
        gloveX: 1.4,
        gloveY: 1.2,
        isTopCorner: false,
      })
      const res = await resP
      assert.equal(res.isGoal, true)
      assert.equal(res.scoreA, 1)
      console.log('✓ [E2E] Pênaltis Online: criar -> entrar -> pronto -> iniciar -> luva -> chute -> gol!')
    }

    // 2. Teste E2E: Futebol de Botão Online + troca de modo no lobby
    {
      await setupTwoPlayerRoom(a, b, idA, idB, 'freekicks', 5)
      const switched = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:update_config', {
        footballMode: 'button_soccer',
        roundsPerTeam: 3,
      })
      assert.equal(switched.ok, true)
      assert.equal(switched.room.footballMode, 'button_soccer')
      assert.equal(switched.room.roundsPerTeam, 3)

      const turnP = waitForEvent(a, 'bs:turn_start')
      const started = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:start_match')
      assert.equal(started.ok, true, `bs start failed: ${started.error}`)
      const turn1 = await turnP
      assert.equal(turn1.activePlayerId, idA)

      const aimP = waitForEvent(b, 'bs:aim')
      a.emit('bs:aim', { capId: 'A-5', pullX: 90, pullY: -10, power: 'freeze' })
      const aim = await aimP
      assert.equal(aim.capId, 'A-5')
      assert.equal(aim.power, 'freeze')

      const shotP = waitForEvent(b, 'bs:shot_fired')
      a.emit('bs:shoot', { seq: turn1.seq, capId: 'A-5', vx: 650, vy: 0, power: 'freeze' })
      const shot = await shotP
      assert.equal(shot.shooterId, idA)
      assert.equal(shot.power, 'freeze')

      // Espera o servidor finalizar a simulação autoritativa e passar a vez para B com botão congelado!
      const turn2 = await waitForEvent(a, 'bs:turn_start', 6000)
      assert.equal(turn2.activePlayerId, idB)
      assert.equal(turn2.turnTeam, 'B')
      assert.equal(turn2.powersA.freeze, 0, 'Carga de gelo do Time A deveria ter sido consumida')
      assert.ok(turn2.frozenCapId?.startsWith('B-'), 'Servidor deveria ter congelado um botão do Time B')
      assert.equal(turn2.frozenForTeam, 'B')

      // Tenta burlar o gelo enviando chute com o botão congelado -> servidor deve ignorar!
      let illegalFired = false
      const onIllegal = () => { illegalFired = true }
      a.once('bs:shot_fired', onIllegal)
      b.emit('bs:shoot', { seq: turn2.seq, capId: turn2.frozenCapId, vx: -600, vy: 0 })
      await new Promise((r) => setTimeout(r, 300))
      a.off('bs:shot_fired', onIllegal)
      assert.equal(illegalFired, false, 'Servidor não pode permitir chute com botão congelado!')
      console.log(`✓ [E2E] Futebol de Botão Online + Poderes: Gelo consumido, ${turn2.frozenCapId} congelado e chute bloqueado!`)
    }

    // 3. Teste E2E: Jogada de Mestre Online (fases simultâneas + bônus 1º a marcar!)
    {
      await setupTwoPlayerRoom(a, b, idA, idB, 'score_hero', 3)
      const stStartP = waitForEvent(a, 'sh:stage_start')
      const started = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:start_match')
      assert.equal(started.ok, true, `sh start failed: ${started.error}`)
      const match1 = await stStartP
      assert.equal(match1.totalStages, 3)
      assert.equal(match1.stageIndex, 0)

      const progP = waitForEvent(b, 'sh:progress')
      a.emit('sh:progress', { stageIndex: 0, attempts: 1, touches: 1 })
      const prog = await progP
      assert.equal(prog.player.playerId, idA)
      assert.equal(prog.player.touches, 1)

      const summaryP = waitForEvent(a, 'sh:stage_result')
      // A marca primeiro, mas gol simples (beleza 20 -> ganha bônus velocidade +70)
      a.emit('sh:stage_complete', {
        stageIndex: 0,
        scored: true,
        attempts: 2,
        touches: 2,
        stars: 2,
        beautyScore: 20,
        beautyTag: 'Gol Direto',
      })
      // B marca depois, mas jogada elaborada (beleza 155 -> ganha prêmio Gol Mais Bonito +40!)
      b.emit('sh:stage_complete', {
        stageIndex: 0,
        scored: true,
        attempts: 1,
        touches: 3,
        stars: 3,
        beautyScore: 155,
        beautyTag: 'Tiki-Taka na Gaveta',
      })
      const summary = await summaryP
      assert.equal(summary.firstScorerId, idA, 'A marcou primeiro e deveria receber bônus de velocidade')
      assert.equal(summary.bestGoalPlayerId, idB, 'B fez o gol mais bonito e deveria receber o prêmio')
      assert.equal(summary.teamAPoints, 100 + 2 * 40 + 70 + 20) // 270
      assert.equal(summary.teamBPoints, 100 + 3 * 40 + 0 + 155 + 40) // 415
      console.log(
        `✓ [E2E] Jogada de Mestre Online (Velocidade + Beleza): A(1º)=${summary.teamAPoints} vs B(🎨 ${summary.bestGoalTag})=${summary.teamBPoints}!`
      )
    }

    // 4. Smoke test: Faltas & Goleiro tradicional intacto
    {
      await setupTwoPlayerRoom(a, b, idA, idB, 'freekicks', 5)
      const fkStartP = waitForEvent(a, 'football:round_start')
      const started = await emitAck<{ ok: boolean; error?: string }>(a, 'room:start_match')
      assert.equal(started.ok, true, `fk start failed: ${started.error}`)
      const round = await fkStartP
      assert.equal(round.kickerId, idA)
      assert.ok(Array.isArray(round.wallDefenders))
      console.log('✓ [E2E] Faltas & Goleiro (tradicional): smoke test OK!')
    }

    // 5. Teste E2E + Unitário: Cabeçudinhos 2D (teto sólido + gol frontal + 30Hz + poderes!)
    {
      // Unit: bola caindo por cima do teto do gol esquerdo NÃO pode marcar gol
      const crossbarY = HB_GROUND_Y - HB_GOAL_H
      const roofBall = { x: 32, y: crossbarY - 40, vx: 0, vy: 320, rot: 0, isFire: false }
      let roofGoal: 'A' | 'B' | null = null
      for (let i = 0; i < 16; i++) {
        const g = stepHeadBallPhysics(1 / 60, [], roofBall, {}, null, 0, i * 16)
        if (g) {
          roofGoal = g
          break
        }
      }
      assert.equal(roofGoal, null, 'Bola caindo por cima do travessão NÃO pode marcar gol!')
      assert.ok(roofBall.y <= crossbarY - HB_BALL_R + 2, `Bola deveria quicar sobre o teto (y=${roofBall.y.toFixed(1)})`)
      assert.ok(roofBall.vx > 0, 'Bola deveria sair em direção ao campo ao quicar no teto esquerdo')

      // Unit: chute frontal pela boca do gol direito DEVE marcar gol do Time A
      const frontBall = { x: HB_W - HB_GOAL_W - 28, y: HB_GROUND_Y - 50, vx: 650, vy: 0, rot: 0, isFire: false }
      let frontGoal: 'A' | 'B' | null = null
      for (let i = 0; i < 18; i++) {
        const g = stepHeadBallPhysics(1 / 60, [], frontBall, {}, null, 0, i * 16)
        if (g) {
          frontGoal = g
          break
        }
      }
      assert.equal(frontGoal, 'A', 'Chute frontal na boca do gol direito deveria marcar gol do Time A!')

      // Unit: hitbox calibrada do chute — perto acerta, longe demais erra
      const pNear = { id: 'k', team: 'A' as const, x: 400, y: HB_GROUND_Y - 31, vx: 0, vy: 0, facing: 1 as const, kickTimer: 0, frozenUntil: 0, fireReady: false }
      const bNear = { x: 400 + 50, y: HB_GROUND_Y - 21, vx: 0, vy: 0, rot: 0, isFire: false }
      stepHeadBallPhysics(1 / 60, [pNear], bNear, { k: { move: 0, jump: false, kick: true } }, null, 0, 100)
      assert.ok(bNear.vx > 500, `Bola perto da chuteira deveria ser chutada (vx=${bNear.vx.toFixed(1)})`)

      const pFar = { id: 'k', team: 'A' as const, x: 400, y: HB_GROUND_Y - 31, vx: 0, vy: 0, facing: 1 as const, kickTimer: 0, frozenUntil: 0, fireReady: false }
      const bFar = { x: 400 + 125, y: HB_GROUND_Y - 21, vx: 0, vy: 0, rot: 0, isFire: false }
      stepHeadBallPhysics(1 / 60, [pFar], bFar, { k: { move: 0, jump: false, kick: true } }, null, 0, 100)
      assert.equal(bFar.vx, 0, `Bola longe demais (125px) NÃO pode ser acertada pelo chute (vx=${bFar.vx.toFixed(1)})`)
      console.log('✓ [UNIT] Hitbox calibrada do chute nos Cabeçudinhos OK: perto acerta, longe (125px) erra!')

      await setupTwoPlayerRoom(a, b, idA, idB, 'head_ball', 60)
      const hbStart = await emitAck<{ ok: boolean; room?: any; error?: string }>(a, 'room:start_match')
      assert.equal(hbStart.ok, true, `hb start failed: ${hbStart.error}`)
      const hbTick = await waitForEvent<any>(a, 'hb:state', 4000)
      assert.equal(hbTick.players.length, 2)
      assert.equal(hbTick.durationSec, 60)
      // Aguarda contagem regressiva acabar e testa movimento + poder Gol Gigante
      await new Promise((r) => setTimeout(r, 1300))
      a.emit('hb:input', { move: 1, jump: true, kick: false })
      a.emit('hb:power', { power: 'big_goal' })
      let powerApplied = false
      for (let i = 0; i < 12; i++) {
        const st = await waitForEvent<any>(b, 'hb:state', 2000)
        if (st.bigGoalForTeam === 'B') {
          powerApplied = true
          break
        }
      }
      assert.equal(powerApplied, true, 'Poder Gol Gigante deveria ativar contra o Time B')
      console.log('✓ [E2E] Cabeçudinhos 2D Online: 30Hz ao vivo + movimento + Gol Gigante OK!')
    }

    console.log('\n🎉 TODOS OS 5 MODOS ONLINE DE FUTEBOL PASSARAM 100%!')
  } finally {
    a.close()
    b.close()
  }
}

run().catch((err) => {
  console.error('❌ FALHA NO TESTE E2E:', err)
  process.exit(1)
})
