// Maqueta 3D del sistema. Una unidad equivale a 2,54 mm: la distancia entre dos huecos de la protoboard.
// La casa y la nube son representaciones; los pines y las conexiones son los del programa.
import * as T from '../vendor/three.min.js';
import { conexiones } from './piezas.js';

const CONTORNO = new T.LineBasicMaterial({ color: '#0a2322', transparent: true, opacity: 0.55 });
const V = (x, y, z) => new T.Vector3(x, y, z);
const material = (color, extra) => new T.MeshStandardMaterial({ color, roughness: 0.65, ...extra });

function malla(geometria, color, [x, y, z], { contorno = true, ...extra } = {}) {
  const m = new T.Mesh(geometria, color.isMaterial ? color : material(color, extra));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  if (contorno) m.add(new T.LineSegments(new T.EdgesGeometry(geometria, 30), CONTORNO));
  return m;
}
const caja = (w, h, d, color, pos, extra) => malla(new T.BoxGeometry(w, h, d), color, pos, extra);
const cilindro = (r, h, color, pos, extra) => malla(new T.CylinderGeometry(r, r, h, 24), color, pos, extra);
const tubo = (puntos, r, color, extra) => malla(new T.TubeGeometry(new T.CatmullRomCurve3(puntos), 48, r, 8), color, [0, 0, 0], { contorno: false, ...extra });

function dibujo(w, h, pintar) {
  const lienzo = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = lienzo.getContext('2d');
  pintar(ctx);
  const textura = new T.CanvasTexture(lienzo);
  textura.colorSpace = T.SRGBColorSpace;
  textura.anisotropy = 8;
  return { ctx, textura };
}

// ---- Protoboard: columnas 1 a 30 y filas a-j, como en la real ----
const ALTO = 3.3; // cara superior
const PROTO = V(36, 0, 14);
const FILAS = { a: 5.5, b: 4.5, c: 3.5, d: 2.5, e: 1.5, f: -1.5, g: -2.5, h: -3.5, i: -4.5, j: -5.5, '+': 8, '-': 9, '+5': -9, '-5': -8 };
const hueco = (fila, col, y = ALTO) => V(PROTO.x + col - 15.5, y, PROTO.z + FILAS[fila]);

function protoboard() {
  const g = new T.Group();
  g.add(caja(33, ALTO, 21, '#f1f6f3', [PROTO.x, ALTO / 2, PROTO.z]));
  g.add(caja(33, 0.1, 1, '#c5d3ce', [PROTO.x, ALTO + 0.01, PROTO.z], { contorno: false }));
  for (const [z, color] of [[7.2, '#e5484d'], [9.8, '#3b82d6'], [-9.8, '#e5484d'], [-7.2, '#3b82d6']]) {
    g.add(caja(30, 0.06, 0.16, color, [PROTO.x, ALTO + 0.03, PROTO.z + z], { contorno: false }));
  }
  const lugares = [];
  for (const fila of Object.keys(FILAS)) for (let c = 1; c <= 30; c++) if (fila.length === 1 && /[a-j]/.test(fila) || c % 6) lugares.push(hueco(fila, c, ALTO + 0.02));
  const huecos = new T.InstancedMesh(new T.BoxGeometry(0.42, 0.06, 0.42), material('#4b5d59'), lugares.length);
  lugares.forEach((p, i) => huecos.setMatrixAt(i, new T.Matrix4().setPosition(p)));
  g.add(huecos);
  const { textura } = dibujo(2048, 1304, (c) => {
    c.fillStyle = '#51635f'; c.font = '600 34px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const px = (x) => ((x + 16.5) / 33) * 2048, pz = (z) => ((z + 10.5) / 21) * 1304;
    for (const col of [1, 5, 10, 15, 20, 25, 30]) for (const z of [6.4, -6.4]) c.fillText(col, px(col - 15.5), pz(z));
    for (const f of 'abcdefghij') for (const x of [-15.6, 15.6]) c.fillText(f, px(x), pz(FILAS[f]));
  });
  const letras = new T.Mesh(new T.PlaneGeometry(33, 21), new T.MeshBasicMaterial({ map: textura, transparent: true }));
  letras.rotation.x = -Math.PI / 2;
  letras.position.set(PROTO.x, ALTO + 0.05, PROTO.z);
  g.add(letras);
  return g;
}

const pata = (g, fila, col, arriba) => { const p = hueco(fila, col); g.add(tubo([V(p.x, ALTO - 0.4, p.z), V(p.x, ALTO + 0.6, p.z), arriba], 0.11, '#c9d3d2')); };

