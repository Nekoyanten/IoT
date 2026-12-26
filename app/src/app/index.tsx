import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, TouchableOpacity, Switch, StyleSheet, ScrollView,
  ActivityIndicator, StatusBar, Alert, FlatList,
} from 'react-native';
import type { Session } from '@supabase/supabase-js';
import Entrar from '../../lib/Entrar';
import { supabase } from '../../lib/supabase';
import { predecir } from '../../lib/predict';

interface Lectura { id: number; fecha: string; temp_dht: number; humedad: number; calent: boolean }
interface Control { sala: boolean; cuarto: boolean; cocina: boolean; puerta: boolean }
type Luz = 'sala' | 'cuarto' | 'cocina';
type Tab = 'control' | 'historial' | 'prediccion';

const CONTROL_INICIAL: Control = { sala: false, cuarto: false, cocina: false, puerta: false };
const OFFLINE_MS = 40000;   // sin lecturas nuevas en 40 s = dispositivo offline
const ETIQUETAS: Record<Luz, string> = { sala: '🛋 Sala', cuarto: '🛏 Cuarto', cocina: '🍳 Cocina' };

function Barras({ datos, color }: { datos: number[]; color: string }) {
  if (datos.length === 0) return null;
  const min = Math.min(...datos), max = Math.max(...datos);
  const rango = max - min || 1;
  return (
    <View style={s.barras}>
      {datos.map((v, i) => (
        <View key={i} style={[s.barra, { height: 6 + ((v - min) / rango) * 44, backgroundColor: color }]} />
      ))}
    </View>
  );
}

export default function App() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);   // undefined = cargando
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, nueva) => setSesion(nueva));
    return () => data.subscription.unsubscribe();
  }, []);
  if (sesion === undefined) return <View style={s.center}><ActivityIndicator size="large" color="#4CAF50" /></View>;
  return sesion ? <Casa /> : <Entrar />;
}

