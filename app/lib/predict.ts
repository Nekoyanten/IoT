export interface Punto { t: number; v: number } // t = ms epoch

export function predecir(puntos: Punto[], minutosAdelante: number) {
  if (puntos.length < 5) return null;
  const t0 = puntos[0].t;
  const xs = puntos.map(p => (p.t - t0) / 60000);   // minutos
  const ys = puntos.map(p => p.v);
  const n = xs.length;
  const sx = xs.reduce((a, b) => a + b, 0), sy = ys.reduce((a, b) => a + b, 0);
  const sxy = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const sxx = xs.reduce((a, x) => a + x * x, 0);
  const den = n * sxx - sx * sx;
  if (den === 0) return null;
  const m = (n * sxy - sx * sy) / den;
  const b = (sy - m * sx) / n;
  const valor = m * (xs[n - 1] + minutosAdelante) + b;
  return { valor, porHora: m * 60 };
}
