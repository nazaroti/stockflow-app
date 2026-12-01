import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch, getUsuarioLogado } from '../services/api';

const INTERVALO_ATUALIZACAO_MS = 60 * 1000;

/**
 * Sino de notificações do Mercado Livre — visível só para o dono.
 * Mostra quantas vendas do ML não baixaram estoque e abre a tela de pendências.
 */
export function SinoNotificacoes() {
  const [ehDono, setEhDono] = useState(false);
  const [pendentes, setPendentes] = useState(0);

  useEffect(() => {
    getUsuarioLogado().then((usuario) => setEhDono(usuario?.papel === 'dono'));
  }, []);

  const atualizar = useCallback(async () => {
    try {
      const status = await apiFetch('/ml/status');
      setPendentes(status?.pedidosPendentesVinculo ?? 0);
    } catch {
      // Falha silenciosa: o sino é só um indicador; a tela principal já trata sessão/erros
    }
  }, []);

  // Atualiza ao voltar para a tela e a cada minuto enquanto ela estiver aberta
  useFocusEffect(
    useCallback(() => {
      if (!ehDono) return;
      atualizar();
      const timer = setInterval(atualizar, INTERVALO_ATUALIZACAO_MS);
      return () => clearInterval(timer);
    }, [ehDono, atualizar])
  );

  if (!ehDono) return null;

  const rotulo =
    pendentes > 0
      ? `${pendentes} venda(s) do Mercado Livre com pendência`
      : 'Notificações do Mercado Livre';

  return (
    <TouchableOpacity
      style={styles.botao}
      onPress={() => router.push('/vendas?aba=pendencias')}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
    >
      <Feather name="bell" size={22} color={pendentes > 0 ? '#b1853a' : '#888'} />
      {pendentes > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>{pendentes > 9 ? '9+' : pendentes}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  botao: { padding: 4 },
  badge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#d32f2f',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  badgeTexto: { color: '#ffffff', fontSize: 10, fontWeight: 'bold' },
});
