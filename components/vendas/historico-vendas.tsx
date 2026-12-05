import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { apiFetch } from '@/services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { Alert } from '@/utils/alerta';

// ---------- Tipos (formato de GET /api/vendas) ----------
type Origem = 'todas' | 'mercado_livre' | 'balcao' | 'devolucoes';
type Periodo = 7 | 30 | 365 | 0; // 0 = tudo

interface ItemHistorico {
    origem: 'balcao' | 'mercado_livre';
    tipo: 'venda' | 'devolucao';
    chave: string;
    movimento_id: number | null;
    order_id: string | null;
    data: string;
    sku: string | null;
    cor: string | null;
    tamanho: string | null;
    nome: string | null;
    quantidade: number;
    situacao: 'concluida' | 'estornada' | 'cancelada';
    op_id: number | null;
    usuario: string | null;
    estornada_em: string | null;
    motivo_estorno: string | null;
    estornada_por: string | null;
    pode_estornar: boolean;
}

const POR_PAGINA = 30;

const FILTROS_ORIGEM: { valor: Origem; rotulo: string }[] = [
    { valor: 'todas', rotulo: 'TODAS' },
    { valor: 'mercado_livre', rotulo: 'MERCADO LIVRE' },
    { valor: 'balcao', rotulo: 'BALCÃO' },
    { valor: 'devolucoes', rotulo: 'DEVOLUÇÕES' },
];

// Mesmos períodos do Histórico de Produção
const FILTROS_PERIODO: { valor: Periodo; rotulo: string }[] = [
    { valor: 7, rotulo: '1 SEMANA' },
    { valor: 30, rotulo: '1 MÊS' },
    { valor: 365, rotulo: '1 ANO' },
    { valor: 0, rotulo: 'TODOS' },
];

// Filtros padrão (os mesmos do botão "Limpar")
const ORIGEM_PADRAO: Origem = 'todas';
const PERIODO_PADRAO: Periodo = 7;
const SKU_TODOS = 'todos';

function formatarDataHora(iso?: string | null) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function seloDaOrigem(item: ItemHistorico) {
    if (item.tipo === 'devolucao') return { texto: 'Devolução', fundo: '#E3F2FD', cor: '#0d47a1' };
    if (item.origem === 'mercado_livre') return { texto: 'Mercado Livre', fundo: '#FFF59D', cor: '#5d4a00' };
    return { texto: 'Balcão', fundo: '#EEEEEE', cor: '#333' };
}

function seloDaSituacao(item: ItemHistorico) {
    if (item.situacao === 'estornada') return { texto: 'Estornada', cor: '#c62828' };
    if (item.situacao === 'cancelada') return { texto: 'Cancelada no ML', cor: '#c62828' };
    return { texto: item.tipo === 'devolucao' ? 'Devolvida' : 'Concluída', cor: '#2e7d32' };
}

