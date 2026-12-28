import { piezas, conexiones } from './piezas.js';
import { dibujar } from './grafica.js';
import { Esp32, lineasLCD } from './esp32.js';
import { Sensor, analizar, aCSV, diaISO, fechasDelHorario, leerCSV, lecturaSimulada } from './datos.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const crear = (nombre, propiedades = {}) => Object.assign(document.createElement(nombre), propiedades);
const numero = (x, cifras = 1) => x.toLocaleString('es-CO', { minimumFractionDigits: cifras, maximumFractionDigits: cifras });
const momento = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const casa = { sala: false, cuarto: false, cocina: false, puerta: false };
const config = await fetch('config.json').then((r) => r.json()).catch(() => ({ modo: 'publico' }));
const esLocal = config.modo === 'local';
let fuente = esLocal ? 'vivo' : 'simulacion';
let lista = [], ultimoId = 0, enTiempoReal = false, conectado = true;

// ---- Maqueta ----
const nombresEtiquetas = { dht: 'DHT22', esp32: 'ESP32', nube: 'Supabase', app: 'App', sala: 'Sala', cuarto: 'Cuarto', cocina: 'Cocina', puerta: 'Puerta' };
const visibles = { sistema: innerWidth > 560 ? ['dht', 'esp32', 'nube', 'app'] : ['dht', 'nube', 'app'], casa: ['sala', 'cuarto', 'cocina', 'puerta'], conexiones: ['dht', 'esp32'] };
const etiquetas = Object.fromEntries(Object.entries(nombresEtiquetas).map(([id, nombre]) => [id, crear('span', { textContent: nombre })]));
$('#etiquetas').append(...Object.values(etiquetas));

let maqueta = null;
try {
  const { crearMaqueta } = await import('./maqueta.js');
  await document.fonts.ready;
  maqueta = crearMaqueta($('#lienzo'), { etiquetas, alElegir: elegirPieza, margenes: () => (innerWidth > 900 ? { derecha: $('.mando').offsetWidth + 40, arriba: 70, abajo: 60 } : { derecha: 0, arriba: 20, abajo: 50 }) });
} catch (error) {
  console.error(error);
  $('#sin3d').hidden = false;
  $('.vistas').hidden = true;
}

