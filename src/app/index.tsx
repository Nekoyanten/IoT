import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert, FlatList,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text, TouchableOpacity,
  View
} from 'react-native';
import { supabase } from '../../lib/supabase';

// ===== CONFIG =====
const ESP32_IP = 'http://192.168.101.79';
// ===== TIPOS =====
interface EstadoESP32 {
  temp: number;
  hum:  number;
  sala:   boolean;
  cuarto: boolean;
  cocina: boolean;
  puerta: boolean;
  calent: boolean;
}

interface Lectura {
  id:       number;
  fecha:    string;
  temp_dht: number;
  humedad:  number;
  calent:   boolean;
}

// ===== APP =====
export default function App() {
  const [estado,    setEstado]    = useState<EstadoESP32 | null>(null);
  const [historial, setHistorial] = useState<Lectura[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error,     setError]     = useState('');
  const [tab,       setTab]       = useState<'control' | 'historial'>('control');

  // ===== LEER ESP32 =====
  const fetchEstado = useCallback(async () => {
    try {
      const res  = await fetch(`${ESP32_IP}/estado`, {
        signal: AbortSignal.timeout(3000)
      });
      const data: EstadoESP32 = await res.json();
      setEstado(data);
      setError('');

      // Guardar en Supabase automáticamente
      await guardarSupabase(data);

    } catch {
      setError('Sin conexión con ESP32');
    } finally {
      setLoading(false);
    }
  }, []);

  // ===== GUARDAR EN SUPABASE =====
  const guardarSupabase = async (data: EstadoESP32) => {
    setGuardando(true);
    try {
      await supabase.from('lecturas_dht11').insert({
        temp_dht: data.temp,
        humedad:  data.hum,
        calent:   data.calent,
      });
    } catch (e) {
      console.warn('Supabase error:', e);
    } finally {
      setGuardando(false);
    }
  };

  // ===== LEER HISTORIAL SUPABASE =====
  const fetchHistorial = useCallback(async () => {
  const { data, error } = await supabase
  .from('lecturas_dht11')
  .select('*')
  .order('id', { ascending: false })
  .limit(20);

  console.log('Historial data:', data);
  console.log('Historial error:', error);

  if (!error && data) setHistorial(data);
}, []);

  // ===== AUTO REFRESH =====
  useEffect(() => {
    fetchEstado();
    const interval = setInterval(() => {
      fetchEstado();
      if (tab === 'historial') fetchHistorial();
    }, 5000);
    return () => clearInterval(interval);
  }, [fetchEstado, tab]);

  useEffect(() => {
    if (tab === 'historial') fetchHistorial();
  }, [tab]);

  // ===== CONTROLAR LUZ =====
  const toggleLuz = async (hab: 'sala' | 'cuarto' | 'cocina') => {
    if (!estado) return;
    const val = !estado[hab];
    try {
      await fetch(`${ESP32_IP}/luces`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ [hab]: val }),
      });
      setEstado(prev => prev ? { ...prev, [hab]: val } : prev);
    } catch {
      Alert.alert('Error', 'No se pudo controlar la luz');
    }
  };

  // ===== CONTROLAR PUERTA =====
  const togglePuerta = async () => {
    if (!estado) return;
    const abrir = !estado.puerta;
    try {
      await fetch(`${ESP32_IP}/puerta`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ abrir }),
      });
      setEstado(prev => prev ? { ...prev, puerta: abrir } : prev);
    } catch {
      Alert.alert('Error', 'No se pudo controlar la puerta');
    }
  };

  // ===== LOADING =====
  if (loading) return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color="#4CAF50" />
      <Text style={styles.loadingText}>Conectando con ESP32...</Text>
    </View>
  );

  // ===== RENDER =====
  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#1a1a2e" />

      {/* HEADER */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🏠 Casa Inteligente</Text>
        <View style={styles.headerRight}>
          {guardando && <ActivityIndicator size="small" color="#4CAF50" style={{ marginRight: 8 }} />}
          <Text style={styles.headerSub}>{ESP32_IP}</Text>
        </View>
      </View>

      {/* TABS */}
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, tab === 'control'   && styles.tabActive]}
          onPress={() => setTab('control')}
        >
          <Text style={[styles.tabText, tab === 'control'   && styles.tabTextActive]}>Control</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'historial' && styles.tabActive]}
          onPress={() => setTab('historial')}
        >
          <Text style={[styles.tabText, tab === 'historial' && styles.tabTextActive]}>Historial</Text>
        </TouchableOpacity>
      </View>

      {/* ERROR */}
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>⚠ {error}</Text>
        </View>
      ) : null}

      {/* TAB CONTROL */}
      {tab === 'control' && (
        <ScrollView>
          {/* SENSORES */}
          <View style={styles.sensorRow}>
            <View style={[styles.sensorCard, { borderColor: '#FF6B6B' }]}>
              <Text style={styles.sensorIcon}>🌡</Text>
              <Text style={styles.sensorVal}>{estado?.temp.toFixed(1)}°C</Text>
              <Text style={styles.sensorLabel}>Temperatura</Text>
              {estado?.calent && (
                <Text style={styles.alertBadge}>🔥 Calentador ON</Text>
              )}
            </View>
            <View style={[styles.sensorCard, { borderColor: '#4FC3F7' }]}>
              <Text style={styles.sensorIcon}>💧</Text>
              <Text style={styles.sensorVal}>{estado?.hum.toFixed(0)}%</Text>
              <Text style={styles.sensorLabel}>Humedad</Text>
            </View>
          </View>

          {/* LUCES */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>💡 Luces</Text>
            {(['sala', 'cuarto', 'cocina'] as const).map(hab => (
              <View key={hab} style={styles.controlRow}>
                <Text style={styles.controlLabel}>
                  {hab === 'sala' ? '🛋 Sala' : hab === 'cuarto' ? '🛏 Cuarto' : '🍳 Cocina'}
                </Text>
                <Switch
                  value={estado?.[hab] ?? false}
                  onValueChange={() => toggleLuz(hab)}
                  trackColor={{ false: '#3a3a4a', true: '#4CAF50' }}
                  thumbColor={estado?.[hab] ? '#fff' : '#888'}
                />
              </View>
            ))}
          </View>

          {/* PUERTA */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🚪 Puerta Principal</Text>
            <TouchableOpacity
              style={[styles.puertaBtn, { backgroundColor: estado?.puerta ? '#FF6B6B' : '#4CAF50' }]}
              onPress={togglePuerta}
            >
              <Text style={styles.puertaBtnText}>
                {estado?.puerta ? '🔓 Cerrar Puerta' : '🔒 Abrir Puerta'}
              </Text>
            </TouchableOpacity>
            <Text style={styles.puertaEstado}>
              Estado: {estado?.puerta ? 'Abierta' : 'Cerrada'}
            </Text>
          </View>

          {/* REFRESH */}
          <TouchableOpacity style={styles.refreshBtn} onPress={fetchEstado}>
            <Text style={styles.refreshText}>↻ Actualizar ahora</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* TAB HISTORIAL */}
      {tab === 'historial' && (
        <FlatList
          data={historial}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={{ padding: 16 }}
          ListHeaderComponent={
            <Text style={styles.sectionTitle}> Últimas 20 lecturas</Text>
          }
          renderItem={({ item }) => {
            console.log('Item:', item); // ver qué llega
            return (
              <View style={styles.lecturaRow}>
                <View>
                  <Text style={styles.lecturaFecha}>
                    {new Date(item.fecha).toLocaleString()}
                  </Text>
                  <Text style={styles.lecturaDatos}>
                    🌡 {item.temp_dht}°C  💧 {item.humedad}%
                    {item.calent ? '  🔥' : ''}
                  </Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Sin datos aún</Text>
          }
        />
      )}
    </View>
  );
}

// ===== ESTILOS =====
const styles = StyleSheet.create({
  root:            { flex: 1, backgroundColor: '#1a1a2e' },
  center:          { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1a1a2e' },
  loadingText:     { color: '#aaa', marginTop: 12 },
  header:          { padding: 20, paddingTop: 50, backgroundColor: '#16213e', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerTitle:     { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  headerRight:     { flexDirection: 'row', alignItems: 'center' },
  headerSub:       { fontSize: 11, color: '#4CAF50' },
  tabs:            { flexDirection: 'row', backgroundColor: '#16213e', borderBottomWidth: 1, borderBottomColor: '#2a2a3e' },
  tab:             { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive:       { borderBottomWidth: 2, borderBottomColor: '#4CAF50' },
  tabText:         { color: '#888', fontSize: 14 },
  tabTextActive:   { color: '#4CAF50', fontWeight: 'bold' },
  errorBox:        { margin: 12, padding: 10, backgroundColor: '#FF6B6B22', borderRadius: 8, borderWidth: 1, borderColor: '#FF6B6B' },
  errorText:       { color: '#FF6B6B', fontSize: 13 },
  sensorRow:       { flexDirection: 'row', margin: 16, gap: 12 },
  sensorCard:      { flex: 1, backgroundColor: '#16213e', borderRadius: 12, padding: 16, alignItems: 'center', borderWidth: 1 },
  sensorIcon:      { fontSize: 26 },
  sensorVal:       { fontSize: 26, fontWeight: 'bold', color: '#fff', marginTop: 4 },
  sensorLabel:     { fontSize: 12, color: '#aaa', marginTop: 2 },
  alertBadge:      { marginTop: 6, fontSize: 11, color: '#FF6B6B', fontWeight: 'bold' },
  section:         { margin: 16, backgroundColor: '#16213e', borderRadius: 12, padding: 16 },
  sectionTitle:    { fontSize: 16, fontWeight: 'bold', color: '#fff', marginBottom: 12 },
  controlRow:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#2a2a3e' },
  controlLabel:    { fontSize: 15, color: '#ddd' },
  puertaBtn:       { borderRadius: 10, padding: 16, alignItems: 'center', marginTop: 8 },
  puertaBtnText:   { fontSize: 16, fontWeight: 'bold', color: '#fff' },
  puertaEstado:    { textAlign: 'center', color: '#aaa', marginTop: 8, fontSize: 13 },
  refreshBtn:      { margin: 16, padding: 14, backgroundColor: '#16213e', borderRadius: 10, alignItems: 'center', marginBottom: 40 },
  refreshText:     { color: '#4CAF50', fontSize: 14 },
  lecturaRow:      { backgroundColor: '#16213e', borderRadius: 8, padding: 12, marginBottom: 8 },
  lecturaFecha:    { color: '#aaa', fontSize: 11, marginBottom: 4 },
  lecturaDatos:    { color: '#fff', fontSize: 14 },
  emptyText:       { color: '#aaa', textAlign: 'center', marginTop: 40 },
});