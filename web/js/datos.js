// Lecturas: leerlas, simularlas y analizarlas.
// Una lectura es { t: Date, temp, hum, calor }.

export const AVISO = { encender: 32, apagar: 31 }; // °C, igual que en el ESP32

export function leerCSV(texto) {
  return texto.trim().split('\n').slice(1).map((fila) => {
    const [fecha, temp, hum, calor] = fila.split(',');
    return { t: new Date(fecha.replace(' ', 'T')), temp: +temp, hum: +hum, calor: calor === '1' };
  });
}

export const dosCifras = (n) => String(n).padStart(2, '0');
export const diaISO = (t) => `${t.getFullYear()}-${dosCifras(t.getMonth() + 1)}-${dosCifras(t.getDate())}`;
export const horaISO = (t) => `${dosCifras(t.getHours())}:${dosCifras(t.getMinutes())}:${dosCifras(t.getSeconds())}`;

export function aCSV(lista) {
  return ['fecha,temperatura,humedad,calor', ...lista.map((x) => `${diaISO(x.t)} ${horaISO(x.t)},${x.temp},${x.hum},${+x.calor}`)].join('\n') + '\n';
}

const mediana = (lista) => [...lista].sort((a, b) => a - b)[Math.floor(lista.length / 2)];

export function analizar(lista) {
  if (!lista.length) return null;
  const temps = lista.map((x) => x.temp), media = (campo) => lista.reduce((suma, x) => suma + x[campo], 0) / lista.length;
  const esperas = lista.slice(1).map((x, i) => (x.t - lista[i].t) / 1000);
  // Hay una pausa cuando pasa mucho más tiempo que el habitual
  const limite = Math.max(10, 5 * (mediana(esperas) ?? 0));
  const minima = temps.reduce((a, b) => Math.min(a, b)), maxima = temps.reduce((a, b) => Math.max(a, b));
  return {
    cantidad: lista.length, media: media('temp'), humedad: media('hum'), minima, maxima,
    cuandoMaxima: lista[temps.indexOf(maxima)].t, cuandoMinima: lista[temps.indexOf(minima)].t,
    avisos: lista.filter((x, i) => x.calor && !lista[i - 1]?.calor).length,
    pausas: esperas.flatMap((e, i) => (e > limite ? [i + 1] : [])),
  };
}

// ---- Simulación ----
const redondear = (x) => Math.round(x * 10) / 10;
const ruido = (semilla) => { const x = Math.sin(semilla * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

export function lecturaSimulada(t, calor = 0) {
  const segundo = Math.floor(t.getTime() / 1000), hora = t.getHours() + t.getMinutes() / 60;
  // Unos días son más fríos que otros; el cambio es gradual
  const dia = Math.floor((t.getTime() / 60000 - t.getTimezoneOffset()) / 1440), avance = (hora / 24) ** 2 * (3 - hora / 12);
  const delDia = ruido(dia) * (1 - avance) + ruido(dia + 1) * avance;
  const base = 20.5 + 3.2 * Math.cos(((hora - 15) / 24) * 2 * Math.PI) + delDia; // máxima a las 3 p. m.
  return { t, temp: redondear(base + calor + ruido(segundo) * 0.1), hum: redondear(62 - (base - 20) * 3 - calor * 0.8 + ruido(segundo + 13) * 0.5), calor: false };
}

export class Sensor {
  extra = 0;
  avisando = false;
  avanzar(segundos, hayVela) { this.extra += ((hayVela ? 18 : 0) - this.extra) * (1 - Math.exp(-segundos / 7)); }
  leer(t) {
    const x = lecturaSimulada(t, this.extra);
    if (x.temp > AVISO.encender) this.avisando = true; else if (x.temp < AVISO.apagar) this.avisando = false;
    return { ...x, calor: this.avisando };
  }
}

// Las fechas exactas en las que se tomaría un dato con ese horario.
export function fechasDelHorario({ desde, hasta, dias, hora_inicio, hora_fin, intervalo }, maximo = 5000) {
  const fechas = [], ultimo = new Date(`${hasta}T00:00:00`);
  for (let dia = new Date(`${desde}T00:00:00`); dia <= ultimo; dia.setDate(dia.getDate() + 1)) {
    if (!dias.includes(String((dia.getDay() + 6) % 7))) continue; // 0 = lunes
    const fin = new Date(`${diaISO(dia)}T${hora_fin}:59`);
    for (let t = new Date(`${diaISO(dia)}T${hora_inicio}:00`); t <= fin; t = new Date(+t + intervalo * 1000)) {
      if (fechas.length === maximo) return { fechas, completo: false };
      fechas.push(t);
    }
  }
  return { fechas, completo: true };
}