export function HistoricoVendas({ mostrarFiltros, onSincronizar, versaoSync = 0 }: {
    mostrarFiltros: boolean;
    onSincronizar?: () => Promise<void>;
    versaoSync?: number;
}) {
    const [sincronizando, setSincronizando] = useState(false);
    const [origem, setOrigem] = useState<Origem>(ORIGEM_PADRAO);
    const [periodo, setPeriodo] = useState<Periodo>(PERIODO_PADRAO);
    const [filtroSku, setFiltroSku] = useState<string>(SKU_TODOS);
    const [skusDisponiveis, setSkusDisponiveis] = useState<string[]>([]);
    const [abrirSeletorSku, setAbrirSeletorSku] = useState(false);
    const [itens, setItens] = useState<ItemHistorico[]>([]);
    const [temMais, setTemMais] = useState(false);
    const [loading, setLoading] = useState(true);
    const [carregandoMais, setCarregandoMais] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Estorno
    const [vendaParaEstornar, setVendaParaEstornar] = useState<ItemHistorico | null>(null);
    const [motivo, setMotivo] = useState('');
    const [estornando, setEstornando] = useState(false);

    // Evita que uma resposta antiga (filtro anterior) sobrescreva a atual
    const requisicaoAtual = useRef(0);

    const montarUrl = (offset: number) => {
        const params = new URLSearchParams({ origem, limite: String(POR_PAGINA), offset: String(offset) });
        if (periodo > 0) params.set('dias', String(periodo));
        if (filtroSku !== SKU_TODOS) params.set('sku', filtroSku);
        return `/vendas?${params.toString()}`;
    };

    const limparFiltros = () => {
        setOrigem(ORIGEM_PADRAO);
        setPeriodo(PERIODO_PADRAO);
        setFiltroSku(SKU_TODOS);
        setAbrirSeletorSku(false);
    };

    // Resumo dos filtros em uso (aparece com o painel fechado, se algo mudou do padrão)
    const filtrosAtivos = [
        origem !== ORIGEM_PADRAO && FILTROS_ORIGEM.find((f) => f.valor === origem)?.rotulo,
        periodo !== PERIODO_PADRAO && FILTROS_PERIODO.find((f) => f.valor === periodo)?.rotulo,
        filtroSku !== SKU_TODOS && filtroSku,
    ].filter(Boolean) as string[];

    const tratarErro = useCallback(async (err: any) => {
        if (await tratarSessaoExpirada(err)) return;
        setError(err?.message || 'Erro de conexão.');
    }, []);

    const carregar = useCallback(async () => {
        const id = ++requisicaoAtual.current;
        try {
            setLoading(true);
            setError(null);
            const dados = await apiFetch(montarUrl(0));
            if (id !== requisicaoAtual.current) return;
            setItens(dados?.itens ?? []);
            setTemMais(Boolean(dados?.temMais));
        } catch (err) {
            if (id === requisicaoAtual.current) await tratarErro(err);
        } finally {
            if (id === requisicaoAtual.current) setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [origem, periodo, filtroSku, tratarErro]);

    // Lista de SKUs do seletor: os que têm vendas no histórico
    const carregarSkus = useCallback(async () => {
        try {
            const lista: string[] = await apiFetch('/vendas/skus');
            setSkusDisponiveis(lista ?? []);
        } catch (err) {
            if (await tratarSessaoExpirada(err)) return;
            console.error('Erro ao carregar SKUs das vendas', err);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            carregarSkus();
        }, [carregarSkus])
    );

    // Recarrega quando uma sincronização com o ML termina (gesto de puxar ou toque na linha de status)
    useEffect(() => {
        if (versaoSync > 0) {
            carregar();
            carregarSkus();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [versaoSync]);

    // Gesto de puxar para baixo = "Sincronizar agora" com o Mercado Livre (a recarga vem pelo versaoSync)
    const puxarParaAtualizar = async () => {
        if (!onSincronizar) return carregar();
        setSincronizando(true);
        try {
            await onSincronizar();
        } finally {
            setSincronizando(false);
        }
    };

    const carregarMais = async () => {
        if (!temMais || carregandoMais || loading) return;
        const id = requisicaoAtual.current;
        try {
            setCarregandoMais(true);
            const dados = await apiFetch(montarUrl(itens.length));
            if (id !== requisicaoAtual.current) return;
            setItens((atuais) => [...atuais, ...(dados?.itens ?? [])]);
            setTemMais(Boolean(dados?.temMais));
        } catch (err) {
            await tratarErro(err);
        } finally {
            setCarregandoMais(false);
        }
    };

    // Recarrega ao entrar na tela e ao trocar filtro (carregar muda quando o filtro muda,
    // e o useFocusEffect roda de novo enquanto a tela estiver aberta)
    useFocusEffect(
        useCallback(() => {
            carregar();
        }, [carregar])
    );

    const confirmarEstorno = async () => {
        if (!vendaParaEstornar?.movimento_id) return;
        try {
            setEstornando(true);
            const r = await apiFetch(`/vendas/${vendaParaEstornar.movimento_id}/estorno`, {
                method: 'POST',
                body: JSON.stringify({ motivo: motivo.trim() || undefined }),
            });
            setVendaParaEstornar(null);
            setMotivo('');
            Alert.alert('Venda estornada', `As peças voltaram ao estoque. Saldo atual: ${r.qtd_atual}.`);
            await carregar();
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            Alert.alert('Não foi possível estornar', err?.message || 'Falha na comunicação com o servidor.');
        } finally {
            setEstornando(false);
        }
    };

    const renderItem = ({ item }: { item: ItemHistorico }) => {
        const selo = seloDaOrigem(item);
        const situacao = seloDaSituacao(item);
        const desfeita = item.situacao !== 'concluida';
        return (
            <View style={[styles.card, desfeita && styles.cardDesfeito]}>
                <View style={styles.cardTopo}>
                    <View style={[styles.selo, { backgroundColor: selo.fundo }]}>
                        <Text style={[styles.seloTexto, { color: selo.cor }]}>{selo.texto}</Text>
                    </View>
                    <Text style={styles.data}>{formatarDataHora(item.data)}</Text>
                </View>

                <Text style={styles.nome} numberOfLines={2}>{item.nome || item.sku || 'Produto removido'}</Text>
                <Text style={styles.variacao}>
                    {[item.sku, item.cor, item.tamanho].filter(Boolean).join(' · ')}
                </Text>

                <View style={styles.linha}>
                    <Text style={styles.qtd}>{item.quantidade} un</Text>
                    <Text style={[styles.situacao, { color: situacao.cor }]}>{situacao.texto}</Text>
                </View>

                {item.order_id && <Text style={styles.detalhe}>Pedido ML {item.order_id}</Text>}
                {item.op_id && (
                    <View style={styles.linhaIcone}>
                        <MaterialCommunityIcons name="factory" size={14} color="#666" />
                        <Text style={styles.detalhe}> Faltou peça: gerou a OP #{item.op_id}</Text>
                    </View>
                )}
                {item.origem === 'balcao' && item.usuario && (
                    <Text style={styles.detalhe}>Registrada por {item.usuario}</Text>
                )}
                {item.situacao === 'estornada' && (
                    <Text style={styles.detalheEstorno}>
                        Estornada{item.estornada_por ? ` por ${item.estornada_por}` : ''} em {formatarDataHora(item.estornada_em)}
                        {item.motivo_estorno ? `\nMotivo: ${item.motivo_estorno}` : ''}
                    </Text>
                )}

                {item.pode_estornar && (
                    <TouchableOpacity style={styles.btnEstornar} onPress={() => setVendaParaEstornar(item)}>
                        <Ionicons name="return-down-back-outline" size={16} color="#c62828" style={{ marginRight: 6 }} />
                        <Text style={styles.txtEstornar}>Estornar venda</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <View style={{ flex: 1 }}>
            {/* Painel de filtros (mesmo modelo do Histórico de Produção), aberto pelo botão do topo */}
            {mostrarFiltros ? (
                <View style={styles.painelFiltros}>
                    <View style={styles.cabecalhoPainelFiltros}>
                        <Text style={styles.tituloPainelFiltros}>Filtros</Text>
                        <TouchableOpacity style={styles.btnLimparFiltros} onPress={limparFiltros}>
                            <Ionicons name="trash-outline" size={14} color="#121212" style={{ marginRight: 4 }} />
                            <Text style={styles.txtLimparFiltros}>Limpar</Text>
                        </TouchableOpacity>
                    </View>

                    <Text style={styles.labelSecaoFiltro}>Origem:</Text>
                    <View style={styles.rowFiltros}>
                        {FILTROS_ORIGEM.map((f) => (
                            <TouchableOpacity
                                key={f.valor}
                                style={[styles.opcaoFiltro, origem === f.valor && styles.opcaoAtiva]}
                                onPress={() => setOrigem(f.valor)}
                            >
                                <Text style={[styles.txtOpcao, origem === f.valor && styles.txtOpcaoAtiva]}>{f.rotulo}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={styles.labelSecaoFiltro}>Período:</Text>
                    <View style={styles.rowFiltros}>
                        {FILTROS_PERIODO.map((f) => (
                            <TouchableOpacity
                                key={f.valor}
                                style={[styles.opcaoFiltro, periodo === f.valor && styles.opcaoAtiva]}
                                onPress={() => setPeriodo(f.valor)}
                            >
                                <Text style={[styles.txtOpcao, periodo === f.valor && styles.txtOpcaoAtiva]}>{f.rotulo}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    <Text style={styles.labelSecaoFiltro}>SKU do Produto:</Text>
                    <TouchableOpacity style={styles.dropdownSeletor} onPress={() => setAbrirSeletorSku((v) => !v)}>
                        <Text style={styles.txtDropdownSeletor}>{filtroSku === SKU_TODOS ? 'TODOS' : filtroSku}</Text>
                        <View style={styles.containerSetaDropdown}>
                            <Ionicons name={abrirSeletorSku ? 'chevron-up' : 'chevron-down'} size={16} color="#666" />
                        </View>
                    </TouchableOpacity>

                    {abrirSeletorSku && (
                        <ScrollView style={styles.listaSkusDropdown} nestedScrollEnabled>
                            {[SKU_TODOS, ...skusDisponiveis].map((sku) => (
                                <TouchableOpacity
                                    key={sku}
                                    style={[styles.itemSkuLinha, filtroSku === sku && styles.itemSkuAtivo]}
                                    onPress={() => {
                                        setFiltroSku(sku);
                                        setAbrirSeletorSku(false);
                                    }}
                                >
                                    <Text style={[styles.txtItemSku, filtroSku === sku && styles.txtItemSkuAtivo]}>
                                        {sku === SKU_TODOS ? 'TODOS' : sku}
                                    </Text>
                                    <View style={styles.containerIconeCheck}>
                                        {filtroSku === sku && <Ionicons name="checkmark-sharp" size={18} color="#030303" />}
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                    )}
                </View>
            ) : filtrosAtivos.length > 0 ? (
                <View style={styles.resumoFiltros}>
                    <Ionicons name="options-outline" size={14} color="#666" style={{ marginRight: 6 }} />
                    <Text style={styles.txtResumoFiltros} numberOfLines={1}>{filtrosAtivos.join(' · ')}</Text>
                    <TouchableOpacity onPress={limparFiltros} hitSlop={8}>
                        <Text style={styles.txtResumoLimpar}>Limpar</Text>
                    </TouchableOpacity>
                </View>
            ) : null}

            {loading && itens.length === 0 ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#b1853a" />
                </View>
            ) : error ? (
                <View style={styles.centerContainer}>
                    <Text style={styles.errorText}>{error}</Text>
                </View>
            ) : (
                <FlatList
                    data={itens}
                    keyExtractor={(item) => item.chave}
                    renderItem={renderItem}
                    contentContainerStyle={styles.listContainer}
                    showsVerticalScrollIndicator={false}
                    refreshing={sincronizando || loading}
                    onRefresh={puxarParaAtualizar}
                    onEndReached={carregarMais}
                    onEndReachedThreshold={0.4}
                    ListFooterComponent={carregandoMais ? <ActivityIndicator style={{ marginVertical: 12 }} color="#b1853a" /> : undefined}
                    ListEmptyComponent={
                        <View style={styles.vazio}>
                            <MaterialCommunityIcons name="receipt" size={44} color="#bbb" />
                            <Text style={styles.emptyText}>Nenhuma venda no período e filtro escolhidos.</Text>
                        </View>
                    }
                />
            )}

            {/* Confirmação do estorno (funciona no celular e na web) */}
            <Modal visible={vendaParaEstornar !== null} transparent animationType="fade" onRequestClose={() => setVendaParaEstornar(null)}>
                <View style={styles.modalFundo}>
                    <View style={styles.modalCaixa}>
                        <Text style={styles.modalTitulo}>Estornar venda?</Text>
                        {vendaParaEstornar && (
                            <Text style={styles.modalTexto}>
                                {vendaParaEstornar.quantidade} un de {vendaParaEstornar.nome || vendaParaEstornar.sku} (
                                {vendaParaEstornar.cor} {vendaParaEstornar.tamanho}) voltam ao estoque. A venda continua
                                no histórico, marcada como estornada.
                            </Text>
                        )}
                        <TextInput
                            style={styles.inputMotivo}
                            placeholder="Motivo (opcional)"
                            placeholderTextColor="#999"
                            value={motivo}
                            onChangeText={setMotivo}
                            maxLength={500}
                            multiline
                        />
                        <View style={styles.modalBotoes}>
                            <TouchableOpacity
                                style={styles.btnCancelar}
                                onPress={() => {
                                    setVendaParaEstornar(null);
                                    setMotivo('');
                                }}
                                disabled={estornando}
                            >
                                <Text style={styles.txtCancelar}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.btnConfirmar, estornando && { opacity: 0.6 }]}
                                onPress={confirmarEstorno}
                                disabled={estornando}
                            >
                                {estornando ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.txtConfirmar}>Estornar</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    // Painel de filtros: mesmos estilos do Histórico de Produção (app/historico.tsx)
    painelFiltros: { backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 15, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
    cabecalhoPainelFiltros: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#E5E5EA' },
    tituloPainelFiltros: { fontSize: 16, fontWeight: 'bold', color: '#121212' },
    btnLimparFiltros: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: '#F2F2F7' },
    txtLimparFiltros: { fontSize: 12, fontWeight: '600', color: '#121212' },
    labelSecaoFiltro: { fontSize: 11, fontWeight: 'bold', color: '#666', marginTop: 10, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    rowFiltros: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
    opcaoFiltro: { backgroundColor: '#F2F2F7', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
    opcaoAtiva: { backgroundColor: '#121212' },
    txtOpcao: { color: '#121212', fontSize: 10, fontWeight: '600' },
    txtOpcaoAtiva: { color: '#FFFFFF' },
    dropdownSeletor: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F2F2F7', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, marginTop: 2, borderWidth: 1, borderColor: '#E5E5EA' },
    txtDropdownSeletor: { fontSize: 12, color: '#121212', fontWeight: '500', flex: 1, paddingRight: 8 },
    containerSetaDropdown: { width: 20, alignItems: 'center', justifyContent: 'center' },
    listaSkusDropdown: { backgroundColor: '#FFFFFF', borderRadius: 8, marginTop: 4, borderWidth: 1, borderColor: '#E5E5EA', maxHeight: 220 },
    itemSkuLinha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E5E5EA' },
    itemSkuAtivo: { backgroundColor: '#F2F2F7' },
    txtItemSku: { fontSize: 12, color: '#121212', fontWeight: '500', flex: 1, paddingRight: 8 },
    txtItemSkuAtivo: { color: '#121212', fontWeight: 'bold' },
    containerIconeCheck: { width: 20, alignItems: 'center', justifyContent: 'center' },

    // Resumo dos filtros com o painel fechado
    resumoFiltros: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, borderWidth: 1, borderColor: '#E5E5EA' },
    txtResumoFiltros: { flex: 1, fontSize: 11, fontWeight: '600', color: '#121212' },
    txtResumoLimpar: { fontSize: 12, fontWeight: '600', color: '#b1853a', marginLeft: 8 },

    listContainer: { paddingBottom: 24, flexGrow: 1 },
    card: { backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 10, borderLeftWidth: 5, borderLeftColor: '#b1853a', elevation: 1 },
    cardDesfeito: { borderLeftColor: '#c62828', opacity: 0.85 },
    cardTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    selo: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    seloTexto: { fontSize: 11, fontWeight: 'bold' },
    data: { fontSize: 12, color: '#777' },
    nome: { fontSize: 15, fontWeight: 'bold', color: '#222' },
    variacao: { fontSize: 12, color: '#666', marginTop: 2 },
    linha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    qtd: { fontSize: 14, fontWeight: 'bold', color: '#333' },
    situacao: { fontSize: 13, fontWeight: 'bold' },
    linhaIcone: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    detalhe: { fontSize: 12, color: '#666', marginTop: 4 },
    detalheEstorno: { fontSize: 12, color: '#c62828', marginTop: 6, lineHeight: 16 },
    btnEstornar: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 10, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#f3c1c1', backgroundColor: '#FFF5F5' },
    txtEstornar: { color: '#c62828', fontWeight: '600', fontSize: 13 },

    vazio: { alignItems: 'center', marginTop: 60, paddingHorizontal: 20 },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 8, fontSize: 14 },

    modalFundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
    modalCaixa: { backgroundColor: '#FFF', borderRadius: 14, padding: 18 },
    modalTitulo: { fontSize: 18, fontWeight: 'bold', color: '#222', marginBottom: 8 },
    modalTexto: { fontSize: 14, color: '#444', lineHeight: 20 },
    inputMotivo: { borderWidth: 1, borderColor: '#E5E5EA', borderRadius: 8, padding: 10, marginTop: 12, minHeight: 60, textAlignVertical: 'top', color: '#222' },
    modalBotoes: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 },
    btnCancelar: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#F2F2F7' },
    txtCancelar: { color: '#121212', fontWeight: '600' },
    btnConfirmar: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#c62828', minWidth: 90, alignItems: 'center' },
    txtConfirmar: { color: '#FFF', fontWeight: '600' },
});
