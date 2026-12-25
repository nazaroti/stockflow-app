import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch } from '../services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { LinhaDoTempoOP } from '@/components/producao/linha-do-tempo-op';

interface Lote {
    id: string;
    codigoOP: string;
    dataOriginal: string;
    dataFinalizacao: string;
    quantidadeTotal: number;
    modelo: string;
    personalizada: boolean;
    descricao_personalizacao?: string;
    cor: string;
    tamanho: string;
    finalizadaPor: string | null;
    origem?: 'app' | 'mercado_livre';
    pedidoML?: string | null;
    entregueAoPedido?: boolean;
    situacao?: 'finalizada' | 'cancelada';
    motivoCancelamento?: string | null;
    etapaAoCancelar?: string | null;
    canceladaPor?: string | null;
}

type TipoPeca = 'todos' | 'normais' | 'personalizados';
type Periodo = 'todos' | 'semana' | 'mes' | 'ano';
type Aba = 'finalizadas' | 'canceladas';


export default function HistoricoScreen() {
    const [lotes, setLotes] = useState<Lote[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    // Controles de visibilidade dos painéis
    const [mostrarFiltros, setMostrarFiltros] = useState<boolean>(false);
    const [abrirSeletorModelo, setAbrirSeletorModelo] = useState<boolean>(false);

    // Estados dos Filtros
    const [filtroTipo, setFiltroTipo] = useState<TipoPeca>('todos');
    const [filtroPeriodo, setFiltroPeriodo] = useState<Periodo>('semana');
    const [filtroModelo, setFiltroModelo] = useState<string>('todos');
    const [aba, setAba] = useState<Aba>('finalizadas');

    // OP cuja linha do tempo está aberta
    const [opHistorico, setOpHistorico] = useState<number | null>(null);

    const buscarHistorico = async () => {
        try {
            setLoading(true);
            setError(null);
            const dados = await apiFetch('/producao/historico');
            setLotes(dados);
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            setError(err.message || 'Erro de conexão.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useFocusEffect(
        useCallback(() => {
            buscarHistorico();
        }, [])
    );

    // Extrai modelos únicos
    const skusDisponiveis = ['todos', ...new Set(lotes.map(lote => lote.codigoOP))];

    // Lógica Combinada de Filtros
    const lotesFiltrados = lotes.filter((lote) => {
        if (filtroTipo === 'normais' && lote.personalizada) return false;
        if (filtroTipo === 'personalizados' && !lote.personalizada) return false;

        if (filtroModelo !== 'todos' && lote.codigoOP !== filtroModelo) return false;

        const cancelada = lote.situacao === 'cancelada';
        if (aba === 'finalizadas' && cancelada) return false;
        if (aba === 'canceladas' && !cancelada) return false;

        if (filtroPeriodo !== 'todos') {
            const dataLote = new Date(lote.dataOriginal);
            const hoje = new Date();
            const diferencaTempo = hoje.getTime() - dataLote.getTime();
            const diferencaDias = diferencaTempo / (1000 * 60 * 60 * 24);

            if (filtroPeriodo === 'semana' && diferencaDias > 7) return false;
            if (filtroPeriodo === 'mes' && diferencaDias > 30) return false;
            if (filtroPeriodo === 'ano' && diferencaDias > 365) return false;
        }
        return true;
    });

    const renderLote = ({ item }: { item: Lote }) => {
        const vendaML = item.origem === 'mercado_livre';
        const cancelada = item.situacao === 'cancelada';
        const borderColor = cancelada ? '#C0392B' : vendaML ? '#F2D600' : item.personalizada ? '#9c27b0' : '#121212';
        if (cancelada) return renderCancelada(item, vendaML, borderColor);
        return (
            <TouchableOpacity style={[styles.card, { borderLeftColor: borderColor }]} onPress={() => setOpHistorico(Number(item.id))}>
                <View style={styles.cardHeader}>
                    <View style={styles.codigoContainer}>
                        <Text style={styles.codigoText}>{item.codigoOP}</Text>
                        {vendaML && (
                            <View style={[styles.badgePersonalizado, { backgroundColor: '#FFE600' }]}>
                                <Text style={[styles.badgeText, { color: '#2D3277' }]}>Venda ML</Text>
                            </View>
                        )}
                        {item.personalizada && (
                            <View style={styles.badgePersonalizado}>
                                <Text style={styles.badgeText}>Personalizada</Text>
                            </View>
                        )}
                    </View>
                    <Text style={styles.dataText}>{item.dataFinalizacao}</Text>
                </View>
                <Text style={styles.modeloText}>{item.modelo}</Text>
                {item.personalizada && item.descricao_personalizacao && (
                    <View style={styles.containerPersonalizacao}>
                        <MaterialCommunityIcons name="content-cut" size={16} color="#7b1fa2" />
                        <Text style={styles.detalhePersonalizacao} numberOfLines={1}>
                            {item.descricao_personalizacao}
                        </Text>
                    </View>
                )}
                {vendaML && item.pedidoML && (
                    <Text style={styles.finalizadaPorText}>
                        Pedido {item.pedidoML} · {item.entregueAoPedido ? 'peças entregues ao cliente (fora do estoque)' : 'peças entraram no estoque'}
                    </Text>
                )}
                <Text style={styles.finalizadaPorText}>
                    {item.cor} {item.tamanho}
                    {item.finalizadaPor ? ` · finalizada por ${item.finalizadaPor}` : ''} · toque para ver o histórico
                </Text>
                <View style={styles.footerRow}>
                    <Text style={styles.labelTotal}>Total produzido:</Text>
                    <Text style={styles.qtdText}>{item.quantidadeTotal} unds</Text>
                </View>
            </TouchableOpacity>
        );
    };

    // OP cancelada: não produziu nada; mostra em que etapa parou, quem cancelou e o motivo
    const renderCancelada = (item: Lote, vendaML: boolean, borderColor: string) => (
        <TouchableOpacity style={[styles.card, styles.cardCancelada, { borderLeftColor: borderColor }]} onPress={() => setOpHistorico(Number(item.id))}>
            <View style={styles.cardHeader}>
                <View style={styles.codigoContainer}>
                    <Text style={styles.codigoText}>{item.codigoOP}</Text>
                    <View style={[styles.badgePersonalizado, { backgroundColor: '#FADBD8' }]}>
                        <Text style={[styles.badgeText, { color: '#922B21' }]}>Cancelada</Text>
                    </View>
                    {vendaML && (
                        <View style={[styles.badgePersonalizado, { backgroundColor: '#FFE600' }]}>
                            <Text style={[styles.badgeText, { color: '#2D3277' }]}>Venda ML</Text>
                        </View>
                    )}
                </View>
                <Text style={styles.dataText}>{item.dataFinalizacao}</Text>
            </View>
            <Text style={styles.modeloText}>{item.modelo}</Text>
            <Text style={styles.finalizadaPorText}>
                {item.cor} {item.tamanho}
                {item.etapaAoCancelar ? ` · parou em: ${item.etapaAoCancelar}` : ''}
                {vendaML && item.pedidoML ? ` · pedido ${item.pedidoML}` : ''}
            </Text>
            <Text style={styles.finalizadaPorText}>
                {item.canceladaPor ? `Cancelada por ${item.canceladaPor}` : 'Cancelada'} · toque para ver o histórico
            </Text>
            <View style={styles.containerMotivo}>
                <Ionicons name="alert-circle-outline" size={16} color="#922B21" />
                <Text style={styles.txtMotivo}>
                    {item.motivoCancelamento ? item.motivoCancelamento : 'Sem motivo informado'}
                </Text>
            </View>
            <View style={styles.footerRow}>
                <Text style={styles.labelTotal}>Quantidade prevista:</Text>
                <Text style={[styles.qtdText, { color: '#999', textDecorationLine: 'line-through' }]}>{item.quantidadeTotal} unds</Text>
            </View>
        </TouchableOpacity>
    );

    return (
        <View style={styles.container}>
            <View style={styles.headerTop}>
                <TouchableOpacity style={styles.btnVoltar} onPress={() => router.back()}>
                    <Ionicons
                        name="arrow-back-outline"
                        size={20}
                        color="#121212" // Ajuste a cor de acordo com seu tema
                        style={{ marginRight: 5 }} // Dá um espaço pequeno entre o ícone e o texto
                    />
                    <Text style={styles.txtVoltar}>Voltar</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.btnAcaoFiltro}
                    onPress={() => {
                        setMostrarFiltros(!mostrarFiltros);
                        setAbrirSeletorModelo(false);
                    }}
                >
                    <Ionicons
                        name={mostrarFiltros ? "close-outline" : "options-outline"}
                        size={20}
                        color="#121212"
                    />
                </TouchableOpacity>
            </View>

            <Text style={styles.titulo}>Histórico de OPs</Text>

            {/* Abas (mesmo visual da tela Vendas): os filtros abaixo valem para a aba aberta */}
            <View style={styles.abas}>
                {(['finalizadas', 'canceladas'] as Aba[]).map((a) => (
                    <TouchableOpacity key={a} style={[styles.aba, aba === a && styles.abaAtiva]} onPress={() => setAba(a)}>
                        <Text style={[styles.txtAba, aba === a && styles.txtAbaAtiva]}>
                            {a === 'finalizadas' ? 'Finalizadas' : 'Canceladas'}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            {mostrarFiltros && (
                <View style={styles.painelFiltros}>
                    {/* Cabeçalho do Painel com Título e Botão Limpar */}
                    <View style={styles.cabecalhoPainelFiltros}>
                        <Text style={styles.tituloPainelFiltros}>Filtros</Text>
                        <TouchableOpacity
                            style={styles.btnLimparFiltros}
                            onPress={() => {
                                setFiltroTipo('todos');
                                setFiltroPeriodo('semana');
                                setFiltroModelo('todos');
                            }}
                        >
                            <Ionicons name="trash-outline" size={14} color="#121212" style={{ marginRight: 4 }} />
                            <Text style={styles.txtLimparFiltros}>Limpar</Text>
                        </TouchableOpacity>
                    </View>

                    {/* Filtro Tipo */}
                    <Text style={styles.labelSecaoFiltro}>Tipo de Produção:</Text>
                    <View style={styles.rowFiltros}>
                        {(['todos', 'normais', 'personalizados'] as TipoPeca[]).map((t) => (
                            <TouchableOpacity key={t} style={[styles.opcaoFiltro, filtroTipo === t && styles.opcaoAtiva]} onPress={() => setFiltroTipo(t)}>
                                <Text style={[styles.txtOpcao, filtroTipo === t && styles.txtOpcaoAtiva]}>
                                    {t === 'todos' ? 'TODOS' : t === 'normais' ? 'PADRÃO' : 'PERSONALIZADA'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    {/* Filtro Período */}
                    <Text style={styles.labelSecaoFiltro}>Período:</Text>
                    <View style={styles.rowFiltros}>
                        {(['semana', 'mes', 'ano', 'todos'] as Periodo[]).map((p) => (
                            <TouchableOpacity key={p} style={[styles.opcaoFiltro, filtroPeriodo === p && styles.opcaoAtiva]} onPress={() => setFiltroPeriodo(p)}>
                                <Text style={[styles.txtOpcao, filtroPeriodo === p && styles.txtOpcaoAtiva]}>
                                    {p === 'semana' ? '1 SEMANA' : p === 'mes' ? '1 MÊS' : p === 'ano' ? '1 ANO' : 'TODOS'}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

                    {/* Filtro de SKU */}
                    <Text style={styles.labelSecaoFiltro}>SKU do Produto:</Text>
                    <TouchableOpacity style={styles.dropdownSeletor} onPress={() => setAbrirSeletorModelo(!abrirSeletorModelo)}>
                        <Text style={styles.txtDropdownSeletor}>
                            {filtroModelo === 'todos' ? 'TODOS' : filtroModelo.toUpperCase()}
                        </Text>
                        <View style={styles.containerSetaDropdown}>
                            <Ionicons name={abrirSeletorModelo ? "chevron-up" : "chevron-down"} size={16} color="#666" />
                        </View>
                    </TouchableOpacity>

                    {abrirSeletorModelo && (
                        <View style={styles.listaModelosDropdown}>
                            {skusDisponiveis.map((sku) => (
                                <TouchableOpacity
                                    key={sku}
                                    style={[styles.itemModeloLinha, filtroModelo === sku && styles.itemModeloAtivo]}
                                    onPress={() => {
                                        setFiltroModelo(sku);
                                        setAbrirSeletorModelo(false);
                                    }}
                                >
                                    <Text style={[styles.txtItemModelo, filtroModelo === sku && styles.txtItemModeloAtivo]}>
                                        {sku === 'todos' ? 'TODOS' : sku.toUpperCase()}
                                    </Text>
                                    <View style={styles.containerIconeCheck}>
                                        {filtroModelo === sku && <Ionicons name="checkmark-sharp" size={18} color="#030303" />}
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}
                </View>
            )}

            {loading ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#007AFF" />
                </View>
            ) : error ? (
                <View style={styles.centerContainer}>
                    <Text style={styles.errorText}>{error}</Text>
                </View>
            ) : (
                <FlatList
                    data={lotesFiltrados}
                    keyExtractor={(item) => item.id}
                    renderItem={renderLote}
                    contentContainerStyle={styles.listContainer}
                    showsVerticalScrollIndicator={false}
                    refreshing={loading}
                    onRefresh={buscarHistorico}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>
                            {aba === 'canceladas'
                                ? 'Nenhuma OP cancelada no período e filtros escolhidos.'
                                : 'Nenhuma produção corresponde aos filtros aplicados.'}
                        </Text>
                    }
                />
            )}

            <LinhaDoTempoOP opId={opHistorico} onFechar={() => setOpHistorico(null)} />
        </View>
    );
}

const styles = StyleSheet.create({
    finalizadaPorText: { fontSize: 12, color: '#888', marginTop: 4 },
    container: { flex: 1, backgroundColor: '#F5F5F7', paddingHorizontal: 16, paddingTop: 50 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    btnVoltar: { paddingVertical: 5, flexDirection: 'row', alignItems: 'center' },
    txtVoltar: { color: '#050505', fontSize: 16, fontWeight: '500' },
    btnAcaoFiltro: { backgroundColor: '#FFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5EA' },
    txtAcaoFiltro: { color: '#121212', fontWeight: '600', fontSize: 14 },
    titulo: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 15 },

    // Painel de Filtros Modernizado
    painelFiltros: { backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 15, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
    labelSecaoFiltro: { fontSize: 11, fontWeight: 'bold', color: '#666', marginTop: 10, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    rowFiltros: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
    opcaoFiltro: { backgroundColor: '#F2F2F7', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
    opcaoAtiva: { backgroundColor: '#121212' },
    txtOpcao: { color: '#121212', fontSize: 10, fontWeight: '600' },
    txtOpcaoAtiva: { color: '#FFFFFF' },

    cabecalhoPainelFiltros: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#E5E5EA' },
    tituloPainelFiltros: { fontSize: 16, fontWeight: 'bold', color: '#121212' },
    btnLimparFiltros: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6, backgroundColor: '#F2F2F7' },
    txtLimparFiltros: { fontSize: 12, fontWeight: '600', color: '#121212' },

    // Estilos do Novo Dropdown de Modelos
    dropdownSeletor: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F2F2F7', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, marginTop: 2, borderWidth: 1, borderColor: '#E5E5EA' },
    txtDropdownSeletor: { fontSize: 12, color: '#121212', fontWeight: '500', flex: 1, paddingRight: 8 },
    listaModelosDropdown: { backgroundColor: '#FFFFFF', borderRadius: 8, marginTop: 4, borderWidth: 1, borderColor: '#E5E5EA', overflow: 'hidden' },
    itemModeloLinha: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#E5E5EA' },
    itemModeloAtivo: { backgroundColor: '#F2F2F7' },
    txtItemModelo: { fontSize: 12, color: '#121212', fontWeight: '500', flex: 1, paddingRight: 8 },
    txtItemModeloAtivo: { color: '#121212', fontWeight: 'bold' },
    containerIconeCheck: { width: 20, alignItems: 'center', justifyContent: 'center' },
    containerSetaDropdown: { width: 20, alignItems: 'center', justifyContent: 'center' },

    // Novo container para alinhar o ícone de tesoura perfeitamente com o texto corrido
    containerPersonalizacao: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, backgroundColor: '#F3E5F5', padding: 6, borderRadius: 6 },
    detalhePersonalizacao: { fontSize: 13, color: '#7b1fa2', fontStyle: 'italic', flex: 1 },

    listContainer: { paddingBottom: 24 },
    // Abas (iguais às da tela Vendas)
    abas: { flexDirection: 'row', backgroundColor: '#E9E9EE', borderRadius: 10, padding: 3, marginBottom: 12 },
    aba: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 9, borderRadius: 8 },
    abaAtiva: { backgroundColor: '#FFF', elevation: 1, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
    txtAba: { fontSize: 14, fontWeight: '600', color: '#666' },
    txtAbaAtiva: { color: '#121212' },
    cardCancelada: { backgroundColor: '#FDF6F5' },
    containerMotivo: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8, backgroundColor: '#FADBD8', padding: 6, borderRadius: 6 },
    txtMotivo: { fontSize: 13, color: '#922B21', fontStyle: 'italic', flex: 1 },
    card: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, marginBottom: 12, borderLeftWidth: 5, elevation: 1 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    codigoContainer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    codigoText: { fontSize: 15, fontWeight: 'bold', color: '#222' },
    badgePersonalizado: { backgroundColor: '#E1BEE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    badgeText: { color: '#4a148c', fontSize: 10, fontWeight: 'bold' },
    dataText: { fontSize: 12, color: '#777' },
    modeloText: { fontSize: 16, color: '#444', fontWeight: '500', marginBottom: 6 },
    footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F0F0F2', marginTop: 6 },
    labelTotal: { fontSize: 13, color: '#666' },
    qtdText: { fontSize: 14, fontWeight: 'bold', color: '#333' },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100 },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 40, fontSize: 16 }
});