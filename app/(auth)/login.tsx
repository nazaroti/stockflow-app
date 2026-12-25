// app/(auth)/login.tsx
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Alert } from '@/utils/alerta';
import { login } from '../../services/api';

export default function LoginScreen() {
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);

  const fazerLogin = async () => {
    if (!usuario || !senha) {
      Alert.alert('Atenção', 'Preencha usuário e senha.');
      return;
    }

    setCarregando(true);
    try {
      await login(usuario, senha);
      router.replace('/');
    } catch (error: any) {
      Alert.alert('Erro', error.message || 'Não foi possível fazer login');
    } finally {
      setCarregando(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container} 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.logoContainer}>
        <Text style={styles.monograma}>JAC</Text>
        <Text style={styles.marca}>PAINEL AUGUSTUS COUROS</Text>
        <View style={styles.linhaDecorativa} />
      </View>

      <View style={styles.formContainer}>
        <View style={styles.inputWrapper}>
          <Feather name="user" size={20} color="#b1853a" style={styles.icon} />
          <TextInput
            style={styles.input}
            placeholder="Usuário"
            placeholderTextColor="#888"
            value={usuario}
            onChangeText={setUsuario}
            autoCapitalize="none"
            editable={!carregando}
          />
        </View>

        <View style={styles.inputWrapper}>
          <Feather name="lock" size={20} color="#b1853a" style={styles.icon} />
          <TextInput
            style={styles.input}
            placeholder="Senha"
            placeholderTextColor="#888"
            value={senha}
            onChangeText={setSenha}
            secureTextEntry={!mostrarSenha}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!carregando}
          />
          {/* Mostrar/ocultar a senha (mesmo ícone da tela Funcionários) */}
          <TouchableOpacity
            onPress={() => setMostrarSenha((v) => !v)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
          >
            <Feather name={mostrarSenha ? 'eye-off' : 'eye'} size={20} color="#888" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity 
          style={[styles.botao, carregando && styles.botaoInativo]} 
          onPress={fazerLogin} 
          disabled={carregando}
          activeOpacity={0.8}
        >
          {carregando ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.textoBotao}>Acessar Sistema</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    justifyContent: 'center', 
    backgroundColor: '#161616', // Fundo escuro para um visual robusto
    padding: 24 
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: 48,
  },
  monograma: {
    fontSize: 72,
    fontWeight: '900',
    color: '#b1853a', // Tom caramelo/dourado remetendo ao couro
    letterSpacing: 4,
    marginBottom: 4,
  },
  marca: {
    fontSize: 14,
    color: '#a0a0a0',
    letterSpacing: 3,
    fontWeight: '600',
  },
  linhaDecorativa: {
    height: 2,
    width: 40,
    backgroundColor: '#b1853a',
    marginTop: 16,
    borderRadius: 2,
  },
  formContainer: {
    width: '100%',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#242424', // Contraste sutil com o fundo
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    marginBottom: 16,
    paddingHorizontal: 16,
    height: 56,
  },
  icon: {
    marginRight: 12,
  },
  input: { 
    flex: 1,
    fontSize: 16, 
    color: '#fff', 
    height: '100%',
  },
  botao: { 
    backgroundColor: '#b1853a', 
    borderRadius: 8, 
    height: 56,
    justifyContent: 'center',
    alignItems: 'center', 
    marginTop: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  botaoInativo: {
    backgroundColor: '#8a6830',
    opacity: 0.7,
  },
  textoBotao: { 
    color: '#fff', 
    fontSize: 16, 
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});