# Casa inteligente con ESP32

Una casa a escala que mide temperatura y humedad, y permite manejar tres luces y la puerta desde el celular. Las lecturas se guardan en la nube y se pueden revisar por fecha.

**[Ver la maqueta 3D interactiva](https://nekoyanten.github.io/IoT/)**

![Maqueta 3D del sistema: casa, circuito, nube y app](docs/maqueta.png)

## Cómo funciona

```mermaid
flowchart LR
  DHT22 --> ESP32
  ESP32 -->|lectura cada 10 s| Supabase
  Supabase -->|en vivo| App
  App -->|órdenes| Supabase
  Supabase -->|consulta cada 3 s| ESP32
  ESP32 --> Casa[Luces, puerta y pantalla]
  Supabase --> Django[Panel local en Django]
```

La maqueta física ya no existe. La página la reconstruye y ejecuta las mismas reglas y tiempos del programa del ESP32, incluidos los cortes de WiFi y las fallas del sensor (`web/js/esp32.js`). La forma de la casa es aproximada.

## Tecnologías

C++ (ESP32), PostgreSQL en Supabase, React Native con Expo, Python con Django y pandas, JavaScript con Three.js.

## Conexiones

![Circuito en la protoboard](docs/circuito.png)

| Pieza | Pin del ESP32 |
|---|---|
| DHT22 | GPIO 4, 3V3 y GND. Resistencia de 10 kΩ entre datos y 3V3 |
| Pantalla LCD I²C | SDA 21, SCL 22, 5V y GND. Conviene un conversor de nivel |
| Luces de sala, cuarto y cocina | GPIO 25, 26 y 27, con 220 Ω |
| Aviso de calor | GPIO 14, con 220 Ω |
| Servo de la puerta | GPIO 13, 5V y GND |

## Probar el panel sin el circuito

Necesitas Python 3.12 o superior.

```bash
python -m venv .venv
source .venv/bin/activate        # en Windows: .venv\Scripts\activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

En otra terminal, con el mismo entorno activado:

```bash
python manage.py capturar --simular
```

Abre http://localhost:8000. Desde la página eliges si guardar todo o solo ciertos días y horas.

## Usarlo con el circuito

1. **Supabase:** ejecuta `supabase/esquema.sql`. Crea tu usuario en Authentication y desactiva los registros nuevos. Luego completa y ejecuta `supabase/accesos.example.sql`.
2. **ESP32:** copia `secrets.example.h` como `secrets.h` en `firmware/casa_inteligente/` y pon tus datos. Instala las librerías DHT sensor library, hd44780, ESP32Servo y ArduinoJson 7.
3. **App:** sigue `app/README.md`.
4. **Panel:** copia `.env.example` como `.env`, complétalo y ejecuta `python manage.py capturar`.

Para publicar tus lecturas reales en la página: `python manage.py exportar`.

## Pruebas

```bash
python manage.py test
node --test pruebas/esp32.test.mjs
```

Revisan el horario, los filtros por fecha, las lecturas dañadas y la falta de internet. Las del ESP32 simulado revisan los tiempos, el aviso de calor, el WiFi y el sensor.

La primera versión comparó un LM35 y un DHT11:

![El LM35 sube a 31 grados mientras el DHT11 sigue en 26](docs/primera-prueba.png)

El LM35 subió más de 4 °C en unos 4 segundos y el DHT11 no cambió. Lo más probable es calor directo sobre el LM35 o un mal contacto; los datos solos no permiten confirmarlo.

## Limitaciones

- El ESP32 no valida el certificado HTTPS (`setInsecure`). Sirve para una demostración, no para una casa real.
- La tendencia de la app es una línea recta sobre las últimas 30 lecturas. No es un pronóstico.
- La maqueta pública usa datos simulados, y lo indica.

## Licencia

GPL-3.0. Three.js y las fuentes conservan sus propias licencias.
