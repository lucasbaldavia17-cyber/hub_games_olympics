import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Server } from 'socket.io'
import { RoomManager } from './roomManager.js'
import { ONLINE_SPORTS } from './sports/registry.js'

const PORT = Number(process.env.PORT) || 3001
const app = express()
app.set('trust proxy', 1)
app.use(cors())
app.use(express.json())

const server = http.createServer(app)
const io = new Server(server, {
  pingTimeout: 30000,
  pingInterval: 15000,
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
})

const roomManager = new RoomManager(io)

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'hub-olimpico-server',
    rooms: roomManager.getRoomCount(),
    sports: ONLINE_SPORTS,
  })
})

io.on('connection', (socket) => {
  roomManager.attachSocket(socket)
})

// Servir build estático do frontend se existir (útil para deploy em único servidor)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distCandidates = [
  path.resolve(__dirname, '../../dist'),
  path.resolve(__dirname, '../../../dist'),
]
const staticDist = distCandidates.find((d) => fs.existsSync(path.join(d, 'index.html')))
if (staticDist) {
  app.use(express.static(staticDist))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next()
    res.sendFile(path.join(staticDist, 'index.html'))
  })
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[hub-olimpico-server] Online na porta ${PORT}`)
})