function letrero(ancho, alto, texto, tamano, color = '#eafffb') {
  const { textura } = dibujo(512, Math.round((512 * alto) / ancho), (c) => {
    c.fillStyle = color; c.font = `700 ${tamano}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(texto, 256, (256 * alto) / ancho);
  });
  return new T.Mesh(new T.PlaneGeometry(ancho, alto), new T.MeshBasicMaterial({ map: textura, transparent: true }));
}

// ---- ESP32-DevKitC V4: el orden de los pines es el de la placa ----
const ESP = V(36, 2.4, -9);
const FRENTE = ['3V3', 'EN', 'VP', 'VN', '34', '35', '32', '33', '25', '26', '27', '14', '12', 'GND', '13', 'D2', 'D3', 'CMD', '5V'];
const ATRAS = ['GND', '23', '22', 'TX', 'RX', '21', 'GND', '19', '18', '5', '17', '16', '4', '0', '2', '15', 'D1', 'D0', 'CLK'];
const pin = (nombre, lado = FRENTE) => V(ESP.x - 8 + lado.indexOf(nombre), ESP.y + 1.9, ESP.z + (lado === FRENTE ? 5 : -5));

function esp32() {
  const g = new T.Group(), { x, y, z } = ESP;
  g.add(caja(21.4, 0.6, 11, '#17302f', [x, y, z]));
  const { textura } = dibujo(2048, 1052, (c) => {
    c.fillStyle = '#eafffb'; c.font = '600 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    [[FRENTE, 0.8], [ATRAS, 0.2]].forEach(([lado, v]) => lado.forEach((t, i) => {
      c.save(); c.translate(((2.7 + i) / 21.4) * 2048, v * 1052); c.rotate(-Math.PI / 2); c.fillText(t, 0, 0); c.restore();
    }));
  });
  const letras = new T.Mesh(new T.PlaneGeometry(21.4, 11), new T.MeshBasicMaterial({ map: textura, transparent: true }));
  letras.rotation.x = -Math.PI / 2; letras.position.set(x, y + 0.32, z);
  g.add(letras);
  for (const lado of [FRENTE, ATRAS]) {
    const zp = z + (lado === FRENTE ? 5 : -5);
    g.add(caja(19, 0.9, 0.9, '#0d1918', [x + 1, y - 0.7, zp]));
    lado.forEach((_, i) => g.add(caja(0.26, 3.6, 0.26, '#d8b45a', [x - 8 + i, y + 0.1, zp], { contorno: false })));
  }
  g.add(caja(7, 1.2, 6, '#c9d3d2', [x - 5, y + 0.9, z], { metalness: 0.5, roughness: 0.35 }));
  const nombre = letrero(6, 2, 'ESP32', 130, '#22302f');
  nombre.rotation.x = -Math.PI / 2; nombre.position.set(x - 5, y + 1.53, z);
  g.add(nombre);
  g.add(caja(2, 0.12, 6, '#0d1918', [x - 9.6, y + 0.36, z])); // antena
  g.add(caja(2.4, 1.1, 3, '#c9d3d2', [x + 10, y + 0.8, z], { metalness: 0.5 })); // USB
  for (const dz of [-2.6, 2.6]) g.add(caja(1.6, 0.8, 1.2, '#0d1918', [x + 7.6, y + 0.7, z + dz]));
  g.add(caja(2, 0.5, 2, '#0d1918', [x + 2, y + 0.55, z]));
  return g;
}

function dht22() {
  const g = new T.Group(), c = hueco('d', 5.5);
  g.add(caja(5.9, 7.4, 2.7, '#f7fbfa', [c.x, ALTO + 5, c.z]));
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) g.add(caja(0.85, 0.45, 0.06, '#7f9490', [c.x - 1.72 + k * 1.15, ALTO + 3 + f * 0.9, c.z + 1.37], { contorno: false }));
  [4, 5, 6, 7].forEach((col) => pata(g, 'd', col, V(hueco('d', col).x, ALTO + 1.5, c.z)));
  g.add(resistencia(hueco('a', 5), hueco('+', 5), ['#7a4a21', '#17211f', '#f08a24', '#c9a13b']));
  return g;
}

function resistencia(desde, hasta, bandas) {
  const g = new T.Group(), y = ALTO + 1, medio = desde.clone().lerp(hasta, 0.5), dir = hasta.clone().sub(desde).normalize();
  g.add(tubo([V(desde.x, ALTO - 0.3, desde.z), V(desde.x, y, desde.z).addScaledVector(dir, 0.2), V(hasta.x, y, hasta.z).addScaledVector(dir, -0.2), V(hasta.x, ALTO - 0.3, hasta.z)], 0.1, '#c9d3d2'));
  const girar = (m) => { m.quaternion.setFromUnitVectors(V(0, 1, 0), dir); return m; };
  g.add(girar(cilindro(0.45, 2.3, '#e6cf9f', [medio.x, y, medio.z], { contorno: false })));
  bandas.forEach((color, i) => { const p = medio.clone().addScaledVector(dir, -0.8 + i * 0.5); g.add(girar(cilindro(0.47, 0.22, color, [p.x, y, p.z], { contorno: false }))); });
  return g;
}

// ---- Pantalla LCD de 16 × 2 ----
const LCD = V(0, 0, 31);
const pinLcd = (i) => V(LCD.x + 17, 1.3, LCD.z - 4 + i); // GND, VCC, SDA, SCL

function lcd() {
  const g = new T.Group(), plano = new T.Group();
  plano.position.set(LCD.x, 5.2, LCD.z); plano.rotation.x = -0.75;
  plano.add(caja(31.5, 14, 0.6, '#1c6b4f', [0, 0, 0]), caja(28, 9.6, 1.6, '#17211f', [0, 0, 0.8]));
  const cara = dibujo(1024, 300, () => {});
  const vidrio = new T.Mesh(new T.PlaneGeometry(25.6, 7.4), new T.MeshBasicMaterial({ map: cara.textura }));
  vidrio.position.z = 1.63;
  plano.add(vidrio);
  g.add(plano, caja(3, 1.2, 6, '#17302f', [LCD.x + 16, 0.6, LCD.z - 2.5]));
  g.userData.cara = cara;
  return g;
}

// ---- Casa, abierta por el frente y por arriba ----
const CASA = { x0: -58, x1: 4, z0: -24, z1: 16, alto: 15 };
const LUCES = { sala: V(-42, 12.5, 6), cuarto: V(-43, 12.5, -13), cocina: V(-11, 12.5, -4) };
const AVISO = V(-24, 11, 17.2), BISAGRA = V(-34, 0.8, 15.5);

function casa() {
  const g = new T.Group(), { x0, x1, z0, z1, alto } = CASA, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const pared = '#f1f6f3', baja = 5;
  const muro = (w, h, d, x, z, color = pared) => g.add(caja(w, h, d, color, [x, 0.8 + h / 2, z]));
  g.add(caja(x1 - x0 + 4, 0.8, z1 - z0 + 4, '#c5d3ce', [cx, 0.4, cz]));
  g.add(caja(36, 0.06, z1 - z0, '#e3c79d', [x0 + 18, 0.84, cz], { contorno: false }));
  g.add(caja(x1 - x0 - 36, 0.06, z1 - z0, '#d5e6e1', [x1 - (x1 - x0 - 36) / 2, 0.84, cz], { contorno: false }));
  muro(x1 - x0 + 1, alto, 1, cx, z0);
  muro(1, alto, z1 - z0, x0, cz);
  muro(1, baja, z1 - z0, x1, cz);
  // Frente: bajo a los lados y completo alrededor de la puerta
  muro(16, baja, 1, x0 + 8, z1); muro(8, alto, 1, -38, z1); muro(5, alto, 1, -24, z1); muro(7.5, 2, 1, -30.25, z1);
  g.children.at(-1).position.y = 0.8 + alto - 1;
  muro(25.5, baja, 1, x1 - 12.75, z1);
  // Divisiones
  muro(24, 8, 0.8, x0 + 12, -3); muro(0.8, 8, 14, -22, -17); muro(0.8, 8, 9, -22, 4.5);
  // Ventanas
  for (const [x, z, giro] of [[-42, z0 + 0.55, 0], [-10, z0 + 0.55, 0], [x0 + 0.55, 6, Math.PI / 2]]) {
    const v = caja(11, 6, 0.2, '#8fd3ea', [x, 9.5, z], { emissive: '#8fd3ea', emissiveIntensity: 0.15 });
    v.rotation.y = giro; g.add(v);
  }
  const mueble = (w, h, d, color, x, z, y = 0.86) => g.add(caja(w, h, d, color, [x, y + h / 2, z]));
  // Sala
  mueble(5, 2.6, 13, '#1fa08f', x0 + 4, 6); mueble(1.6, 5, 13, '#178576', x0 + 1.8, 6);
  mueble(6, 1.6, 6, '#8a6242', x0 + 13, 6);
  // Cuarto
  mueble(13, 2.4, 12, '#8a6242', x0 + 9, -16); mueble(12, 1.4, 11.4, '#f7fbfa', x0 + 9, -16, 3.2); mueble(8, 0.4, 11.6, '#4a8fd0', x0 + 11.2, -16, 4.55);
  mueble(2.6, 1, 7, '#dcebe7', x0 + 4.4, -16, 4.6);
  // Cocina
  mueble(22, 5, 5, '#f7fbfa', -9, z0 + 3.4); mueble(22.4, 0.5, 5.4, '#33504c', -9, z0 + 3.4, 5.86);
  mueble(5.5, 11, 5.4, '#b9c9c6', -18, z0 + 3.6);
  for (const dx of [-1.4, 1.4]) for (const dz of [-1.1, 1.1]) g.add(cilindro(0.85, 0.1, '#17211f', [-5 + dx * 1.1, 6.42, z0 + 3.4 + dz], { contorno: false }));
  mueble(9, 0.6, 7, '#8a6242', -9, 3, 5);
  for (const dx of [-3.6, 3.6]) for (const dz of [-2.6, 2.6]) mueble(0.6, 4.2, 0.6, '#6d4c32', -9 + dx, 3 + dz);
  for (const dx of [-7, 7]) mueble(3.4, 3, 3.4, '#1fa08f', -9 + dx, 3);
  return g;
}

function bombillo(centro, color, fuerza) {
  const g = new T.Group();
  const vidrio = material(color, { emissive: color, emissiveIntensity: 0, transparent: true, opacity: 0.92, roughness: 0.25 });
  g.add(malla(new T.SphereGeometry(1.15, 24, 16), vidrio, centro.toArray(), { contorno: false }));
  const luz = new T.PointLight(color, 0, 34, 1.3);
  luz.position.copy(centro).add(V(0, -1.6, 0));
  const halo = malla(new T.SphereGeometry(2.6, 24, 16), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }), centro.toArray(), { contorno: false });
  halo.castShadow = halo.receiveShadow = false;
  g.add(luz, halo);
  g.userData.prender = (si) => { vidrio.emissiveIntensity = si ? 1.7 : 0; luz.intensity = si ? fuerza : 0; halo.material.opacity = si ? 0.3 : 0; };
  return g;
}

function lampara(cuarto) {
  const c = LUCES[cuarto], g = bombillo(c, '#ffd98a', 62);
  // El LED cuelga de un brazo que sale de la pared
  const pared = { sala: V(CASA.x0, 14.6, c.z), cuarto: V(c.x, 14.6, CASA.z0), cocina: V(c.x, 14.6, CASA.z0) }[cuarto];
  g.add(tubo([pared, pared.clone().lerp(V(c.x, 14.8, c.z), 0.5), V(c.x, 14.8, c.z)], 0.2, '#33504c'), cilindro(0.16, 1.6, '#33504c', [c.x, 14, c.z], { contorno: false }));
  const pantalla = malla(new T.ConeGeometry(2.3, 1.8, 24, 1, true), '#1fa08f', [c.x, 13.6, c.z], { contorno: false });
  pantalla.material.side = T.DoubleSide;
  g.add(pantalla);
  return g;
}

function puerta() {
  const g = new T.Group(), hoja = new T.Group();
  hoja.position.copy(BISAGRA);
  hoja.add(caja(7.3, 12.8, 0.6, '#b5703c', [3.65, 6.4, 0]), malla(new T.SphereGeometry(0.4, 16, 12), '#ffd98a', [6.4, 6.2, 0.6], { contorno: false }));
  g.add(hoja);
  // Servo SG90 sobre la bisagra
  g.add(caja(2.4, 4.6, 4.4, '#3a6fd8', [BISAGRA.x - 1.6, 11, CASA.z1 + 2.6]), cilindro(0.7, 0.8, '#f7fbfa', [BISAGRA.x - 1.6, 13.7, CASA.z1 + 1.6]));
  g.userData.hoja = hoja;
  return g;
}

function nube() {
  const g = new T.Group();
  for (const [x, y, z, r] of [[0, 0, 0, 6], [-6.5, -1.6, 0.5, 4.3], [6.8, -1.3, 0, 4.8], [-2.5, 2.4, -1, 4.6], [3.4, 2, 0.4, 4.4]]) {
    const m = malla(new T.SphereGeometry(r, 32, 20), '#effffb', [x, y, z], { contorno: false, emissive: '#3fe3cb', roughness: 0.9 });
    m.scale.z = 0.8;
    m.castShadow = false;
    g.add(m);
  }
  for (let i = 0; i < 3; i++) g.add(cilindro(3, 1.5, i % 2 ? '#2ab7a4' : '#1fa08f', [0, -3.4 + i * 1.75, 5.2]));
  g.position.set(46, 38, -26);
  return g;
}

function telefono() {
  const g = new T.Group();
  g.add(caja(16, 32, 1.4, '#17211f', [0, 16.6, 0]));
  const cara = dibujo(560, 1140, () => {});
  const vidrio = new T.Mesh(new T.PlaneGeometry(14.8, 30.2), new T.MeshBasicMaterial({ map: cara.textura }));
  vidrio.position.set(0, 16.6, 0.73);
  g.add(vidrio, caja(12, 1.2, 8, '#c5d3ce', [0, 0.6, 0]));
  g.position.set(75, 0, 2); g.rotation.y = -0.3;
  g.traverse((o) => { o.castShadow = false; });
  g.userData.cara = cara;
  return g;
}

function vela() {
  const g = new T.Group(), c = V(hueco('d', 1).x - 0.6, 0, PROTO.z + 2.5);
  g.add(cilindro(1.1, 3.2, '#fff3dc', [c.x, ALTO + 1.6, c.z]), cilindro(0.09, 0.6, '#33291f', [c.x, ALTO + 3.4, c.z], { contorno: false }));
  const llama = malla(new T.SphereGeometry(0.55, 16, 12), new T.MeshBasicMaterial({ color: '#ffc35a' }), [c.x, ALTO + 4.5, c.z], { contorno: false });
  llama.scale.set(1, 2, 1);
  llama.castShadow = false;
  const luz = new T.PointLight('#ff9d3c', 0, 18, 1.5);
  luz.position.set(c.x, ALTO + 5, c.z + 1.5);
  g.add(llama);
  Object.assign(g.userData, { llama, luz });
  return g;
}

// ---- Cables: cada conexión tiene uno o varios ----
const GRIS = '#59636b';
const subir = (p, y) => V(p.x, y, p.z);
const puente = (a, b, y = 6) => [a, subir(a, y), subir(b, y), b];
const COL = { sala: 11, cuarto: 16, cocina: 21, calor: 26 };
const GPIO = { sala: '25', cuarto: '26', cocina: '27', calor: '14' };
const aLed = (id, destino, i) => ({
  tramos: [puente(pin(GPIO[id]), hueco('e', COL[id]), 7), [hueco('e', COL[id] + 3), hueco('f', COL[id] + 2, 8 + i), V(16, 9 + i * 1.4, 10 - i), ...destino]],
});
const rutas = {
  v33: { tramos: [[pin('3V3'), V(26, 8, 0), V(17.5, 7, 12), V(17.5, 6, 21), hueco('+', 1)]] },
  v5: { tramos: [puente(pin('5V'), hueco('+5', 29), 7)] },
  gnd: { tramos: [puente(pin('GND'), hueco('-5', 27), 6.4), [hueco('-5', 30), V(54.5, 6, 8), V(54.5, 6, 20), hueco('-', 30)]], colores: { 0: GRIS, 1: GRIS } },
  dhtp: { tramos: [puente(hueco('+', 4), hueco('b', 4), 5), puente(hueco('-', 7), hueco('b', 7), 5.4)], colores: { 1: GRIS } },
  dhts: { tramos: [[hueco('e', 5), hueco('g', 4, 8), V(21, 11, -4), V(28, 10, -18), subir(pin('4', ATRAS), 8), pin('4', ATRAS)]] },
  lcdp: { tramos: [[pinLcd(1), V(20, 4, 24), V(18.5, 7, 12), hueco('+5', 2)], [pinLcd(0), V(19, 4.6, 22), V(17.6, 8, 12), hueco('-5', 3)]], colores: { 1: GRIS } },
  lcds: { tramos: ['21', '22'].map((n, i) => [pinLcd(2 + i), V(16 - i, 5, 18), V(18 - i, 9, -4), V(26 - i, 9, -18), subir(pin(n, ATRAS), 8), pin(n, ATRAS)]) },
  sala: aLed('sala', [V(CASA.x1, 17, 8), V(-22, 17, 7), V(LUCES.sala.x, 16, 6), V(LUCES.sala.x, 14.6, 6)], 0),
  cuarto: aLed('cuarto', [V(CASA.x1, 18, 0), V(-22, 18, -8), V(LUCES.cuarto.x, 16, -13), V(LUCES.cuarto.x, 14.6, -13)], 1),
  cocina: aLed('cocina', [V(CASA.x1, 17, 2), V(LUCES.cocina.x, 16, -4), V(LUCES.cocina.x, 14.6, -4)], 2),
  calor: aLed('calor', [V(CASA.x1, 13, 19), V(-14, 12, 19), AVISO.clone().add(V(1, 0, 0.2))], 3),
  servo: { tramos: [[pin('13'), V(43, 12, 2), V(18, 14, 8), V(CASA.x1, 11, 21), V(-20, 9, 21), V(BISAGRA.x - 0.4, 9, CASA.z1 + 4.2)]] },
  casap: { tramos: [[hueco('+5', 9), hueco('+5', 7, 7), V(16, 9, 11), V(CASA.x1, 9, 22), V(-20, 8, 22), V(BISAGRA.x - 1.2, 8.8, CASA.z1 + 4.6)], [hueco('-5', 10), hueco('-5', 7, 6.4), V(15, 8, 13), V(CASA.x1, 8, 23), V(-20, 7, 22.6), V(BISAGRA.x - 2, 8.8, CASA.z1 + 4.6)]], colores: { 1: GRIS } },
};
const ANTENA = V(ESP.x - 9.6, ESP.y + 1, ESP.z);
const arco = (a, b, h) => new T.CatmullRomCurve3([a, a.clone().lerp(b, 0.5).add(V(0, h, 0)), b]);
const AIRE = { subida: arco(ANTENA, V(38, 35, -24), 3), app: arco(V(54, 36, -24), V(75, 32, 1), 6), orden: arco(V(72, 32, 1), V(52, 32, -24), 1), bajada: arco(V(43, 32, -23), ANTENA.clone().add(V(2, 0, 0)), -1) };

export function crearMaqueta(lienzo, { alElegir, etiquetas, margenes }) {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const render = new T.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  render.setPixelRatio(Math.min(devicePixelRatio, 2));
  render.shadowMap.enabled = true;
  render.shadowMap.type = T.PCFShadowMap;
  const escena = new T.Scene(), camara = new T.PerspectiveCamera(26, 1, 10, 1500);
  const control = new T.OrbitControls(camara, lienzo);
  Object.assign(control, { enableDamping: true, enablePan: false, enableZoom: false, maxPolarAngle: 1.45, minPolarAngle: 0.15 });
  lienzo.style.touchAction = 'pan-y'; // en celular, deslizar hacia abajo mueve la página

  escena.add(new T.HemisphereLight('#eafffb', '#2a6b66', 2.1));
  const sol = new T.DirectionalLight('#ffffff', 2.4);
  sol.position.set(45, 100, 60); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 4; sol.shadow.bias = -0.0006;
  Object.assign(sol.shadow.camera, { left: -95, right: 95, top: 70, bottom: -70, near: 1, far: 260 });
  escena.add(sol);
  const piso = new T.Mesh(new T.PlaneGeometry(500, 500), new T.ShadowMaterial({ opacity: 0.28 }));
  piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true;
  escena.add(piso);

  // Cada grupo es una pieza que se puede elegir
  const grupos = {
    protoboard: protoboard(), esp32: esp32(), dht: dht22(), lcd: lcd(), puerta: puerta(), nube: nube(), app: telefono(),
    sala: lampara('sala'), cuarto: lampara('cuarto'), cocina: lampara('cocina'), calor: bombillo(AVISO, '#ff4d4f', 60),
  };
  for (const [id, col] of Object.entries(COL)) grupos[id].add(resistencia(hueco('c', col), hueco('c', col + 3), ['#d63a3a', '#d63a3a', '#7a4a21', '#c9a13b']));
  for (const [id, g] of Object.entries(grupos)) { g.userData.id = id; escena.add(g); }
  escena.add(casa());
  const calor = vela();
  calor.visible = false;
  escena.add(calor, calor.userData.luz); // la luz va aparte: si cambia el número de luces, la escena se recompila

  const cables = {};
  for (const c of conexiones) {
    const g = new T.Group(), { tramos, colores = {} } = rutas[c.id];
    tramos.forEach((t, i) => {
      const color = colores[i] ?? c.color, m = tubo(t, 0.24, color, { transparent: true });
      m.material.userData.color = color;
      g.add(m);
    });
    g.userData.id = c.pieza;
    cables[c.id] = g;
    escena.add(g);
  }

  // Puntos de luz: los datos (celeste verdoso) y las órdenes (amarillo) que viajan
  const DATO = '#3fe3cb', ORDEN = '#ffd23f';
  const viajero = (curva, color, r = 0.75) => {
    const m = new T.Mesh(new T.SphereGeometry(r, 12, 8), new T.MeshBasicMaterial({ color }));
    m.add(new T.Mesh(new T.SphereGeometry(r * 2.1, 12, 8), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false })));
    m.userData.curva = curva;
    escena.add(m);
    return m;
  };
  const cableDht = new T.CatmullRomCurve3(rutas.dhts.tramos[0]);
  const puntos = [[cableDht, 3, 0.45, 0.4], [AIRE.subida, 3, 0.75, 0.3], [AIRE.app, 3, 0.75, 0.3]].flatMap(([curva, n, r, v]) =>
    Array.from({ length: n }, (_, i) => { const m = viajero(curva, DATO, r); Object.assign(m.userData, { fase: i / n, v }); return m; }));
  const guias = [AIRE.subida, AIRE.app].map((curva) => {
    const guia = tubo(curva.points, 0.14, new T.MeshBasicMaterial({ color: DATO, transparent: true, opacity: 0.35 }));
    guia.castShadow = false;
    escena.add(guia);
    return guia;
  });
  const ordenes = [];
  const soloSistema = [grupos.nube, grupos.app, ...guias];

  // ---- Vistas ----
  const VISTAS = {
    sistema: { mira: V(12, 15, -4), dir: V(0.1, 0.6, 1), ancho: 150, alto: 66 },
    casa: { mira: V(-26, 5, -3), dir: V(0.12, 0.85, 1), ancho: 78, alto: 50 },
    conexiones: { mira: V(35, 3, 5), dir: V(-0.02, 1.35, 0.8), ancho: 54, alto: 42 },
  };
  let vista = 'sistema', viaje = null, elegida = null, cableElegido = null, sucio = true, flujo = { sensor: false, red: false };
  let libre = { ancho: 1, alto: 1 };
  const distancia = ({ ancho, alto }) => {
    const t = Math.tan((camara.fov * Math.PI) / 360);
    return Math.max(alto / 2 / t / libre.alto, ancho / 2 / t / camara.aspect / libre.ancho);
  };
  const lugar = (v) => v.mira.clone().addScaledVector(v.dir.clone().normalize(), distancia(v));
  function irA(nombre, directo = quieto) {
    vista = nombre;
    for (const nodo of soloSistema) nodo.visible = nombre === 'sistema';
    const v = VISTAS[nombre];
    viaje = { desde: camara.position.clone(), hasta: lugar(v), miraDesde: control.target.clone(), miraHasta: v.mira.clone(), t: directo ? 1 : 0 };
    pintar();
  }
  function pintar() {
    for (const c of conexiones) {
      const conCable = conexiones.some((x) => x.pieza === elegida) && elegida !== 'protoboard';
      const fuera = cableElegido ? cableElegido !== c.id : conCable && c.pieza !== elegida;
      for (const { material: m } of cables[c.id].children) {
        m.opacity = fuera ? 0.1 : 1;
        m.emissive.set(m.userData.color);
        m.emissiveIntensity = cableElegido === c.id ? 0.55 : 0.12;
      }
    }
    puntos.forEach((p) => { p.visible = !cableElegido && (p.userData.curva === cableDht ? flujo.sensor : flujo.red && vista === 'sistema'); });
    for (const id of ['protoboard', 'esp32', 'dht', 'lcd', 'puerta', 'nube']) grupos[id].traverse((o) => {
      if (!o.isMesh || !o.material.emissive) return;
      o.material.emissive.set('#3fe3cb');
      o.material.emissiveIntensity = (id === elegida ? 0.28 : 0) + (id === 'nube' ? 0.12 : 0);
    });
    sucio = true;
  }

  // ---- Elegir una pieza ----
  const rayo = new T.Raycaster();
  let inicio = null;
  lienzo.addEventListener('pointerdown', (e) => { inicio = [e.clientX, e.clientY]; viaje = null; });
  lienzo.addEventListener('pointerup', (e) => {
    if (!inicio || Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 6) return;
    const r = lienzo.getBoundingClientRect();
    rayo.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camara);
    let tocado = rayo.intersectObjects([...Object.values(grupos).filter((g) => g.visible), ...Object.values(cables)], true)[0]?.object;
    while (tocado && !tocado.userData.id) tocado = tocado.parent;
    alElegir(tocado?.userData.id ?? null);
  });

  // ---- Lo que muestran la LCD y el teléfono ----
  function pantallas({ lcd, lectura, control, online }) {
    const { temp, hum, calent = false } = lectura ?? {}, { puerta } = control;
    const { ctx: l, textura: tl } = grupos.lcd.userData.cara;
    l.fillStyle = '#1c4fd6'; l.fillRect(0, 0, 1024, 300);
    l.fillStyle = '#eafffb'; l.font = '600 92px "Courier New", monospace'; l.textBaseline = 'middle';
    const letras = (t, y) => [...t].forEach((x, i) => l.fillText(x, 28 + i * 61, y));
    letras(lcd[0], 92);
    letras(lcd[1], 212);
    tl.needsUpdate = true;

    const { ctx: c, textura: tt } = grupos.app.userData.cara, f = (peso, t) => { c.font = `${peso} ${t}px "Hanken Grotesk", sans-serif`; };
    const fondo = (color, x, y, w, h, r = 22) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
    c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillStyle = '#1a1a2e'; c.fillRect(0, 0, 560, 1140);
    c.fillStyle = '#fff'; f(700, 42); c.fillText('Casa Inteligente', 36, 90);
    c.fillStyle = online ? '#6ee787' : '#ff8a8a'; f(500, 26); c.fillText(online ? 'ESP32 en línea' : 'ESP32 sin señal', 36, 140);
    [[36, lectura ? `${temp.toFixed(1)}°C` : '--', 'Temperatura', calent ? '#ff6b6b' : '#33405f'], [288, lectura ? `${hum.toFixed(0)}%` : '--', 'Humedad', '#33405f']].forEach(([x, valor, nombre, borde]) => {
      fondo(borde, x - 3, 187, 242, 176); fondo('#16213e', x, 190, 236, 170);
      c.fillStyle = '#fff'; f(700, 56); c.fillText(valor, x + 24, 256);
      c.fillStyle = '#aab6cc'; f(500, 26); c.fillText(calent && nombre[0] === 'T' ? 'Hace calor' : nombre, x + 24, 316);
    });
    fondo('#16213e', 36, 392, 488, 380);
    c.fillStyle = '#fff'; f(700, 34); c.fillText('Luces', 64, 440);
    [['sala', 'Sala'], ['cuarto', 'Cuarto'], ['cocina', 'Cocina']].forEach(([id, nombre], i) => {
      const y = 526 + i * 88;
      c.fillStyle = '#dfe6f3'; f(500, 32); c.fillText(nombre, 64, y);
      fondo(control[id] ? '#4caf50' : '#3a3a4a', 400, y - 26, 96, 52, 26);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(control[id] ? 470 : 426, y, 20, 0, 7); c.fill();
    });
    fondo('#16213e', 36, 800, 488, 230);
    c.fillStyle = '#fff'; f(700, 34); c.fillText('Puerta principal', 64, 850);
    fondo(puerta ? '#c94545' : '#2e7d32', 64, 896, 432, 100, 18);
    c.fillStyle = '#fff'; f(700, 32); c.textAlign = 'center'; c.fillText(puerta ? 'Cerrar puerta' : 'Abrir puerta', 280, 946);
    tt.needsUpdate = true;
    sucio = true;
  }

  // ---- Ciclo ----
  const anclas = {
    dht: hueco('d', 5.5, ALTO + 9.4), esp32: V(ESP.x + 4, ESP.y + 4, ESP.z), nube: V(46, 46, -26), app: V(75, 34, 2),
    sala: LUCES.sala.clone().add(V(0, 5, 0)), cuarto: LUCES.cuarto.clone().add(V(0, 5, 0)), cocina: LUCES.cocina.clone().add(V(0, 5, 0)), puerta: V(-30, 17, 16),
  };
  function medir() {
    const { clientWidth: w, clientHeight: h } = lienzo.parentElement;
    render.setSize(w, h, false);
    // El título y los controles tapan parte del lienzo: la maqueta se centra en lo que queda libre
    const { derecha, arriba, abajo } = margenes();
    libre = { ancho: (w - derecha) / w, alto: (h - arriba - abajo) / h };
    camara.aspect = w / h;
    camara.setViewOffset(w, h, derecha / 2, (abajo - arriba) / 2, w, h);
    irA(vista, true);
  }
  new ResizeObserver(medir).observe(lienzo.parentElement);
  medir();
  let visible = true, antes = performance.now(), abierta = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(lienzo);
  control.addEventListener('change', () => { sucio = true; });
  function cuadro(ahora) {
    requestAnimationFrame(cuadro);
    const dt = Math.min(0.05, (ahora - antes) / 1000);
    antes = ahora;
    if (!visible) return;
    if (viaje) {
      viaje.t = Math.min(1, viaje.t + dt / 0.9);
      const k = 1 - (1 - viaje.t) ** 3;
      camara.position.lerpVectors(viaje.desde, viaje.hasta, k);
      control.target.lerpVectors(viaje.miraDesde, viaje.miraHasta, k);
      if (viaje.t === 1) viaje = null;
      sucio = true;
    }
    control.update();
    const { hoja } = grupos.puerta.userData, meta = abierta ? -Math.PI / 2 : 0;
    if (hoja.rotation.y !== meta) {
      const falta = meta - hoja.rotation.y;
      hoja.rotation.y = quieto || Math.abs(falta) < 0.01 ? meta : hoja.rotation.y + falta * (1 - Math.exp(-7 * dt));
      sucio = true;
    }
    if ((flujo.sensor || flujo.red || calor.visible) && !quieto) {
      for (const p of puntos) { p.userData.fase = (p.userData.fase + dt * p.userData.v) % 1; p.position.copy(p.userData.curva.getPointAt(p.userData.fase)); }
      if (calor.visible) calor.userData.llama.scale.set(1, 2 + Math.sin(ahora / 90) * 0.2, 1);
      sucio = true;
    }
    for (const o of [...ordenes]) {
      o.t += dt / 1.1;
      if (o.t >= 1) { ordenes.splice(ordenes.indexOf(o), 1); escena.remove(o.punto); o.llego(); } else o.punto.position.copy(o.curva.getPointAt(o.t));
      sucio = true;
    }
    if (!sucio) return;
    sucio = false;
    render.render(escena, camara);
    const { clientWidth: w, clientHeight: h } = lienzo;
    for (const [id, nodo] of Object.entries(etiquetas)) {
      const p = anclas[id].clone().project(camara);
      nodo.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }
  puntos.forEach((p) => p.position.copy(p.userData.curva.getPointAt(p.userData.fase)));
  requestAnimationFrame(cuadro);

  return {
    vista: irA,
    elegir(id) { elegida = id; cableElegido = null; pintar(); },
    cable(id) { cableElegido = id; elegida = null; pintar(); },
    vela(si) { calor.visible = si; calor.userData.luz.intensity = si ? 90 : 0; sucio = true; },
    flujo(nuevo) { if (nuevo.sensor !== flujo.sensor || nuevo.red !== flujo.red) { flujo = nuevo; pintar(); } },
    luz(id, si) { grupos[id].userData.prender(si); sucio = true; },
    puerta(si) { abierta = si; },
    // Una orden sube de la app a la nube ('orden') o baja de la nube al ESP32 ('bajada')
    viajar(tramo, llego) {
      if (quieto || !visible) { setTimeout(llego, 600); return; }
      const punto = viajero(null, ORDEN, 1);
      punto.position.copy(AIRE[tramo].getPointAt(0));
      punto.visible = vista === 'sistema';
      ordenes.push({ t: 0, llego, curva: AIRE[tramo], punto });
    },
    pantallas,
  };
}
