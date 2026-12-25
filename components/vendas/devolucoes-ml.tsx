import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { apiFetch } from '@/services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { Alert } from '@/utils/alerta';

// ---------- Tipos (formato de GET /api/ml/devolucoes) ----------
type EstadoDevolucao = 'aberta' | 'recebida' | 'defeito' | 'sem_mudanca';

interface ItemDevolvido {
    order_id: number | string;
    item_id: string | null;
    qtd: number | null;
    sku: string | null;
    cor: string | null;
    tamanho: string | null;
}

interface Devolucao {
    claim_id: string;
    order_id: string | null;
    estado: EstadoDevolucao;
    status_ml: string | null;
    ml_entregue: boolean;
    motivo: string | null;
    itens: ItemDevolvido[] | null;
    vista: boolean;
    confirmada_em: string | null;
    confirmada_por: string | null;
    criado_em: string;
    atualizado_em: string;
}

const VISUAL: Record<EstadoDevolucao, { titulo: string; cor: string; fundo: string; icone: keyof typeof Ionicons.glyphMap }> = {
    aberta: { titulo: 'Aguardando a peça chegar', cor: '#b26a00', fundo: '#FFF4E5', icone: 'time-outline' },
    recebida: { titulo: 'Recebida — voltou ao estoque', cor: '#2e7d32', fundo: '#E8F5E9', icone: 'checkmark-circle-outline' },
    defeito: { titulo: 'Chegou com defeito — fora do estoque', cor: '#c62828', fundo: '#FDECEA', icone: 'close-circle-outline' },
    sem_mudanca: { titulo: 'Encerrada sem mexer no estoque', cor: '#666', fundo: '#F0F0F2', icone: 'remove-circle-outline' },
};

