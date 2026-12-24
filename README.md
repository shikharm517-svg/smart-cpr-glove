<div align="center">

<h1 align="center">🫀 PULSEMATE: Smart CPR Glove</h1>

<h3 align="center">SANJEEVANI · <em>A Touch to Revive</em></h3>

<p align="center">
A wearable glove and live web dashboard that help people <b>practise CPR with the right depth and rhythm</b>.
</p>

<p align="center">
<a href="https://smart-cpr-glove.vercel.app"><img src="https://img.shields.io/badge/Live_Demo-Open-e63946?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo"></a>
</p>

<p align="center">
<img src="https://img.shields.io/badge/License-MIT-green" alt="License">
<img src="https://img.shields.io/badge/Firmware-ESP32-red?logo=espressif&logoColor=white" alt="ESP32">
<img src="https://img.shields.io/badge/Backend-Node.js-339933?logo=nodedotjs&logoColor=white" alt="Node.js">
<img src="https://img.shields.io/badge/Frontend-Vanilla_JS-f7df1e?logo=javascript&logoColor=black" alt="JavaScript">
<img src="https://img.shields.io/badge/IoT-MQTT-660066?logo=mqtt&logoColor=white" alt="MQTT">
<img src="https://img.shields.io/badge/Status-Student_Prototype-blue" alt="Status">
</p>

<img src="assets/website.png" alt="PULSEMATE live website" width="850">

<br>
<br>

<img src="assets/cpr-glove.jpg" alt="PULSEMATE smart CPR glove hardware" width="520">

<p align="center"><em>The live website (top) and the glove hardware (above).</em></p>

</div>

---

## 📑 Table of Contents

