import { Feather } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Alert } from '@/utils/alerta';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiFetch, getUsuarioLogado } from '../../services/api';
import { temAcessoTotal } from '@/utils/papeis';
import { IconeCategoria } from '@/components/icone-categoria';
import { SinoNotificacoes } from '@/components/sino-notificacoes';
import { compararModelos, compararTamanhos } from '@/utils/ordenacao';
import { encerrarSessao, tratarSessaoExpirada } from '@/utils/sessao';

const { width } = Dimensions.get('window');
const CARD_SIZE = (width - 40) / 2;
const DEBOUNCE_BUSCA_MS = 400;

// --- INTERFACES ---
interface Categoria {
  id: number;
  nome: string;
  icone: string;
  produtos_abaixo_ideal?: number; // produtos com alguma variação abaixo do estoque ideal
}

interface Produto {
  id: number;
  sku: string;
  nome: string;
  cor: string;
  tamanho: string;
  qtd: number;
  estoque_ideal?: number; // ideal por variação, definido na tela Produtos (padrão 2)
  categoria_id?: number;
  personalizada?: boolean;
  descricao_personalizacao?: string;
}

interface ProdutoAgrupado {
  nome: string;
  skuBase: string;
  personalizada: boolean;
  variacoes: Produto[];
}

interface OpcaoModelo {
  sku: string;
  nome: string;
}

// --- FUNÇÕES PURAS (fora do componente: não recriam a cada render) ---
const agruparEOrdenarProdutos = (listaProdutos: Produto[]): ProdutoAgrupado[] => {
  const mapa = new Map<string, ProdutoAgrupado>();

  listaProdutos.forEach((p) => {
    const skuBase = p.sku ? p.sku.split('-')[0] : 'SEM-REF';
    if (!mapa.has(skuBase)) {
      mapa.set(skuBase, {
        nome: p.nome,
        skuBase,
        personalizada: !!p.personalizada,
        variacoes: [],
      });
    }
    mapa.get(skuBase)?.variacoes.push(p);
  });

  const listaAgrupada = Array.from(mapa.values());

  // Ordena os grupos pelo número extraído do SKU; quando o número é igual
  // (ou inexistente em ambos), usa o nome como critério de desempate para
  // manter a ordem estável e previsível.
  listaAgrupada.sort((a, b) => compararModelos({ sku: a.skuBase, nome: a.nome }, { sku: b.skuBase, nome: b.nome }));

  // Variações: por tamanho e, no mesmo tamanho, pela cor
  listaAgrupada.forEach((produto) => {
    produto.variacoes.sort(
      (a, b) => compararTamanhos(a.tamanho, b.tamanho) || (a.cor || '').localeCompare(b.cor || '')
    );
  });

  return listaAgrupada;
};

// Extrai uma mensagem de erro amigável, com fallback padrão.
// Estoque baixo = abaixo do ideal do produto (editado na tela Produtos). Ideal 0 = sem alerta.
const IDEAL_PADRAO = 2;
const abaixoDoIdeal = (v: Produto): boolean => v.qtd < (v.estoque_ideal ?? IDEAL_PADRAO);

const mensagemDeErro = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

