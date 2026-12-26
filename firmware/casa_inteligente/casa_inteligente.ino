// ===== CASA INTELIGENTE — ESP32-DevKitC V4 =====
// Pines: DHT22→4 | LCD SDA→21, SCL→22 | LED sala→25, cuarto→26, cocina→27
//        LED aviso de calor→14 | Servo señal→13 (alimentar a 5V/VIN)
#include <WiFi.h>
#include <WiFiMulti.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Wire.h>
#include <hd44780.h>
#include <hd44780ioClass/hd44780_I2Cexp.h>
#include <DHT.h>
#include <ESP32Servo.h>
#include <ArduinoJson.h>
#include "secrets.h"

// ----- Pines y ajustes -----
#define DHTPIN      4
#define DHTTYPE     DHT22
#define LED_SALA    25
#define LED_CUARTO  26
#define LED_COCINA  27
#define LED_CALENT  14
#define SERVO_PIN   13

const float TEMP_ON  = 32.0;   // enciende el aviso de calor
const float TEMP_OFF = 31.0;   // apaga (histéresis: evita parpadeo)
const unsigned long T_SENSOR = 3000;    // leer sensor + LCD
const unsigned long T_POLL   = 3000;    // pedir órdenes a Supabase
const unsigned long T_UPLOAD = 10000;   // subir lectura a Supabase
const unsigned long T_WIFI   = 10000;   // reintento de WiFi

// ----- Objetos -----
DHT dht(DHTPIN, DHTTYPE);
hd44780_I2Cexp lcd(0x27);
Servo puerta;
WebServer server(80);
WiFiMulti wifiMulti;
WiFiClientSecure tls;

struct Estado {
  bool sala = false, cuarto = false, cocina = false, puerta = false;
  bool calent = false, sensorOk = false;
  float temp = 0, hum = 0;
} estado;

int fallosSensor = 0;

// ===== Supabase REST =====
int supabase(const char* metodo, const String& ruta, const String& cuerpo,
             String* respuesta = nullptr, const char* prefer = nullptr) {
  if (WiFi.status() != WL_CONNECTED) return -1;
  HTTPClient http;
  http.setTimeout(4000);
  http.setReuse(false);
  if (!http.begin(tls, String(SUPABASE_URL) + "/rest/v1/" + ruta)) return -2;
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  http.addHeader("x-clave-dispositivo", CLAVE_DISPOSITIVO);
  http.addHeader("Content-Type", "application/json");
  if (prefer) http.addHeader("Prefer", prefer);
  int code = http.sendRequest(metodo, cuerpo);
  if (respuesta && code > 0) *respuesta = http.getString();
  http.end();
  return code;
}

void registrarIP() {
  JsonDocument d;
  d["id"]   = 1;
  d["ip"]   = WiFi.localIP().toString();
  d["ssid"] = WiFi.SSID();
  String body; serializeJson(d, body);
  int code = supabase("POST", "dispositivo", body, nullptr,
                      "resolution=merge-duplicates,return=minimal");
  Serial.printf("[Supabase] IP registrada (%d)\n", code);
}

void subirLectura() {
  if (!estado.sensorOk) return;
  JsonDocument d;
  d["temp_dht"] = estado.temp;
  d["humedad"]  = estado.hum;
  d["calent"]   = estado.calent;
  String body; serializeJson(d, body);
  int code = supabase("POST", "lecturas_dht11", body, nullptr, "return=minimal");
  Serial.printf("[Supabase] lectura subida (%d)\n", code);
}

void aplicarSalidas() {
  digitalWrite(LED_SALA,   estado.sala);
  digitalWrite(LED_CUARTO, estado.cuarto);
  digitalWrite(LED_COCINA, estado.cocina);
  digitalWrite(LED_CALENT, estado.calent);

  static bool primera = true, puertaPrev = false;
  if (primera || puertaPrev != estado.puerta) {   // mover servo solo si cambia
    puerta.write(estado.puerta ? 90 : 0);
    puertaPrev = estado.puerta;
    primera = false;
  }
}

void pedirOrdenes() {
  String r;
  int code = supabase("GET", "control?id=eq.1&select=sala,cuarto,cocina,puerta", "", &r);
  if (code != 200) { Serial.printf("[Supabase] control error (%d)\n", code); return; }
  JsonDocument d;
  if (deserializeJson(d, r)) return;
  JsonObject o = d[0].as<JsonObject>();
  if (o.isNull()) return;
  estado.sala   = o["sala"]   | estado.sala;
  estado.cuarto = o["cuarto"] | estado.cuarto;
  estado.cocina = o["cocina"] | estado.cocina;
  estado.puerta = o["puerta"] | estado.puerta;
  aplicarSalidas();
}