function Casa() {
  const [lecturas, setLecturas] = useState<Lectura[]>([]);   // más reciente primero
  const [control, setControl] = useState<Control>(CONTROL_INICIAL);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('control');
  const [horizonte, setHorizonte] = useState(30);
  const [ahora, setAhora] = useState(Date.now());

  // ===== Carga inicial =====
  const cargar = useCallback(async () => {
    const [l, c] = await Promise.all([
      supabase.from('lecturas_dht11').select('*').order('fecha', { ascending: false }).limit(60),
      supabase.from('control').select('sala,cuarto,cocina,puerta').eq('id', 1).single(),
    ]);
    if (l.error || c.error) setError(l.error?.message ?? c.error?.message ?? 'Error de datos');
    else setError('');
    if (l.data) setLecturas(l.data as Lectura[]);
    if (c.data) setControl(c.data as Control);
    setCargando(false);
  }, []);

  // ===== Realtime =====
  useEffect(() => {
    cargar();
    const canal = supabase
      .channel('casa')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lecturas_dht11' },
        (p) => setLecturas(prev => [p.new as Lectura, ...prev].slice(0, 60)))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'control' },
        (p) => setControl(p.new as Control))
      .subscribe();
    const reloj = setInterval(() => setAhora(Date.now()), 5000);
    return () => { supabase.removeChannel(canal); clearInterval(reloj); };
  }, [cargar]);

  // ===== Enviar orden (optimista) =====
  const enviar = async (campo: keyof Control, valor: boolean) => {
    const previo = control;
    setControl(c => ({ ...c, [campo]: valor }));
    const { error } = await supabase.from('control').update({ [campo]: valor }).eq('id', 1);
    if (error) { setControl(previo); Alert.alert('Error', error.message); }
  };

  // ===== Derivados =====
  const ultima = lecturas[0];
  const online = !!ultima && ahora - new Date(ultima.fecha).getTime() < OFFLINE_MS;

  const prediccion = useMemo(() => {
    const serie = lecturas.slice(0, 30).reverse();
    const t = serie.map(x => ({ t: new Date(x.fecha).getTime(), v: x.temp_dht }));
    const h = serie.map(x => ({ t: new Date(x.fecha).getTime(), v: x.humedad }));
    const pt = predecir(t, horizonte), ph = predecir(h, horizonte);
    return {
      temp: pt ? { ...pt } : null,
      hum: ph ? { valor: Math.min(100, Math.max(0, ph.valor)), porHora: ph.porHora } : null,
      serieT: serie.map(x => x.temp_dht), serieH: serie.map(x => x.humedad),
    };
  }, [lecturas, horizonte]);

  const flecha = (m: number) => (Math.abs(m) < 0.2 ? '→ estable' : m > 0 ? '↗ subiendo' : '↘ bajando');

  if (cargando) return (
    <View style={s.center}><ActivityIndicator size="large" color="#4CAF50" />
      <Text style={s.gris}>Conectando con Supabase...</Text></View>
  );

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <Text style={s.titulo}>🏠 Casa Inteligente</Text>
        <Text style={{ color: online ? '#4CAF50' : '#FF6B6B', fontSize: 12 }}>
          ● {online ? 'ESP32 en línea' : 'ESP32 sin señal'}
        </Text>
      </View>

      <TouchableOpacity style={s.salir} onPress={() => supabase.auth.signOut()}>
        <Text style={s.gris}>Cerrar sesión</Text>
      </TouchableOpacity>

      <View style={s.tabs}>
        {(['control', 'historial', 'prediccion'] as Tab[]).map(t => (
          <TouchableOpacity key={t} style={[s.tab, tab === t && s.tabOn]} onPress={() => setTab(t)}>
            <Text style={[s.tabTxt, tab === t && s.tabTxtOn]}>
              {t === 'control' ? 'Control' : t === 'historial' ? 'Historial' : 'Predicción'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? <View style={s.errBox}><Text style={s.errTxt}>⚠ {error}</Text></View> : null}

      {tab === 'control' && (
        <ScrollView>
          <View style={s.fila}>
            <View style={[s.card, { borderColor: '#FF6B6B' }]}>
              <Text style={s.icono}>🌡</Text>
              <Text style={s.valor}>{ultima ? ultima.temp_dht.toFixed(1) : '--'}°C</Text>
              <Text style={s.gris}>Temperatura</Text>
              {ultima?.calent && <Text style={s.alerta}>🔥 Hace calor</Text>}
            </View>
            <View style={[s.card, { borderColor: '#4FC3F7' }]}>
              <Text style={s.icono}>💧</Text>
              <Text style={s.valor}>{ultima ? ultima.humedad.toFixed(0) : '--'}%</Text>
              <Text style={s.gris}>Humedad</Text>
            </View>
          </View>

          <View style={s.seccion}>
            <Text style={s.seccionTit}>💡 Luces</Text>
            {(Object.keys(ETIQUETAS) as Luz[]).map(l => (
              <View key={l} style={s.filaCtl}>
                <Text style={s.ctlTxt}>{ETIQUETAS[l]}</Text>
                <Switch value={control[l]} onValueChange={v => enviar(l, v)}
                  trackColor={{ false: '#3a3a4a', true: '#4CAF50' }} thumbColor={control[l] ? '#fff' : '#888'} />
              </View>
            ))}
          </View>

          <View style={s.seccion}>
            <Text style={s.seccionTit}>🚪 Puerta principal</Text>
            <TouchableOpacity style={[s.btn, { backgroundColor: control.puerta ? '#FF6B6B' : '#4CAF50' }]}
              onPress={() => enviar('puerta', !control.puerta)}>
              <Text style={s.btnTxt}>{control.puerta ? '🔓 Cerrar puerta' : '🔒 Abrir puerta'}</Text>
            </TouchableOpacity>
            <Text style={[s.gris, { textAlign: 'center', marginTop: 8 }]}>
              Estado: {control.puerta ? 'Abierta' : 'Cerrada'}
            </Text>
          </View>
        </ScrollView>
      )}

      {tab === 'historial' && (
        <FlatList
          data={lecturas}
          keyExtractor={i => String(i.id)}
          contentContainerStyle={{ padding: 16 }}
          ListHeaderComponent={<Text style={s.seccionTit}>📊 Últimas {lecturas.length} lecturas</Text>}
          renderItem={({ item }) => (
            <View style={s.lectura}>
              <Text style={s.fecha}>{new Date(item.fecha).toLocaleString()}</Text>
              <Text style={s.dato}>🌡 {item.temp_dht.toFixed(1)}°C   💧 {item.humedad.toFixed(0)}%{item.calent ? '   🔥' : ''}</Text>
            </View>
          )}
          ListEmptyComponent={<Text style={[s.gris, { textAlign: 'center', marginTop: 40 }]}>Sin datos aún</Text>}
        />
      )}

      {tab === 'prediccion' && (
        <ScrollView>
          <View style={s.seccion}>
            <Text style={s.seccionTit}>🔮 Predicción (tendencia lineal)</Text>
            <View style={s.fila2}>
              {[15, 30, 60].map(m => (
                <TouchableOpacity key={m} style={[s.chip, horizonte === m && s.chipOn]} onPress={() => setHorizonte(m)}>
                  <Text style={{ color: horizonte === m ? '#fff' : '#aaa' }}>+{m} min</Text>
                </TouchableOpacity>
              ))}
            </View>

            {prediccion.temp && prediccion.hum ? (
              <>
                <Text style={s.predTxt}>🌡 {prediccion.temp.valor.toFixed(1)}°C  <Text style={s.gris}>{flecha(prediccion.temp.porHora)}</Text></Text>
                <Barras datos={prediccion.serieT} color="#FF6B6B" />
                <Text style={[s.predTxt, { marginTop: 16 }]}>💧 {prediccion.hum.valor.toFixed(0)}%  <Text style={s.gris}>{flecha(prediccion.hum.porHora)}</Text></Text>
                <Barras datos={prediccion.serieH} color="#4FC3F7" />
                <Text style={[s.gris, { marginTop: 12, fontSize: 11 }]}>
                  Basada en las últimas {Math.min(30, lecturas.length)} lecturas. Es una tendencia, no un pronóstico exacto.
                </Text>
              </>
            ) : (
              <Text style={s.gris}>Se necesitan al menos 5 lecturas para predecir.</Text>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#1a1a2e' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1a1a2e' },
  gris: { color: '#aaa', fontSize: 12, marginTop: 2 },
  header: { padding: 20, paddingTop: 50, backgroundColor: '#16213e', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  titulo: { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  salir: { paddingHorizontal: 20, paddingBottom: 10, backgroundColor: '#16213e' },
  tabs: { flexDirection: 'row', backgroundColor: '#16213e', borderBottomWidth: 1, borderBottomColor: '#2a2a3e' },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabOn: { borderBottomWidth: 2, borderBottomColor: '#4CAF50' },
  tabTxt: { color: '#888', fontSize: 14 },
  tabTxtOn: { color: '#4CAF50', fontWeight: 'bold' },
  errBox: { margin: 12, padding: 10, backgroundColor: '#FF6B6B22', borderRadius: 8, borderWidth: 1, borderColor: '#FF6B6B' },
  errTxt: { color: '#FF6B6B', fontSize: 13 },
  fila: { flexDirection: 'row', margin: 16, gap: 12 },
  card: { flex: 1, backgroundColor: '#16213e', borderRadius: 12, padding: 16, alignItems: 'center', borderWidth: 1 },
  icono: { fontSize: 26 },
  valor: { fontSize: 26, fontWeight: 'bold', color: '#fff', marginTop: 4 },
  alerta: { marginTop: 6, fontSize: 11, color: '#FF6B6B', fontWeight: 'bold' },
  seccion: { margin: 16, marginTop: 0, backgroundColor: '#16213e', borderRadius: 12, padding: 16 },
  seccionTit: { fontSize: 16, fontWeight: 'bold', color: '#fff', marginBottom: 12 },
  filaCtl: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2a2a3e' },
  ctlTxt: { fontSize: 15, color: '#ddd' },
  btn: { borderRadius: 10, padding: 16, alignItems: 'center', marginTop: 8 },
  btnTxt: { fontSize: 16, fontWeight: 'bold', color: '#fff' },
  lectura: { backgroundColor: '#16213e', borderRadius: 8, padding: 12, marginBottom: 8 },
  fecha: { color: '#aaa', fontSize: 11, marginBottom: 4 },
  dato: { color: '#fff', fontSize: 14 },
  fila2: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: '#3a3a4a' },
  chipOn: { backgroundColor: '#4CAF50', borderColor: '#4CAF50' },
  predTxt: { fontSize: 22, color: '#fff', fontWeight: 'bold', marginBottom: 8 },
  barras: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 56 },
  barra: { flex: 1, borderRadius: 2 },
});
