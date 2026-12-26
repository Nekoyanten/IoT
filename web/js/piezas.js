// Qué es cada pieza y cómo se conecta. Lo usan la maqueta y la documentación.
const LUZ = 'LED con resistencia de 220 Ω. Se maneja desde la app.';
export const piezas = {
  dht: { nombre: 'DHT22', texto: 'Mide temperatura y humedad. El ESP32 lo lee cada 3 segundos.', pines: '3V3, GPIO 4 y GND' },
  esp32: { nombre: 'ESP32', texto: 'El cerebro de la casa. Lee el sensor, consulta las órdenes cada 3 segundos y sube una lectura cada 10, todo por wifi.', pines: 'Antena a la izquierda, USB a la derecha' },
  lcd: { nombre: 'Pantalla LCD', texto: 'Muestra temperatura, humedad, estado de la puerta y dirección de red sin abrir la app.', pines: '5V, GND, SDA en GPIO 21 y SCL en GPIO 22' },
  sala: { nombre: 'Luz de la sala', texto: LUZ, pines: 'GPIO 25' },
  cuarto: { nombre: 'Luz del cuarto', texto: LUZ, pines: 'GPIO 26' },
  cocina: { nombre: 'Luz de la cocina', texto: LUZ, pines: 'GPIO 27' },
  calor: { nombre: 'Aviso de calor', texto: 'Se enciende al pasar de 32 °C y se apaga al bajar de 31 °C. Esa diferencia evita que parpadee.', pines: 'GPIO 14' },
  puerta: { nombre: 'Puerta', texto: 'Un servomotor la abre a 90 grados y la cierra. Solo se mueve cuando cambia la orden.', pines: 'GPIO 13, 5V y GND' },
  protoboard: { nombre: 'Protoboard', texto: 'Une las piezas sin soldar. Una línea reparte 3,3 V para el sensor; la otra, 5 V para la pantalla y el servo.', pines: '3V3, 5V y GND del ESP32' },
  nube: { nombre: 'Supabase', texto: 'Base de datos en internet. Guarda las lecturas y las órdenes, y avisa a la app al instante cuando algo cambia.', pines: 'HTTPS' },
  app: { nombre: 'App móvil', texto: 'Hecha con Expo. Muestra los datos en vivo, el historial y una tendencia. También maneja las luces y la puerta.', pines: 'Internet' },
};

const R = '#ff5a4f', G = '#59636b';
// Una conexión puede tener varios cables: antes y después de una resistencia, por ejemplo.
export const conexiones = [
  { id: 'v33', de: 'ESP32 3V3', a: 'Línea roja delantera', color: R, tono: 'Rojo', para: 'Alimenta el sensor', pieza: 'protoboard' },
  { id: 'v5', de: 'ESP32 5V', a: 'Línea roja trasera', color: R, tono: 'Rojo', para: 'Alimenta pantalla y servo', pieza: 'protoboard' },
  { id: 'gnd', de: 'ESP32 GND', a: 'Las dos líneas azules', color: G, tono: 'Gris', para: 'Tierra común', pieza: 'protoboard' },
  { id: 'dhtp', de: 'DHT22, pines 1 y 4', a: '3V3 y GND', color: R, tono: 'Rojo y gris', para: 'Alimentación del sensor', pieza: 'dht' },
  { id: 'dhts', de: 'DHT22, pin 2', a: 'GPIO 4', color: '#ffd23f', tono: 'Amarillo', para: 'Datos. Lleva una resistencia de 10 kΩ a 3V3', pieza: 'dht' },
  { id: 'lcdp', de: 'LCD VCC y GND', a: '5V y GND', color: R, tono: 'Rojo y gris', para: 'Alimentación de la pantalla', pieza: 'lcd' },
  { id: 'lcds', de: 'LCD SDA y SCL', a: 'GPIO 21 y 22', color: '#5bb8ff', tono: 'Celeste', para: 'Texto de la pantalla (I²C)', pieza: 'lcd' },
  { id: 'sala', de: 'GPIO 25', a: 'LED de la sala', color: '#ffb14a', tono: 'Naranja', para: 'Luz, con 220 Ω', pieza: 'sala' },
  { id: 'cuarto', de: 'GPIO 26', a: 'LED del cuarto', color: '#c79bff', tono: 'Lila', para: 'Luz, con 220 Ω', pieza: 'cuarto' },
  { id: 'cocina', de: 'GPIO 27', a: 'LED de la cocina', color: '#6ee787', tono: 'Verde', para: 'Luz, con 220 Ω', pieza: 'cocina' },
  { id: 'calor', de: 'GPIO 14', a: 'LED de aviso', color: '#ff7ab0', tono: 'Rosado', para: 'Aviso de calor, con 220 Ω', pieza: 'calor' },
  { id: 'servo', de: 'GPIO 13', a: 'Servo de la puerta', color: '#f4f4f4', tono: 'Blanco', para: 'Posición de la puerta', pieza: 'puerta' },
  { id: 'casap', de: '5V y GND', a: 'Servo y luces', color: R, tono: 'Rojo y gris', para: 'Fuerza del servo y tierra de las luces', pieza: 'puerta' },
];
