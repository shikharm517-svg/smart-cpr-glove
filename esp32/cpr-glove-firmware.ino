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
 * BEFORE FLASHING — fill in the values in CONFIG below:
 *   WIFI_SSID, WIFI_PASSWORD (any WiFi with internet)
 *   SERVER_IP only if you also run the backend on your laptop (optional)
 *
 * Data do jagah jata hai:
 *   1. MQTT (internet) — live website smart-cpr-glove.vercel.app par
 *      glove connect karte hi asli data dikhta hai, laptop ki zaroorat nahi
 *   2. WebSocket (local) — laptop par backend chal raha ho to wahan bhi
 *
 * Libraries (Arduino IDE > Tools > Manage Libraries):
 *   - Adafruit MPU6050, Adafruit Unified Sensor
 *   - arduinoWebSockets by Markus Sattler
 *   - PubSubClient by Nick O'Leary
 * Board: ESP32 Dev Module. MPU6050 wiring: VCC 3V3, GND, SDA GPIO 21, SCL GPIO 22.
 */

#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <WebSocketsClient.h>
#include <PubSubClient.h>

// ---------------- CONFIG — edit these 3 lines ----------------
const char* WIFI_SSID     = "YOUR_WIFI_NAME";      // same WiFi as the laptop
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SERVER_IP     = "192.168.1.10";        // laptop IP, e.g. from `ipconfig` / `ifconfig`
// ---------------------------------------------------------------
// MQTT — live website ke liye (dashboard isi topic ko sunta hai)
const char* MQTT_BROKER = "broker.hivemq.com";
const uint16_t MQTT_PORT = 1883;
const char* MQTT_TOPIC  = "pulsemate/shikharm517/glove7f3a/data";

const uint16_t SERVER_PORT = 3000;
const char*  WS_PATH       = "/esp32";
const uint32_t SEND_INTERVAL_MS = 20;   // 50 Hz, matches server tick (20 ms)

Adafruit_MPU6050 mpu;
WebSocketsClient webSocket;
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
unsigned long lastMqttMs = 0;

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

void connectMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  String clientId = "pulsemate-glove-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  if (mqtt.connect(clientId.c_str())) {
    Serial.println("[MQTT] connected — live website par data jayega");
  } else {
    Serial.print("[MQTT] connect fail, state=");
    Serial.println(mqtt.state());
  }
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
  connectMqtt();
  Serial.println("[OK] glove ready — live website par dashboard kholo, data aane lagega");
}

void loop() {
  webSocket.loop();
  mqtt.loop();

  if (WiFi.status() != WL_CONNECTED) {
    wsConnected = false;
    connectWifi();
    return;
  }
  if (!wsConnected && millis() - lastReconnectMs > 2000) {
    lastReconnectMs = millis();
    connectWs();
  }
  if (!mqtt.connected() && millis() - lastMqttMs > 3000) {
    lastMqttMs = millis();
    connectMqtt();
  }
  // dono me se ek bhi connected ho to data bhejte raho
  if (!wsConnected && !mqtt.connected()) return;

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

  if (wsConnected) webSocket.sendTXT(payload);
  if (mqtt.connected()) mqtt.publish(MQTT_TOPIC, payload);
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));  // blink while streaming
}