export default function HomeScreen() {
  // --- ESTADOS DA TELA ---
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [produtosAgrupados, setProdutosAgrupados] = useState<ProdutoAgrupado[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [atualizando, setAtualizando] = useState<boolean>(false); // puxar a tela para baixo

  // Controle de Filtros/Navegação
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<number | null>(null);
  const [nomeCategoriaSelecionada, setNomeCategoriaSelecionada] = useState<string>('');
  const [emBusca, setEmBusca] = useState<boolean>(false);
  const [skuExpandido, setSkuExpandido] = useState<string | null>(null);

  // Movimentar o estoque (venda/devolução manual): só dono e administradores
  const [podeMovimentar, setPodeMovimentar] = useState<boolean>(false);
  useEffect(() => {
    getUsuarioLogado().then((usuario) => setPodeMovimentar(temAcessoTotal(usuario?.papel)));
  }, []);

  // --- ESTADOS DO MODAL DE MOVIMENTAÇÃO ---
  const [modalVisivel, setModalVisivel] = useState<boolean>(false);
  const [tipoOperacao, setTipoOperacao] = useState<'VENDA' | 'DEVOLUCAO'>('VENDA');
  const [quantidadeInformada, setQuantidadeInformada] = useState<string>('1');
  const [carregandoOpcoes, setCarregandoOpcoes] = useState<boolean>(false);

  // Opções dinâmicas para o Modal
  const [opcoesModelos, setOpcoesModelos] = useState<OpcaoModelo[]>([]);
  const [opcoesCores, setOpcoesCores] = useState<string[]>([]);
  const [opcoesTamanhos, setOpcoesTamanhos] = useState<string[]>([]);

  // Seleções do formulário do Modal
  const [skuSelecionado, setSkuSelecionado] = useState<string>('');
  const [corSelecionada, setCorSelecionada] = useState<string>('');
  const [tamanhoSelecionado, setTamanhoSelecionado] = useState<string>('');

  // Ref para o debounce da busca (não precisa causar re-render)
  const timeoutBuscaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- WRAPPER CENTRAL DE CHAMADAS À API ---
  // Concentra o padrão repetido de: tratar sessão expirada (utils/sessao),
  // ou reportar outros erros via Alert. Evita duplicar o mesmo try/catch
  // em cada função de carregamento.
  const chamarApi = useCallback(
    async <T,>(
      execucao: () => Promise<T>,
      opcoes?: { mensagemErro?: string; silencioso?: boolean }
    ): Promise<T | undefined> => {
      try {
        return await execucao();
      } catch (error) {
        if (await tratarSessaoExpirada(error)) return undefined;
        if (!opcoes?.silencioso) {
          Alert.alert('Erro', mensagemDeErro(error, opcoes?.mensagemErro ?? 'Falha na comunicação com o servidor.'));
        } else {
          console.error(opcoes?.mensagemErro ?? 'Erro na API:', error);
        }
        return undefined;
      }
    },
    []
  );

  // --- CARREGAMENTO INICIAL ---
  // silencioso: só atualiza os alertas de estoque baixo, sem indicador de carregamento
  const carregarCategorias = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    const dados = await chamarApi(() => apiFetch('/categorias'), {
      mensagemErro: 'Não foi possível carregar as categorias',
      silencioso,
    });
    if (dados) setCategorias(dados as Categoria[]);
    if (!silencioso) setCarregando(false);
  }, [chamarApi]);

  useFocusEffect(
    useCallback(() => {
      carregarCategorias();
    }, [carregarCategorias])
  );

  // --- FILTROS DE PESQUISA E CATEGORIA ---
  // silencioso: recarrega sem trocar a lista pelo indicador de carregamento (puxar para atualizar)
  const selecionarCategoria = useCallback(
    async (categoriaId: number, nomeCategoria: string, silencioso = false) => {
      if (!silencioso) setCarregando(true);
      setCategoriaSelecionada(categoriaId);
      setNomeCategoriaSelecionada(nomeCategoria);
      setTermoBusca('');
      setEmBusca(false);

      const dados = await chamarApi(() => apiFetch(`/produtos/categoria/${categoriaId}`), {
        mensagemErro: 'Não foi possível carregar os produtos',
      });
      if (dados) setProdutosAgrupados(agruparEOrdenarProdutos(dados as Produto[]));
      if (!silencioso) setCarregando(false);
    },
    [chamarApi]
  );

  const buscarProdutos = useCallback(
    async (termo: string, silencioso = false) => {
      if (!silencioso) setCarregando(true);
      setEmBusca(true);
      setCategoriaSelecionada(null);

      const dados = await chamarApi(() => apiFetch(`/produtos/busca/${encodeURIComponent(termo)}`), {
        mensagemErro: 'Erro ao buscar produtos',
      });
      if (dados) setProdutosAgrupados(agruparEOrdenarProdutos(dados as Produto[]));
      if (!silencioso) setCarregando(false);
    },
    [chamarApi]
  );

  // Puxar a tela para baixo: recarrega o que está aberto (categoria, busca ou grade de categorias)
  // e os alertas de estoque baixo das categorias, sem sair da tela
  const atualizarTela = useCallback(async () => {
    setAtualizando(true);
    const aberta = listaAbertaRef.current;
    try {
      await Promise.all([
        carregarCategorias(true),
        aberta.categoriaSelecionada !== null
          ? selecionarCategoria(aberta.categoriaSelecionada, aberta.nomeCategoriaSelecionada, true)
          : aberta.emBusca && aberta.termoBusca.trim()
            ? buscarProdutos(aberta.termoBusca.trim(), true)
            : Promise.resolve(),
      ]);
    } finally {
      setAtualizando(false);
    }
  }, [carregarCategorias, selecionarCategoria, buscarProdutos]);

  // Ao voltar para esta aba, recarrega a lista que estava aberta (categoria ou busca):
  // assim, quantidades e estoque ideal alterados em outras telas já aparecem atualizados.
  const listaAbertaRef = useRef({ categoriaSelecionada, nomeCategoriaSelecionada, emBusca, termoBusca });
  listaAbertaRef.current = { categoriaSelecionada, nomeCategoriaSelecionada, emBusca, termoBusca };

  useFocusEffect(
    useCallback(() => {
      const aberta = listaAbertaRef.current;
      if (aberta.categoriaSelecionada !== null) {
        selecionarCategoria(aberta.categoriaSelecionada, aberta.nomeCategoriaSelecionada);
      } else if (aberta.emBusca && aberta.termoBusca.trim()) {
        buscarProdutos(aberta.termoBusca.trim());
      }
    }, [selecionarCategoria, buscarProdutos])
  );

  const voltarParaCategorias = useCallback(() => {
    if (timeoutBuscaRef.current) clearTimeout(timeoutBuscaRef.current);
    setTermoBusca('');
    setCategoriaSelecionada(null);
    setNomeCategoriaSelecionada('');
    setEmBusca(false);
    setProdutosAgrupados([]);
    // Movimentações feitas dentro da categoria podem ter mudado os alertas
    carregarCategorias(true);
  }, [carregarCategorias]);

  // Atualiza o texto imediatamente (para o campo responder ao toque),
  // mas só dispara a chamada à API depois que o usuário parar de digitar.
  const executarBusca = useCallback(
    (termo: string) => {
      setTermoBusca(termo);

      if (timeoutBuscaRef.current) clearTimeout(timeoutBuscaRef.current);

      if (!termo.trim()) {
        voltarParaCategorias();
        return;
      }

      timeoutBuscaRef.current = setTimeout(() => {
        buscarProdutos(termo.trim());
      }, DEBOUNCE_BUSCA_MS);
    },
    [buscarProdutos, voltarParaCategorias]
  );

  // --- MODAL DE MOVIMENTAÇÃO DE ESTOQUE ---
  // Variações do catálogo (Produtos). uso=estoque: as habilitadas + as que já têm estoque
  // (para vender/devolver o que sobrou de uma variação desativada). Tamanho depende da cor.
  const carregarTamanhos = useCallback(
    async (sku: string, cor: string) => {
      const tamanhos = (await chamarApi(
        () => apiFetch(`/opcoes/tamanhos?uso=estoque&sku=${encodeURIComponent(sku)}&cor=${encodeURIComponent(cor)}`),
        { mensagemErro: 'Erro ao carregar tamanhos', silencioso: true }
      )) as string[] | undefined;
      if (!tamanhos) return;
      setOpcoesTamanhos(tamanhos);
      setTamanhoSelecionado(tamanhos[0] || '');
    },
    [chamarApi]
  );

  const carregarCoresETamanhos = useCallback(
    async (sku: string) => {
      const cores = (await chamarApi(
        () => apiFetch(`/opcoes/cores?uso=estoque&sku=${encodeURIComponent(sku)}`),
        { mensagemErro: 'Erro ao carregar variações', silencioso: true }
      )) as string[] | undefined;
      if (!cores) return;

      setOpcoesCores(cores);
      setCorSelecionada(cores[0] || '');
      if (cores[0]) {
        await carregarTamanhos(sku, cores[0]);
      } else {
        setOpcoesTamanhos([]);
        setTamanhoSelecionado('');
      }
    },
    [chamarApi, carregarTamanhos]
  );

  const handleCorChange = useCallback(
    (cor: string) => {
      setCorSelecionada(cor);
      carregarTamanhos(skuSelecionado, cor);
    },
    [carregarTamanhos, skuSelecionado]
  );

  const carregarOpcoesModelos = useCallback(async () => {
    setCarregandoOpcoes(true);
    const dados = await chamarApi(() => apiFetch('/opcoes/modelos?uso=estoque'), {
      mensagemErro: 'Erro ao carregar modelos',
      silencioso: true,
    });
    if (dados) {
      // Ordena os modelos pela parte numérica do SKU (ex: JMM021 antes de JMM042),
      // com desempate pelo nome quando o número for igual ou inexistente.
      const modelos = (dados as OpcaoModelo[]).slice().sort(compararModelos);

      setOpcoesModelos(modelos);
      if (modelos.length > 0) {
        setSkuSelecionado(modelos[0].sku);
        await carregarCoresETamanhos(modelos[0].sku);
      }
    }
    setCarregandoOpcoes(false);
  }, [chamarApi, carregarCoresETamanhos]);

  const abrirModalMovimentacao = useCallback(() => {
    setQuantidadeInformada('1');
    setTipoOperacao('VENDA');
    setModalVisivel(true);
    carregarOpcoesModelos();
  }, [carregarOpcoesModelos]);

  const handleModeloChange = useCallback(
    (sku: string) => {
      setSkuSelecionado(sku);
      carregarCoresETamanhos(sku);
    },
    [carregarCoresETamanhos]
  );

  const salvarMovimentacaoEstoque = useCallback(async () => {
    const qtdDigitada = parseInt(quantidadeInformada, 10);
    if (isNaN(qtdDigitada) || qtdDigitada <= 0) {
      Alert.alert('Aviso', 'Insira uma quantidade válida.');
      return;
    }

    // Busca (ou cria, se for a primeira movimentação dessa variação) a linha
    // de estoque direto no backend, em vez de depender da lista já carregada.
    const produtoEncontrado = await chamarApi(
      () =>
        apiFetch(
          `/estoque/variacao?sku=${encodeURIComponent(skuSelecionado)}&cor=${encodeURIComponent(
            corSelecionada
          )}&tamanho=${encodeURIComponent(tamanhoSelecionado)}`
        ),
      { mensagemErro: 'Não foi possível localizar essa variação no estoque.' }
    ) as Produto | undefined;

    if (!produtoEncontrado) return;

    let novaQuantidade = produtoEncontrado.qtd;
    if (tipoOperacao === 'VENDA') {
      if (produtoEncontrado.qtd < qtdDigitada) {
        Alert.alert(
          'Saldo Insuficiente',
          `Você não pode vender ${qtdDigitada} unidade(s). Saldo atual: ${produtoEncontrado.qtd}`
        );
        return;
      }
      novaQuantidade = produtoEncontrado.qtd - qtdDigitada;
    } else {
      novaQuantidade = produtoEncontrado.qtd + qtdDigitada;
    }

    const produtoParaAtualizar = produtoEncontrado;

    const executarAtualizacao = async () => {
      const resultado = await chamarApi(
        () =>
          // Envia só a quantidade movimentada: o backend aplica a conta sobre o
          // saldo real do banco e recusa se faltar estoque (evita sobrescrever
          // uma movimentação feita por outra pessoa ao mesmo tempo).
          apiFetch(`/estoque/${produtoParaAtualizar.id}/movimentacao`, {
            method: 'POST',
            body: JSON.stringify({ tipo: tipoOperacao, qtd: qtdDigitada }),
          }),
        { mensagemErro: 'Falha na comunicação com o servidor.' }
      );

      if (resultado === undefined) return;

      Alert.alert('Sucesso', 'Estoque atualizado com sucesso!');
      setModalVisivel(false);
      if (categoriaSelecionada) {
        selecionarCategoria(categoriaSelecionada, nomeCategoriaSelecionada);
      } else if (emBusca) {
        buscarProdutos(termoBusca);
      }
    };

    const acaoTexto = tipoOperacao === 'VENDA' ? 'remover' : 'adicionar';

    Alert.alert(
      'Confirmar Movimentação',
      `Deseja ${acaoTexto} ${qtdDigitada} unidade(s) de ${produtoEncontrado.nome} (${corSelecionada} - ${tamanhoSelecionado})?\n\nEstoque atual: ${produtoEncontrado.qtd} ➔ Novo estoque: ${novaQuantidade}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Confirmar',
          style: tipoOperacao === 'VENDA' ? 'destructive' : 'default',
          onPress: executarAtualizacao,
        },
      ]
    );
  }, [
    quantidadeInformada,
    skuSelecionado,
    corSelecionada,
    tamanhoSelecionado,
    tipoOperacao,
    chamarApi,
    categoriaSelecionada,
    nomeCategoriaSelecionada,
    emBusca,
    termoBusca,
    selecionarCategoria,
    buscarProdutos,
  ]);

  // --- RENDERIZAÇÃO DOS CARDS DE PRODUTO ---
  const alternarExpansao = useCallback((skuBase: string) => {
    setSkuExpandido((atual) => (atual === skuBase ? null : skuBase));
  }, []);

  const renderItemAgrupado = useCallback(
    ({ item }: { item: ProdutoAgrupado }) => {
      const aberto = skuExpandido === item.skuBase;
      const temEstoqueBaixo = item.variacoes.some(abaixoDoIdeal);
      const tamanhosCriticos = Array.from(
        new Set(item.variacoes.filter(abaixoDoIdeal).map((v) => v.tamanho))
      ).join(', ');
      const idealDoProduto = item.variacoes[0]?.estoque_ideal ?? IDEAL_PADRAO;

      return (
        <View
          style={[
            styles.card,
            item.personalizada && styles.cardPersonalizado,
            { borderLeftColor: temEstoqueBaixo ? '#d32f2f' : '#e0e0e0' },
          ]}
        >
          <TouchableOpacity
            style={styles.headerProdutoClick}
            onPress={() => alternarExpansao(item.skuBase)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${item.nome}, referência ${item.skuBase}`}
          >
            <View style={styles.infoContainer}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={styles.sku}>Ref: {item.skuBase}</Text>
                {temEstoqueBaixo && (
                  <View style={styles.badgeAlertaGeral}>
                    <Feather name="alert-triangle" size={10} color="#c62828" style={{ marginRight: 2 }} />
                    <Text style={styles.txtAlertaGeral}>ESTOQUE BAIXO ({tamanhosCriticos})</Text>
                  </View>
                )}
              </View>
              <Text style={styles.nome}>{item.nome}</Text>
              <Text style={styles.subtituloVariacoes}>
                {item.variacoes.length} variações disponíveis
                {idealDoProduto > 0 ? ` · ideal ${idealDoProduto} por variação` : ''}
              </Text>
            </View>
            <Feather name={aberto ? 'chevron-up' : 'chevron-down'} size={20} color="#888" />
          </TouchableOpacity>

          {aberto && (
            <View style={styles.containerVariacoes}>
              <View style={styles.headerTabela}>
                <Text style={[styles.txtHeader, { flex: 2 }]}>Cor / Tamanho</Text>
                <Text style={[styles.txtHeader, { flex: 1, textAlign: 'right' }]}>
                  {idealDoProduto > 0 ? 'Saldo / Ideal' : 'Qtd Saldo'}
                </Text>
              </View>

              {item.variacoes.map((v) => {
                const estoqueBaixo = abaixoDoIdeal(v);
                const ideal = v.estoque_ideal ?? IDEAL_PADRAO;
                return (
                  <View key={v.id} style={styles.linhaVariacao}>
                    <View style={{ flex: 2 }}>
                      <Text style={[styles.txtVariacaoInfo, estoqueBaixo && styles.txtVariacaoCritica]}>
                        {v.cor} / <Text style={{ fontWeight: 'bold' }}>{v.tamanho}</Text>
                      </Text>
                      <Text style={styles.txtSkuEspecifico}>{v.sku}</Text>
                      {v.personalizada && v.descricao_personalizacao && (
                        <View style={styles.boxDescricaoEstoque}>
                          <Text style={styles.textoDescricaoEstoque}>{v.descricao_personalizacao}</Text>
                        </View>
                      )}
                    </View>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      {/* Saldo / ideal (ex.: 2/3 und); ideal 0 = produto sem alerta, mostra só o saldo */}
                      <View
                        style={[styles.etiqueta, estoqueBaixo ? styles.etiquetaBaixo : styles.etiquetaNormal]}
                        accessibilityLabel={
                          ideal > 0 ? `${v.qtd} unidades de ${ideal} ideais${estoqueBaixo ? ', abaixo do ideal' : ''}` : `${v.qtd} unidades`
                        }
                      >
                        <Text style={[styles.txtEtiqueta, estoqueBaixo ? styles.txtBaixo : styles.txtNormal]}>
                          {v.qtd}
                          {ideal > 0 && <Text style={styles.txtIdealEtiqueta}>/{ideal}</Text>} und{' '}
                          {estoqueBaixo && <Feather name="alert-circle" size={11} color="#c62828" />}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      );
    },
    [skuExpandido, alternarExpansao]
  );

  const subtitulo = useMemo(() => {
    if (emBusca) return `Resultados para "${termoBusca}"`;
    if (categoriaSelecionada) return nomeCategoriaSelecionada;
    return 'Estoque Atual';
  }, [emBusca, termoBusca, categoriaSelecionada, nomeCategoriaSelecionada]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER DA TELA */}
      <View style={styles.header}>
        <View style={styles.headerLado}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Sair"
            onPress={encerrarSessao}
          >
            <Feather name="log-out" size={22} color="#888" />
          </TouchableOpacity>
        </View>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.headerTitle}>Augustus Couros</Text>
          <Text style={styles.headerSubtitle}>{subtitulo}</Text>
        </View>
        <View style={[styles.headerLado, styles.headerLadoDireito]}>
          {/* Só aparece para o dono e os administradores */}
          <SinoNotificacoes />
          {podeMovimentar && (
            <TouchableOpacity
              style={styles.btnAdicionarHeader}
              onPress={abrirModalMovimentacao}
              accessibilityRole="button"
              accessibilityLabel="Registrar movimentação de estoque"
            >
              <Feather name="plus" size={24} color="#b1853a" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* BARRA DE PESQUISA */}
      <View style={styles.searchContainer}>
        <Feather name="search" size={18} color="#888" />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar por nome, SKU, cor..."
          value={termoBusca}
          onChangeText={executarBusca}
          autoCapitalize="none"
          accessibilityLabel="Campo de busca de produtos"
        />
        {termoBusca ? (
          <TouchableOpacity onPress={voltarParaCategorias} accessibilityLabel="Limpar busca">
            <Feather name="x" size={18} color="#888" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* RENDERIZAÇÃO CONTEXTUAL DA TELA */}
      {carregando ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#b1853a" />
        </View>
      ) : categoriaSelecionada || emBusca ? (
        <View style={{ flex: 1 }}>
          <TouchableOpacity style={styles.voltarBotao} onPress={voltarParaCategorias}>
            <Feather name="chevron-left" size={20} color="#b1853a" />
            <Text style={styles.voltarTexto}>Voltar às Categorias</Text>
          </TouchableOpacity>

          <FlatList
            data={produtosAgrupados}
            keyExtractor={(item) => item.skuBase}
            renderItem={renderItemAgrupado}
            contentContainerStyle={styles.lista}
            refreshing={atualizando}
            onRefresh={atualizarTela}
            ListEmptyComponent={<Text style={styles.txtVazio}>Nenhum produto encontrado nesta categoria.</Text>}
          />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          refreshControl={<RefreshControl refreshing={atualizando} onRefresh={atualizarTela} colors={['#b1853a']} tintColor="#b1853a" />}
        >
          <View style={styles.gridContainer}>
            {categorias.map((cat) => {
              const abaixo = cat.produtos_abaixo_ideal ?? 0;
              return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.categoryCard, abaixo > 0 && styles.categoryCardAlerta]}
                onPress={() => selecionarCategoria(cat.id, cat.nome)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={
                  abaixo > 0
                    ? `Categoria ${cat.nome}: ${abaixo} produto(s) com estoque abaixo do ideal`
                    : `Categoria ${cat.nome}`
                }
              >
                {/* Alerta: algum produto desta categoria está abaixo do estoque ideal */}
                {abaixo > 0 && (
                  <View style={styles.seloAlertaCategoria}>
                    <Feather name="alert-triangle" size={10} color="#FFF" />
                    <Text style={styles.txtSeloAlertaCategoria}>{abaixo}</Text>
                  </View>
                )}
                <View style={styles.iconCircle}>
                  <IconeCategoria icone={cat.icone} tamanho={30} />
                </View>
                <Text style={styles.categoryNome}>{cat.nome}</Text>
              </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* MODAL FORMULÁRIO DE MOVIMENTAÇÃO DE ESTOQUE */}
      <Modal visible={modalVisivel} animationType="slide" transparent onRequestClose={() => setModalVisivel(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="sliders" size={20} color="#b1853a" />
                <Text style={styles.modalHeaderTitle}>Atualizar Estoque</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisivel(false)} accessibilityLabel="Fechar">
                <Feather name="x" size={24} color="#666" />
              </TouchableOpacity>
            </View>

            {carregandoOpcoes ? (
              <View style={[styles.center, { paddingVertical: 40 }]}>
                <ActivityIndicator size="small" color="#b1853a" />
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.modalForm}>
                {/* SELEÇÃO DO MODELO */}
                <View style={styles.labelFormWrapper}>
                  <Feather name="package" size={16} color="#555" />
                  <Text style={styles.labelForm}>Modelo (Referência)</Text>
                </View>
                <View style={styles.pickerWrapper}>
                  <Picker selectedValue={skuSelecionado} onValueChange={(itemValue: string) => handleModeloChange(itemValue)}>
                    {opcoesModelos.map((m) => (
                      <Picker.Item key={m.sku} label={`${m.sku} - ${m.nome}`} value={m.sku} />
                    ))}
                  </Picker>
                </View>

                {/* SELEÇÃO DA COR */}
                <View style={styles.labelFormWrapper}>
                  <Feather name="aperture" size={16} color="#555" />
                  <Text style={styles.labelForm}>Cor</Text>
                </View>
                <View style={styles.pickerWrapper}>
                  <Picker selectedValue={corSelecionada} onValueChange={(itemValue: string) => handleCorChange(itemValue)}>
                    {opcoesCores.map((c) => (
                      <Picker.Item key={c} label={c} value={c} />
                    ))}
                  </Picker>
                </View>

                {/* SELEÇÃO DO TAMANHO */}
                <View style={styles.labelFormWrapper}>
                  <Feather name="maximize" size={16} color="#555" />
                  <Text style={styles.labelForm}>Tamanho</Text>
                </View>
                <View style={styles.pickerWrapper}>
                  <Picker selectedValue={tamanhoSelecionado} onValueChange={(itemValue: string) => setTamanhoSelecionado(itemValue)}>
                    {opcoesTamanhos.map((t) => (
                      <Picker.Item key={t} label={t} value={t} />
                    ))}
                  </Picker>
                </View>

                {/* TIPO DE OPERAÇÃO */}
                <View style={styles.labelFormWrapper}>
                  <Feather name="activity" size={16} color="#555" />
                  <Text style={styles.labelForm}>Operação</Text>
                </View>
                <View style={styles.pickerWrapper}>
                  <Picker selectedValue={tipoOperacao} onValueChange={(itemValue: 'VENDA' | 'DEVOLUCAO') => setTipoOperacao(itemValue)}>
                    <Picker.Item label="Venda" value="VENDA" />
                    <Picker.Item label="Devolução" value="DEVOLUCAO" />
                  </Picker>
                </View>

                {/* QUANTIDADE DE ITENS */}
                <View style={styles.labelFormWrapper}>
                  <Feather name="hash" size={16} color="#555" />
                  <Text style={styles.labelForm}>Quantidade</Text>
                </View>
                <TextInput
                  style={styles.inputQtd}
                  keyboardType="numeric"
                  value={quantidadeInformada}
                  onChangeText={setQuantidadeInformada}
                  placeholder="Ex: 1"
                />

                {/* BOTÃO SALVAR */}
                <TouchableOpacity style={styles.btnSalvarEntrada} onPress={salvarMovimentacaoEstoque}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Feather name="check-square" size={20} color="#ffffff" />
                    <Text style={styles.txtBtnSalvar}>Confirmar Atualização</Text>
                  </View>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa' },
  header: {
    padding: 15,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#eeeeee',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#080808' },
  headerSubtitle: { fontSize: 12, color: '#666', marginTop: 2 },
  btnAdicionarHeader: { padding: 4 },
  // Laterais com a mesma largura mantêm o título centralizado mesmo com o sino à direita
  headerLado: { width: 72, flexDirection: 'row', alignItems: 'center' },
  headerLadoDireito: { justifyContent: 'flex-end', gap: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 12,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    fontSize: 14,
  },

  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  categoryCard: {
    width: CARD_SIZE,
    height: 115,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  categoryCardAlerta: { borderColor: '#F3C7C7' },
  seloAlertaCategoria: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#c62828',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  txtSeloAlertaCategoria: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fdf8ee',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryNome: { fontSize: 13, fontWeight: '600', color: '#333', textAlign: 'center' },

  voltarBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  voltarTexto: { marginLeft: 8, fontSize: 14, color: '#b1853a', fontWeight: '600' },

  lista: { paddingHorizontal: 12, paddingBottom: 20 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 8,
    marginBottom: 12,
    elevation: 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderLeftWidth: 5,
  },
  cardPersonalizado: { borderColor: '#c79619', borderWidth: 1.5 },
  headerProdutoClick: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 15 },
  infoContainer: { flex: 1 },
  sku: { fontSize: 12, fontWeight: 'bold', color: '#b1853a' },
  badgeAlertaGeral: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffebee',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 0.5,
    borderColor: '#c62828',
  },
  txtAlertaGeral: { color: '#c62828', fontSize: 9, fontWeight: 'bold' },
  nome: { fontSize: 16, fontWeight: '600', color: '#333', marginTop: 4 },
  subtituloVariacoes: { fontSize: 12, color: '#888', marginTop: 2 },
  containerVariacoes: { backgroundColor: '#fafafa', borderTopWidth: 1, borderTopColor: '#eeeeee', paddingHorizontal: 15, paddingBottom: 10 },
  headerTabela: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  txtHeader: { fontSize: 11, fontWeight: 'bold', color: '#999' },
  linhaVariacao: {
    flexDirection: 'row',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  txtVariacaoInfo: { fontSize: 14, color: '#333', fontWeight: '500' },
  txtVariacaoCritica: { color: '#c62828', fontWeight: '600' },
  txtSkuEspecifico: { fontSize: 11, color: '#999', marginTop: 1 },
  boxDescricaoEstoque: { backgroundColor: '#fdf8ee', borderLeftWidth: 2, borderLeftColor: '#b1853a', padding: 5, marginTop: 4, borderRadius: 3 },
  textoDescricaoEstoque: { fontSize: 11, color: '#666', fontStyle: 'italic' },
  etiqueta: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  etiquetaNormal: { backgroundColor: '#e8f5e9' },
  etiquetaBaixo: { backgroundColor: '#ffebee' },
  txtEtiqueta: { fontSize: 11, fontWeight: 'bold' },
  txtIdealEtiqueta: { fontWeight: '500', opacity: 0.6 },
  txtNormal: { color: '#2e7d32' },
  txtBaixo: { color: '#c62828' },
  txtVazio: { textAlign: 'center', color: '#999', marginTop: 40 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContainer: { backgroundColor: '#ffffff', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '85%', paddingBottom: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#eeeeee' },
  modalHeaderTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  modalForm: { padding: 20 },
  labelFormWrapper: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6, marginTop: 12 },
  labelForm: { fontSize: 14, fontWeight: '600', color: '#555' },
  pickerWrapper: { backgroundColor: '#f5f5f5', borderRadius: 8, borderWidth: 1, borderColor: '#e0e0e0', overflow: 'hidden' },
  inputQtd: { backgroundColor: '#f5f5f5', borderRadius: 8, borderWidth: 1, borderColor: '#e0e0e0', padding: 12, fontSize: 16, color: '#333', marginTop: 4 },
  btnSalvarEntrada: { backgroundColor: '#121212', borderRadius: 8, padding: 15, alignItems: 'center', marginTop: 24, marginBottom: 10 },
  txtBtnSalvar: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
});