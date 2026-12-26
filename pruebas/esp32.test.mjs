// node --test pruebas/esp32.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Esp32, lineasLCD } from '../web/js/esp32.js';

function casa(temp = 24) {
  const c = { temp, avisos: [], textos: [], nube: { control: { sala: false, cuarto: false, cocina: false, puerta: false }, lectura: null } };
  c.esp = new Esp32({ leer: () => (c.temp === null ? null : { temp: c.temp, hum: 60 }), nube: c.nube, avisar: (x) => c.avisos.push(x), escribir: (x) => c.textos.push(x) });
  c.pasar = (s) => { for (let i = 0; i < s; i++) c.esp.avanzar(); };
  return c;
}

test('al encender muestra Conectando... y luego los datos', () => {
  const c = casa();
  assert.equal(c.esp.pantalla[0].trim(), 'Conectando...');
  c.pasar(3);
  assert.equal(c.esp.pantalla[0].trim(), 'T:24.0°C H:60%');
});

test('una orden se cumple en 3 segundos o menos', () => {
  const c = casa();
  c.pasar(5);
  c.nube.control.puerta = true;
  c.pasar(3);
  assert.equal(c.esp.estado.puerta, true);
});

test('guarda una lectura cada 10 segundos', () => {
  const c = casa();
  c.pasar(60);
  assert.equal(c.avisos.filter((x) => x === 'lectura').length, 6);
});

test('el aviso enciende sobre 32 y apaga bajo 31', () => {
  const c = casa(32);
  const tras = (t) => { c.temp = t; c.pasar(3); return c.esp.estado.calent; };
  c.pasar(3);
  assert.deepEqual([c.esp.estado.calent, tras(32.1), tras(31.5), tras(31), tras(30.9)], [false, true, true, true, false]);
});

test('sin WiFi la orden espera y no se suben lecturas', () => {
  const c = casa();
  c.pasar(12);
  c.esp.hayRed = false;
  c.nube.control.sala = true;
  c.avisos.length = 0;
  c.pasar(30);
  assert.equal(c.esp.estado.sala, false);
  assert.ok(!c.avisos.includes('lectura'));
  assert.equal(lineasLCD({ ...c.esp.estado, wifi: false, ip: true })[1].trim(), 'Sin red');
  c.esp.hayRed = true;
  c.pasar(13);
  assert.equal(c.esp.estado.sala, true);
});

test('avisa Sensor error al tercer fallo y deja de subir', () => {
  const c = casa();
  c.pasar(3);
  c.temp = null;
  c.pasar(6);
  assert.equal(c.esp.estado.sensorOk, true);
  c.pasar(3);
  assert.equal(c.esp.pantalla[0].trim(), 'Sensor error');
  c.avisos.length = 0;
  c.pasar(20);
  assert.ok(!c.avisos.includes('lectura'));
});
