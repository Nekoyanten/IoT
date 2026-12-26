// Gráfica de líneas en SVG. Corta la línea donde no hubo lecturas.
const SVG = 'http://www.w3.org/2000/svg';
const crear = (nombre, atributos = {}, texto) => {
  const nodo = document.createElementNS(SVG, nombre);
  for (const [clave, valor] of Object.entries(atributos)) nodo.setAttribute(clave, valor);
  if (texto !== undefined) nodo.textContent = texto;
  return nodo;
};
const PASOS_TIEMPO = [5, 10, 30, 60, 120, 300, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000];

function marcasDeTiempo(inicio, fin, cuantas) {
  const paso = PASOS_TIEMPO.find((p) => (fin - inicio) / 1000 / p <= cuantas) ?? (fin - inicio) / 1000 / cuantas;
  const primero = new Date(inicio); primero.setHours(0, 0, 0, 0);
  const marcas = [];
  for (let n = Math.ceil((inicio - primero) / 1000 / paso); +primero + n * paso * 1000 <= fin; n++) marcas.push(new Date(+primero + n * paso * 1000));
  const formato = paso >= 86400 ? { day: 'numeric', month: 'short' }
    : fin - inicio > 86400000 ? { day: 'numeric', month: 'short', hour: 'numeric' }
    : paso < 60 ? { minute: '2-digit', second: '2-digit' } : { hour: 'numeric', minute: '2-digit' };
  const escribir = new Intl.DateTimeFormat('es-CO', formato);
  return marcas.map((t) => ({ t, texto: escribir.format(t) }));
}

export function dibujar(contenedor, { lista, series, unidad, pausas = [], alto = 280, descripcion }) {
  contenedor.replaceChildren();
  if (!lista.length) return;
  const ancho = Math.max(280, contenedor.clientWidth), m = { a: 14, d: 58, b: 30, i: 38 };
  const x0 = +lista[0].t, x1 = Math.max(+lista.at(-1).t, x0 + 1000);
  const valores = lista.flatMap((l) => series.map((s) => l[s.campo]));
  let min = Math.floor(valores.reduce((a, b) => Math.min(a, b)) - 0.5), max = Math.ceil(valores.reduce((a, b) => Math.max(a, b)) + 0.5);
  const pasoY = [1, 2, 5, 10, 20, 50].find((p) => (max - min) / p <= 5) ?? 100;
  min = Math.floor(min / pasoY) * pasoY; max = Math.ceil(max / pasoY) * pasoY;
  const X = (t) => m.i + ((t - x0) / (x1 - x0)) * (ancho - m.i - m.d);
  const Y = (v) => m.a + (1 - (v - min) / (max - min)) * (alto - m.a - m.b);

  const svg = crear('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: ancho, height: alto, role: 'img', 'aria-label': descripcion });
  for (let v = min; v <= max; v += pasoY) {
    svg.append(crear('line', { x1: m.i, x2: ancho - m.d, y1: Y(v), y2: Y(v), class: 'guia' }), crear('text', { x: m.i - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v));
  }
  for (const { t, texto } of marcasDeTiempo(x0, x1, Math.max(2, Math.floor(ancho / 130)))) {
    svg.append(crear('text', { x: X(t), y: alto - 8, 'text-anchor': X(t) < m.i + 20 ? 'start' : 'middle' }, texto));
  }
  // Con muchos datos basta un punto por píxel; las pausas siempre se respetan
  const salto = Math.max(1, Math.floor(lista.length / ancho)), cortes = new Set(pausas);
  for (const { campo, color } of series) {
    let camino = '', sueltos = '', largo = 0, ultimo = '';
    const cerrarTramo = () => { if (largo === 1) sueltos += `${ultimo}h0`; largo = 0; };
    lista.forEach((l, i) => {
      if (cortes.has(i)) cerrarTramo();
      else if (i % salto && i !== lista.length - 1 && !cortes.has(i + 1)) return;
      const punto = `${X(l.t).toFixed(1)} ${Y(l[campo]).toFixed(1)}`;
      ultimo = `M${punto}`;
      camino += (largo++ ? 'L' : 'M') + punto;
    });
    cerrarTramo();
    svg.append(crear('path', { d: camino, class: 'linea', stroke: color }), crear('path', { d: sueltos, class: 'linea suelta', stroke: color }));
  }
  // Nombre al final de cada línea, sin que se encimen
  const finales = series.map((s) => ({ ...s, y: Y(lista.at(-1)[s.campo]) })).sort((a, b) => a.y - b.y);
  finales.forEach((s, i) => { if (i && s.y - finales[i - 1].y < 16) s.y = finales[i - 1].y + 16; });
  for (const s of finales) svg.append(crear('text', { x: ancho - m.d + 8, y: s.y + 4, class: 'nombre' }, s.nombre));

  // Valor exacto al pasar el dedo o el mouse
  const guia = crear('line', { y1: m.a, y2: alto - m.b, class: 'cursor', visibility: 'hidden' });
  const puntos = series.map((s) => crear('circle', { r: 4.5, fill: s.color, class: 'punto', visibility: 'hidden' }));
  const nota = Object.assign(document.createElement('output'), { className: 'nota-grafica', hidden: true });
  svg.append(guia, ...puntos);
  const fecha = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' });
  svg.onpointermove = (e) => {
    const t = x0 + ((e.clientX - svg.getBoundingClientRect().left - m.i) / (ancho - m.i - m.d)) * (x1 - x0);
    let a = 0, b = lista.length - 1;
    while (b - a > 1) { const c = (a + b) >> 1; if (+lista[c].t < t) a = c; else b = c; }
    const cerca = t - lista[a].t < lista[b].t - t ? lista[a] : lista[b], x = X(cerca.t);
    guia.setAttribute('x1', x); guia.setAttribute('x2', x); guia.setAttribute('visibility', 'visible');
    series.forEach((s, i) => { puntos[i].setAttribute('cx', x); puntos[i].setAttribute('cy', Y(cerca[s.campo])); puntos[i].setAttribute('visibility', 'visible'); });
    nota.textContent = `${fecha.format(cerca.t)}\n${series.map((s) => `${s.nombre}: ${cerca[s.campo].toFixed(1)} ${unidad}`).join('\n')}`;
    nota.hidden = false;
    nota.style.left = `${Math.min(Math.max(x, 80), ancho - 80)}px`;
  };
  svg.onpointerleave = () => { nota.hidden = true; [guia, ...puntos].forEach((n) => n.setAttribute('visibility', 'hidden')); };
  contenedor.append(svg, nota);
}
