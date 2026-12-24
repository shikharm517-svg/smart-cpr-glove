# Code Breakdown — CPR Smart Glove

A file-by-file explanation of how this project works, so anyone can read,
understand, and modify the code. Total: ~1,800 lines.

## Data Flow (the big picture)

```
ESP32-S3 glove ──WebSocket/HTTP──▶ Node.js server ──WebSocket 20 Hz──▶ Dashboard
(MPU6050 raw data)                 (processing)                        (browser)
                                        ▲
                                  demo generator
                                  (when no glove)
```

1. The glove sends raw IMU readings: `{"accel":{x,y,z}, "gyro":{x,y,z}}`
   (accel in g, gyro in deg/s), ~50 times per second.
2. The server converts raw motion into CPR metrics (depth, rate, angle,
   score) and session stats.
3. The dashboard receives one processed packet 20 times per second and
   redraws gauges, hand animation, waveform, and feedback.
4. If no glove is connected, a demo generator feeds realistic fake CPR
   data through the exact same pipeline.

---

## Backend — `backend/`

### `index.js` (199 lines) — the server
- Express HTTP server + two WebSocket endpoints:
  - `/esp32` — glove connects here and streams sensor JSON
  - `/website` — dashboard connects here and receives processed packets
- REST API: `/api/sensor-data` (HTTP fallback for glove input),
  `/api/demo/start|stop`, `/api/session/start|stop|current`,
  `/api/reset`, `/api/config` (broadcast rate 10–50 Hz), `/api/status`
- Broadcast loop: every `1000/broadcastHz` ms it takes the latest raw
  reading (glove or demo), runs it through the processor, and sends the
  result to all dashboard clients.
- Demo mode logic: ON at startup; auto-off when the glove connects;
  auto-on again 3 s after the glove goes silent.
- Port comes from `process.env.PORT` (hosting platforms assign their own),
  defaulting to 3000 locally.

### `cprProcessor.js` (233 lines) — the brain
`CPRProcessor` class. Feed it raw IMU samples via `process(raw, nowMs)`;
read results via `snapshot()`.
- **Depth:** leaky double integration of vertical (Z) acceleration —
  integrate accel → velocity → displacement, with leak/drift control so
  the value returns to zero between compressions instead of drifting away.
  Calibrated with `DEPTH_GAIN` so a true 5.4 cm compression reads 5.4 cm.
- **Compression counting:** peak detection on the depth signal — a
  compression counts when depth crosses up through the threshold and
  comes back down.
- **Rate (CPM):** timestamps of recent compressions in a rolling
  60-second window.
- **Hand angle:** roll/pitch from a complementary filter (accelerometer
  for long-term truth + gyroscope for fast response).
- **Score (0–100):** weighted mix of depth accuracy (vs 5–6 cm),
  rate accuracy (vs 100–120/min), and consistency (variation between
  compressions).
- **Feedback:** picks a coaching message ("Push harder", "Slow down",
  "Perfect depth", …) from the current metrics.

### `demoDataGenerator.js` (106 lines) — fake glove
Generates synthetic accel/gyro that mimics real CPR. Rotates through
scenarios — good, shallow, deep, slow, fast, tilted — so every dashboard
state and feedback message can be seen without hardware.

### `sessionManager.js` (73 lines) — training sessions
Tracks one session at a time: start/stop, duration, compression count,
average depth/rate, best and lowest score. `stop()` returns the summary
shown on the dashboard.

---

## Frontend — `frontend/`

Plain HTML/CSS/JavaScript, no framework, no build step. Three pages,
served by the backend:

### `index.html` — landing page
Hero section with the glove photo, target stats (5–6 cm, 100–120/min),
feature cards, and buttons to the login page and the live demo.

### `login.html` + `js/auth.js` — login
Login form that posts to `POST /api/login`. On success the backend returns
a token, stored in `localStorage`. `dashboard.html` checks for the token
on load and redirects to `login.html` if it's missing. The Logout button
clears the token and calls `POST /api/logout`.
Demo credentials: `admin` / `cpr123` (override with `ADMIN_USER` /
`ADMIN_PASS` env vars on the backend).

### `dashboard.html`
Dashboard layout: header (LIVE/DEMO status, clock, logout), depth + rate
gauges, animated hand, waveform, score ring, session panel, feedback
feed, settings. Loads the JS modules below.

### `css/style.css` + `css/pages.css`
`style.css` is the dashboard theme; `pages.css` styles the landing and
login pages. Both share the same dark glassmorphism palette.

### `js/app.js` (315 lines) — main controller
- Opens the `/website` WebSocket, auto-reconnects if it drops
- On each packet, updates every widget (gauges, hand, waveform, score,
  session, feedback, sparklines)
- Buttons: demo toggle, session start/stop, reset
- Settings: ESP32 IP, update frequency, sound on/off
- Metronome: 110 BPM beep + screen-edge pulse

### `js/gauges.js` (122 lines)
Canvas arc gauges for depth (cm) and rate (CPM) with colored AHA zones
and a needle/value readout.

### `js/waveform.js` (104 lines)
Scrolling Canvas graph of compression depth over the last 15 seconds,
with the 5–6 cm ideal band shaded. Custom-drawn (no chart library) so it
works offline and scrolls smoothly.

### `js/handAnimation.js` (77 lines)
Animates the SVG glove (`assets/hand.svg`): moves down with depth,
tilts with roll/pitch, flashes red when the angle is wrong.

### `js/scoreRing.js` (49 lines)
Circular progress ring for the 0–100 quality score, color-coded.

### `js/session.js` (19 lines) + `js/feedback.js` (29 lines)
Render the session stats panel and the live feedback message feed.

---

## Firmware — `esp32/`

### `cpr-glove-firmware.ino` (145 lines)
Arduino sketch for the glove:
- Reads the MPU6050 over I2C (SDA GPIO 21, SCL GPIO 22)
- Converts Adafruit library units (m/s², rad/s) to g and deg/s
- Connects to WiFi, opens a WebSocket to `ws://<server-ip>:3000/esp32`
- Streams one JSON packet every 20 ms (50 Hz)
- Auto-reconnects WiFi and WebSocket if either drops
- You only edit three values: `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_IP`

### `esp32/README.md`
Wiring diagram in text, library list, flashing steps, troubleshooting.

---

## Deployment files

- `vercel.json` — Vercel config: `frontend/` ko static site ki tarah
  serve karta hai aur `/api/*` ko serverless function par bhejta hai.
- `api/index.js` — Vercel serverless entry, backend Express app ko export karta hai.
- `DEPLOY.md` — step-by-step deployment instructions.
- `.gitignore` — keeps `node_modules/`, `.env`, and logs out of git.

---

## "I want to change X" — where to look

| Change | File |
|---|---|
| Depth calibration | `DEPTH_GAIN` in `backend/cprProcessor.js` |
| Score weights / target zones | `backend/cprProcessor.js` |
| Feedback messages | `backend/cprProcessor.js` (server) + `frontend/js/feedback.js` |
| Dashboard colors/layout | `frontend/css/style.css`, `frontend/dashboard.html` |
| Metronome BPM | `frontend/js/app.js` |
| Demo scenarios | `backend/demoDataGenerator.js` |
| Glove WiFi / server IP | top of `esp32/cpr-glove-firmware.ino` |
| Dashboard update rate | Settings panel, or `POST /api/config` |
