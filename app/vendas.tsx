import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch, getUsuarioLogado } from '../services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { HistoricoVendas } from '@/components/vendas/historico-vendas';
import { PendenciasML } from '@/components/vendas/pendencias-ml';
import { DevolucoesML } from '@/components/vendas/devolucoes-ml';
import { temAcessoTotal } from '@/utils/papeis';

type Aba = 'historico' | 'pendencias' | 'devolucoes';

// Resumo devolvido por POST /api/ml/sincronizar
interface ResumoSync {
    analisados: number;
    baixado: number;
    estornado: number;
    pendente_vinculo: number;
}

type EstadoSync =
    | { tipo: 'nunca' }
    | { tipo: 'ok'; quando: Date; resumo: ResumoSync }
    | { tipo: 'erro'; quando: Date; mensagem: string };

function descreverSync(estado: EstadoSync): string {
    if (estado.tipo === 'nunca') return 'Puxe a lista para baixo (ou toque aqui) para sincronizar com o Mercado Livre.';
    const hora = estado.quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (estado.tipo === 'erro') return `Falha ao sincronizar às ${hora}: ${estado.mensagem}`;
    const { baixado, estornado, pendente_vinculo } = estado.resumo;
    const partes = [
        baixado > 0 && `${baixado} venda(s) baixada(s)`,
        estornado > 0 && `${estornado} cancelamento(s)`,
        pendente_vinculo > 0 && `${pendente_vinculo} pendente(s)`,
    ].filter(Boolean);
    return `Mercado Livre sincronizado às ${hora} · ${partes.length ? partes.join(', ') : 'nenhuma novidade'}`;
}

/**
 * Vendas (só dono e administradores): histórico de vendas do balcão e do Mercado Livre,
 * as vendas do ML que não baixaram o estoque (pendências) e as devoluções do ML
 * (conferidas e confirmadas aqui quando a peça chega).
 * Abre direto numa aba com /vendas?aba=pendencias ou ?aba=devolucoes (usado pelo sino).
 */
export default function VendasScreen() {
    const { aba: abaInicial } = useLocalSearchParams<{ aba?: string }>();
    const lerAba = (valor?: string): Aba => (valor === 'pendencias' || valor === 'devolucoes' ? valor : 'historico');
    const [aba, setAba] = useState<Aba>(lerAba(abaInicial));
    const [ehDono, setEhDono] = useState<boolean | null>(null);
    const [pendentes, setPendentes] = useState<number | null>(null);
    const [aguardando, setAguardando] = useState<number | null>(null);
    const [mostrarFiltros, setMostrarFiltros] = useState(false);
    const [estadoSync, setEstadoSync] = useState<EstadoSync>({ tipo: 'nunca' });
    const [sincronizando, setSincronizando] = useState(false);
    // Muda a cada sincronização concluída: as abas recarregam a lista quando ele muda
    const [versaoSync, setVersaoSync] = useState(0);

    // "Sincronizar agora": usado pelo gesto de puxar a lista para baixo nas duas abas.
    // Busca no ML os pedidos das últimas 48 h (só leitura) e processa os novos; depois a aba
    // recarrega a própria lista. Se o ML falhar, a lista recarrega mesmo assim com o que já está salvo.
    const syncEmAndamento = useRef<Promise<void> | null>(null);
    const sincronizarML = useCallback(() => {
        if (!syncEmAndamento.current) {
            syncEmAndamento.current = (async () => {
                setSincronizando(true);
                try {
                    const resumo: ResumoSync = await apiFetch('/ml/sincronizar', { method: 'POST', body: JSON.stringify({}) });
                    setEstadoSync({ tipo: 'ok', quando: new Date(), resumo });
                    setVersaoSync((v) => v + 1);
                } catch (err: any) {
                    if (await tratarSessaoExpirada(err)) return;
                    setEstadoSync({ tipo: 'erro', quando: new Date(), mensagem: err?.message || 'sem conexão com o servidor' });
                    setVersaoSync((v) => v + 1);
                } finally {
                    syncEmAndamento.current = null;
                    setSincronizando(false);
                }
            })();
        }
        return syncEmAndamento.current;
    }, []);

    useEffect(() => {
        getUsuarioLogado().then((usuario) => setEhDono(temAcessoTotal(usuario?.papel)));
    }, []);

    // Selos das abas logo ao abrir (cada aba atualiza o seu ao carregar)
    useEffect(() => {
        if (!ehDono) return;
        apiFetch('/ml/status')
            .then((st) => {
                setPendentes((p) => p ?? st?.pedidosPendentesVinculo ?? 0);
                setAguardando((a) => a ?? st?.devolucoesAguardando ?? 0);
            })
            .catch(() => {});
    }, [ehDono]);

    // Se a tela já estiver aberta e o sino for tocado de novo, troca para a aba pedida
    useEffect(() => {
        if (abaInicial === 'pendencias' || abaInicial === 'devolucoes') setAba(abaInicial);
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
                    <Text style={styles.emptyText}>As vendas são visíveis apenas para o dono e os administradores.</Text>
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
                            <Text style={[styles.txtAba, aba === 'pendencias' && styles.txtAbaAtiva]}>Pendências</Text>
                            {!!pendentes && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeTexto}>{pendentes > 9 ? '9+' : pendentes}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.aba, aba === 'devolucoes' && styles.abaAtiva]}
                            onPress={() => setAba('devolucoes')}
                        >
                            <Text style={[styles.txtAba, aba === 'devolucoes' && styles.txtAbaAtiva]}>Devoluções</Text>
                            {!!aguardando && (
                                <View style={styles.badge}>
                                    <Text style={styles.badgeTexto}>{aguardando > 9 ? '9+' : aguardando}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                    </View>

                    {/* Situação da última sincronização com o Mercado Livre. Tocar também sincroniza
                        (no navegador o gesto de puxar a lista não existe). */}
                    <TouchableOpacity
                        style={styles.linhaSync}
                        onPress={sincronizarML}
                        disabled={sincronizando}
                        accessibilityRole="button"
                        accessibilityLabel="Sincronizar agora com o Mercado Livre"
                    >
                        {sincronizando ? (
                            <ActivityIndicator size="small" color="#b1853a" style={{ marginRight: 6 }} />
                        ) : (
                            <Ionicons
                                name={estadoSync.tipo === 'erro' ? 'cloud-offline-outline' : 'sync-outline'}
                                size={14}
                                color={estadoSync.tipo === 'erro' ? '#c62828' : '#777'}
                                style={{ marginRight: 6 }}
                            />
                        )}
                        <Text style={[styles.txtSync, estadoSync.tipo === 'erro' && { color: '#c62828' }]} numberOfLines={2}>
                            {sincronizando ? 'Sincronizando com o Mercado Livre...' : descreverSync(estadoSync)}
                        </Text>
                    </TouchableOpacity>

                    {/* setPendentes e sincronizarML são estáveis: não provocam recarga em cada renderização */}
                    {aba === 'historico' && <HistoricoVendas mostrarFiltros={mostrarFiltros} onSincronizar={sincronizarML} versaoSync={versaoSync} />}
                    {aba === 'pendencias' && <PendenciasML onContagem={setPendentes} onSincronizar={sincronizarML} versaoSync={versaoSync} />}
                    {aba === 'devolucoes' && <DevolucoesML onContagem={setAguardando} onSincronizar={sincronizarML} versaoSync={versaoSync} />}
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
    linhaSync: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingHorizontal: 2 },
    txtSync: { flex: 1, fontSize: 11, color: '#777' },

    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 8, fontSize: 14 },
});