function verVista(vista) {
  $$('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.vista === vista));
  for (const [id, nodo] of Object.entries(etiquetas)) nodo.hidden = !maqueta || !visibles[vista].includes(id);
  $('.intro').classList.toggle('lejos', vista !== 'sistema');
  maqueta?.vista(vista);
}
$$('[data-vista]').forEach((b) => { b.onclick = () => { terminarGuion(); verVista(b.dataset.vista); }; });

function mostrarPieza({ nombre, texto, pines }) {
  $('#pieza').replaceChildren(crear('h3', { textContent: nombre }), crear('p', { textContent: texto }), crear('small', { textContent: pines }));
}
function elegirPieza(id) {
  $$('#tabla tr').forEach((f) => f.classList.remove('activa'));
  maqueta?.elegir(id);
  if (id) mostrarPieza(piezas[id]);
  else $('#pieza').replaceChildren(crear('p', { textContent: 'Toca una pieza de la maqueta para saber qué hace. Arrastra para girarla.' }));
}

// ---- El ESP32 y la nube simulados ----
const nube = { control: { ...casa }, lectura: null };
const sensor = new Sensor();
let hayVela = false, haySensor = true;
const monitor = [];
let esp;
esp = new Esp32({
  nube,
  leer: () => (haySensor ? sensor.leer(new Date()) : null),
  avisar: alCambiar,
  escribir(linea) {
    monitor.push(linea);
    if (monitor.length > 9) monitor.shift();
    if (fuente !== 'vivo') $('#consola').textContent = monitor.join('\n');
  },
});
const decir = (texto) => { $('#estado').textContent = texto; };

function alCambiar(que) {
  if (fuente === 'vivo' || !esp) return; // el primer aviso llega antes de que exista esp
  const e = esp.estado;
  if (que === 'orden') {
    maqueta?.viajar('bajada', aplicarSalidas);
    if (!maqueta) aplicarSalidas();
    decir('El ESP32 encontró la orden y la cumplió.');
    return;
  }
  if (que === 'salidas') {
    if (casa.calor !== undefined && casa.calor !== e.calent) decir(e.calent ? 'Aviso de calor encendido: pasó de 32 °C.' : 'Aviso apagado: bajó de 31 °C.');
    casa.calor = e.calent;
    maqueta?.luz('calor', e.calent);
  }
  mostrarSimulacion();
}
function aplicarSalidas() {
  for (const id of ['sala', 'cuarto', 'cocina', 'puerta']) {
    casa[id] = esp.estado[id];
    if (id === 'puerta') maqueta?.puerta(casa[id]); else maqueta?.luz(id, casa[id]);
    if (nube.control[id] === casa[id]) $(`[data-orden=${id}]`).removeAttribute('aria-busy');
  }
  mostrarSimulacion();
}
function mostrarSimulacion() {
  const { temp, hum, sensorOk } = esp.estado, leida = sensorOk || temp > 0;
  $('#temp').textContent = leida ? `${numero(temp)} °C` : '–';
  $('#hum').textContent = leida ? `${numero(hum, 0)} %` : '–';
  etiquetas.dht.replaceChildren('DHT22 ', crear('b', { textContent: sensorOk ? `${numero(temp)} °C` : esp.listo ? 'sin lectura' : '' }));
  maqueta?.flujo({ sensor: esp.listo && haySensor, red: esp.wifi });
  // La app muestra lo último que llegó a Supabase, no lo que el sensor lee en este instante
  maqueta?.pantallas({ lcd: esp.pantalla, lectura: nube.lectura, control: nube.control, online: esp.wifi });
}

function ordenar(id, valor) {
  nube.control[id] = null; // todavía va en camino
  const boton = $(`[data-orden=${id}]`);
  boton.setAttribute('aria-checked', valor);
  boton.setAttribute('aria-busy', 'true');
  decir('La orden va de la app a Supabase…');
  const llego = () => {
    nube.control[id] = valor;
    decir(esp.wifi ? 'Guardada en Supabase. El ESP32 pregunta cada 3 segundos.' : 'Guardada en Supabase. Espera a que vuelva el WiFi.');
    if (esp.estado[id] === valor) boton.removeAttribute('aria-busy');
    mostrarSimulacion();
  };
  if (maqueta) maqueta.viajar('orden', llego); else setTimeout(llego, 600);
}
function ponerVela(si) {
  hayVela = si;
  $('#vela').setAttribute('aria-checked', si);
  maqueta?.vela(si);
  decir(si ? 'El sensor se está calentando.' : 'El sensor vuelve a la temperatura del cuarto.');
}
function ponerWifi(si) {
  esp.hayRed = si;
  $('#wifi').setAttribute('aria-checked', !si);
  decir(si ? 'Hay red otra vez. El ESP32 reintenta cada 10 segundos.' : 'Sin WiFi: la casa sigue midiendo, pero no guarda ni recibe órdenes.');
}
function ponerSensor(si) {
  haySensor = si;
  $('#sinsensor').setAttribute('aria-checked', !si);
  decir(si ? 'Sensor conectado.' : 'Tras 3 lecturas fallidas, la pantalla muestra «Sensor error».');
}
$$('[data-orden]').forEach((b) => { b.onclick = () => { if (b.getAttribute('aria-busy') !== 'true') { terminarGuion(); ordenar(b.dataset.orden, b.getAttribute('aria-checked') !== 'true'); } }; });
$('#vela').onclick = () => { terminarGuion(); ponerVela(!hayVela); };
$('#wifi').onclick = () => { terminarGuion(); ponerWifi(!esp.hayRed); };
$('#sinsensor').onclick = () => { terminarGuion(); ponerSensor(!haySensor); };

// ---- Recorrido: la casa de principio a fin ----
const GUION = [
  { texto: 'Al encender, el ESP32 busca el WiFi.', vista: 'sistema', hacer: encenderDeNuevo, hasta: () => esp.listo, pausa: 2 },
  { texto: 'Lee el DHT22 cada 3 segundos. Cada 10 guarda una lectura en Supabase y la app la muestra.', hasta: () => nube.lectura, pausa: 4 },
  { texto: 'Desde el celular se prende la sala. La orden queda en Supabase hasta que el ESP32 pregunta.', hacer: () => ordenar('sala', true), hasta: () => casa.sala, pausa: 3 },
  { texto: 'La puerta se abre con un servo.', vista: 'casa', hacer: () => ordenar('puerta', true), hasta: () => casa.puerta, pausa: 3 },
  { texto: 'Una vela calienta el sensor. Al pasar de 32 °C se enciende el aviso rojo de la casa.', vista: 'sistema', hacer: () => ponerVela(true), hasta: () => casa.calor, pausa: 4 },
  { texto: 'Se apaga al bajar de 31 °C. Ese grado de diferencia evita que parpadee.', hacer: () => ponerVela(false), hasta: () => !casa.calor, pausa: 2 },
  { texto: 'Se cae el WiFi y alguien prende la cocina. La casa sigue midiendo y la orden espera en Supabase.', hacer: () => { ponerWifi(false); ordenar('cocina', true); }, hasta: () => !esp.wifi, pausa: 6 },
  { texto: 'Vuelve la red y la orden pendiente se cumple sola.', hacer: () => ponerWifi(true), hasta: () => casa.cocina, pausa: 4 },
];
let paso = -1, falta = 0;
function encenderDeNuevo() {
  ponerVela(false); ponerWifi(true); ponerSensor(true);
  sensor.extra = 0;
  nube.lectura = null;
  for (const id of ['sala', 'cuarto', 'cocina', 'puerta']) { nube.control[id] = false; $(`[data-orden=${id}]`).setAttribute('aria-checked', false); }
  monitor.length = 0;
  $('#consola').textContent = '';
  esp.reiniciar();
  aplicarSalidas();
  decir('');
}
function irAlPaso(i) {
  paso = i;
  const p = GUION[i];
  $('#guion').textContent = p.texto;
  falta = p.pausa;
  if (p.vista) verVista(p.vista);
  p.hacer?.();
}
function terminarGuion() {
  if (paso < 0) return;
  paso = -1;
  $('#guion').hidden = true;
  $('.portada').classList.remove('contando');
  $('#recorrido').textContent = 'Ver cómo funcionaba';
}
function avanzarGuion() {
  if (paso < 0 || !GUION[paso].hasta() || falta-- > 0) return;
  if (paso + 1 < GUION.length) irAlPaso(paso + 1); else { terminarGuion(); decir('Ahora prueba tú.'); }
}
$('#recorrido').onclick = () => {
  if (paso >= 0) return terminarGuion();
  $('#guion').hidden = false;
  $('.portada').classList.add('contando');
  $('#recorrido').textContent = 'Detener';
  irAlPaso(0);
};

// Con Django, la maqueta muestra lo que manda el ESP32 real
function mostrarLectura(lectura) {
  $('#temp').textContent = `${numero(lectura.temp)} °C`;
  $('#hum').textContent = `${numero(lectura.hum, 0)} %`;
  etiquetas.dht.replaceChildren('DHT22 ', crear('b', { textContent: `${numero(lectura.temp)} °C` }));
  maqueta?.luz('calor', lectura.calor && conectado);
  const e = { temp: lectura.temp, hum: lectura.hum, calent: lectura.calor };
  maqueta?.pantallas({ lcd: lineasLCD({ ...e, sensorOk: true, puerta: false, wifi: conectado }), lectura: e, control: {}, online: conectado });
}

// ---- Análisis ----
const filtro = $('#filtro');
const COLOR = { temp: '#a87bff', hum: '#5ab4f0', lm35: '#a87bff', dht: '#e0a33e' };
function filtrada() {
  const desde = filtro.desde.value, hasta = filtro.hasta.value;
  return lista.filter(({ t }) => (!desde || diaISO(t) >= desde) && (!hasta || diaISO(t) <= hasta));
}
function pintarDatos() {
  const datos = filtrada(), r = analizar(datos);
  $('#vacio').hidden = !!r;
  $$('.analisis h3').forEach((h) => { h.hidden = !r; });
  $('#descargar').disabled = !r;
  $('#resumen').replaceChildren();
  if (!r) $('#vacio').textContent = lista.length ? 'No hay lecturas entre esas fechas.' : enTiempoReal ? 'Esperando la primera lectura…' : 'Todavía no hay lecturas. Elige cuándo tomar datos.';
  else for (const [nombre, valor, detalle] of [
    ['Lecturas', r.cantidad.toLocaleString('es-CO'), r.pausas.length ? `${r.pausas.length} ${r.pausas.length === 1 ? 'pausa' : 'pausas'}` : 'Sin pausas'],
    ['Promedio', `${numero(r.media)} °C`, `${numero(r.humedad, 0)} % de humedad`],
    ['Mínima', `${numero(r.minima)} °C`, momento.format(r.cuandoMinima)],
    ['Máxima', `${numero(r.maxima)} °C`, momento.format(r.cuandoMaxima)],
    ['Avisos de calor', r.avisos, 'Más de 32 °C'],
  ]) {
    const dd = crear('dd', { textContent: valor }), grupo = crear('div');
    dd.append(crear('small', { textContent: detalle }));
    grupo.append(crear('dt', { textContent: nombre }), dd);
    $('#resumen').append(grupo);
  }
  const pausas = r?.pausas;
  dibujar($('#g-temp'), { lista: datos, pausas, unidad: '°C', series: [{ campo: 'temp', nombre: 'DHT22', color: COLOR.temp }], descripcion: r ? `Temperatura entre ${numero(r.minima)} y ${numero(r.maxima)} grados` : '' });
  dibujar($('#g-hum'), { lista: datos, pausas, unidad: '%', alto: 190, series: [{ campo: 'hum', nombre: 'DHT22', color: COLOR.hum }], descripcion: r ? `Humedad promedio de ${numero(r.humedad, 0)} por ciento` : '' });
}
filtro.onsubmit = (e) => e.preventDefault();
filtro.onchange = () => (fuente === 'vivo' ? cargarVivo() : pintarDatos());
$$('[data-rango]').forEach((b) => {
  b.onclick = () => {
    const dia = b.dataset.rango === 'dia' && lista.length ? diaISO(lista.at(-1).t) : '';
    filtro.desde.value = filtro.hasta.value = dia;
    filtro.onchange();
  };
});
$('#descargar').onclick = () => {
  const enlace = crear('a', { href: URL.createObjectURL(new Blob([aCSV(filtrada())], { type: 'text/csv' })), download: `lecturas-${fuente === 'simulacion' ? 'simuladas' : 'casa'}.csv` });
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
};

// ---- Cuándo tomar datos ----
const formulario = $('#captura');
$('.dias').append(...['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((dia, i) => {
  const etiqueta = crear('label', { title: dia });
  const casilla = crear('input', { type: 'checkbox', name: 'dias', value: i, checked: true, ariaLabel: dia });
  etiqueta.append(casilla, crear('span', { textContent: 'LMXJVSD'[i], ariaHidden: 'true' }));
  return etiqueta;
}));
const hoy = new Date(), haceSeis = new Date(hoy);
haceSeis.setDate(hoy.getDate() - 6);
formulario.desde.value = diaISO(haceSeis);
formulario.hasta.value = diaISO(hoy);
const verHorario = () => { $('#horario').disabled = $('#horario').hidden = formulario.modo.value !== 'programada'; };
formulario.onchange = verHorario;
const leerHorario = () => ({
  modo: formulario.modo.value, desde: formulario.desde.value, hasta: formulario.hasta.value,
  dias: $$('[name=dias]:checked').map((x) => x.value).join(''),
  hora_inicio: formulario.hora_inicio.value, hora_fin: formulario.hora_fin.value, intervalo: +formulario.intervalo.value,
});
const responder = (texto) => { $('#respuesta').textContent = texto; };

