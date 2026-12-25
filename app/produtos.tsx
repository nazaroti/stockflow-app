import { Feather, Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { apiFetch, getUsuarioLogado } from '@/services/api';
import { Alert } from '@/utils/alerta';
import { compararModelos } from '@/utils/ordenacao';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { CatalogoProdutos } from '@/components/produtos/catalogo-produtos';
import { NovoProduto } from '@/components/produtos/novo-produto';
import { Categoria, Grade, ModeloCatalogo } from '@/components/produtos/tipos';
import { temAcessoTotal } from '@/utils/papeis';

/**
 * Produtos, em abas (Catálogo e Novo só para o dono):
 *  - Estoque ideal: ideal por variação (cor/tamanho) dos produtos ativos; abaixo dele a
 *    variação fica vermelha no Estoque ("ESTOQUE BAIXO"). Ideal 0 = sem alerta.
 *  - Catálogo: produtos ativos e desativados; editar nome, categoria e variações; desativar.
 *  - Novo: cadastrar produto escolhendo as variações (cor x tamanho) que ele terá.
 */

type Modelo = ModeloCatalogo;
type Aba = 'ideal' | 'catalogo' | 'novo';

const IDEAL_MAXIMO = 9999;

export default function ProdutosScreen() {
    const [modelos, setModelos] = useState<Modelo[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busca, setBusca] = useState('');
    const [ehDono, setEhDono] = useState(false);
    const [aba, setAba] = useState<Aba>('ideal');
    const [categorias, setCategorias] = useState<Categoria[]>([]);
    const [grades, setGrades] = useState<Grade[]>([]);
    const [cores, setCores] = useState<string[]>([]);

    // Edição
    const [emEdicao, setEmEdicao] = useState<Modelo | null>(null);
    const [idealTexto, setIdealTexto] = useState('');
    const [salvando, setSalvando] = useState(false);

    const carregar = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const eu = await getUsuarioLogado();
            const dono = temAcessoTotal(eu?.papel);
            setEhDono(dono);
            const [dados, cats, grds, crs]: [Modelo[], Categoria[], Grade[], string[]] = await Promise.all([
                apiFetch('/modelos'),
                dono ? apiFetch('/categorias') : Promise.resolve([]),
                dono ? apiFetch('/grades') : Promise.resolve([]),
                dono ? apiFetch('/opcoes/cores') : Promise.resolve([]),
            ]);
            setModelos([...dados].sort(compararModelos));
            setCategorias(cats ?? []);
            setGrades(grds ?? []);
            setCores(crs ?? []);
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            setError(err?.message || 'Erro de conexão.');
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            carregar();
        }, [carregar])
    );

    const filtrados = useMemo(() => {
        const termo = busca.trim().toUpperCase();
        if (!termo) return modelos;
        return modelos.filter((m) => m.sku.toUpperCase().includes(termo) || m.nome.toUpperCase().includes(termo));
    }, [modelos, busca]);
    // Estoque ideal: só os produtos ativos (os desativados ficam na aba Catálogo)
    const filtradosIdeal = useMemo(() => filtrados.filter((m) => m.ativo), [filtrados]);

    const SUBTITULOS: Record<Aba, string> = {
        ideal: ehDono
            ? 'Toque em um produto para editar o estoque ideal.'
            : 'Toque em um produto para ver os detalhes. Apenas o dono ou um administrador pode editar.',
        catalogo: 'Toque em um produto para editar as variações ou desativá-lo.',
        novo: 'Cadastre o produto e marque as cores e tamanhos que ele terá.',
    };

    const abrirEdicao = (m: Modelo) => {
        setIdealTexto(String(m.estoque_ideal));
        setEmEdicao(m);
    };

    const idealNumero = /^\d+$/.test(idealTexto.trim()) ? Number(idealTexto.trim()) : NaN;
    const idealValido = Number.isInteger(idealNumero) && idealNumero >= 0 && idealNumero <= IDEAL_MAXIMO;

    const ajustarIdeal = (delta: number) => {
        const atual = Number.isInteger(idealNumero) ? idealNumero : 0;
        setIdealTexto(String(Math.min(IDEAL_MAXIMO, Math.max(0, atual + delta))));
    };

    const salvar = async () => {
        if (!emEdicao || !idealValido || salvando) return;
        try {
            setSalvando(true);
            await apiFetch(`/modelos/${encodeURIComponent(emEdicao.sku)}/estoque-ideal`, {
                method: 'PUT',
                body: JSON.stringify({ estoque_ideal: idealNumero }),
            });
            setEmEdicao(null);
            await carregar();
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            Alert.alert('Não foi possível salvar', err?.message || 'Falha na comunicação com o servidor.');
        } finally {
            setSalvando(false);
        }
    };

    const renderModelo = ({ item }: { item: Modelo }) => {
        const emAlerta = item.abaixo_ideal > 0;
        return (
            <TouchableOpacity
                style={[styles.card, { borderLeftColor: emAlerta ? '#d32f2f' : '#e0e0e0' }]}
                onPress={() => abrirEdicao(item)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Editar ${item.nome}`}
            >
                <View style={{ flex: 1 }}>
                    <View style={styles.linhaTopo}>
                        <Text style={styles.sku}>Ref: {item.sku}</Text>
                        {emAlerta && (
                            <View style={styles.badgeAlerta}>
                                <Feather name="alert-triangle" size={10} color="#c62828" style={{ marginRight: 2 }} />
                                <Text style={styles.txtBadgeAlerta}>
                                    {item.abaixo_ideal} DE {item.variacoes} ABAIXO DO IDEAL
                                </Text>
                            </View>
                        )}
                    </View>
                    <Text style={styles.nome}>{item.nome}</Text>
                    {!!item.categoria && <Text style={styles.detalhe}>{item.categoria}</Text>}
                    <Text style={styles.detalhe}>
                        {item.variacoes} variações no estoque · {item.total_pecas} peças
                    </Text>
                </View>

                <View style={styles.boxIdeal}>
                    <Text style={styles.labelIdeal}>IDEAL</Text>
                    <Text style={styles.valorIdeal}>{item.estoque_ideal > 0 ? item.estoque_ideal : '—'}</Text>
                    <Text style={styles.labelIdeal}>{item.estoque_ideal > 0 ? 'por variação' : 'sem alerta'}</Text>
                </View>
            </TouchableOpacity>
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

            <Text style={styles.titulo}>Produtos</Text>
            <Text style={styles.subtitulo}>{SUBTITULOS[aba]}</Text>

            {/* Abas (mesmo visual de Vendas, Histórico de OPs e Funcionários): Catálogo e Novo só para o dono */}
            {ehDono && (
                <View style={styles.abas}>
                    {(['ideal', 'catalogo', 'novo'] as Aba[]).map((a) => (
                        <TouchableOpacity key={a} style={[styles.aba, aba === a && styles.abaAtiva]} onPress={() => setAba(a)}>
                            <Text style={[styles.txtAba, aba === a && styles.txtAbaAtiva]}>
                                {a === 'ideal' ? 'Estoque ideal' : a === 'catalogo' ? 'Catálogo' : 'Novo'}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            )}

            {aba !== 'novo' && (
            <View style={styles.boxBusca}>
                <Feather name="search" size={16} color="#888" style={{ marginRight: 8 }} />
                <TextInput
                    style={styles.inputBusca}
                    placeholder="Buscar por nome ou SKU"
                    placeholderTextColor="#999"
                    value={busca}
                    onChangeText={setBusca}
                    autoCapitalize="characters"
                />
                {!!busca && (
                    <TouchableOpacity onPress={() => setBusca('')} hitSlop={8}>
                        <Feather name="x" size={16} color="#888" />
                    </TouchableOpacity>
                )}
            </View>
            )}

            {loading && modelos.length === 0 ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#b1853a" />
                </View>
            ) : error ? (
                <View style={styles.centerContainer}>
                    <Text style={styles.errorText}>{error}</Text>
                </View>
            ) : aba === 'catalogo' ? (
                <CatalogoProdutos
                    modelos={filtrados}
                    categorias={categorias}
                    grades={grades}
                    carregando={loading}
                    onRecarregar={carregar}
                />
            ) : aba === 'novo' ? (
                <NovoProduto
                    categorias={categorias}
                    grades={grades}
                    cores={cores}
                    modelos={modelos}
                    onCorCriada={(nome) => setCores((atual) => [...atual, nome])}
                    onCriado={async (sku) => {
                        await carregar();
                        setBusca(sku);
                        setAba('catalogo');
                    }}
                />
            ) : (
                <FlatList
                    data={filtradosIdeal}
                    keyExtractor={(m) => m.sku}
                    renderItem={renderModelo}
                    contentContainerStyle={styles.listContainer}
                    showsVerticalScrollIndicator={false}
                    refreshing={loading}
                    onRefresh={carregar}
                    ListEmptyComponent={<Text style={styles.emptyText}>Nenhum produto encontrado.</Text>}
                />
            )}

            {/* Editar produto */}
            <Modal visible={emEdicao !== null} transparent animationType="fade" onRequestClose={() => setEmEdicao(null)}>
                <View style={styles.modalFundo}>
                    <View style={styles.modalCaixa}>
                        <Text style={styles.modalTitulo}>{emEdicao?.nome}</Text>
                        <Text style={styles.modalSub}>Ref: {emEdicao?.sku}</Text>

                        <Text style={styles.labelSecao}>Estoque ideal por variação</Text>
                        <Text style={styles.modalTexto}>
                            Cada cor/tamanho deste produto com menos peças que o ideal aparece em vermelho no Estoque.
                            Use 0 para não alertar.
                        </Text>

                        {ehDono ? (
                            <View style={styles.stepper}>
                                <TouchableOpacity style={styles.btnStepper} onPress={() => ajustarIdeal(-1)} disabled={salvando}>
                                    <Feather name="minus" size={20} color="#121212" />
                                </TouchableOpacity>
                                <TextInput
                                    style={[styles.inputIdeal, !idealValido && styles.inputInvalido]}
                                    value={idealTexto}
                                    onChangeText={(t) => setIdealTexto(t.replace(/[^0-9]/g, '').slice(0, 4))}
                                    keyboardType="number-pad"
                                    maxLength={4}
                                    selectTextOnFocus
                                />
                                <TouchableOpacity style={styles.btnStepper} onPress={() => ajustarIdeal(1)} disabled={salvando}>
                                    <Feather name="plus" size={20} color="#121212" />
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <Text style={styles.valorSomenteLeitura}>
                                {emEdicao?.estoque_ideal ? `${emEdicao.estoque_ideal} peças por variação` : 'Sem alerta (0)'}
                            </Text>
                        )}

                        {emEdicao && emEdicao.abaixo_ideal > 0 && (
                            <Text style={styles.txtAlertaModal}>
                                Hoje {emEdicao.abaixo_ideal} de {emEdicao.variacoes} variações estão abaixo de {emEdicao.estoque_ideal}.
                            </Text>
                        )}

                        <View style={styles.modalBotoes}>
                            <TouchableOpacity style={styles.btnCancelar} onPress={() => setEmEdicao(null)} disabled={salvando}>
                                <Text style={styles.txtCancelar}>{ehDono ? 'Cancelar' : 'Fechar'}</Text>
                            </TouchableOpacity>
                            {ehDono && (
                                <TouchableOpacity
                                    style={[styles.btnSalvar, (!idealValido || salvando) && { opacity: 0.5 }]}
                                    onPress={salvar}
                                    disabled={!idealValido || salvando}
                                >
                                    {salvando ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.txtSalvar}>Salvar</Text>}
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', paddingHorizontal: 16, paddingTop: 50 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    btnVoltar: { paddingVertical: 5, flexDirection: 'row', alignItems: 'center' },
    txtVoltar: { color: '#050505', fontSize: 16, fontWeight: '500' },
    titulo: { fontSize: 24, fontWeight: 'bold', color: '#333' },
    subtitulo: { fontSize: 13, color: '#777', marginTop: 2, marginBottom: 12 },

    // Abas (iguais às de Vendas, Histórico de OPs e Funcionários)
    abas: { flexDirection: 'row', backgroundColor: '#E9E9EE', borderRadius: 10, padding: 3, marginBottom: 12 },
    aba: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 9, borderRadius: 8 },
    abaAtiva: { backgroundColor: '#FFF', elevation: 1, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
    txtAba: { fontSize: 13, fontWeight: '600', color: '#666' },
    txtAbaAtiva: { color: '#121212' },

    boxBusca: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: '#E5E5EA', marginBottom: 12 },
    inputBusca: { flex: 1, fontSize: 14, color: '#222', paddingVertical: 2 },

    listContainer: { paddingBottom: 24, flexGrow: 1 },
    card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 10, borderLeftWidth: 5, elevation: 1 },
    linhaTopo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    sku: { fontSize: 12, color: '#888', fontWeight: '600' },
    badgeAlerta: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffebee', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
    txtBadgeAlerta: { color: '#c62828', fontSize: 9, fontWeight: 'bold' },
    nome: { fontSize: 15, fontWeight: 'bold', color: '#222', marginTop: 2 },
    detalhe: { fontSize: 12, color: '#666', marginTop: 2 },
    boxIdeal: { alignItems: 'center', minWidth: 72, marginLeft: 10, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 10, backgroundColor: '#F2F2F7' },
    labelIdeal: { fontSize: 9, color: '#777', fontWeight: '600' },
    valorIdeal: { fontSize: 22, fontWeight: 'bold', color: '#121212' },

    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingBottom: 100, paddingHorizontal: 20 },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 40, fontSize: 14 },

    modalFundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
    modalCaixa: { backgroundColor: '#FFF', borderRadius: 14, padding: 18, width: '100%', maxWidth: 480, alignSelf: 'center' },
    modalTitulo: { fontSize: 18, fontWeight: 'bold', color: '#222' },
    modalSub: { fontSize: 12, color: '#888', marginTop: 2 },
    labelSecao: { fontSize: 11, fontWeight: 'bold', color: '#666', marginTop: 16, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.5 },
    modalTexto: { fontSize: 13, color: '#555', lineHeight: 18 },
    stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14, gap: 12 },
    btnStepper: { width: 44, height: 44, borderRadius: 10, backgroundColor: '#F2F2F7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E5E5EA' },
    inputIdeal: { width: 90, height: 48, borderRadius: 10, borderWidth: 1, borderColor: '#E5E5EA', textAlign: 'center', fontSize: 22, fontWeight: 'bold', color: '#121212' },
    inputInvalido: { borderColor: '#d32f2f' },
    valorSomenteLeitura: { fontSize: 16, fontWeight: 'bold', color: '#121212', marginTop: 10 },
    txtAlertaModal: { fontSize: 12, color: '#c62828', marginTop: 12 },
    modalBotoes: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
    btnCancelar: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#F2F2F7' },
    txtCancelar: { color: '#121212', fontWeight: '600' },
    btnSalvar: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#121212', minWidth: 90, alignItems: 'center' },
    txtSalvar: { color: '#FFF', fontWeight: '600' },
});
