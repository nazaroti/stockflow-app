import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getUsuarioLogado } from '../services/api';
import { HistoricoVendas } from '@/components/vendas/historico-vendas';
import { PendenciasML } from '@/components/vendas/pendencias-ml';

type Aba = 'historico' | 'pendencias';

/**
 * Vendas (só o dono): histórico de vendas do balcão e do Mercado Livre,
 * e as vendas do ML que não baixaram o estoque (pendências).
 * Abre direto nas pendências com /vendas?aba=pendencias (usado pelo sino).
 */
export default function VendasScreen() {
    const { aba: abaInicial } = useLocalSearchParams<{ aba?: string }>();
    const [aba, setAba] = useState<Aba>(abaInicial === 'pendencias' ? 'pendencias' : 'historico');
    const [ehDono, setEhDono] = useState<boolean | null>(null);
    const [pendentes, setPendentes] = useState<number | null>(null);
    const [mostrarFiltros, setMostrarFiltros] = useState(false);

    useEffect(() => {
        getUsuarioLogado().then((usuario) => setEhDono(usuario?.papel === 'dono'));
    }, []);

    // Se a tela já estiver aberta e o sino for tocado de novo, troca para pendências
    useEffect(() => {
        if (abaInicial === 'pendencias') setAba('pendencias');
    }, [abaInicial]);

    return (
        <View style={styles.container}>
            <View style={styles.headerTop}>
                <TouchableOpacity style={styles.btnVoltar} onPress={() => router.back()}>
                    <Ionicons name="arrow-back-outline" size={20} color="#121212" style={{ marginRight: 5 }} />
                    <Text style={styles.txtVoltar}>Voltar</Text>
                </TouchableOpacity>

                {/* Botão de filtros (mesmo do Histórico de Produção), só na aba Histórico */}
                {ehDono && aba === 'historico' && (
                    <TouchableOpacity style={styles.btnAcaoFiltro} onPress={() => setMostrarFiltros((v) => !v)}>
                        <Ionicons name={mostrarFiltros ? 'close-outline' : 'options-outline'} size={20} color="#121212" />
                    </TouchableOpacity>
                )}
            </View>

            <Text style={styles.titulo}>Vendas</Text>

            {ehDono === null ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#b1853a" />
                </View>
            ) : !ehDono ? (
                <View style={styles.centerContainer}>
                    <Ionicons name="lock-closed-outline" size={40} color="#999" />
                    <Text style={styles.emptyText}>As vendas são visíveis apenas para o dono.</Text>
                </View>
            ) : (
                <>
                    <View style={styles.abas}>
                        <TouchableOpacity
                            style={[styles.aba, aba === 'historico' && styles.abaAtiva]}
                            onPress={() => setAba('historico')}
                        >
                            <Text style={[styles.txtAba, aba === 'historico' && styles.txtAbaAtiva]}>Histórico</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.aba, aba === 'pendencias' && styles.abaAtiva]}
                            onPress={() => setAba('pendencias')}
                        >
                            <Text style={[styles.txtAba, aba === 'pendencias' && styles.txtAbaAtiva]}>Pendências ML</Text>
                            {!!pendentes && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeTexto}>{pendentes > 9 ? '9+' : pendentes}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                    </View>

                    {/* setPendentes é estável: não provoca recarga em cada renderização */}
                    {aba === 'historico' ? <HistoricoVendas mostrarFiltros={mostrarFiltros} /> : <PendenciasML onContagem={setPendentes} />}
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', paddingHorizontal: 16, paddingTop: 50 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    btnVoltar: { paddingVertical: 5, flexDirection: 'row', alignItems: 'center' },
    txtVoltar: { color: '#050505', fontSize: 16, fontWeight: '500' },
    btnAcaoFiltro: { backgroundColor: '#FFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5EA' },
    titulo: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 12 },

    abas: { flexDirection: 'row', backgroundColor: '#E9E9EE', borderRadius: 10, padding: 3, marginBottom: 12 },
    aba: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 9, borderRadius: 8 },
    abaAtiva: { backgroundColor: '#FFF', elevation: 1, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
    txtAba: { fontSize: 14, fontWeight: '600', color: '#666' },
    txtAbaAtiva: { color: '#121212' },
    badge: { marginLeft: 6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#d32f2f', alignItems: 'center', justifyContent: 'center' },
    badgeTexto: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },

    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 8, fontSize: 14 },
});
