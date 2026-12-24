# ESP32 firmware — CPR Smart Glove

`cpr-glove-firmware.ino` streams MPU6050 data to the dashboard server over
WebSocket (`ws://<laptop-ip>:3000/esp32`), 50 Hz, as
`{"accel":{"x","y","z"}, "gyro":{"x","y","z"}}` — accel in g, gyro in deg/s,
exactly what `../backend/cprProcessor.js` expects.

## Setup

1. Arduino IDE: install libraries **Adafruit MPU6050**, **Adafruit Unified
   Sensor**, **arduinoWebSockets** (Markus Sattler).
2. Board: **ESP32 Dev Module**. Wiring: MPU6050 VCC 3V3, GND, SDA GPIO 21,
   SCL GPIO 22.
3. In the `.ino`, fill in `WIFI_SSID`, `WIFI_PASSWORD`, `SERVER_IP`
   (your laptop's IP — same WiFi as the ESP32).
4. Flash, then start the server:
   ```bash
   cd ../server && node index.js
   ```
   Open http://localhost:3000 — the dashboard should flip from DEMO to LIVE
   (green) when the glove connects. If it stays in demo, check
   http://localhost:3000/api/status — `esp32Connected` must be `true`.

## Notes

- The server drops the glove after 3 s without a packet, so the firmware
  sends every 20 ms and auto-reconnects WiFi + WebSocket.
- Accel range ±2 g, gyro ±250 °/s, 21 Hz low-pass — tuned for CPR
  compressions (~2 Hz). Adafruit returns m/s² and rad/s; the sketch converts
  to g and °/s before sending.
- HTTP fallback also exists on the server (`POST /api/sensor-data`, same
  JSON), but WebSocket is the primary path.
