# 🧤 CPR Smart Glove — Live Dashboard

![Node.js](https://img.shields.io/badge/Node.js-18%2B-green)
![Express](https://img.shields.io/badge/Express-4.x-lightgrey)
![ESP32-S3](https://img.shields.io/badge/ESP32--S3-MPU6050-blue)
![WebSocket](https://img.shields.io/badge/WebSocket-50Hz-orange)
![License](https://img.shields.io/badge/License-MIT-yellow)

![CPR Smart Glove hardware](assets/cpr-glove.jpg)

**Live demo:** https://cprglove.vercel.app/

A real-time CPR training system (PULSEMATE / SANJEEVANI). An ESP32-S3 glove
with an MPU6050 IMU streams accelerometer + gyroscope data to a Node.js
server, which converts the raw motion into CPR metrics — compression
**depth**, **rate**, hand **angle**, and an overall **quality score** — and
pushes them to a live web dashboard with gauges, an animated hand, a
waveform, session stats, and coaching feedback.

No glove handy? A built-in **demo mode** generates realistic CPR data
(good, shallow, deep, slow, fast, tilted) so the dashboard works standalone.

> New to the codebase? Read [`CODE_BREAKDOWN.md`](CODE_BREAKDOWN.md) — a
> file-by-file explanation of how everything works.

## Table of Contents

- [Features](#features)
- [Hardware — What's in the Glove](#hardware--whats-in-the-glove)
- [How It Works](#how-it-works)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Quick Start (Local)](#quick-start-local)
- [Connecting the Real Glove](#connecting-the-real-glove)
- [API Endpoints](#api-endpoints)
- [Deployment](#deployment)
- [CPR Reference (AHA Guidelines)](#cpr-reference-aha-guidelines)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [License](#license)

## Features

- **Depth & rate gauges** with AHA guideline color zones
  (depth 5–6 cm, rate 100–120 compressions/min)
- **Animated hand** — moves with compression depth, tilts with roll/pitch,
  turns red on a bad angle
- **Live waveform** — last 15 s of depth with the 5–6 cm ideal band
- **Raw accelerometer sparklines** (X / Y / Z)
- **CPR quality score ring** with depth / rate / consistency breakdown
- **Session tracking** — duration, compression count, averages,
  best & lowest score, end-of-session summary
- **Live feedback feed** — coaching messages while you compress
- **110 BPM metronome** — audio beep + screen-edge pulse
- **Settings** — ESP32 IP, dashboard update rate (10–50 Hz), sound toggle
- **Demo mode** — realistic simulated CPR, auto-disabled when the real
  glove connects

## Hardware — What's in the Glove

| Component | Role |
|---|---|
| ESP32-S3 | On-glove controller — reads sensors, streams data over WiFi/WebSocket |
| MPU6050 | Accelerometer + gyroscope — hand motion, depth, tilt angle |
| Flex sensors × 5 | One on each finger — finger bend / grip detection |
| Buzzer | Audio feedback + rhythm metronome |
| LED indicator | Visual status / pacing cues |
| Vibration motor | Tactile feedback without looking at a screen |
| Li-ion battery pack | Wrist-mounted power with velcro strap |
| Fingerless glove + enclosure | Base glove with the "CPR ASSIST" control box |

## How It Works

```
ESP32 glove (MPU6050)                Node.js server                  Browser
─────────────────────                ──────────────                  ───────
accel + gyro @ 50 Hz  ──WebSocket──▶ cprProcessor: depth (leaky
or HTTP POST                         double integration), CPM,
                                     roll/pitch, scoring
                                            │
                                     session manager
                                            │
                                     WebSocket @ 20 Hz  ──────────▶ live dashboard
```

- Depth is estimated by leaky double integration of vertical acceleration
  with drift control; compressions are counted by peak detection; rate uses
  a 60-second timestamp window; hand angle uses a complementary filter.

## Tech Stack

| Layer    | Tech                                            |
|----------|-------------------------------------------------|
| Firmware | ESP32 + MPU6050 (Arduino, arduinoWebSockets)    |
| Backend  | Node.js, Express, `ws` (WebSocket)              |
| Frontend | Vanilla HTML/CSS/JS, Canvas waveform, SVG hand  |
| Hosting  | Render (free tier) via `render.yaml` blueprint  |

## Project Structure

```
cpr-smart-glove/
├── backend/
│   ├── index.js             # Express + WebSocket server
│   ├── cprProcessor.js      # raw IMU → depth, CPM, angles, scores
│   ├── demoDataGenerator.js # realistic simulated CPR data
│   ├── sessionManager.js    # session start/stop/stats
│   └── package.json
├── frontend/
│   ├── index.html           # landing page
│   ├── login.html           # login page
│   ├── dashboard.html       # live CPR dashboard (login required)
│   ├── css/                 # style.css (dashboard), pages.css (landing/login)
│   ├── js/                  # auth, app, gauges, waveform, handAnimation,
│   │                        # scoreRing, session, feedback
│   └── assets/              # hand.svg, cpr-glove.jpg
├── esp32/
│   ├── cpr-glove-firmware.ino  # MPU6050 → WebSocket streamer
│   └── README.md               # wiring + flashing guide
├── assets/
│   └── cpr-glove.jpg        # hardware photo
├── render.yaml              # one-click Render deployment
├── CODE_BREAKDOWN.md        # file-by-file code explanation
└── DEPLOY.md                # deployment steps
```

## Quick Start (Local)

**Prerequisite:** [Node.js](https://nodejs.org) (LTS).

```bash
cd backend
npm install
node index.js
```

Open **http://localhost:3000** — you'll land on the home page. Click
**Open Live Dashboard**, login with the demo credentials
(**`admin` / `cpr123`**), and the dashboard opens. Demo mode is ON by
default, so it's live immediately with simulated CPR data.

> Change the login by setting `ADMIN_USER` / `ADMIN_PASS` environment
> variables before starting the backend.

## Connecting the Real Glove

1. Flash the ESP32 with `esp32/cpr-glove-firmware.ino`
   (see [`esp32/README.md`](esp32/README.md) for wiring and libraries).
2. Put the ESP32 and the server machine on the **same WiFi**.
3. The glove streams JSON to the server — WebSocket (primary) or HTTP:

   ```json
   { "accel": {"x": 0.12, "y": -0.05, "z": 0.98},
     "gyro":  {"x": 15.2, "y": -8.1,  "z": 1.3} }
   ```
   (accel in g, gyro in deg/s)

   - WebSocket: `ws://<server-ip>:3000/esp32`
   - HTTP: `POST http://<server-ip>:3000/api/sensor-data`

4. When the glove connects, the dashboard flips from **DEMO** to **LIVE**
   and demo data stops automatically. Hit **START SESSION** to track a
   training session.

## API Endpoints

| Endpoint             | Method | Purpose                                   |
|----------------------|--------|-------------------------------------------|
| `/api/sensor-data`   | POST   | ESP32 HTTP input `{accel, gyro}`          |
| `/api/demo/start`    | POST   | Demo mode ON                              |
| `/api/demo/stop`     | POST   | Demo mode OFF                             |
| `/api/session/start` | POST   | Start session + timer                     |
| `/api/session/stop`  | POST   | End session, returns summary              |
| `/api/session/current` | GET  | Current session stats                     |
| `/api/reset`         | POST   | Clear all data                            |
| `/api/config`        | POST   | `{broadcastHz: 10–50}` dashboard rate     |
| `/api/login`         | POST   | `{username, password}` → `{token}`        |
| `/api/logout`        | POST   | Invalidate login token                    |
| `/api/status`        | GET    | `demoMode`, `esp32Connected`, session     |

Dashboard WebSocket: `ws://<host>:3000/website` — each packet contains
`{timestamp, raw, processed, session, mode, esp32Connected}`.

## Deployment

The project is deploy-ready for [Render](https://render.com) (free tier):
push this repo to GitHub, create a **Blueprint** from `render.yaml`, and the
dashboard goes live. The server reads its port from `process.env.PORT`, so
it also works on Railway, Fly.io, or any Node host. See
[`DEPLOY.md`](DEPLOY.md) for step-by-step instructions.

> Note: on a hosted deployment the ESP32 must reach the public server URL;
> for local training with the physical glove, running the server on your
> own laptop (same WiFi) is the simplest setup.

## CPR Reference (AHA Guidelines)

- **Depth:** 5–6 cm (2–2.4 in) for adults
- **Rate:** 100–120 compressions per minute
- **Hand position:** center of the chest, arms straight, shoulders over hands

## Troubleshooting

- **Port 3000 busy?** Another server is already running — stop it first.
- **Dashboard blank / OFFLINE?** Make sure the server is running, then refresh.
- **Glove data not coming?** Check same WiFi, then open `/api/status` —
  `esp32Connected` should be `true`.
- **`npm install` fails?** Check your internet connection and retry.

## Roadmap

- [ ] Proper user accounts with hashed passwords
- [ ] Session history saved to a database + progress charts
- [ ] Flex sensor data on the dashboard (finger bend / grip)
- [ ] Mobile app view for the dashboard
- [ ] Instructor mode — watch multiple trainees at once

## License

MIT — see [LICENSE](LICENSE). This is a training prototype; it does not
replace certified CPR training or medical-grade equipment.
