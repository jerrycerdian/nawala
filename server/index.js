require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const fs = require('fs');
const path = require('path');
const { checkNawala } = require('./nawala');

const app = express();
const server = http.createServer(app);

const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'http://localhost:5173';
const BOT_API_KEY = process.env.BOT_API_KEY || 'ganti-dengan-api-key-bot';
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

const io = new Server(server, {
  cors: {
    origin: FRONTEND_ORIGIN,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

app.use(cors({
  origin: FRONTEND_ORIGIN,
  methods: ['GET', 'POST'],
  credentials: true
}));
app.use(express.json());

const dbFile = path.join(__dirname, 'checks.json');
function readDB() { try { return JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch { return []; } }
function writeDB(data) { fs.writeFileSync(dbFile, JSON.stringify(data, null, 2)); }

function unauthorized(res, message = 'Authentication required') {
  res.setHeader('WWW-Authenticate', 'Basic realm="Admin Dashboard"');
  return res.status(401).json({ error: message });
}

function basicAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Basic ')) return unauthorized(res);
  try {
    const base64Credentials = authHeader.split(' ')[1];
    const credentials = Buffer.from(base64Credentials, 'base64').toString('utf8');
    const [username, password] = credentials.split(':');
    if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
      req.adminUser = { username };
      return next();
    }
    return unauthorized(res, 'Invalid credentials');
  } catch {
    return unauthorized(res, 'Invalid authorization header');
  }
}

function adminOrBotAuth(req, res, next) {
  const apiKey = req.headers['x-bot-api-key'];
  if (apiKey && apiKey === BOT_API_KEY) {
    req.botClient = true;
    return next();
  }
  return basicAuth(req, res, next);
}

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Nawala Checker API</title>
  <style>body{font-family:Arial,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}.box{background:#1e293b;padding:24px 32px;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.35);max-width:680px}h1{margin-top:0;color:#38bdf8}code{background:#334155;padding:2px 6px;border-radius:6px}p,li{line-height:1.6}</style></head>
  <body><div class="box"><h1>✅ Nawala Checker API is running</h1><p>Server backend aktif di port <code>${process.env.PORT || 4000}</code>.</p><p>Proteksi aktif:</p><ul><li><code>/admin</code> → Basic Auth admin</li><li><code>/api/history</code> → Basic Auth admin</li><li><code>/api/check</code> → Basic Auth admin atau Bot API key</li></ul><p>Dashboard web admin memakai Basic Auth lewat browser.</p></div></body></html>`);
});

app.get('/admin', basicAuth, (req, res) => {
  res.send(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Admin</title>
  <style>body{font-family:Arial,sans-serif;background:#020617;color:#e2e8f0;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}.card{background:#111827;padding:28px 32px;border-radius:14px;max-width:640px;box-shadow:0 10px 30px rgba(0,0,0,.35)}h1{margin-top:0;color:#22c55e}code{background:#1f2937;padding:2px 6px;border-radius:6px}</style></head>
  <body><div class="card"><h1>🔐 Admin authenticated</h1><p>Halo <code>${req.adminUser.username}</code>, autentikasi berhasil.</p><p>Buka dashboard Vite di <code>${FRONTEND_ORIGIN}</code>, lalu masukkan login browser saat diminta.</p></div></body></html>`);
});

app.post('/api/check', adminOrBotAuth, async (req, res) => {
  try {
    const input = req.body.input;
    if (!input) return res.status(400).json({ error: 'Input domain/url wajib diisi' });
    const result = await checkNawala(input);
    const rows = readDB();
    rows.unshift({
      hostname: result.hostname,
      status: result.status,
      nawala: result.nawala,
      google: result.google,
      http: result.http,
      created_at: new Date().toISOString(),
      source: req.botClient ? 'telegram-bot' : 'admin-web'
    });
    writeDB(rows.slice(0, 100));
    io.emit('nawala:result', result);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/history', basicAuth, (req, res) => {
  res.json(readDB().slice(0, 100));
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'nawala-checker-api', time: new Date().toISOString() });
});

io.use((socket, next) => {
  const authHeader = socket.handshake.auth?.basicAuth;
  const apiKey = socket.handshake.auth?.botApiKey;
  if (apiKey && apiKey === BOT_API_KEY) {
    socket.clientType = 'bot';
    return next();
  }
  if (authHeader && authHeader.startsWith('Basic ')) {
    try {
      const base64Credentials = authHeader.split(' ')[1];
      const credentials = Buffer.from(base64Credentials, 'base64').toString('utf8');
      const [username, password] = credentials.split(':');
      if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
        socket.clientType = 'admin';
        return next();
      }
    } catch {
      return next(new Error('Invalid socket authorization'));
    }
  }
  return next(new Error('Unauthorized socket connection'));
});

io.on('connection', (socket) => {
  console.log(`Socket connected: ${socket.id} (${socket.clientType || 'unknown'})`);
});

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