function formatarData(iso?: string | null) {
    if (!iso) return '';
    const data = new Date(iso);
    return Number.isNaN(data.getTime())
        ? ''
        : data.toLocaleDateString('pt-BR') + ' ' + data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function descreverProduto(item: ItemDevolvido) {
    return item.sku ? [item.sku, item.cor, item.tamanho].filter(Boolean).join(' · ') : item.item_id || 'Item do anúncio';
}

// Texto usado na busca: pedido, SKU, cor e tamanho
function textoDeBusca(d: Devolucao) {
    const itens = (d.itens ?? []).map((i) => `${i.sku ?? ''} ${i.cor ?? ''} ${i.tamanho ?? ''} ${i.item_id ?? ''}`).join(' ');
    return `${d.order_id ?? ''} ${d.claim_id} ${itens}`.toLowerCase();
}

/**
 * Devoluções do Mercado Livre (aba de Vendas: só dono e administradores).
 * Quando a peça chega na fábrica, confere-se aqui e confirma-se:
 * "Chegou OK" (volta ao estoque) ou "Com defeito" (não entra no estoque).
 * Ao abrir, marca as novas como vistas (some o aviso do sino).
 * onContagem: quantas aguardam chegada (selo da aba). onSincronizar: gesto de puxar.
 */
export function DevolucoesML({ onContagem, onSincronizar, versaoSync = 0 }: {
    onContagem?: (n: number) => void;
    onSincronizar?: () => Promise<void>;
    versaoSync?: number;
}) {
    const [devolucoes, setDevolucoes] = useState<Devolucao[]>([]);
    const [novas, setNovas] = useState<Set<string>>(new Set());
    const [busca, setBusca] = useState('');
    const [loading, setLoading] = useState(true);
    const [atualizando, setAtualizando] = useState(false);
    const [confirmando, setConfirmando] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const buscar = useCallback(async () => {
        try {
            setError(null);
            const dados: Devolucao[] = (await apiFetch('/ml/devolucoes')) ?? [];
            setDevolucoes(dados);
            onContagem?.(dados.filter((d) => d.estado === 'aberta').length);
            // Destaca as novas nesta visita e marca só elas como vistas
            const naoVistas = dados.filter((d) => !d.vista).map((d) => String(d.claim_id));
            setNovas(new Set(naoVistas));
            if (naoVistas.length > 0) {
                apiFetch('/ml/devolucoes/vistas', { method: 'POST', body: JSON.stringify({ claim_ids: naoVistas }) }).catch(() => {});
            }
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            setError(err?.message || 'Erro de conexão.');
        } finally {
            setLoading(false);
        }
    }, [onContagem]);

    useFocusEffect(
        useCallback(() => {
            buscar();
        }, [buscar])
    );

    // Recarrega quando uma sincronização com o ML termina (gesto de puxar ou linha de status)
    useEffect(() => {
        if (versaoSync > 0) buscar();
    }, [versaoSync, buscar]);

    // Puxar para baixo = "Sincronizar agora" com o Mercado Livre (a recarga vem pelo versaoSync)
    const puxarParaAtualizar = async () => {
        setAtualizando(true);
        try {
            if (onSincronizar) await onSincronizar();
            else await buscar();
        } finally {
            setAtualizando(false);
        }
    };

    const confirmar = (d: Devolucao, resultado: 'recebida' | 'defeito') => {
        const pecas = (d.itens ?? []).map((i) => `${i.qtd ?? '?'}x ${descreverProduto(i)}`).join('\n');
        const titulo = resultado === 'recebida' ? 'Peça chegou em bom estado?' : 'Peça chegou com defeito?';
        const mensagem = resultado === 'recebida'
            ? `As peças abaixo voltam ao estoque:\n\n${pecas}`
            : `A devolução fica registrada, mas as peças NÃO entram no estoque:\n\n${pecas}`;

        Alert.alert(titulo, mensagem, [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: resultado === 'recebida' ? 'Confirmar' : 'Registrar defeito',
                style: resultado === 'recebida' ? 'default' : 'destructive',
                onPress: async () => {
                    setConfirmando(String(d.claim_id));
                    try {
                        const r = await apiFetch(`/ml/devolucoes/${d.claim_id}/confirmar`, {
                            method: 'POST',
                            body: JSON.stringify({ resultado }),
                        });
                        if (r?.estado === 'recebida') {
                            Alert.alert('Devolução confirmada', `${r.pecas} peça(s) voltaram ao estoque.`);
                        } else if (r?.estado === 'sem_mudanca') {
                            Alert.alert('Nada a somar', r.motivo || 'O estoque não foi alterado.');
                        } else {
                            Alert.alert('Devolução registrada', 'Peça com defeito: não entrou no estoque.');
                        }
                    } catch (err: any) {
                        if (await tratarSessaoExpirada(err)) return;
                        Alert.alert('Não foi possível confirmar', err?.message || 'Erro de conexão.');
                    } finally {
                        setConfirmando(null);
                        buscar();
                    }
                },
            },
        ]);
    };

    const secoes = useMemo(() => {
        const termo = busca.trim().toLowerCase();
        const filtradas = termo ? devolucoes.filter((d) => textoDeBusca(d).includes(termo)) : devolucoes;
        const aguardando = filtradas.filter((d) => d.estado === 'aberta');
        const encerradas = filtradas.filter((d) => d.estado !== 'aberta');
        return [
            ...(aguardando.length ? [{ titulo: `Aguardando chegada (${aguardando.length})`, data: aguardando }] : []),
            ...(encerradas.length ? [{ titulo: 'Encerradas (últimos 60 dias)', data: encerradas }] : []),
        ];
    }, [devolucoes, busca]);

    const renderDevolucao = ({ item }: { item: Devolucao }) => {
        const visual = VISUAL[item.estado] ?? VISUAL.sem_mudanca;
        const itens = item.itens ?? [];
        const nova = novas.has(String(item.claim_id));
        const aberta = item.estado === 'aberta';
        const ocupada = confirmando === String(item.claim_id);
        return (
            <View style={[styles.card, { borderLeftColor: visual.cor }]}>
                <View style={styles.topo}>
                    <Text style={styles.cardTitulo}>Pedido {item.order_id ?? '—'}</Text>
                    {nova && (
                        <View style={styles.seloNova}>
                            <Text style={styles.txtSeloNova}>Nova</Text>
                        </View>
                    )}
                </View>
                <Text style={styles.cardInfo}>Aberta em {formatarData(item.criado_em)}</Text>

                {itens.map((it, i) => (
                    <View key={i} style={styles.linhaItem}>
                        <Text style={styles.txtProduto} numberOfLines={1}>{descreverProduto(it)}</Text>
                        <Text style={styles.txtQtd}>{it.qtd != null ? `${it.qtd} un` : 'qtd ?'}</Text>
                    </View>
                ))}

                <View style={[styles.boxEstado, { backgroundColor: visual.fundo }]}>
                    <Ionicons name={visual.icone} size={18} color={visual.cor} style={{ marginRight: 6 }} />
                    <View style={{ flex: 1 }}>
                        <Text style={[styles.estadoTitulo, { color: visual.cor }]}>{visual.titulo}</Text>
                        {aberta && item.ml_entregue && (
                            <Text style={[styles.estadoDica, { color: visual.cor }]}>
                                O Mercado Livre informa que a peça já foi entregue. Confira e confirme.
                            </Text>
                        )}
                        {!!item.motivo && <Text style={[styles.estadoDica, { color: visual.cor }]}>{item.motivo}</Text>}
                        {!aberta && !!item.confirmada_em && (
                            <Text style={[styles.estadoDica, { color: visual.cor }]}>
                                Confirmada{item.confirmada_por ? ` por ${item.confirmada_por}` : ''} em {formatarData(item.confirmada_em)}
                            </Text>
                        )}
                    </View>
                </View>

                {aberta && (
                    <View style={styles.acoes}>
                        {ocupada ? (
                            <ActivityIndicator size="small" color="#b1853a" style={{ flex: 1, paddingVertical: 10 }} />
                        ) : (
                            <>
                                <TouchableOpacity
                                    style={[styles.btnAcao, styles.btnOk]}
                                    onPress={() => confirmar(item, 'recebida')}
                                    disabled={!!confirmando}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Chegou OK, pedido ${item.order_id}`}
                                >
                                    <Ionicons name="checkmark" size={16} color="#FFF" style={{ marginRight: 4 }} />
                                    <Text style={styles.txtBtnOk}>Chegou OK</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.btnAcao, styles.btnDefeito]}
                                    onPress={() => confirmar(item, 'defeito')}
                                    disabled={!!confirmando}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Com defeito, pedido ${item.order_id}`}
                                >
                                    <Ionicons name="alert-circle-outline" size={16} color="#c62828" style={{ marginRight: 4 }} />
                                    <Text style={styles.txtBtnDefeito}>Com defeito</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                )}
            </View>
        );
    };

    if (loading && devolucoes.length === 0) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color="#b1853a" />
            </View>
        );
    }

    if (error) {
        return (
            <View style={styles.centerContainer}>
                <Text style={styles.errorText}>{error}</Text>
            </View>
        );
    }

    return (
        <SectionList
            sections={secoes}
            keyExtractor={(item) => String(item.claim_id)}
            renderItem={renderDevolucao}
            renderSectionHeader={({ section }) => <Text style={styles.tituloSecao}>{section.titulo}</Text>}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshing={atualizando}
            onRefresh={puxarParaAtualizar}
            ListHeaderComponent={
                <View>
                    <Text style={styles.dica}>
                        Quando uma peça devolvida chegar, procure o pedido ou o produto e confirme como ela chegou.
                    </Text>
                    <View style={styles.caixaBusca}>
                        <Ionicons name="search" size={16} color="#888" style={{ marginRight: 6 }} />
                        <TextInput
                            style={styles.inputBusca}
                            placeholder="Buscar por pedido, SKU, cor ou tamanho"
                            placeholderTextColor="#999"
                            value={busca}
                            onChangeText={setBusca}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        {!!busca && (
                            <TouchableOpacity onPress={() => setBusca('')} hitSlop={10} accessibilityLabel="Limpar busca">
                                <Ionicons name="close-circle" size={16} color="#999" />
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            }
            ListEmptyComponent={
                <View style={styles.vazio}>
                    <MaterialCommunityIcons name="package-variant-closed" size={44} color="#999" />
                    <Text style={styles.vazioTitulo}>{busca ? 'Nada encontrado' : 'Nenhuma devolução'}</Text>
                    <Text style={styles.emptyText}>
                        {busca ? 'Nenhuma devolução com esse pedido ou produto.' : 'Nenhuma devolução do Mercado Livre nos últimos 60 dias.'}
                    </Text>
                </View>
            }
        />
    );
}

const styles = StyleSheet.create({
    dica: { fontSize: 12, color: '#666', marginBottom: 10, lineHeight: 16 },
    caixaBusca: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 10, borderWidth: 1, borderColor: '#E5E5EA', paddingHorizontal: 10, marginBottom: 6 },
    inputBusca: { flex: 1, paddingVertical: 9, fontSize: 14, color: '#222' },
    tituloSecao: { fontSize: 14, fontWeight: 'bold', color: '#444', marginTop: 12, marginBottom: 8 },

    listContainer: { paddingBottom: 24, flexGrow: 1 },
    card: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, marginBottom: 12, borderLeftWidth: 5, elevation: 1 },
    topo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardTitulo: { fontSize: 15, fontWeight: 'bold', color: '#222' },
    seloNova: { backgroundColor: '#d32f2f', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
    txtSeloNova: { color: '#FFF', fontSize: 11, fontWeight: 'bold' },
    cardInfo: { fontSize: 12, color: '#777', marginTop: 2, marginBottom: 6 },
    linhaItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, gap: 8 },
    txtProduto: { fontSize: 14, color: '#333', fontWeight: '600', flexShrink: 1 },
    txtQtd: { fontSize: 14, color: '#333', fontWeight: 'bold' },
    boxEstado: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 8, padding: 10, marginTop: 8 },
    estadoTitulo: { fontSize: 13, fontWeight: 'bold' },
    estadoDica: { fontSize: 12, marginTop: 2, lineHeight: 16 },

    acoes: { flexDirection: 'row', gap: 10, marginTop: 12 },
    btnAcao: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', borderRadius: 8, paddingVertical: 10 },
    btnOk: { backgroundColor: '#2e7d32' },
    txtBtnOk: { color: '#FFF', fontWeight: '600', fontSize: 14 },
    btnDefeito: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#c62828' },
    txtBtnDefeito: { color: '#c62828', fontWeight: '600', fontSize: 14 },

    vazio: { alignItems: 'center', marginTop: 60, paddingHorizontal: 20 },
    vazioTitulo: { fontSize: 18, fontWeight: 'bold', color: '#333', marginTop: 10 },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 8, fontSize: 14 },
});
