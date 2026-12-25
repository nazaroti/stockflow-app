import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    SectionList,
    StyleSheet,
    Switch,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Alert } from '@/utils/alerta';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiFetch, getUsuarioLogado } from '../../services/api';
import { temAcessoTotal } from '@/utils/papeis';
import { LinhaDoTempoOP } from '@/components/producao/linha-do-tempo-op';
import { compararModelos, compararTamanhos } from '@/utils/ordenacao';
import { tratarSessaoExpirada } from '@/utils/sessao';

// Definição dos tipos de dados
interface ModeloOpcao {
    sku: string;
    nome: string;
}

interface Producao {
    id?: number;
    sku: string;
    nome: string;
    cor: string;
    tamanho: string;
    qtd: number;
    personalizada: boolean;
    descricao_personalizacao: string | null;
    data_criacao?: string;
    data_atualizacao?: string; // na OP finalizada, é quando ela foi finalizada
    status?: string;
    origem?: 'app' | 'mercado_livre';
    criado_por_nome?: string | null;
    ultima_acao_por?: string | null;
    pode_cancelar?: boolean;
    pedido_ml_id?: string | null;      // OP gerada por venda do ML: pedido que ela atende
    entregue_ao_pedido?: boolean;      // finalizada com o pedido ativo: peças foram para o cliente
    pedido_ml_status?: string | null;  // situação da venda no app ('baixado', 'estornado' = cancelada...)
}

// OP de venda do ML ainda a entregar: as peças já estão vendidas, por isso tem prioridade
const ehVendaML = (op: Producao) => op.origem === 'mercado_livre';

interface SecaoProducao {
    title: string;
    data: Producao[];
}

