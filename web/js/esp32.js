// El programa del ESP32, con las mismas reglas y tiempos de firmware/casa_inteligente.
import { AVISO } from './datos.js';

const T_SENSOR = 3, T_ORDENES = 3, T_SUBIR = 10, T_WIFI = 10; // segundos
const ARRANQUE = 3; // lo que tarda en conectarse al encender
const IP = '192.168.1.50';
const SALIDAS = ['sala', 'cuarto', 'cocina', 'puerta'];

// Las dos líneas de 16 letras de la pantalla
export function lineasLCD({ sensorOk, temp, hum, puerta, calent, wifi, ip }) {
  const arriba = sensorOk ? `T:${temp.toFixed(1)}°C H:${hum.toFixed(0)}%` : 'Sensor error';
  const abajo = ip ? (wifi ? IP : 'Sin red') : `${wifi ? 'WiFi' : '----'} P:${puerta ? 'ABI' : 'CER'} ${calent ? 'CAL' : ''}`;
  return [arriba, abajo].map((x) => x.padEnd(16).slice(0, 16));
}

export class Esp32 {
  // leer() devuelve { temp, hum }, o null si el sensor no responde
  constructor({ leer, nube, avisar = () => {}, escribir = () => {} }) {
    Object.assign(this, { leer, nube, avisar, escribir });
    this.hayRed = true; // el router; la conexión del ESP32 es this.wifi
    this.reiniciar();
  }
  reiniciar() {
    Object.assign(this, {
      segundo: 0, listo: false, wifi: false, fallos: 0, tSensor: 0, tOrdenes: 0, tSubir: 0, tWifi: 0,
      estado: { sala: false, cuarto: false, cocina: false, puerta: false, calent: false, sensorOk: false, temp: 0, hum: 0 },
      pantalla: ['Conectando...'.padEnd(16), ''.padEnd(16)],
    });
    this.avisar('salidas');
  }
  avanzar() { // un segundo
    const t = ++this.segundo;
    if (!this.listo) {
      if (t < ARRANQUE) return;
      this.listo = true;
      this.escribir('=== CASA INTELIGENTE LISTA ===');
      this.tWifi = t;
      if (this.hayRed) this.conectar();
    }
    this.mantenerWifi(t);
    if (t - this.tSensor >= T_SENSOR) { this.tSensor = t; this.leerSensor(); this.actualizarPantalla(t); this.reportar(); }
    if (this.wifi && t - this.tOrdenes >= T_ORDENES) { this.tOrdenes = t; this.pedirOrdenes(); }
    if (this.wifi && t - this.tSubir >= T_SUBIR) { this.tSubir = t; this.subirLectura(); }
  }
  conectar() {
    this.wifi = true;
    this.escribir(`[WiFi] CasaDemo  IP: ${IP}`);
    this.escribir('[Supabase] IP registrada (201)');
    this.avisar('red');
  }
  mantenerWifi(t) {
    if (this.wifi && !this.hayRed) { this.wifi = false; this.avisar('red'); }
    if (this.wifi || t - this.tWifi < T_WIFI) return;
    this.tWifi = t;
    this.escribir('[WiFi] reconectando...');
    if (this.hayRed) this.conectar();
  }
  leerSensor() {
    const e = this.estado, x = this.leer();
    if (!x) { if (++this.fallos >= 3) e.sensorOk = false; return; }
    this.fallos = 0;
    Object.assign(e, { sensorOk: true, temp: x.temp, hum: x.hum });
    if (x.temp > AVISO.encender) e.calent = true; else if (x.temp < AVISO.apagar) e.calent = false;
    this.avisar('salidas');
  }
  actualizarPantalla(t) {
    this.pantalla = lineasLCD({ ...this.estado, wifi: this.wifi, ip: Math.floor(t / 4) % 2 === 1 });
    this.avisar('pantalla');
  }
  reportar() {
    const e = this.estado, n = (x) => (x ? 1 : 0);
    this.escribir(`T:${e.temp.toFixed(1)} H:${e.hum.toFixed(1)} calent:${n(e.calent)} puerta:${n(e.puerta)} luces:${n(e.sala)}${n(e.cuarto)}${n(e.cocina)} sensor:${e.sensorOk ? 'OK' : 'FALLA'}`);
  }
  pedirOrdenes() {
    const cambios = SALIDAS.filter((id) => this.nube.control[id] !== this.estado[id]);
    if (!cambios.length) return;
    for (const id of cambios) this.estado[id] = this.nube.control[id];
    this.avisar('orden');
  }
  subirLectura() {
    if (!this.estado.sensorOk) return;
    const { temp, hum, calent } = this.estado;
    this.nube.lectura = { temp, hum, calent };
    this.escribir('[Supabase] lectura subida (201)');
    this.avisar('lectura');
  }
}
