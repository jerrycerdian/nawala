# Nawala Checker Hosting-Ready

## Arsitektur
- Frontend Vite/React -> Vercel
- Backend Express + Socket.IO -> Render atau Railway
- Bot Telegram -> Render Worker atau Railway service

## Env frontend (Vercel)
- VITE_API_BASE_URL=https://your-api-domain.onrender.com

## Env backend (Render/Railway)
- PORT=4000
- FRONTEND_ORIGIN=https://your-vercel-domain.vercel.app
- ADMIN_USERNAME=admin
- ADMIN_PASSWORD=your-strong-password
- BOT_API_KEY=your-long-random-key

## Env bot (Render/Railway)
- TELEGRAM_BOT_TOKEN=...
- API_BASE_URL=https://your-api-domain.onrender.com
- BOT_API_KEY=your-long-random-key

## Deploy Render
1. Push repo ke GitHub.
2. Import repo ke Render.
3. Gunakan render.yaml atau buat 2 service manual:
   - Web Service rootDir=server
   - Worker rootDir=bot
4. Isi semua environment variable.

## Deploy Railway
1. Import repo.
2. Buat service untuk /server dan /bot.
3. Set Root Directory per service sesuai dokumentasi Railway.
4. Frontend deploy terpisah ke Vercel.

## Deploy Vercel
1. Import repo.
2. Root Directory = web
3. Build Command = npm run build
4. Output Directory = dist
5. Tambahkan VITE_API_BASE_URL
