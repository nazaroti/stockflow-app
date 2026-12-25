import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch, getUsuarioLogado } from '../services/api';
import { temAcessoTotal } from '@/utils/papeis';

const INTERVALO_ATUALIZACAO_MS = 60 * 1000;

/**
 * Sino de notificações do Mercado Livre — visível só para o dono e os administradores.
 * Mostra quantas vendas do ML não baixaram estoque + devoluções novas e abre a aba correspondente.
 */
export function SinoNotificacoes() {
  const [ehDono, setEhDono] = useState(false);
  const [pendentes, setPendentes] = useState(0);
  const [devolucoes, setDevolucoes] = useState(0);

  useEffect(() => {
    getUsuarioLogado().then((usuario) => setEhDono(temAcessoTotal(usuario?.papel)));
  }, []);

  const atualizar = useCallback(async () => {
    try {
      const status = await apiFetch('/ml/status');
      setPendentes(status?.pedidosPendentesVinculo ?? 0);
      setDevolucoes(status?.devolucoesNaoVistas ?? 0);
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

  const total = pendentes + devolucoes;
  const partes = [
    pendentes > 0 && `${pendentes} venda(s) do Mercado Livre com pendência`,
    devolucoes > 0 && `${devolucoes} devolução(ões) nova(s)`,
  ].filter(Boolean);
  const rotulo = partes.length ? partes.join(', ') : 'Notificações do Mercado Livre';
  // Pendência de venda é mais urgente (estoque não baixou); senão abre as devoluções
  const destino = pendentes > 0 || devolucoes === 0 ? '/vendas?aba=pendencias' : '/vendas?aba=devolucoes';

  return (
    <TouchableOpacity
      style={styles.botao}
      onPress={() => router.push(destino)}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
    >
      <Feather name="bell" size={22} color={total > 0 ? '#b1853a' : '#888'} />
      {total > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeTexto}>{total > 9 ? '9+' : total}</Text>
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
