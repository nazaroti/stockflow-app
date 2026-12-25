import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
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
import { IconeCategoria } from '@/components/icone-categoria';
import { apiFetch } from '@/services/api';
import { Alert } from '@/utils/alerta';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { Categoria, Grade, ModeloCatalogo, descreverGrade } from './tipos';

// Aba "Catálogo" (só o dono): produtos ativos e desativados.
// Tocar abre a edição: nome, categoria e ativar/desativar o produto.

type Filtro = 'ativos' | 'desativados';

type Props = {
    modelos: ModeloCatalogo[];
    categorias: Categoria[];
    grades: Grade[];
    carregando: boolean;
    onRecarregar: () => Promise<void> | void;
};

function formatarData(iso?: string | null) {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
}

export function CatalogoProdutos({ modelos, categorias, grades, carregando, onRecarregar }: Props) {
    const [filtro, setFiltro] = useState<Filtro>('ativos');
    const [emEdicao, setEmEdicao] = useState<ModeloCatalogo | null>(null);
    const [nome, setNome] = useState('');
    const [categoriaId, setCategoriaId] = useState<number | null>(null);
    const [salvando, setSalvando] = useState(false);

    const ativos = modelos.filter((m) => m.ativo);
    const desativados = modelos.filter((m) => !m.ativo);
    const lista = filtro === 'ativos' ? ativos : desativados;
    const tamanhosDe = (m: ModeloCatalogo) => {
        const g = grades.find((x) => x.id === m.grade_id);
        return g ? descreverGrade(g) : m.grade ?? '';
    };

    const abrir = (m: ModeloCatalogo) => {
        setEmEdicao(m);
        setNome(m.nome);
        setCategoriaId(m.categoria_id);
    };

    const fechar = () => {
        if (!salvando) setEmEdicao(null);
    };

    const mudou = !!emEdicao && (nome.trim() !== emEdicao.nome || categoriaId !== emEdicao.categoria_id);

    const salvar = async () => {
        if (!emEdicao) return;
        if (nome.trim().length < 3) return Alert.alert('Atenção', 'O nome precisa ter pelo menos 3 caracteres.');
        try {
            setSalvando(true);
            await apiFetch(`/modelos/${encodeURIComponent(emEdicao.sku)}`, {
                method: 'PUT',
                body: JSON.stringify({ nome: nome.trim(), categoria_id: categoriaId }),
            });
            setEmEdicao(null);
            await onRecarregar();
            Alert.alert('Produto salvo', `${emEdicao.sku} foi atualizado.`);
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            Alert.alert('Não foi possível salvar', err?.message || 'Falha na comunicação com o servidor.');
        } finally {
            setSalvando(false);
        }
    };

    const alterarSituacao = (m: ModeloCatalogo) => {
        const ativar = !m.ativo;
        const executar = async () => {
            try {
                setSalvando(true);
                await apiFetch(`/modelos/${encodeURIComponent(m.sku)}/ativo`, { method: 'PUT', body: JSON.stringify({ ativo: ativar }) });
                setEmEdicao(null);
                await onRecarregar();
                setFiltro(ativar ? 'ativos' : 'desativados');
            } catch (err: any) {
                if (await tratarSessaoExpirada(err)) return;
                Alert.alert('Erro', err?.message || 'Não foi possível alterar o produto.');
            } finally {
                setSalvando(false);
            }
        };
        Alert.alert(
            ativar ? 'Reativar produto' : 'Desativar produto',
            ativar
                ? `${m.sku} volta a aparecer na Produção e nas entradas de estoque.`
                : `${m.sku} sai da Produção e das entradas de estoque. O histórico é mantido, as peças que sobraram ` +
                  `continuam podendo ser vendidas, e as vendas do Mercado Livre continuam baixando o estoque.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                { text: ativar ? 'Reativar' : 'Desativar', style: ativar ? 'default' : 'destructive', onPress: executar },
            ]
        );
    };

    const renderModelo = ({ item }: { item: ModeloCatalogo }) => {
        const icone = categorias.find((c) => c.id === item.categoria_id)?.icone;
        return (
            <TouchableOpacity
                style={[styles.card, !item.ativo && styles.cardInativo]}
                onPress={() => abrir(item)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Editar ${item.nome}`}
            >
                <View style={[styles.circulo, !item.ativo && { opacity: 0.5 }]}>
                    <IconeCategoria icone={icone} tamanho={24} />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={styles.sku}>Ref: {item.sku}</Text>
                    <Text style={[styles.nome, !item.ativo && { color: '#888' }]} numberOfLines={2}>{item.nome}</Text>
                    <Text style={styles.detalhe}>
                        {[item.categoria, `Tamanhos ${tamanhosDe(item)}`, `${item.total_pecas} peça(s) em estoque`].filter(Boolean).join(' · ')}
                    </Text>
                    {!item.ativo && (
                        <Text style={styles.txtDesativado}>
                            Desativado{item.desativado_em ? ` em ${formatarData(item.desativado_em)}` : ''}
                        </Text>
                    )}
                </View>
                <Feather name="chevron-right" size={18} color="#bbb" />
            </TouchableOpacity>
        );
    };

    return (
        <View style={{ flex: 1 }}>
            <View style={styles.filtros}>
                {(['ativos', 'desativados'] as Filtro[]).map((f) => (
                    <TouchableOpacity key={f} style={[styles.filtro, filtro === f && styles.filtroAtivo]} onPress={() => setFiltro(f)}>
                        <Text style={[styles.txtFiltro, filtro === f && styles.txtFiltroAtivo]}>
                            {f === 'ativos' ? `Ativos (${ativos.length})` : `Desativados (${desativados.length})`}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            <FlatList
                data={lista}
                keyExtractor={(m) => m.sku}
                renderItem={renderModelo}
                contentContainerStyle={styles.listContainer}
                showsVerticalScrollIndicator={false}
                refreshing={carregando}
                onRefresh={onRecarregar}
                ListEmptyComponent={
                    <Text style={styles.emptyText}>
                        {filtro === 'ativos' ? 'Nenhum produto ativo encontrado.' : 'Nenhum produto desativado.'}
                    </Text>
                }
            />

            {/* Editar produto */}
            <Modal visible={emEdicao !== null} transparent animationType="fade" onRequestClose={fechar}>
                <View style={styles.modalFundo}>
                    <View style={styles.modalCaixa}>
                        <ScrollView keyboardShouldPersistTaps="handled">
                            <Text style={styles.modalTitulo}>Ref: {emEdicao?.sku}</Text>
                            {emEdicao && (
                                <Text style={styles.modalSub}>
                                    Todas as cores · tamanhos {tamanhosDe(emEdicao)}
                                </Text>
                            )}

                            {!!emEdicao && !emEdicao.ativo && (
                                <View style={styles.avisoDesativado}>
                                    <Feather name="pause-circle" size={16} color="#922B21" />
                                    <Text style={styles.txtAvisoDesativado}>
                                        Produto desativado: não aparece na Produção nem nas entradas de estoque.
                                    </Text>
                                </View>
                            )}

                            <Text style={styles.label}>Nome</Text>
                            <TextInput style={styles.input} value={nome} onChangeText={setNome} maxLength={150} editable={!salvando} />

                            <Text style={styles.label}>Categoria</Text>
                            <View style={styles.chips}>
                                {categorias.map((c) => {
                                    const ativa = categoriaId === c.id;
                                    return (
                                        <TouchableOpacity
                                            key={c.id}
                                            style={[styles.chip, ativa && styles.chipAtivo]}
                                            onPress={() => setCategoriaId(c.id)}
                                            disabled={salvando}
                                        >
                                            <IconeCategoria icone={c.icone} tamanho={18} cor={ativa ? '#b1853a' : '#888'} />
                                            <Text style={[styles.txtChip, ativa && styles.txtChipAtivo]}>{c.nome}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={styles.botoes}>
                                <TouchableOpacity style={styles.btnCancelar} onPress={fechar} disabled={salvando}>
                                    <Text style={styles.txtCancelar}>Cancelar</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.btnSalvar, (salvando || !mudou) && { opacity: 0.5 }]}
                                    onPress={salvar}
                                    disabled={salvando || !mudou}
                                >
                                    {salvando ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.txtSalvar}>Salvar</Text>}
                                </TouchableOpacity>
                            </View>

                            {emEdicao && (
                                <TouchableOpacity
                                    style={[styles.btnSituacao, emEdicao.ativo ? styles.btnDesativar : styles.btnReativar]}
                                    onPress={() => alterarSituacao(emEdicao)}
                                    disabled={salvando}
                                >
                                    <Feather name={emEdicao.ativo ? 'pause-circle' : 'play-circle'} size={16} color={emEdicao.ativo ? '#c62828' : '#2e7d32'} />
                                    <Text style={[styles.txtSituacao, { color: emEdicao.ativo ? '#c62828' : '#2e7d32' }]}>
                                        {emEdicao.ativo ? 'Desativar produto' : 'Reativar produto'}
                                    </Text>
                                </TouchableOpacity>
                            )}

                            <Text style={styles.rodape}>
                                O SKU e a grade de tamanhos não mudam depois do cadastro: o estoque, as OPs e os
                                anúncios do Mercado Livre dependem deles.
                            </Text>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    filtros: { flexDirection: 'row', gap: 8, marginBottom: 10 },
    filtro: { backgroundColor: '#FFF', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: '#E5E5EA' },
    filtroAtivo: { backgroundColor: '#121212', borderColor: '#121212' },
    txtFiltro: { fontSize: 12, fontWeight: '600', color: '#444' },
    txtFiltroAtivo: { color: '#FFF' },

    listContainer: { paddingBottom: 24, flexGrow: 1 },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 10, elevation: 1, borderWidth: 1, borderColor: '#EEEEEE' },
    cardInativo: { backgroundColor: '#FAFAFA' },
    circulo: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fdf8ee', justifyContent: 'center', alignItems: 'center' },
    sku: { fontSize: 12, color: '#888', fontWeight: '600' },
    nome: { fontSize: 15, fontWeight: 'bold', color: '#222', marginTop: 1 },
    detalhe: { fontSize: 12, color: '#666', marginTop: 3 },
    txtDesativado: { fontSize: 11, color: '#c62828', fontWeight: '600', marginTop: 3 },
    emptyText: { textAlign: 'center', color: '#777', marginTop: 40, fontSize: 14 },

    modalFundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
    modalCaixa: { backgroundColor: '#FFF', borderRadius: 14, padding: 18, width: '100%', maxWidth: 520, maxHeight: '90%', alignSelf: 'center' },
    modalTitulo: { fontSize: 18, fontWeight: 'bold', color: '#222' },
    modalSub: { fontSize: 12, color: '#888', marginTop: 2 },
    avisoDesativado: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FADBD8', padding: 10, borderRadius: 8, marginTop: 12 },
    txtAvisoDesativado: { fontSize: 12, color: '#922B21', flex: 1 },
    label: { fontSize: 12, fontWeight: 'bold', color: '#666', marginTop: 14, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { backgroundColor: '#F2F2F7', borderRadius: 8, paddingHorizontal: 12, height: 46, fontSize: 15, color: '#121212', borderWidth: 1, borderColor: '#E5E5EA' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F2F2F7', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1.5, borderColor: '#E5E5EA' },
    chipAtivo: { backgroundColor: '#FBF6EE', borderColor: '#b1853a' },
    txtChip: { fontSize: 13, color: '#444', fontWeight: '500' },
    txtChipAtivo: { color: '#121212', fontWeight: 'bold' },
    botoes: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
    btnCancelar: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#F2F2F7' },
    txtCancelar: { color: '#121212', fontWeight: '600' },
    btnSalvar: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#121212', minWidth: 90, alignItems: 'center' },
    txtSalvar: { color: '#FFF', fontWeight: '600' },
    btnSituacao: { flexDirection: 'row', gap: 8, borderRadius: 10, height: 46, justifyContent: 'center', alignItems: 'center', marginTop: 14, borderWidth: 1 },
    btnDesativar: { borderColor: '#F3C7C7', backgroundColor: '#FFF5F5' },
    btnReativar: { borderColor: '#C8E6C9', backgroundColor: '#F3FBF3' },
    txtSituacao: { fontSize: 14, fontWeight: '600' },
    rodape: { fontSize: 11, color: '#999', marginTop: 14, lineHeight: 16 },
});
