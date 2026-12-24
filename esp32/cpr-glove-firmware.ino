/*
 * CPR Smart Glove - ESP32 firmware
 * MPU6050 padhta hai aur WiFi par backend ko data bhejta hai.
 * Backend (../backend/index.js) ke format se match karta hai:
 *   - WebSocket: ws://<SERVER_IP>:3000/esp32
 *   - JSON per sample: {"accel":{"x":..,"y":..,"z":..}, "gyro":{"x":..,"y":..,"z":..}}
 *   - accel in g, gyro in deg/s  (see cprProcessor.js — it expects exactly this)
 *   - Send every 20 ms (50 Hz); server drops the glove after 3 s of silence
 *     (index.js: `now - lastEsp32Msg > 3000`), so keep the stream steady.
 *
 * BEFORE FLASHING — fill in the 3 values in CONFIG below:
 *   WIFI_SSID, WIFI_PASSWORD, SERVER_IP (your laptop's IP on the same WiFi)
 *
 * Libraries (Arduino IDE > Tools > Manage Libraries):
 *   - Adafruit MPU6050, Adafruit Unified Sensor
 *   - arduinoWebSockets by Markus Sattler
 * Board: ESP32 Dev Module. MPU6050 wiring: VCC 3V3, GND, SDA GPIO 21, SCL GPIO 22.
 */

#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <WebSocketsClient.h>

// ---------------- CONFIG — edit these 3 lines ----------------
const char* WIFI_SSID     = "YOUR_WIFI_NAME";      // same WiFi as the laptop
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SERVER_IP     = "192.168.1.10";        // laptop IP, e.g. from `ipconfig` / `ifconfig`
// ---------------------------------------------------------------
const uint16_t SERVER_PORT = 3000;
const char*  WS_PATH       = "/esp32";
const uint32_t SEND_INTERVAL_MS = 20;   // 50 Hz, matches server tick (20 ms)

Adafruit_MPU6050 mpu;
WebSocketsClient webSocket;

unsigned long lastSendMs = 0;
unsigned long lastReconnectMs = 0;
bool wsConnected = false;

void onWsEvent(WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      wsConnected = true;
      Serial.println("[WS] connected to dashboard");
      break;
    case WStype_DISCONNECTED:
      wsConnected = false;
      Serial.println("[WS] disconnected");
      break;
    case WStype_ERROR:
      wsConnected = false;
      Serial.println("[WS] error");
      break;
    default:
      break;
  }
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.print("[WiFi] connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("\n[WiFi] connected, IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n[WiFi] failed — will retry");
  }
}

void connectWs() {
  if (WiFi.status() != WL_CONNECTED) return;
  webSocket.begin(SERVER_IP, SERVER_PORT, WS_PATH);
  webSocket.onEvent(onWsEvent);
  webSocket.setReconnectInterval(2000);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(LED_BUILTIN, OUTPUT);

  Wire.begin(21, 22);  // SDA, SCL
  if (!mpu.begin()) {
    Serial.println("[MPU] not found — check wiring (SDA 21, SCL 22, 3V3)");
    while (true) { digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN)); delay(250); }
  }
  // Ranges chosen so the conversion below lands in g / deg/s:
  // accel +-2 g, gyro +-250 deg/s — plenty for CPR compressions (~2 Hz).
  mpu.setAccelerometerRange(MPU6050_RANGE_2_G);
  mpu.setGyroRange(MPU6050_RANGE_250_DEG);
  mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);

  connectWifi();
  connectWs();
  Serial.println("[OK] glove ready — start the server, open http://localhost:3000");
}

void loop() {
  webSocket.loop();

  if (WiFi.status() != WL_CONNECTED) {
    wsConnected = false;
    connectWifi();
    return;
  }
  if (!wsConnected && millis() - lastReconnectMs > 2000) {
    lastReconnectMs = millis();
    connectWs();
  }
  if (!wsConnected) return;

  unsigned long now = millis();
  if (now - lastSendMs < SEND_INTERVAL_MS) return;
  lastSendMs = now;

  sensors_event_t a, g, temp;
  mpu.getEvent(&a, &g, &temp);

  // Adafruit returns SI units: accel m/s^2, gyro rad/s.
  // Server expects g and deg/s — convert, don't send raw values.
  float ax = a.acceleration.x / 9.81f;
  float ay = a.acceleration.y / 9.81f;
  float az = a.acceleration.z / 9.81f;
  float gx = g.gyro.x * 57.29578f;
  float gy = g.gyro.y * 57.29578f;
  float gz = g.gyro.z * 57.29578f;

  char payload[160];
  snprintf(payload, sizeof(payload),
           "{\"accel\":{\"x\":%.3f,\"y\":%.3f,\"z\":%.3f},"
           "\"gyro\":{\"x\":%.2f,\"y\":%.2f,\"z\":%.2f}}",
           ax, ay, az, gx, gy, gz);

  webSocket.sendTXT(payload);
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));  // blink while streaming
}
