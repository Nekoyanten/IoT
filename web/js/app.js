import { piezas, conexiones } from './piezas.js';
import { dibujar } from './grafica.js';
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
let lista = [], ultimoId = 0, enTiempoReal = false, ultima = null, conectado = true;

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
$$('[data-vista]').forEach((b) => { b.onclick = () => verVista(b.dataset.vista); });

function mostrarPieza({ nombre, texto, pines }) {
  $('#pieza').replaceChildren(crear('h3', { textContent: nombre }), crear('p', { textContent: texto }), crear('small', { textContent: pines }));
}
function elegirPieza(id) {
  $$('#tabla tr').forEach((f) => f.classList.remove('activa'));
  maqueta?.elegir(id);
  if (id) mostrarPieza(piezas[id]);
  else $('#pieza').replaceChildren(crear('p', { textContent: 'Toca una pieza de la maqueta para saber qué hace. Arrastra para girarla.' }));
}

// ---- Luces, puerta y vela ----
$$('[data-orden]').forEach((boton) => {
  const id = boton.dataset.orden;
  boton.onclick = () => {
    if (boton.getAttribute('aria-busy') === 'true') return;
    const valor = !casa[id];
    boton.setAttribute('aria-checked', valor);
    boton.setAttribute('aria-busy', 'true');
    $('#estado').textContent = 'Orden enviada a Supabase…';
    const llego = () => {
      casa[id] = valor;
      boton.removeAttribute('aria-busy');
      if (id === 'puerta') maqueta?.puerta(valor); else maqueta?.luz(id, valor);
      $('#estado').textContent = 'El ESP32 recibió la orden.';
      actualizarPantallas();
    };
    if (maqueta) maqueta.enviarOrden(llego); else setTimeout(llego, 600);
  };
});
const sensor = new Sensor();
let hayVela = false;
$('#vela').onclick = () => {
  hayVela = !hayVela;
  $('#vela').setAttribute('aria-checked', hayVela);
  maqueta?.vela(hayVela);
  $('#estado').textContent = hayVela ? 'El sensor se está calentando.' : 'El sensor vuelve a la temperatura del cuarto.';
};

function actualizarPantallas() {
  if (!ultima) return;
  maqueta?.pantallas({ temp: ultima.temp, hum: ultima.hum, calent: ultima.calor, puerta: casa.puerta, luces: casa, online: conectado });
}
function mostrarLectura(lectura) {
  const cambioAviso = ultima && ultima.calor !== lectura.calor;
  ultima = lectura;
  $('#temp').textContent = `${numero(lectura.temp)} °C`;
  $('#hum').textContent = `${numero(lectura.hum, 0)} %`;
  etiquetas.dht.replaceChildren('DHT22 ', crear('b', { textContent: `${numero(lectura.temp)} °C` }));
  maqueta?.luz('calor', lectura.calor && conectado);
  if (cambioAviso && fuente !== 'vivo') $('#estado').textContent = lectura.calor ? 'Aviso de calor encendido: pasó de 32 °C.' : 'Aviso apagado: bajó de 31 °C.';
  actualizarPantallas();
}

// ---- Análisis ----
const filtro = $('#filtro');
const COLOR = { temp: '#21aa97', hum: '#4d9fdc', lm35: '#21aa97', dht: '#d08a3a' };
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
    maqueta?.activo(conectado);
    if (estado.lectura) mostrarLectura({ temp: estado.lectura[0], hum: estado.lectura[1], calor: estado.lectura[2] });
    if (nuevas.lecturas.length) {
      ultimoId = nuevas.lecturas.at(-1)[0];
      lista.push(...nuevas.lecturas.map(deApi));
      pintarDatos();
    }
  } catch { conectado = false; maqueta?.activo(false); $('#modo').textContent = 'Servidor apagado'; }
}

// ---- De dónde salen los datos ----
const FUENTES = { vivo: 'En vivo', reales: 'Datos reales', simulacion: 'Simulación' };
async function usarFuente(nueva) {
  fuente = nueva;
  $$('[data-fuente]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.fuente === fuente));
  filtro.desde.value = filtro.hasta.value = '';
  lista = []; ultimoId = 0; enTiempoReal = false; ultima = null;
  const vivo = fuente === 'vivo';
  $('#controles').hidden = vivo;
  formulario.hidden = fuente === 'reales';
  $$('[data-local]').forEach((x) => { x.hidden = !vivo; });
  responder('');
  if (vivo) { await cargarVivo(); return revisarVivo(); }
  conectado = true;
  $('#modo').textContent = 'Simulación: los datos de esta casa son inventados';
  $('#estado').textContent = '';
  maqueta?.activo(true);
  mostrarLectura(sensor.leer(new Date()));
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
  const lectura = sensor.leer(new Date());
  mostrarLectura(lectura);
  if (fuente === 'simulacion' && enTiempoReal && ++segundos % 3 === 0) { lista.push(lectura); pintarDatos(); }
}, 1000);
