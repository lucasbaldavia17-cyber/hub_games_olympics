# Hub Olímpico

Hub de jogos olímpicos **mobile-first** (100% toque/clique) com modo online em tempo real (**1×1** e **2×2**) via Socket.IO.

## Esportes Disponíveis
- **Futebol** — Cobranças de falta, Modo Goleiro com duas luvinhas e Online `1×1` / `2×2`
- **Esgrima Olímpica** — Combate por reflexo real com brilhos/telégrafos, aparar, esquiva e Online `1×1` / Revezamento `2×2`
- **Lançamento de Dardo**
- **Salto Triplo**

## Rodando Localmente

```bash
npm run install:all
```

Em dois terminais:
```bash
# Terminal 1 — Servidor multiplayer (porta 3001)
npm run dev:server

# Terminal 2 — Frontend Vite (porta 5173, com proxy para /api e /socket.io)
npm run dev
```

Acesse:
- PC: `http://localhost:5173/`
- Celular (mesma rede Wi-Fi): `http://SEU_IP_LOCAL:5173/`

### Links de Convite
- Formato padrão: `https://seu-dominio/?room=ABCDE`
- Formato amigável também aceito: `https://seu-dominio/sala/ABCDE`

## Build de Produção (Servidor Único)

```bash
npm run build:all
npm start
```

O servidor Express em `server/dist/index.js` serve o build estático `dist/`, o endpoint `/api/health`, o Socket.IO e o fallback SPA para `/` e `/sala/:code`.

## Subindo no GitHub

```bash
git init -b main
git add .
git commit -m "chore: prepara Hub Olímpico para Render e GitHub"
git remote add origin https://github.com/lucasbaldavia17-cyber/hub_games_olympics.git
git push -u origin main
```

## Publicando no Render (1 Clique via Blueprint)

1. Suba o repositório para o **GitHub**.
2. Acesse [render.com](https://render.com) → **New** → **Blueprint** e conecte seu repositório.
3. O Render vai detectar automaticamente o arquivo `render.yaml`:
   - **Build Command:** `npm ci --include=dev && npm --prefix server ci --include=dev && npm run build:all`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Clique em **Apply** e aguarde o deploy finalizar.
5. Abra a URL `https://hub-olimpico.onrender.com` (ou o nome gerado) e compartilhe os links de convite direto no WhatsApp!

> **Observação:** no plano Free do Render o serviço entra em suspensão após ~15 min sem acesso e leva alguns segundos para acordar na primeira conexão.
