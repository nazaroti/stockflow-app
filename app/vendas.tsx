import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch, getUsuarioLogado } from '../services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { Alert } from '@/utils/alerta';

// ---------- Tipos (formato de GET /api/ml/pedidos/pendentes) ----------
type Motivo = 'sem_sku' | 'sku_sem_correspondencia' | 'variacao_inexistente' | 'sku_ambiguo';

interface ItemPendente {
    item_id: string;
    variation_id: number;
    titulo: string;
    sku_ml: string | null;
    quantidade: number;
    motivo?: Motivo;
}

interface PedidoPendente {
    order_id: string;
    status_ml: string;
    atualizado_em: string;
    detalhe: { sem_vinculo?: ItemPendente[]; data_pedido?: string | null } | null;
}

// Uma pendência = um anúncio; corrigir o anúncio resolve todas as vendas dele
interface AnuncioPendente {
    chave: string;
    itemId: string;
    titulo: string;
    sku: string | null;
    motivo?: Motivo;
    totalPecas: number;
    vendas: { orderId: string; quantidade: number; data: string }[];
}

const TEXTOS_MOTIVO: Record<Motivo | 'desconhecido', { titulo: string; dica: string }> = {
    sem_sku: {
        titulo: 'Anúncio sem SKU',
        dica: 'Preencha o SKU do anúncio no Mercado Livre no formato SKU-COR-TAMANHO (ex.: JCM011-PRETO-M).',
    },
    sku_sem_correspondencia: {
        titulo: 'SKU não encontrado no estoque',
        dica: 'Confira se o SKU do anúncio segue o formato SKU-COR-TAMANHO e se esse modelo está cadastrado no estoque.',
    },
    variacao_inexistente: {
        titulo: 'Variação não cadastrada no estoque',
        dica: 'O modelo existe, mas essa cor/tamanho não. Cadastre a variação no estoque ou corrija o SKU do anúncio.',
    },
    sku_ambiguo: {
        titulo: 'SKU corresponde a mais de uma linha',
        dica: 'Há linhas do estoque com nomes que se confundem (ex.: cor com hífen). Revise o cadastro dessas linhas.',
    },
    desconhecido: {
        titulo: 'Sem vínculo com o estoque',
        dica: 'Confira o SKU do anúncio no Mercado Livre (formato SKU-COR-TAMANHO).',
    },
};