export default function ProducaoScreen() {
    const insets = useSafeAreaInsets();

    // Estados do formulário
    const [modelos, setModelos] = useState<ModeloOpcao[]>([]);
    const [cores, setCores] = useState<string[]>([]);
    const [tamanhos, setTamanhos] = useState<string[]>([]);

    const [modeloSelecionado, setModeloSelecionado] = useState<ModeloOpcao | null>(null);
    const [corSelecionada, setCorSelecionada] = useState('');
    const [tamanhoSelecionado, setTamanhoSelecionado] = useState('');
    const [qtd, setQtd] = useState('1');
    const [personalizada, setPersonalizada] = useState(false);
    const [descricao, setDescricao] = useState('');

    // Estado para guardar as produções divididas em seções
    const [secoesProducoes, setSecoesProducoes] = useState<SecaoProducao[]>([]);

    // Estados dos modais de seleção
    const [modalModeloVisivel, setModalModeloVisivel] = useState(false);
    const [modalCorVisivel, setModalCorVisivel] = useState(false);
    const [modalTamanhoVisivel, setModalTamanhoVisivel] = useState(false);

    const [carregando, setCarregando] = useState(false);
    const [atualizando, setAtualizando] = useState(false); // puxar a lista para baixo
    // Criar OP: só dono e administradores (o funcionário inicia e avança as etapas).
    // null enquanto lê o usuário, para o formulário não piscar na tela do funcionário.
    const [podeCriarOP, setPodeCriarOP] = useState<boolean | null>(null);

    useEffect(() => {
        getUsuarioLogado().then((u) => setPodeCriarOP(temAcessoTotal(u?.papel)));
    }, []);

    // Linha do tempo (todos) e cancelamento (conforme pode_cancelar de cada OP)
    const [opHistorico, setOpHistorico] = useState<number | null>(null);
    const [opCancelar, setOpCancelar] = useState<Producao | null>(null);
    const [motivoCancelamento, setMotivoCancelamento] = useState('');
    const [cancelando, setCancelando] = useState(false);

    // Carrega os modelos e a lista de produções ao montar o componente
    useFocusEffect(
        useCallback(() => {
            carregarModelos();
            carregarProducoes();
        }, [])
    );

    // Puxar a lista para baixo: recarrega as OPs e os modelos sem sair da tela
    const atualizarTela = async () => {
        setAtualizando(true);
        try {
            await Promise.all([carregarModelos(), carregarProducoes()]);
        } finally {
            setAtualizando(false);
        }
    };

    // Atualiza as variações disponíveis assim que o modelo é selecionado
    useEffect(() => {
        if (modeloSelecionado) {
            carregarCoresETamanhos(modeloSelecionado.sku);
            setCorSelecionada('');
            setTamanhoSelecionado('');
        }
    }, [modeloSelecionado]);

    const carregarModelos = async () => {
        try {
            const data: ModeloOpcao[] = await apiFetch('/opcoes/modelos');

            setModelos([...data].sort(compararModelos));
        } catch (error) {
            if (await tratarSessaoExpirada(error)) return;
            console.error("Erro ao carregar modelos", error);
        }
    };

    const carregarProducoes = async () => {
        try {
            const data: Producao[] = await apiFetch('/producoes');

            const dadosOrdenados = [...data].sort((a, b) => {
                const dataA = a.data_criacao ? new Date(a.data_criacao).toISOString() : '';
                const dataB = b.data_criacao ? new Date(b.data_criacao).toISOString() : '';

                if (dataA && dataB) {
                    return dataB.localeCompare(dataA);
                }

                const idA = typeof a.id === 'number' ? a.id : parseInt(String(a.id), 10) || 0;
                const idB = typeof b.id === 'number' ? b.id : parseInt(String(b.id), 10) || 0;
                return idB - idA;
            });

            // Vendas do ML primeiro (peças já vendidas, cliente esperando); dentro de cada grupo, mais novas primeiro
            const ativas = dadosOrdenados
                .filter(op => op.status !== 'Peça Finalizada')
                .sort((a, b) => Number(ehVendaML(b)) - Number(ehVendaML(a)));

            // O servidor só manda os lotes finalizados nos últimos 7 dias; mais recentes primeiro
            const finalizadas = dadosOrdenados
                .filter(op => op.status === 'Peça Finalizada')
                .sort((a, b) => new Date(b.data_atualizacao ?? 0).getTime() - new Date(a.data_atualizacao ?? 0).getTime());

            setSecoesProducoes([
                { title: 'Ordens de Produção Ativas', data: ativas },
                { title: 'Lotes Finalizados (últimos 7 dias)', data: finalizadas }
            ]);
        } catch (error) {
            if (await tratarSessaoExpirada(error)) return;
            console.error("Erro ao carregar lista de produções", error);
        }
    };

    // Só as variações habilitadas no catálogo (Produtos); o tamanho depende da cor escolhida
    const carregarCoresETamanhos = async (sku: string) => {
        setCarregando(true);
        try {
            const dadosCores: string[] = await apiFetch(`/opcoes/cores?sku=${encodeURIComponent(sku)}`);
            setCores(dadosCores);
            setTamanhos([]);
        } catch (error) {
            if (await tratarSessaoExpirada(error)) return;
            console.error("Erro ao carregar cores", error);
        } finally {
            setCarregando(false);
        }
    };

    const carregarTamanhos = async (sku: string, cor: string) => {
        setTamanhoSelecionado('');
        setCarregando(true);
        try {
            const dadosTamanhos: string[] = await apiFetch(
                `/opcoes/tamanhos?sku=${encodeURIComponent(sku)}&cor=${encodeURIComponent(cor)}`
            );
            setTamanhos([...dadosTamanhos].sort(compararTamanhos));
        } catch (error) {
            if (await tratarSessaoExpirada(error)) return;
            console.error("Erro ao carregar variações", error);
        } finally {
            setCarregando(false);
        }
    };

    const handleAvancarStatus = async (id: number, statusAtual: string, item: Producao) => {
        const passos = ['Pendente', 'Em Corte', 'Em Preparação', 'Em Costura', 'Em Finalização', 'Peça Finalizada'];
        const proximoIndex = passos.indexOf(statusAtual) + 1;
        if (proximoIndex >= passos.length) return;

        const proximoStatus = passos[proximoIndex];

        // Mesma regra do servidor: as peças só vão para o cliente se a venda ainda está ativa
        // ('baixado'). Venda cancelada (ou pedido arquivado) -> as peças entram no estoque.
        const avisoFinalizar = !item.pedido_ml_id
            ? 'Deseja finalizar esta produção?'
            : item.pedido_ml_status === 'baixado'
                ? `Deseja finalizar esta produção?\n\nAs peças já foram vendidas no Mercado Livre (pedido ${item.pedido_ml_id}): elas vão para o cliente e não entram no estoque.`
                : `Deseja finalizar esta produção?\n\nA venda do Mercado Livre (pedido ${item.pedido_ml_id}) foi cancelada: as ${item.qtd} peça(s) vão para o estoque.`;

        Alert.alert(
            "Confirmar Mudança",
            proximoStatus === 'Peça Finalizada'
                ? avisoFinalizar
                : statusAtual === 'Pendente'
                    ? 'Deseja iniciar a produção desta OP? Ela passa para "Em Corte".'
                    : `Deseja avançar o status para "${proximoStatus}"?`,
            [
                { text: "Cancelar", style: "cancel" },
                {
                    text: proximoStatus === 'Peça Finalizada' ? "Sim, Finalizar" : statusAtual === 'Pendente' ? "Sim, Iniciar" : "Sim, Avançar",
                    onPress: async () => {
                        try {
                            const resposta: { destino?: 'estoque' | 'pedido_ml' | 'personalizada' | null } = await apiFetch(`/producoes/${id}/status`, {
                                method: 'PUT',
                                body: JSON.stringify({ status: proximoStatus })
                            });

                            if (proximoStatus === 'Peça Finalizada') {
                                // O servidor diz para onde as peças foram
                                if (resposta?.destino === 'pedido_ml') {
                                    Alert.alert("Sucesso", `Lote finalizado! ${item.qtd} unidade(s) separadas para o pedido ${item.pedido_ml_id} do Mercado Livre. O estoque não foi alterado.`);
                                } else if (resposta?.destino === 'personalizada') {
                                    Alert.alert("Sucesso", "Produção finalizada! Peça personalizada não foi enviada ao estoque.");
                                } else {
                                    Alert.alert("Sucesso", `Lote finalizado! ${item.qtd} unidades foram adicionadas ao estoque com sucesso.`);
                                }
                            } else {
                                Alert.alert("Sucesso", statusAtual === 'Pendente'
                                    ? 'Produção iniciada! A OP está "Em Corte".'
                                    : `Status avançado para "${proximoStatus}".`);
                            }

                            carregarProducoes();
                        } catch (error: any) {
                            if (await tratarSessaoExpirada(error)) return;
                            console.error(error);
                            Alert.alert("Erro", error.message || "Falha de conexão com o servidor.");
                            carregarProducoes(); // ex.: outra pessoa já avançou esta OP
                        }
                    }
                }
            ]
        );
    };

    // Cancelar OP: a OP não é apagada, fica registrada como cancelada com o motivo
    const abrirCancelamento = (item: Producao) => {
        setMotivoCancelamento('');
        setOpCancelar(item);
    };

    // OP já iniciada (saiu de Pendente): o motivo é obrigatório (o servidor também confere)
    const MOTIVO_MINIMO = 5;
    const motivoObrigatorio = !!opCancelar && opCancelar.status !== 'Pendente';
    const motivoFaltando = motivoObrigatorio && motivoCancelamento.trim().length < MOTIVO_MINIMO;

    const confirmarCancelamento = async () => {
        if (!opCancelar?.id || cancelando) return;
        if (motivoFaltando) {
            Alert.alert("Motivo obrigatório", `Esta OP já foi iniciada (${opCancelar.status}). Informe o motivo do cancelamento (mínimo ${MOTIVO_MINIMO} caracteres).`);
            return;
        }
        setCancelando(true);
        try {
            await apiFetch(`/producoes/${opCancelar.id}/cancelar`, {
                method: 'POST',
                body: JSON.stringify({ motivo: motivoCancelamento.trim() || null })
            });
            setOpCancelar(null);
            Alert.alert("OP cancelada", "A ordem de produção foi cancelada e ficou registrada no Histórico de OPs.");
            carregarProducoes();
        } catch (error: any) {
            if (await tratarSessaoExpirada(error)) return;
            console.error(error);
            Alert.alert("Erro", error.message || "Falha de conexão com o servidor ao tentar cancelar.");
            carregarProducoes();
        } finally {
            setCancelando(false);
        }
    };

    const handleSalvarOrdem = async () => {
        if (!modeloSelecionado || !corSelecionada || !tamanhoSelecionado || !qtd) {
            Alert.alert("Atenção", "Preencha todos os campos obrigatórios.");
            return;
        }

        // Aceita só números inteiros maiores que zero (bloqueia "0", "-3", "2.5", "abc")
        const qtdTexto = qtd.trim();
        const quantidade = Number(qtdTexto);
        if (!/^\d+$/.test(qtdTexto) || quantidade <= 0) {
            Alert.alert("Atenção", "Informe uma quantidade válida (número inteiro maior que zero).");
            return;
        }

        try {
            await apiFetch('/producoes', {
                method: 'POST',
                body: JSON.stringify({
                    sku: modeloSelecionado.sku,
                    nome: modeloSelecionado.nome,
                    cor: corSelecionada,
                    tamanho: tamanhoSelecionado,
                    qtd: quantidade,
                    personalizada,
                    descricao_personalizacao: personalizada ? descricao : null,
                    status: 'Pendente'
                })
            });

            Alert.alert("Sucesso", "Ordem de Produção criada! Ela está Pendente: toque em Iniciar quando a produção começar.");

            setModeloSelecionado(null);
            setCorSelecionada('');
            setTamanhoSelecionado('');
            setQtd('1');
            setPersonalizada(false);
            setDescricao('');

            carregarProducoes();
        } catch (error: any) {
            if (await tratarSessaoExpirada(error)) return;
            console.error(error);
            Alert.alert("Erro", error.message || "Falha na conexão com o servidor.");
        }
    };

    const renderItemProducao = ({ item }: { item: Producao }) => {
        const status = item.status || 'Pendente';
        const coresStatus: Record<string, string> = {
            'Pendente': '#999',
            'Em Corte': '#555',
            'Em Preparação': '#4A90E2',
            'Em Costura': '#F5A623',
            'Em Finalização': '#9013FE',
            'Peça Finalizada': '#2ECC71'
        };

        return (
            <View style={[
                styles.cardItemProducao,
                ehVendaML(item) && styles.cardVendaML,
                status === 'Peça Finalizada' && styles.cardFinalizado,
            ]}>
                {/* Rótulo da venda do Mercado Livre */}
                {ehVendaML(item) && (
                    <View style={styles.faixaVendaML}>
                        <Text style={styles.faixaVendaMLTitulo}>
                            🛒 VENDA ML
                        </Text>
                        <Text style={styles.faixaVendaMLTexto}>
                            {item.pedido_ml_id ? `Pedido ${item.pedido_ml_id}` : 'Mercado Livre'}
                            {status === 'Peça Finalizada'
                                ? (item.entregue_ao_pedido ? ' · entregue ao cliente' : ' · entrou no estoque')
                                : item.pedido_ml_status === 'estornado' ? ' · venda cancelada: peças irão para o estoque' : ''}
                        </Text>
                    </View>
                )}
                <View style={styles.topoCard}>
                    <Text style={styles.nomeJaqueta}>{item.nome}</Text>
                    <Text style={styles.badgeQtd}>{item.qtd} un</Text>
                </View>

                <View style={{ flexDirection: 'column', gap: 4 }}>
                    {/* Linha de cima: Especificações completas da jaqueta */}
                    <Text style={styles.detalhesItem}>
                        SKU: {item.sku} | Cor: {item.cor} | Tam: {item.tamanho}
                    </Text>

                    {/* Linha de baixo: data de criação e quem criou */}
                    {item.data_criacao && (
                        <Text style={styles.txtDataCard}>
                            {new Date(item.data_criacao).toLocaleDateString('pt-BR')}
                            {item.origem === 'mercado_livre'
                                ? ' · gerada pelo Mercado Livre'
                                : item.criado_por_nome ? ` · criada por ${item.criado_por_nome}` : ''}
                        </Text>
                    )}
                    {item.ultima_acao_por && status !== 'Pendente' && (
                        <Text style={styles.txtDataCard}>Última ação: {item.ultima_acao_por}</Text>
                    )}
                </View>

                {item.personalizada && (
                    <View style={styles.containerTagPersonalizada}>
                        <Text style={styles.tagPersonalizada}>★ Sob Medida / Personalizada</Text>
                        {item.descricao_personalizacao && (
                            <Text style={styles.txtDescricaoPersonalizacao}>"{item.descricao_personalizacao}"</Text>
                        )}
                    </View>
                )}

                <View style={styles.linhaStatus}>
                    <Text style={[styles.txtStatus, { color: coresStatus[status] }]}>● {status}</Text>

                    <View style={styles.grupoBotoesCard}>
                        {/* Linha do tempo (todos) */}
                        {item.id !== undefined && (
                            <TouchableOpacity
                                style={styles.btnDeletar}
                                onPress={() => setOpHistorico(item.id!)}
                                accessibilityLabel="Ver histórico da OP"
                            >
                                <Text style={styles.btnDeletarTexto}>🕘</Text>
                            </TouchableOpacity>
                        )}

                        {/* Cancelar OP: o servidor diz se este usuário pode (dono e administradores: as criadas no app; OP do ML: só o dono;
                            funcionário: só as Pendentes criadas por funcionários, não as do ML nem as de dono/administrador) */}
                        {item.pode_cancelar && item.id !== undefined && status !== 'Peça Finalizada' && (
                            <TouchableOpacity
                                style={[styles.btnDeletar, { marginLeft: 8 }]}
                                onPress={() => abrirCancelamento(item)}
                                accessibilityLabel="Cancelar OP"
                            >
                                <Text style={styles.btnDeletarTexto}>🚫</Text>
                            </TouchableOpacity>
                        )}

                        {/* Botão Avançar Status (Escondido se finalizado) */}
                        {status !== 'Peça Finalizada' && item.id !== undefined && (
                            <TouchableOpacity
                                style={styles.btnAvancar}
                                onPress={() => handleAvancarStatus(item.id!, status, item)}
                            >
                                <Text style={styles.btnAvancarTexto}>
                                    {status === 'Pendente' ? 'Iniciar ▶' : status === 'Em Finalização' ? 'Finalizar ✔' : 'Avançar ➔'}
                                </Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView style={[styles.safeArea, { paddingBottom: Math.max(insets.bottom, 15) }]}>
            <SectionList
                sections={secoesProducoes}
                keyExtractor={(item, index) => item.id?.toString() || index.toString()}
                renderItem={renderItemProducao}
                stickySectionHeadersEnabled={false}
                contentContainerStyle={{ paddingBottom: 20 }}
                refreshing={atualizando}
                onRefresh={atualizarTela}
                ListHeaderComponent={podeCriarOP === null ? undefined : !podeCriarOP ? (
                    <View style={styles.containerHeader}>
                        <Text style={styles.titulo}>Ordens de Produção</Text>
                    </View>
                ) : (
                    <View style={styles.containerHeader}>
                        <Text style={styles.titulo}>Nova Ordem de Produção</Text>

                        <View style={styles.cardFormulario}>
                            {/* SELETOR DE MODELO */}
                            <TouchableOpacity style={styles.seletorBotao} onPress={() => setModalModeloVisivel(true)}>
                                <Text style={styles.seletorTexto}>
                                    {modeloSelecionado ? `${modeloSelecionado.nome} (${modeloSelecionado.sku})` : 'Selecionar Modelo de Jaqueta *'}
                                </Text>
                            </TouchableOpacity>

                            {/* LINHA DE CORES E TAMANHOS */}
                            <View style={styles.linhaDupla}>
                                <TouchableOpacity
                                    style={[styles.seletorBotao, { flex: 1, marginRight: 8 }]}
                                    onPress={() => {
                                        if (!modeloSelecionado) return Alert.alert("Aviso", "Selecione um modelo primeiro.");
                                        setModalCorVisivel(true);
                                    }}
                                >
                                    <Text style={styles.seletorTexto}>
                                        {corSelecionada ? `Cor: ${corSelecionada}` : 'Cor *'}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[styles.seletorBotao, { flex: 1 }]}
                                    onPress={() => {
                                        if (!modeloSelecionado) return Alert.alert("Aviso", "Selecione um modelo primeiro.");
                                        if (!corSelecionada) return Alert.alert("Aviso", "Selecione a cor primeiro: os tamanhos dependem da cor.");
                                        setModalTamanhoVisivel(true);
                                    }}
                                >
                                    <Text style={styles.seletorTexto}>
                                        {tamanhoSelecionado ? `Tamanho: ${tamanhoSelecionado}` : 'Tam *'}
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* QUANTIDADE */}
                            <Text style={styles.labelInput}>Quantidade de Lote:</Text>
                            <TextInput
                                style={styles.inputQtd}
                                keyboardType="numeric"
                                value={qtd}
                                onChangeText={setQtd}
                            />

                            {/* CHAVE PERSONALIZAÇÃO */}
                            <View style={styles.switchRow}>
                                <Text style={styles.labelSwitch}>Esta jaqueta é personalizada / sob medida?</Text>
                                <Switch
                                    value={personalizada}
                                    onValueChange={setPersonalizada}
                                    trackColor={{ false: '#767577', true: '#C5A059' }}
                                    thumbColor={personalizada ? '#fff' : '#f4f3f4'}
                                />
                            </View>

                            {personalizada && (
                                <TextInput
                                    style={styles.inputDescricao}
                                    placeholder="Descreva aqui as alterações..."
                                    multiline
                                    numberOfLines={3}
                                    value={descricao}
                                    onChangeText={setDescricao}
                                />
                            )}

                            <TouchableOpacity style={styles.botaoSalvar} onPress={handleSalvarOrdem}>
                                <Text style={styles.botaoTexto}>Cortar e Iniciar Lote</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}
                renderSectionHeader={({ section }) => (
                    <View>
                        <View style={styles.containerHeaderSecao}>
                            <Text style={styles.txtHeaderSecao}>{section.title}</Text>
                            <Text style={styles.txtContadorSecao}>{section.data.length} OPs</Text>
                        </View>

                        {section.data.length === 0 && (
                            <Text style={styles.txtListaVazia}>Nenhuma ordem de produção nesta seção.</Text>
                        )}
                    </View>
                )}
            />

            <LinhaDoTempoOP opId={opHistorico} onFechar={() => setOpHistorico(null)} />

            {/* MODAL DE CANCELAMENTO DE OP */}
            <Modal visible={opCancelar !== null} animationType="fade" transparent onRequestClose={() => setOpCancelar(null)}>
                <View style={styles.modalContainer}>
                    <View style={styles.modalConteudoCurto}>
                        <Text style={styles.modalTitulo}>Cancelar OP #{opCancelar?.id}</Text>
                        <Text style={styles.txtCancelamento}>
                            {opCancelar?.nome} · {opCancelar?.cor} {opCancelar?.tamanho} · {opCancelar?.qtd} un
                        </Text>
                        <Text style={styles.txtCancelamento}>
                            A OP sai da lista, mas fica registrada no Histórico de OPs com seu nome e o motivo.
                        </Text>
                        {motivoObrigatorio && (
                            <Text style={[styles.txtCancelamento, { color: '#C0392B', fontWeight: 'bold' }]}>
                                Esta OP já foi iniciada ({opCancelar?.status}): o motivo é obrigatório.
                            </Text>
                        )}
                        <TextInput
                            style={styles.inputDescricao}
                            placeholder={motivoObrigatorio ? "Motivo (obrigatório)" : "Motivo (opcional)"}
                            multiline
                            numberOfLines={3}
                            maxLength={500}
                            value={motivoCancelamento}
                            onChangeText={setMotivoCancelamento}
                        />
                        <TouchableOpacity
                            style={[styles.botaoSalvar, { backgroundColor: '#C0392B', marginTop: 0 }, (cancelando || motivoFaltando) && { opacity: 0.5 }]}
                            onPress={confirmarCancelamento}
                            disabled={cancelando}
                        >
                            {cancelando
                                ? <ActivityIndicator color="#fff" />
                                : <Text style={styles.botaoTexto}>Cancelar OP</Text>}
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalBotaoFechar} onPress={() => setOpCancelar(null)} disabled={cancelando}>
                            <Text style={styles.modalBotaoFecharTexto}>Voltar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* MODAIS DE SELEÇÃO DINÂMICA (MODELO) */}
            <Modal visible={modalModeloVisivel} animationType="slide" transparent>
                <View style={styles.modalContainer}>
                    <View style={styles.modalConteudo}>
                        <Text style={styles.modalTitulo}>Selecione o Modelo</Text>
                        <FlatList
                            data={modelos}
                            keyExtractor={(item) => item.sku}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    style={styles.modalItem}
                                    onPress={() => {
                                        setModeloSelecionado(item);
                                        setModalModeloVisivel(false);
                                    }}
                                >
                                    <Text style={styles.modalItemTexto}>{item.nome} ({item.sku})</Text>
                                </TouchableOpacity>
                            )}
                        />
                        <TouchableOpacity style={styles.modalBotaoFechar} onPress={() => setModalModeloVisivel(false)}>
                            <Text style={styles.modalBotaoFecharTexto}>Cancelar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* MODAL DE CORES */}
            <Modal visible={modalCorVisivel} animationType="fade" transparent>
                <View style={styles.modalContainer}>
                    <View style={styles.modalConteudoCurto}>
                        <Text style={styles.modalTitulo}>Selecione a Cor</Text>
                        {carregando ? <ActivityIndicator color="#C5A059" /> : (
                            <FlatList
                                data={cores}
                                keyExtractor={(item) => item}
                                renderItem={({ item }) => (
                                    <TouchableOpacity
                                        style={styles.modalItem}
                                        onPress={() => {
                                            setCorSelecionada(item);
                                            setModalCorVisivel(false);
                                            if (modeloSelecionado) carregarTamanhos(modeloSelecionado.sku, item);
                                        }}
                                    >
                                        <Text style={styles.modalItemTexto}>{item}</Text>
                                    </TouchableOpacity>
                                )}
                            />
                        )}
                        <TouchableOpacity style={styles.modalBotaoFechar} onPress={() => setModalCorVisivel(false)}>
                            <Text style={styles.modalBotaoFecharTexto}>Voltar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* MODAL DE TAMANHOS */}
            <Modal visible={modalTamanhoVisivel} animationType="fade" transparent>
                <View style={styles.modalContainer}>
                    <View style={styles.modalConteudoCurto}>
                        <Text style={styles.modalTitulo}>Selecione o Tamanho</Text>
                        {carregando ? <ActivityIndicator color="#C5A059" /> : (
                            <FlatList
                                data={tamanhos}
                                keyExtractor={(item) => item}
                                renderItem={({ item }) => (
                                    <TouchableOpacity
                                        style={styles.modalItem}
                                        onPress={() => {
                                            setTamanhoSelecionado(item);
                                            setModalTamanhoVisivel(false);
                                        }}
                                    >
                                        <Text style={styles.modalItemTexto}>{item}</Text>
                                    </TouchableOpacity>
                                )}
                            />
                        )}
                        <TouchableOpacity style={styles.modalBotaoFechar} onPress={() => setModalTamanhoVisivel(false)}>
                            <Text style={styles.modalBotaoFecharTexto}>Voltar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#f5f5f5' },
    containerHeader: { padding: 16, paddingBottom: 0 },
    titulo: { fontSize: 20, fontWeight: 'bold', color: '#222', marginBottom: 12 },
    cardFormulario: { backgroundColor: '#fff', padding: 16, borderRadius: 8, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1.41 },
    seletorBotao: { backgroundColor: '#f0f0f0', padding: 12, borderRadius: 6, borderWidth: 1, borderColor: '#ddd', marginBottom: 12, justifyContent: 'center' },
    seletorTexto: { fontSize: 14, color: '#333' },
    linhaDupla: { flexDirection: 'row', justifyContent: 'space-between' },
    labelInput: { fontSize: 13, color: '#666', marginBottom: 4, marginTop: 4 },
    inputQtd: { backgroundColor: '#f0f0f0', padding: 10, borderRadius: 6, borderWidth: 1, borderColor: '#ddd', fontSize: 14, width: 80, marginBottom: 8 },
    switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 8, paddingHorizontal: 0, width: '100%' },
    labelSwitch: { fontSize: 13, color: '#444', fontWeight: '500', flex: 1, paddingRight: 10 },
    inputDescricao: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5A059', borderRadius: 6, padding: 10, textAlignVertical: 'top', fontSize: 14, marginBottom: 12 },
    botaoSalvar: { backgroundColor: '#222', padding: 14, borderRadius: 6, alignItems: 'center', marginTop: 8 },
    botaoTexto: { color: '#fff', fontWeight: 'bold', fontSize: 15 },

    containerHeaderSecao: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 10, paddingHorizontal: 18 },
    txtHeaderSecao: { fontSize: 16, fontWeight: 'bold', color: '#333' },
    txtContadorSecao: { fontSize: 12, color: '#777', fontWeight: '600' },

    cardItemProducao: { backgroundColor: '#fff', padding: 16, borderRadius: 8, marginHorizontal: 16, marginBottom: 10, borderWidth: 1, borderColor: '#e0e0e0', elevation: 1 },
    cardFinalizado: { backgroundColor: '#ececec', opacity: 0.75 },
    // OP de venda do Mercado Livre: borda e faixa amarelas (cor do ML)
    cardVendaML: { borderColor: '#F2D600', borderWidth: 2, borderLeftWidth: 8, backgroundColor: '#FFFCE8' },
    faixaVendaML: { backgroundColor: '#FFE600', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10 },
    faixaVendaMLTitulo: { fontSize: 12, fontWeight: '800', color: '#2D3277', letterSpacing: 0.5 },
    faixaVendaMLTexto: { fontSize: 11, color: '#2D3277', marginTop: 2 },
    topoCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
    nomeJaqueta: { fontSize: 16, fontWeight: 'bold', color: '#333', flex: 1 },
    badgeQtd: { backgroundColor: '#E5A059', color: '#fff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, fontSize: 12, fontWeight: 'bold', marginLeft: 12, overflow: 'hidden' },
    detalhesItem: { fontSize: 13, color: '#666', flex: 1 },
    txtDataCard: { fontSize: 11, color: '#999', fontWeight: '500' },
    containerTagPersonalizada: { marginTop: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#f0f0f0' },
    tagPersonalizada: { fontSize: 12, fontWeight: 'bold', color: '#C5A059' },
    txtDescricaoPersonalizacao: { fontSize: 12, color: '#555', fontStyle: 'italic', marginTop: 2 },
    txtListaVazia: { textAlign: 'center', color: '#aaa', fontStyle: 'italic', marginVertical: 12, fontSize: 13, paddingHorizontal: 20 },
    linhaStatus: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#eee' },
    // O status ocupa o espaço que sobrar e quebra a linha se for longo, sem empurrar os botões
    txtStatus: { fontSize: 13, fontWeight: 'bold', flex: 1, flexShrink: 1, marginRight: 10 },

    // Alinhamento dos botões no card
    grupoBotoesCard: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
    btnAvancar: { backgroundColor: '#222', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 4, marginLeft: 8 },
    btnAvancarTexto: { color: '#fff', fontSize: 12, fontWeight: '600' },
    btnDeletar: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dcdcdc', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 4, justifyContent: 'center', alignItems: 'center' },
    btnDeletarTexto: { fontSize: 12 },
    txtCancelamento: { fontSize: 13, color: '#555', textAlign: 'center', marginBottom: 10 },

    modalContainer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    modalConteudo: { backgroundColor: '#fff', width: '100%', maxHeight: '80%', borderRadius: 10, padding: 20 },
    modalConteudoCurto: { backgroundColor: '#fff', width: '85%', maxHeight: '60%', borderRadius: 10, padding: 20 },
    modalTitulo: { fontSize: 16, fontWeight: 'bold', color: '#222', marginBottom: 15, textAlign: 'center' },
    modalItem: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eee' },
    modalItemTexto: { fontSize: 15, color: '#333' },
    modalBotaoFechar: { marginTop: 15, backgroundColor: '#eee', padding: 12, borderRadius: 6, alignItems: 'center' },
    modalBotaoFecharTexto: { color: '#555', fontWeight: '600' }
});