| # | Section | What's inside |
|---|---|---|
| 1 | [🌐 Live Website](#-live-website) | Live link and demo login |
| 2 | [📂 Project Structure](#-project-structure) | How the folders are organised |
| 3 | [🔄 Flow of Data](#-flow-of-data) | Glove → MQTT → dashboard, with diagram |
| 4 | [🚨 The Problem](#-the-problem) | Why CPR quality matters (AHA targets) |
| 5 | [✨ Features](#-features) | Everything the dashboard can do |
| 6 | [🔧 Hardware](#-hardware) | Components used in the glove |
| 7 | [🛠️ Tech Stack](#-tech-stack) | Languages, frameworks and tools |
| 8 | [🏁 Getting Started](#-getting-started) | Run it locally and set up the glove |
| 9 | [🔌 API Endpoints](#-api-endpoints) | Backend routes at a glance |
| 10 | [🗺️ Roadmap](#-roadmap) | What's coming next |
| 11 | [⚠️ Disclaimer](#-disclaimer) | Prototype, not a medical device |
| 12 | [📄 License and Author](#-license-and-author) | MIT License, Shikhar Mishra |

## 🌐 Live Website

**👉 https://smart-cpr-glove.vercel.app**

| Username | Password |
|---|---|
| `admin` | `cpr123` |

> No glove? No problem. The dashboard runs in **demo mode** with simulated data. Connect the glove and the same dashboard switches to **live data** automatically.

## 📂 Project Structure

```text
smart-cpr-glove/
├── api/          # Vercel serverless entry
├── assets/       # Glove photo and website screenshot
├── backend/      # Express + WebSocket + CPR processing
├── esp32/        # Glove firmware (Arduino sketch)
├── frontend/     # Landing page, login, dashboard
│   ├── assets/
│   ├── css/
│   └── js/
├── LICENSE
└── README.md
```

## 🔄 Flow of Data

| Step | What happens |
|---|---|
| 1️⃣ **Sense** | The **MPU6050** measures hand motion 50 times per second |
| 2️⃣ **Send** | The **ESP32** sends readings over WiFi using **MQTT** (or to a local Node.js server over **WebSocket**) |
| 3️⃣ **Process** | The **dashboard** estimates depth (double integration with drift control), rate, tilt (complementary filter) and a quality score |
| 4️⃣ **Feedback** | The **rescuer** sees the results and corrects their technique instantly |

```mermaid
flowchart LR
    subgraph Glove["🧤 Smart Glove"]
        M[MPU6050<br/>Motion sensor] -- I2C --> E[ESP32]
    end
    E -- "MQTT over WiFi" --> B((Public MQTT<br/>broker))
    B -- "MQTT over<br/>secure WebSocket" --> D[🖥️ Web dashboard<br/>processing in browser]
    E -. "WebSocket<br/>(local mode)" .-> N[Node.js + Express<br/>server]
    N -.-> L[🖥️ Local dashboard]
    V[▲ Vercel] -- hosts --> D
```

## 🚨 The Problem

In cardiac arrest, every minute matters. CPR keeps blood moving, but only if it is done well. The American Heart Association (AHA) recommends for adults:

| Measure | Target |
|---|---|
| 📏 Compression depth | **5–6 cm** |
| ⏱️ Compression rate | **100–120 per minute** |

It is hard to judge either one by feel, especially during practice without a trainer. PULSEMATE turns hand motion into feedback you can act on.

## ✨ Features

| Feature | What it does |
|---|---|
| 📊 **Live gauges** | Compression depth and rate, updated in real time |
| 📐 **Hand tilt angle** | Helps keep the hands straight and aligned |
| 🌊 **Real-time waveform** | Every compression drawn as it happens |
| 🎯 **Quality score** | Performance compared with AHA targets |
| ✋ **Animated hand** | Follows your hand motion on screen |
| 🎵 **110 BPM metronome** | Beep and screen pulse to hold the rhythm |
| 💬 **Feedback messages** | Instant coaching like "Push harder!" or "Perfect depth!" |
| 📈 **Session statistics** | Count, averages, best and lowest score |
| 🌐 **Remote data over MQTT** | Glove data reaches the live site from anywhere, no laptop needed |
| 🧪 **Demo mode** | Simulated data when the glove is off |

## 🔧 Hardware

| Component | Purpose | Status |
|---|---|---|
| ESP32 | Main controller with WiFi | ✅ In firmware |
| MPU6050 | Accelerometer and gyroscope (I2C: SDA 21, SCL 22) | ✅ In firmware |
| 5 × flex sensors | Finger bend detection | 🔜 Planned in software |
| Buzzer | Sound feedback and metronome | 🔜 Planned in firmware |
| LED | Visual pacing cues | 🔜 Planned in firmware |
| Vibration motor | Tactile feedback | 🔜 Planned in firmware |
| Wrist battery pack | Portable power | 🧤 Hardware |
| Fingerless glove | Holds the electronics | 🧤 Hardware |

*Today, rhythm and quality feedback comes from the dashboard. The onboard LED blinks while data is streaming.*

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript, Canvas, SVG, MQTT.js |
| Backend (local mode) | Node.js, Express, WebSocket (`ws`) |
| Firmware | Arduino C++, Adafruit MPU6050, PubSubClient, arduinoWebSockets |
| Hosting | Vercel (frontend and serverless API), GitHub |

## 🏁 Getting Started

### Run locally

```bash
git clone https://github.com/shikharm517-svg/smart-cpr-glove.git
cd smart-cpr-glove/backend
npm install
npm start
```

Open **http://localhost:3000** and log in with the demo account.

### Set up the glove

1. Wire the MPU6050: `VCC → 3V3`, `GND → GND`, `SDA → GPIO 21`, `SCL → GPIO 22`.
2. In the Arduino IDE, install these libraries:
   - Adafruit MPU6050
   - Adafruit Unified Sensor
   - PubSubClient
   - arduinoWebSockets
3. Open `esp32/cpr-glove-firmware.ino` and set `WIFI_SSID` and `WIFI_PASSWORD`. For local mode, also set `SERVER_IP` to your laptop's IP.
4. Select **ESP32 Dev Module** and upload.
5. Open the dashboard. Live data appears once the glove connects.

> ⚠️ The public MQTT broker is meant for demos. Anyone who knows the topic can read or publish data, so do not send personal information.

## 🔌 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/login` | Log in and get a token |
| POST | `/api/logout` | Log out |
| POST | `/api/sensor-data` | Send sensor readings over HTTP |
| POST | `/api/demo/start` | Start demo mode |
| POST | `/api/demo/stop` | Stop demo mode |
| POST | `/api/session/start` | Start a practice session |
| POST | `/api/session/stop` | Stop and get a summary |
| GET | `/api/session/current` | Current session statistics |
| POST | `/api/reset` | Reset processor and session |
| POST | `/api/config` | Set broadcast rate (10–50 Hz) |
| GET | `/api/status` | Server and glove status |

> On Vercel the API is serverless: WebSocket is not available and server state is not kept reliably. Use local mode for those.

## 🗺️ Roadmap

| Planned | Status |
|---|---|
| Buzzer, LED and vibration feedback on the glove | 🔜 Next |
| Flex sensor data on the dashboard | 🔜 Next |
| Session history | 📋 Planned |
| Multi-user accounts with secure passwords | 📋 Planned |
| Validate depth accuracy against a CPR manikin | 📋 Planned |

## ⚠️ Disclaimer

This is a **student training prototype, not a medical device**. Depth is an estimate from motion data and has not been clinically validated. Do not rely on it in a real emergency. **Call your local emergency number (112 in India)** and follow certified CPR training.

## 📄 License and Author

Released under the [MIT License](LICENSE).

**Made with ❤️ by Shikhar Mishra** · Second Year Project

<div align="center">

⭐ *If this project helped or inspired you, give it a star!*

</div>
