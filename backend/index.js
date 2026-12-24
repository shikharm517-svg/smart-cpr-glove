'use strict';

// CPR Smart Glove - backend server
// Ek hi server sab kuch karta hai:
//  - frontend serve karta hai (landing, login, dashboard)
//  - glove se data leta hai (WebSocket /esp32 ya HTTP POST /api/sensor-data)
//  - process karke dashboard ko WebSocket par bhejta hai (20 Hz)
//  - glove connect na ho to demo data chala deta hai taaki dashboard khali na lage

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const WebSocket = require('ws');

const CPRProcessor = require('./cprProcessor');
const DemoDataGenerator = require('./demoDataGenerator');
const SessionManager = require('./sessionManager');

const PORT = process.env.PORT || 3000; // Render/Railway apna PORT dete hain, local par 3000

const app = express();
app.use(express.json({ limit: '256kb' }));
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// ---- simple login ----
// abhi ke liye single admin user hai, env vars se change kar sakte ho
// TODO: proper user accounts + hashed passwords add karne hain
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'cpr123';
const activeTokens = new Set();

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (username === ADMIN_USER && password === ADMIN_PASS) {
    const token = crypto.randomBytes(24).toString('hex');
    activeTokens.add(token);
    return res.json({ ok: true, token });
  }
  res.status(401).json({ ok: false, error: 'Invalid username or password' });
});

app.post('/api/logout', (req, res) => {
  if (req.body && req.body.token) activeTokens.delete(req.body.token);
  res.json({ ok: true });
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

const processor = new CPRProcessor();
const demo = new DemoDataGenerator();
const session = new SessionManager();

let demoMode = true;            // ON at startup so the dashboard is alive immediately
let esp32Connected = false;
let lastEsp32Msg = 0;
let broadcastHz = 20;

let latestRaw = { accel: { x: 0, y: 0, z: 1 }, gyro: { x: 0, y: 0, z: 0 } };
let latestPacket = null;

const websiteClients = new Set();

processor.onCompression = (peak) => session.recordCompression(peak);

// ---- WebSocket routing: /esp32 for the glove, everything else = website ----
server.on('upgrade', (req, socket, head) => {
  let pathname = '/';
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch (e) { /* keep / */ }
  if (pathname === '/esp32') {
    wss.handleUpgrade(req, socket, head, (ws) => handleEsp32(ws));
  } else {
    wss.handleUpgrade(req, socket, head, (ws) => handleWebsite(ws));
  }
});

function handleEsp32(ws) {
  esp32Connected = true;
  lastEsp32Msg = Date.now();
  console.log('[ESP32] glove connected via WebSocket');
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg && msg.accel && msg.gyro) {
        latestRaw = msg;
        lastEsp32Msg = Date.now();
        esp32Connected = true;
      }
    } catch (e) { /* ignore malformed frames */ }
  });
  ws.on('close', () => {
    esp32Connected = false;
    console.log('[ESP32] glove disconnected');
  });
  ws.on('error', () => { esp32Connected = false; });
}

function handleWebsite(ws) {
  websiteClients.add(ws);
  if (latestPacket) ws.send(JSON.stringify(latestPacket));
  ws.on('close', () => websiteClients.delete(ws));
  ws.on('error', () => websiteClients.delete(ws));
}

// ---- sensor tick: 50 Hz — ingest (demo or ESP32) + process ----
setInterval(() => {
  const now = Date.now();
  if (now - lastEsp32Msg > 3000) esp32Connected = false;

  if (demoMode && !esp32Connected) {
    latestRaw = demo.next(0.02);
  }

  const processed = processor.process(latestRaw, now);
  session.recordSample(processed.rate, processed.score);

  latestPacket = {
    timestamp: now,
    raw: latestRaw,
    processed,
    session: session.getStats(),
    mode: esp32Connected ? 'live' : (demoMode ? 'demo' : 'idle'),
    esp32Connected,
    demoMode,
  };
}, 20);

// ---- broadcast tick to website clients ----
let broadcastTimer = null;
function startBroadcast() {
  if (broadcastTimer) clearInterval(broadcastTimer);
  broadcastTimer = setInterval(() => {
    if (!latestPacket) return;
    const msg = JSON.stringify(latestPacket);
    for (const ws of websiteClients) {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(msg); } catch (e) { /* ignore */ }
      }
    }
  }, Math.round(1000 / broadcastHz));
}
startBroadcast();

// ---------------- REST API ----------------

// ESP32 HTTP input (alternative to WebSocket)
app.post('/api/sensor-data', (req, res) => {
  const b = req.body;
  if (b && b.accel && b.gyro) {
    latestRaw = b;
    lastEsp32Msg = Date.now();
    esp32Connected = true;
    res.json({ ok: true });
  } else {
    res.status(400).json({ ok: false, error: 'expected {accel:{x,y,z}, gyro:{x,y,z}}' });
  }
});

// demo mode
app.post('/api/demo/start', (req, res) => {
  demoMode = true;
  console.log('[demo] started');
  res.json({ ok: true, demoMode });
});
app.post('/api/demo/stop', (req, res) => {
  demoMode = false;
  console.log('[demo] stopped');
  res.json({ ok: true, demoMode });
});

// sessions
app.post('/api/session/start', (req, res) => {
  session.start();
  console.log('[session] started');
  res.json({ ok: true, session: session.getStats() });
});
app.post('/api/session/stop', (req, res) => {
  const summary = session.stop();
  console.log('[session] stopped', summary);
  res.json({ ok: true, summary });
});
app.get('/api/session/current', (req, res) => {
  res.json({ ok: true, session: session.getStats() });
});

// reset everything
app.post('/api/reset', (req, res) => {
  processor.reset();
  session.reset();
  res.json({ ok: true });
});

// broadcast frequency 10–50 Hz
app.post('/api/config', (req, res) => {
  const hz = Number(req.body && req.body.broadcastHz);
  if (Number.isFinite(hz) && hz >= 10 && hz <= 50) {
    broadcastHz = Math.round(hz);
    startBroadcast();
    res.json({ ok: true, broadcastHz });
  } else {
    res.status(400).json({ ok: false, error: 'broadcastHz must be 10–50' });
  }
});

// status
app.get('/api/status', (req, res) => {
  res.json({
    ok: true,
    demoMode,
    esp32Connected,
    broadcastHz,
    websiteClients: websiteClients.size,
    session: session.getStats(),
  });
});

// Vercel par ye file serverless function ki tarah chalti hai, wahan
// listen nahi karna hota — isliye listen sirf tab jab direct run karo
if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`CPR Smart Glove server running on port ${PORT}`);
    console.log('Demo mode is ON — open the dashboard and press DEMO MODE anytime.');
  });
}

module.exports = app;