function simularCaptura(h) {
  enTiempoReal = h.modo === 'tiempo_real';
  filtro.desde.value = filtro.hasta.value = '';
  if (enTiempoReal) { lista = []; responder('Tomando un dato cada 3 segundos. Prueba a acercar la vela.'); return pintarDatos(); }
  if (h.hasta < h.desde || h.hora_fin < h.hora_inicio) return responder('El final debe ser después del inicio.');
  if (!h.dias) return responder('Elige al menos un día.');
  const { fechas, completo } = fechasDelHorario(h);
  lista = fechas.map((t) => lecturaSimulada(t));
  responder(!fechas.length ? 'Ningún día elegido cae entre esas fechas.' : `${fechas.length.toLocaleString('es-CO')} lecturas simuladas.${completo ? '' : ' Es el máximo; usa menos días o un intervalo mayor.'}`);
  pintarDatos();
}
formulario.onsubmit = async (e) => {
  e.preventDefault();
  if (fuente !== 'vivo') return simularCaptura(leerHorario());
  const clave = document.cookie.match(/csrftoken=([^;]+)/)?.[1] ?? '';
  try {
    const r = await fetch('api/captura', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRFToken': clave }, body: JSON.stringify(leerHorario()) });
    const datos = await r.json();
    responder(r.ok ? { tiempo_real: 'Guardando todas las lecturas.', programada: 'Horario guardado.', detenida: 'Captura detenida.' }[datos.modo] : datos.error);
  } catch { responder('No pude hablar con el servidor. Revisa que siga encendido.'); }
};

// ---- En vivo, con Django ----
const deApi = ([, fecha, temp, hum, calor]) => ({ t: new Date(fecha), temp, hum, calor });
async function cargarVivo() {
  try {
    const r = await fetch(`api/lecturas?${new URLSearchParams({ desde: filtro.desde.value, hasta: filtro.hasta.value })}`).then((x) => x.json());
    lista = (r.lecturas ?? []).map(deApi);
    ultimoId = Math.max(0, ...(r.lecturas ?? []).map((x) => x[0]).slice(-1));
    pintarDatos();
  } catch { responder('No pude hablar con el servidor. Revisa que siga encendido.'); }
}
async function revisarVivo() {
  try {
    const [estado, nuevas] = await Promise.all([fetch('api/captura'), fetch(`api/lecturas?despues=${ultimoId}`)].map((p) => p.then((r) => r.json())));
    if (fuente !== 'vivo') return;
    conectado = estado.conectado;
    enTiempoReal = estado.modo === 'tiempo_real';
    $('#modo').textContent = !conectado ? 'Sin señal del ESP32' : estado.simulada ? 'En vivo, con datos de prueba' : 'En vivo';
    $('#estado').textContent = estado.ultima_senal ? `Última lectura: ${momento.format(new Date(estado.ultima_senal))}` : 'Ejecuta python manage.py capturar para empezar.';
    maqueta?.flujo({ sensor: conectado, red: conectado });
    if (estado.lectura) mostrarLectura({ temp: estado.lectura[0], hum: estado.lectura[1], calor: estado.lectura[2] });
    if (nuevas.lecturas.length) {
      ultimoId = nuevas.lecturas.at(-1)[0];
      lista.push(...nuevas.lecturas.map(deApi));
      pintarDatos();
    }
  } catch { conectado = false; maqueta?.flujo({ sensor: false, red: false }); $('#modo').textContent = 'Servidor apagado'; }
}

// ---- De dónde salen los datos ----
const FUENTES = { vivo: 'En vivo', reales: 'Datos reales', simulacion: 'Simulación' };
async function usarFuente(nueva) {
  fuente = nueva;
  $$('[data-fuente]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.fuente === fuente));
  filtro.desde.value = filtro.hasta.value = '';
  lista = []; ultimoId = 0; enTiempoReal = false;
  const vivo = fuente === 'vivo';
  terminarGuion();
  $('#controles').hidden = $('#recorrido').hidden = $('#monitor').hidden = vivo;
  formulario.hidden = fuente === 'reales';
  $$('[data-local]').forEach((x) => { x.hidden = !vivo; });
  responder('');
  if (vivo) { await cargarVivo(); return revisarVivo(); }
  conectado = true;
  $('#modo').textContent = 'Simulación: los datos de esta casa son inventados';
  decir('');
  aplicarSalidas();
  maqueta?.luz('calor', esp.estado.calent);
  if (fuente === 'reales') { lista = leerCSV(await fetch(config.datos).then((r) => r.text())); pintarDatos(); }
  else { if (formulario.modo.value === 'detenida') formulario.modo.value = 'programada'; verHorario(); simularCaptura(leerHorario()); }
}
const disponibles = [...(esLocal ? ['vivo'] : []), ...(config.datos ? ['reales'] : []), 'simulacion'];
$('#fuentes').append(...disponibles.map((id) => {
  const b = crear('button', { type: 'button', textContent: FUENTES[id], onclick: () => usarFuente(id) });
  b.dataset.fuente = id;
  return b;
}));

// ---- Documentación ----
$('#tabla').append(...conexiones.map((c) => {
  const fila = crear('tr'), boton = crear('button', { type: 'button' }), muestra = crear('i');
  muestra.style.background = c.color;
  boton.append(muestra, c.tono);
  const primera = crear('td');
  primera.append(boton);
  fila.append(primera, ...[c.de, c.a, c.para].map((texto) => crear('td', { textContent: texto })));
  fila.onclick = () => {
    elegirPieza(null);
    fila.classList.add('activa');
    verVista(['sala', 'cuarto', 'cocina', 'calor', 'servo', 'casap'].includes(c.id) ? 'sistema' : 'conexiones');
    maqueta?.cable(c.id);
    mostrarPieza({ nombre: `${c.de} → ${c.a}`, texto: c.para, pines: `Cable: ${c.tono.toLowerCase()}` });
    $('#maqueta').scrollIntoView();
  };
  return fila;
}));
$('#piezas').append(...Object.values(piezas).map(({ nombre, texto, pines }) => {
  const d = crear('details');
  d.append(crear('summary', { textContent: nombre }), crear('p', { textContent: texto }), crear('small', { textContent: pines }));
  return d;
}));
const primeraPrueba = await fetch('datos/version-1.csv').then((r) => r.text()).then((texto) => texto.trim().split('\n').slice(1).map((f) => {
  const [fecha, lm35, dht] = f.split(',');
  return { t: new Date(fecha.replace(' ', 'T')), temp: +lm35, hum: 0, lm35: +lm35, dht: +dht };
}));
const pintarPrueba = () => dibujar($('#g-v1'), {
  lista: primeraPrueba, pausas: analizar(primeraPrueba).pausas, unidad: '°C', alto: 240,
  series: [{ campo: 'lm35', nombre: 'LM35', color: COLOR.lm35 }, { campo: 'dht', nombre: 'DHT11', color: COLOR.dht }],
  descripcion: 'El LM35 sube de 24,9 a 31,2 grados mientras el DHT11 se mantiene en 26,2',
});

// ---- Arranque ----
let espera;
addEventListener('resize', () => { clearTimeout(espera); espera = setTimeout(() => { pintarDatos(); pintarPrueba(); }, 150); });
elegirPieza(null);
verVista('sistema');
verHorario();
pintarPrueba();
await usarFuente(fuente);
let segundos = 0;
setInterval(() => {
  if (fuente === 'vivo') { if (++segundos % 5 === 0) revisarVivo(); return; }
  sensor.avanzar(1, hayVela);
  esp.avanzar();
  avanzarGuion();
  // Django guarda lo que hay en Supabase; aquí se toma directo del sensor, cada 3 segundos
  if (fuente === 'simulacion' && enTiempoReal && ++segundos % 3 === 0 && esp.estado.sensorOk) {
    lista.push({ t: new Date(), temp: esp.estado.temp, hum: esp.estado.hum, calor: esp.estado.calent });
    pintarDatos();
  }
}, 1000);
