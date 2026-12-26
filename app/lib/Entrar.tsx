import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from './supabase';

// Solo el dueño puede ver los datos y mover la casa.
export default function Entrar() {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  const entrar = async () => {
    setEnviando(true);
    const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
    setError(error ? 'No pudimos iniciar sesión. Revisa el correo, la clave y tu conexión.' : '');
    setEnviando(false);
  };

  return (
    <View style={s.root}>
      <Text style={s.titulo}>Casa Inteligente</Text>
      <Text style={s.etiqueta}>Correo</Text>
      <TextInput style={s.campo} value={correo} onChangeText={setCorreo} autoCapitalize="none"
        keyboardType="email-address" autoComplete="email" accessibilityLabel="Correo" />
      <Text style={s.etiqueta}>Clave</Text>
      <TextInput style={s.campo} value={clave} onChangeText={setClave} secureTextEntry
        autoComplete="current-password" accessibilityLabel="Clave" onSubmitEditing={entrar} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <TouchableOpacity style={[s.boton, enviando && { opacity: 0.6 }]} disabled={enviando} onPress={entrar}>
        <Text style={s.botonTxt}>{enviando ? 'Entrando…' : 'Entrar'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#1a1a2e' },
  titulo: { color: '#fff', fontSize: 26, fontWeight: 'bold', marginBottom: 24 },
  etiqueta: { color: '#ddd', marginBottom: 6 },
  campo: { color: '#fff', backgroundColor: '#16213e', borderColor: '#3a3a4a', borderWidth: 1, borderRadius: 10, padding: 14, marginBottom: 16 },
  error: { color: '#FF8A8A', marginBottom: 12 },
  boton: { backgroundColor: '#2E7D32', borderRadius: 10, padding: 16, alignItems: 'center' },
  botonTxt: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});