function formatarData(iso?: string | null) {
    if (!iso) return '';
    const data = new Date(iso);
    return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

function agruparPorAnuncio(pedidos: PedidoPendente[]): AnuncioPendente[] {
    const grupos = new Map<string, AnuncioPendente>();
    for (const pedido of pedidos) {
        const data = formatarData(pedido.detalhe?.data_pedido ?? pedido.atualizado_em);
        for (const item of pedido.detalhe?.sem_vinculo ?? []) {
            const chave = `${item.item_id}:${item.variation_id}`;
            const grupo = grupos.get(chave) ?? {
                chave,
                itemId: item.item_id,
                titulo: item.titulo,
                sku: item.sku_ml,
                motivo: item.motivo,
                totalPecas: 0,
                vendas: [],
            };
            grupo.totalPecas += item.quantidade;
            grupo.vendas.push({ orderId: pedido.order_id, quantidade: item.quantidade, data });
            grupos.set(chave, grupo);
        }
    }
    return [...grupos.values()].sort((a, b) => b.vendas.length - a.vendas.length);
}

export default function VendasScreen() {
    const [ehDono, setEhDono] = useState<boolean | null>(null);
    const [pedidos, setPedidos] = useState<PedidoPendente[]>([]);
    const [loading, setLoading] = useState(true);
    const [reprocessando, setReprocessando] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const tratarErro = useCallback(async (err: any) => {
        if (await tratarSessaoExpirada(err)) return;
        setError(err?.message || 'Erro de conexão.');
    }, []);

    const buscarPendencias = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const usuario = await getUsuarioLogado();
            const dono = usuario?.papel === 'dono';
            setEhDono(dono);
            if (!dono) return;
            const dados: PedidoPendente[] = await apiFetch('/ml/pedidos/pendentes');
            setPedidos(dados ?? []);
        } catch (err) {
            await tratarErro(err);
        } finally {
            setLoading(false);
        }
    }, [tratarErro]);

    useFocusEffect(
        useCallback(() => {
            buscarPendencias();
        }, [buscarPendencias])
    );

    const tentarNovamente = async () => {
        try {
            setReprocessando(true);
            const r = await apiFetch('/ml/pedidos/reprocessar', { method: 'POST' });
            Alert.alert(
                'Mercado Livre',
                r.resolvidos > 0
                    ? `${r.resolvidos} venda(s) baixada(s) no estoque. Restam ${r.pendentes} pendente(s).`
                    : 'Nenhuma pendência foi resolvida. Confira as correções indicadas em cada anúncio.'
            );
            await buscarPendencias();
        } catch (err) {
            await tratarErro(err);
        } finally {
            setReprocessando(false);
        }
    };

    const anuncios = useMemo(() => agruparPorAnuncio(pedidos), [pedidos]);
    const totalVendas = pedidos.length;

    const renderAnuncio = ({ item }: { item: AnuncioPendente }) => {
        const motivo = TEXTOS_MOTIVO[item.motivo ?? 'desconhecido'] ?? TEXTOS_MOTIVO.desconhecido;
        return (
            <View style={styles.card}>
                <Text style={styles.cardTitulo} numberOfLines={2}>{item.titulo}</Text>
                <Text style={styles.cardInfo}>
                    {item.itemId} · SKU: {item.sku || '(vazio)'}
                </Text>

                <View style={styles.boxMotivo}>
                    <Ionicons name="alert-circle-outline" size={18} color="#b26a00" style={{ marginRight: 6 }} />
                    <View style={{ flex: 1 }}>
                        <Text style={styles.motivoTitulo}>{motivo.titulo}</Text>
                        <Text style={styles.motivoDica}>{motivo.dica}</Text>
                    </View>
                </View>

                {item.vendas.map((venda) => (
                    <View key={venda.orderId} style={styles.linhaVenda}>
                        <Text style={styles.txtVenda}>Pedido {venda.orderId}</Text>
                        <Text style={styles.txtVenda}>
                            {venda.quantidade} un{venda.data ? ` · ${venda.data}` : ''}
                        </Text>
                    </View>
                ))}

                <View style={styles.footerRow}>
                    <Text style={styles.labelTotal}>Aguardando baixa:</Text>
                    <Text style={styles.qtdText}>{item.totalPecas} peça(s)</Text>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <View style={styles.headerTop}>
                <TouchableOpacity style={styles.btnVoltar} onPress={() => router.back()}>
                    <Ionicons name="arrow-back-outline" size={20} color="#121212" style={{ marginRight: 5 }} />
                    <Text style={styles.txtVoltar}>Voltar</Text>
                </TouchableOpacity>
            </View>

            <Text style={styles.titulo}>Mercado Livre</Text>

            {loading ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#b1853a" />
                </View>
            ) : error ? (
                <View style={styles.centerContainer}>
                    <Text style={styles.errorText}>{error}</Text>
                </View>
            ) : ehDono === false ? (
                <View style={styles.centerContainer}>
                    <Ionicons name="lock-closed-outline" size={40} color="#999" />
                    <Text style={styles.emptyText}>As pendências do Mercado Livre são visíveis apenas para o dono.</Text>
                </View>
            ) : (
                <FlatList
                    data={anuncios}
                    keyExtractor={(item) => item.chave}
                    renderItem={renderAnuncio}
                    contentContainerStyle={styles.listContainer}
                    showsVerticalScrollIndicator={false}
                    refreshing={loading}
                    onRefresh={buscarPendencias}
                    ListHeaderComponent={
                        anuncios.length > 0 ? (
                            <View style={styles.resumo}>
                                <Text style={styles.resumoTexto}>
                                    {totalVendas} venda(s) não baixaram o estoque, em {anuncios.length} anúncio(s).
                                </Text>
                                <Text style={styles.resumoDica}>
                                    Depois de corrigir, toque em “Tentar novamente”. O sistema também tenta sozinho a cada 15 minutos.
                                </Text>
                                <TouchableOpacity
                                    style={[styles.btnTentar, reprocessando && { opacity: 0.6 }]}
                                    onPress={tentarNovamente}
                                    disabled={reprocessando}
                                >
                                    {reprocessando ? (
                                        <ActivityIndicator size="small" color="#FFF" />
                                    ) : (
                                        <>
                                            <Ionicons name="refresh-outline" size={16} color="#FFF" style={{ marginRight: 6 }} />
                                            <Text style={styles.txtBtnTentar}>Tentar novamente</Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                            </View>
                        ) : undefined
                    }
                    ListEmptyComponent={
                        <View style={styles.vazio}>
                            <MaterialCommunityIcons name="check-circle-outline" size={44} color="#2e7d32" />
                            <Text style={styles.vazioTitulo}>Nenhuma pendência</Text>
                            <Text style={styles.emptyText}>Todas as vendas do Mercado Livre baixaram o estoque.</Text>
                        </View>
                    }
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', paddingHorizontal: 16, paddingTop: 50 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    btnVoltar: { paddingVertical: 5, flexDirection: 'row', alignItems: 'center' },
    txtVoltar: { color: '#050505', fontSize: 16, fontWeight: '500' },
    titulo: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 15 },

    resumo: { backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#EEEEEE' },
    resumoTexto: { fontSize: 15, fontWeight: 'bold', color: '#222' },
    resumoDica: { fontSize: 12, color: '#666', marginTop: 4, lineHeight: 16 },
    btnTentar: { marginTop: 12, backgroundColor: '#121212', borderRadius: 8, paddingVertical: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
    txtBtnTentar: { color: '#FFF', fontWeight: '600', fontSize: 14 },

    listContainer: { paddingBottom: 24, flexGrow: 1 },
    card: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, marginBottom: 12, borderLeftWidth: 5, borderLeftColor: '#b26a00', elevation: 1 },
    cardTitulo: { fontSize: 15, fontWeight: 'bold', color: '#222' },
    cardInfo: { fontSize: 12, color: '#777', marginTop: 4 },
    boxMotivo: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFF4E5', borderRadius: 8, padding: 10, marginTop: 10, marginBottom: 8 },
    motivoTitulo: { fontSize: 13, fontWeight: 'bold', color: '#8a5300' },
    motivoDica: { fontSize: 12, color: '#8a5300', marginTop: 2, lineHeight: 16 },
    linhaVenda: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
    txtVenda: { fontSize: 12, color: '#555' },
    footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F0F0F2', marginTop: 6 },
    labelTotal: { fontSize: 13, color: '#666' },
    qtdText: { fontSize: 14, fontWeight: 'bold', color: '#333' },

    vazio: { alignItems: 'center', marginTop: 60, paddingHorizontal: 20 },
    vazioTitulo: { fontSize: 18, fontWeight: 'bold', color: '#333', marginTop: 10 },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 8, fontSize: 14 },
});
