import { router, Stack, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getUsuarioLogado } from '@/services/api';

export default function RootLayout() {
  const segmentos = useSegments();
  const rotaAtual = segmentos.join('/');
  const naTelaDeLogin = segmentos[0] === '(auth)';
  const [verificado, setVerificado] = useState(false);

  // Proteção de todas as telas (abas, Histórico, Vendas, Produtos…):
  // a cada troca de tela, sem usuário salvo e fora do login → manda para o login.
  useEffect(() => {
    let ativo = true;
    getUsuarioLogado().then((usuario) => {
      if (!ativo) return;
      if (!usuario && !naTelaDeLogin) {
        // A cobertura só sai quando a tela de login já estiver aberta
        router.replace('/login');
        return;
      }
      setVerificado(true);
    });
    return () => {
      ativo = false;
    };
  }, [rotaAtual, naTelaDeLogin]);

  return (
    <View style={styles.container}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>

      {/* Cobre a tela até a primeira verificação terminar, para não aparecer
          o conteúdo protegido por um instante antes do redirecionamento */}
      {!verificado && <View style={styles.cobertura} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  cobertura: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#ffffff' },
});