// ===== Sensor =====
void leerSensor() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  if (isnan(h) || isnan(t) || t < -40 || t > 80 || h < 0 || h > 100) {
    if (++fallosSensor >= 3) estado.sensorOk = false;
    return;
  }
  fallosSensor = 0;
  estado.sensorOk = true;
  estado.temp = t;
  estado.hum  = h;
  if (t > TEMP_ON)       estado.calent = true;
  else if (t < TEMP_OFF) estado.calent = false;
}

// ===== LCD (sin clear → sin parpadeo) =====
void actualizarLCD() {
  char tmp[24], l1[20], l2[20];
  if (estado.sensorOk) snprintf(tmp, sizeof tmp, "T:%.1f%cC H:%.0f%%", estado.temp, (char)223, estado.hum);
  else                 snprintf(tmp, sizeof tmp, "Sensor error");
  snprintf(l1, sizeof l1, "%-16s", tmp);

  if ((millis() / 4000) % 2 == 0)
    snprintf(tmp, sizeof tmp, "%s P:%s %s", WiFi.status() == WL_CONNECTED ? "WiFi" : "----",
             estado.puerta ? "ABI" : "CER", estado.calent ? "CAL" : "");
  else
    snprintf(tmp, sizeof tmp, "%s", WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString().c_str() : "Sin red");
  snprintf(l2, sizeof l2, "%-16s", tmp);

  lcd.setCursor(0, 0); lcd.print(l1);
  lcd.setCursor(0, 1); lcd.print(l2);
}

// ===== WiFi =====
void mantenerWiFi() {
  static unsigned long t = 0;
  static bool antes = false;
  bool ok = WiFi.status() == WL_CONNECTED;
  if (!ok && millis() - t >= T_WIFI) {
    t = millis();
    Serial.println("[WiFi] reconectando...");
    wifiMulti.run(5000);
    ok = WiFi.status() == WL_CONNECTED;
  }
  if (ok && !antes) {
    Serial.printf("[WiFi] %s  IP: %s\n", WiFi.SSID().c_str(), WiFi.localIP().toString().c_str());
    registrarIP();
  }
  antes = ok;
}

// ===== API local (solo depuración) =====
void handleEstado() {
  JsonDocument d;
  d["temp"] = estado.temp;  d["hum"] = estado.hum;
  d["sala"] = estado.sala;  d["cuarto"] = estado.cuarto; d["cocina"] = estado.cocina;
  d["puerta"] = estado.puerta; d["calent"] = estado.calent; d["sensorOk"] = estado.sensorOk;
  String j; serializeJson(d, j);
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.send(200, "application/json", j);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_SALA, OUTPUT); pinMode(LED_CUARTO, OUTPUT);
  pinMode(LED_COCINA, OUTPUT); pinMode(LED_CALENT, OUTPUT);

  puerta.attach(SERVO_PIN);
  dht.begin();

  Wire.begin(21, 22);
  if (lcd.begin(16, 2)) Serial.println("ERROR LCD");
  lcd.backlight();
  lcd.print("Conectando...");

  tls.setInsecure();               // demo: sin validar certificado
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  for (const auto& r : REDES) wifiMulti.addAP(r.ssid, r.pass);
  wifiMulti.run(8000);

  server.on("/estado", HTTP_GET, handleEstado);
  server.begin();
  aplicarSalidas();
  Serial.println("=== CASA INTELIGENTE LISTA ===");
}

void loop() {
  server.handleClient();
  mantenerWiFi();

  static unsigned long tSensor = 0, tPoll = 0, tUpload = 0;
  unsigned long ahora = millis();
  bool online = WiFi.status() == WL_CONNECTED;

  if (ahora - tSensor >= T_SENSOR) {
    tSensor = ahora;
    leerSensor();
    aplicarSalidas();
    actualizarLCD();
    Serial.printf("T:%.1f H:%.1f calent:%d puerta:%d luces:%d%d%d sensor:%s\n",
      estado.temp, estado.hum, estado.calent, estado.puerta,
      estado.sala, estado.cuarto, estado.cocina, estado.sensorOk ? "OK" : "FALLA");
  }
  if (online && ahora - tPoll >= T_POLL)     { tPoll = ahora;   pedirOrdenes(); }
  if (online && ahora - tUpload >= T_UPLOAD) { tUpload = ahora; subirLectura(); }
}
