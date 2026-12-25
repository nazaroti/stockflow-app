import { Feather, Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { apiFetch, getUsuarioLogado } from '@/services/api';
import { Alert } from '@/utils/alerta';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { NOME_PAPEL, Papel, temAcessoTotal } from '@/utils/papeis';

// ---------- Tipos (formato de GET /api/usuarios) ----------
interface Usuario {
    id: number;
    nome: string;
    usuario: string;
    papel: Papel;
    ativo: boolean;
    criado_em: string | null;
    desativado_em: string | null;
}

type Aba = 'novo' | 'ativos' | 'inativos';

// O dono é só o usuário principal (único): no cadastro só dá para escolher estes dois
const PAPEIS: { valor: Exclude<Papel, 'dono'>; titulo: string; descricao: string; icone: keyof typeof Feather.glyphMap }[] = [
    { valor: 'funcionario', titulo: 'Funcionário', descricao: 'Estoque e produção', icone: 'user' },
    { valor: 'administrador', titulo: 'Administrador', descricao: 'Acesso total, inclusive vendas e funcionários', icone: 'shield' },
];

function formatarData(iso?: string | null) {
    if (!iso) return '';
    const data = new Date(iso);
    return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

function iniciais(nome: string) {
    const partes = nome.trim().split(/\s+/);
    return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

// Mesmas regras do backend (auth/limiteLogin.js), para avisar antes de enviar
function problemaNaSenha(senha: string, usuario: string): string | null {
    if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (senha.length > 72) return 'A senha pode ter no máximo 72 caracteres.';
    if (!/[A-Za-zÀ-ÿ]/.test(senha) || !/\d/.test(senha)) return 'A senha precisa ter letras e números.';
    if (senha.trim().toLowerCase() === usuario.trim().toLowerCase()) return 'A senha não pode ser igual ao nome de usuário.';
    return null;
}

export default function FuncionariosScreen() {
    const [ehDono, setEhDono] = useState<boolean | null>(null);
    const [meuUsuario, setMeuUsuario] = useState<string>('');
    const [usuarios, setUsuarios] = useState<Usuario[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [aba, setAba] = useState<Aba>('novo');
    const [alterandoId, setAlterandoId] = useState<number | null>(null);

    // Formulário de novo usuário
    const [nome, setNome] = useState('');
    const [login, setLogin] = useState('');
    const [senha, setSenha] = useState('');
    const [confirmarSenha, setConfirmarSenha] = useState('');
    const [mostrarSenha, setMostrarSenha] = useState(false);
    const [papel, setPapel] = useState<Exclude<Papel, 'dono'>>('funcionario');
    const [salvando, setSalvando] = useState(false);

    const buscarUsuarios = useCallback(async () => {
        try {
            setLoading(true);
            setError(null);
            const eu = await getUsuarioLogado();
            const dono = temAcessoTotal(eu?.papel);
            setEhDono(dono);
            setMeuUsuario(eu?.usuario ?? '');
            if (!dono) return;
            const dados: Usuario[] = await apiFetch('/usuarios');
            setUsuarios(dados ?? []);
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            setError(err?.message || 'Erro de conexão.');
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            buscarUsuarios();
        }, [buscarUsuarios])
    );

    const ativos = usuarios.filter((u) => u.ativo);
    const inativos = usuarios.filter((u) => !u.ativo);

    const limparFormulario = () => {
        setNome('');
        setLogin('');
        setSenha('');
        setConfirmarSenha('');
        setMostrarSenha(false);
        setPapel('funcionario');
    };

    const criarUsuario = async () => {
        const nomeLimpo = nome.trim();
        const loginLimpo = login.trim();

        if (!nomeLimpo || !loginLimpo || !senha) {
            Alert.alert('Atenção', 'Preencha nome, usuário e senha.');
            return;
        }
        if (/\s/.test(loginLimpo)) {
            Alert.alert('Atenção', 'O nome de usuário não pode ter espaços.');
            return;
        }
        const problema = problemaNaSenha(senha, loginLimpo);
        if (problema) {
            Alert.alert('Senha inválida', problema);
            return;
        }
        if (senha !== confirmarSenha) {
            Alert.alert('Atenção', 'As senhas não conferem.');
            return;
        }

        try {
            setSalvando(true);
            await apiFetch('/auth/cadastrar', {
                method: 'POST',
                body: JSON.stringify({ nome: nomeLimpo, usuario: loginLimpo, senha, papel }),
            });
            Alert.alert(
                'Usuário criado',
                `${nomeLimpo} já pode entrar no app com o usuário "${loginLimpo}".`
            );
            limparFormulario();
            await buscarUsuarios();
            setAba('ativos');
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            Alert.alert('Erro', err?.message || 'Não foi possível criar o usuário.');
        } finally {
            setSalvando(false);
        }
    };

    const alterarSituacao = (u: Usuario, ativo: boolean) => {
        const executar = async () => {
            try {
                setAlterandoId(u.id);
                await apiFetch(`/usuarios/${u.id}/ativo`, {
                    method: 'PUT',
                    body: JSON.stringify({ ativo }),
                });
                await buscarUsuarios();
            } catch (err: any) {
                if (await tratarSessaoExpirada(err)) return;
                Alert.alert('Erro', err?.message || 'Não foi possível alterar o usuário.');
            } finally {
                setAlterandoId(null);
            }
        };

        Alert.alert(
            ativo ? 'Reativar usuário' : 'Desativar usuário',
            ativo
                ? `${u.nome} voltará a ter acesso ao app.`
                : `${u.nome} não conseguirá mais entrar no app, e se estiver logado será desconectado. O histórico dele é mantido.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                { text: ativo ? 'Reativar' : 'Desativar', style: ativo ? 'default' : 'destructive', onPress: executar },
            ]
        );
    };

    // ---------- Renderização ----------
    const renderUsuario = ({ item }: { item: Usuario }) => {
        const souEu = item.usuario === meuUsuario;
        const dono = item.papel === 'dono';
        const admin = item.papel === 'administrador';
        const alterando = alterandoId === item.id;

        return (
            <View style={[styles.card, !item.ativo && styles.cardInativo]}>
                <View style={[styles.avatar, dono && styles.avatarDono, admin && styles.avatarAdmin, !item.ativo && styles.avatarInativo]}>
                    <Text style={styles.txtAvatar}>{iniciais(item.nome)}</Text>
                </View>

                <View style={styles.infoUsuario}>
                    <View style={styles.linhaNome}>
                        <Text style={styles.nomeUsuario} numberOfLines={1}>{item.nome}</Text>
                        {souEu && <Text style={styles.tagVoce}>você</Text>}
                    </View>
                    <Text style={styles.loginUsuario}>@{item.usuario}</Text>
                    <View style={styles.linhaDetalhes}>
                        <View style={[styles.badgePapel, dono ? styles.badgeDono : admin ? styles.badgeAdmin : styles.badgeFuncionario]}>
                            <Text style={[styles.txtBadgePapel, dono ? styles.txtBadgeDono : admin ? styles.txtBadgeAdmin : styles.txtBadgeFuncionario]}>
                                {NOME_PAPEL[item.papel] ?? item.papel}
                            </Text>
                        </View>
                        <Text style={styles.txtData}>
                            {item.ativo
                                ? item.criado_em ? `Desde ${formatarData(item.criado_em)}` : ''
                                : item.desativado_em ? `Desativado em ${formatarData(item.desativado_em)}` : 'Desativado'}
                        </Text>
                    </View>
                </View>

                {/* O dono do sistema nunca é desativado; ninguém desativa a si mesmo (o backend também bloqueia) */}
                {dono && (
                    <View style={styles.seloProtegido} accessibilityLabel="Dono do sistema: não pode ser desativado">
                        <Feather name="lock" size={14} color="#7a5a1f" />
                    </View>
                )}
                {!souEu && !dono && (
                    <TouchableOpacity
                        style={[styles.btnAcao, item.ativo ? styles.btnDesativar : styles.btnReativar]}
                        onPress={() => alterarSituacao(item, !item.ativo)}
                        disabled={alterando}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.ativo ? 'Desativar' : 'Reativar'} ${item.nome}`}
                    >
                        {alterando ? (
                            <ActivityIndicator size="small" color={item.ativo ? '#c62828' : '#2e7d32'} />
                        ) : (
                            <Text style={[styles.txtBtnAcao, { color: item.ativo ? '#c62828' : '#2e7d32' }]}>
                                {item.ativo ? 'Desativar' : 'Reativar'}
                            </Text>
                        )}
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    const renderFormulario = () => (
        <ScrollView contentContainerStyle={styles.listContainer} keyboardShouldPersistTaps="handled">
            <View style={styles.formCard}>
                <Text style={styles.label}>Nome completo</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Ex.: Maria da Silva"
                    placeholderTextColor="#999"
                    value={nome}
                    onChangeText={setNome}
                    editable={!salvando}
                />

                <Text style={styles.label}>Usuário (para entrar no app)</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Ex.: maria"
                    placeholderTextColor="#999"
                    value={login}
                    onChangeText={setLogin}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!salvando}
                />

                <Text style={styles.label}>Senha</Text>
                <View style={styles.inputComIcone}>
                    <TextInput
                        style={styles.inputSemBorda}
                        placeholder="Mínimo 8 caracteres, com letras e números"
                        placeholderTextColor="#999"
                        value={senha}
                        onChangeText={setSenha}
                        secureTextEntry={!mostrarSenha}
                        autoCapitalize="none"
                        editable={!salvando}
                    />
                    <TouchableOpacity
                        onPress={() => setMostrarSenha(!mostrarSenha)}
                        accessibilityLabel={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                        <Feather name={mostrarSenha ? 'eye-off' : 'eye'} size={18} color="#888" />
                    </TouchableOpacity>
                </View>

                <Text style={styles.label}>Confirmar senha</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Digite a senha novamente"
                    placeholderTextColor="#999"
                    value={confirmarSenha}
                    onChangeText={setConfirmarSenha}
                    secureTextEntry={!mostrarSenha}
                    autoCapitalize="none"
                    editable={!salvando}
                />

                <Text style={styles.label}>Tipo de usuário</Text>
                <View style={styles.opcoesPapel}>
                    {PAPEIS.map((p) => {
                        const selecionado = papel === p.valor;
                        return (
                            <TouchableOpacity
                                key={p.valor}
                                style={[styles.opcaoPapel, selecionado && styles.opcaoPapelAtiva]}
                                onPress={() => setPapel(p.valor)}
                                disabled={salvando}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: selecionado }}
                            >
                                <Feather name={p.icone} size={20} color={selecionado ? '#b1853a' : '#888'} />
                                <Text style={[styles.tituloPapel, selecionado && styles.tituloPapelAtivo]}>{p.titulo}</Text>
                                <Text style={styles.descricaoPapel}>{p.descricao}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <TouchableOpacity
                    style={[styles.btnCriar, salvando && styles.btnCriarInativo]}
                    onPress={criarUsuario}
                    disabled={salvando}
                    activeOpacity={0.8}
                >
                    {salvando ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <>
                            <Feather name="user-plus" size={18} color="#fff" />
                            <Text style={styles.txtBtnCriar}>Criar usuário</Text>
                        </>
                    )}
                </TouchableOpacity>
            </View>
        </ScrollView>
    );

    const renderConteudo = () => {
        if (loading && usuarios.length === 0) {
            return (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color="#b1853a" />
                </View>
            );
        }
        if (ehDono === false) {
            return (
                <View style={styles.centerContainer}>
                    <Feather name="lock" size={36} color="#bbb" />
                    <Text style={styles.txtVazio}>Apenas o dono ou um administrador pode gerenciar funcionários.</Text>
                </View>
            );
        }
        if (error) {
            return (
                <View style={styles.centerContainer}>
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity style={styles.btnTentar} onPress={buscarUsuarios}>
                        <Text style={styles.txtBtnTentar}>Tentar novamente</Text>
                    </TouchableOpacity>
                </View>
            );
        }
        if (aba === 'novo') return renderFormulario();

        const lista = aba === 'ativos' ? ativos : inativos;
        return (
            <FlatList
                data={lista}
                keyExtractor={(u) => String(u.id)}
                renderItem={renderUsuario}
                contentContainerStyle={styles.listContainer}
                refreshing={loading}
                onRefresh={buscarUsuarios}
                ListEmptyComponent={
                    <View style={styles.centerContainer}>
                        <Feather name={aba === 'ativos' ? 'users' : 'user-x'} size={36} color="#bbb" />
                        <Text style={styles.txtVazio}>
                            {aba === 'ativos' ? 'Nenhum usuário ativo.' : 'Nenhum usuário desativado.'}
                        </Text>
                    </View>
                }
            />
        );
    };

    const rotuloAba = (a: Aba) =>
        a === 'novo' ? 'Novo' : a === 'ativos' ? `Ativos (${ativos.length})` : `Inativos (${inativos.length})`;

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.headerTop}>
                <TouchableOpacity style={styles.btnVoltar} onPress={() => router.back()}>
                    <Ionicons name="arrow-back-outline" size={20} color="#121212" style={{ marginRight: 5 }} />
                    <Text style={styles.txtVoltar}>Voltar</Text>
                </TouchableOpacity>
            </View>

            <Text style={styles.titulo}>Funcionários</Text>

            {/* Abas (mesmo visual do Histórico) */}
            {ehDono !== false && (
                <View style={styles.abas}>
                    {(['novo', 'ativos', 'inativos'] as Aba[]).map((a) => (
                        <TouchableOpacity key={a} style={[styles.aba, aba === a && styles.abaAtiva]} onPress={() => setAba(a)}>
                            <Text style={[styles.txtAba, aba === a && styles.txtAbaAtiva]}>{rotuloAba(a)}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            )}

            {renderConteudo()}
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', paddingHorizontal: 16, paddingTop: 50 },
    headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    btnVoltar: { paddingVertical: 5, flexDirection: 'row', alignItems: 'center' },
    txtVoltar: { color: '#050505', fontSize: 16, fontWeight: '500' },
    titulo: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 15 },

    // Abas (iguais às do Histórico)
    abas: { flexDirection: 'row', backgroundColor: '#E9E9EE', borderRadius: 10, padding: 3, marginBottom: 12 },
    aba: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: 9, borderRadius: 8 },
    abaAtiva: { backgroundColor: '#FFF', elevation: 1, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
    txtAba: { fontSize: 13, fontWeight: '600', color: '#666' },
    txtAbaAtiva: { color: '#121212' },

    listContainer: { paddingBottom: 24, flexGrow: 1 },

    // Formulário
    formCard: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, elevation: 1, borderWidth: 1, borderColor: '#EEEEEE' },
    label: { fontSize: 12, fontWeight: 'bold', color: '#666', marginTop: 12, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { backgroundColor: '#F2F2F7', borderRadius: 8, paddingHorizontal: 12, height: 46, fontSize: 15, color: '#121212', borderWidth: 1, borderColor: '#E5E5EA' },
    inputComIcone: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F2F2F7', borderRadius: 8, paddingHorizontal: 12, height: 46, borderWidth: 1, borderColor: '#E5E5EA' },
    inputSemBorda: { flex: 1, fontSize: 15, color: '#121212', height: '100%' },
    opcoesPapel: { flexDirection: 'row', gap: 10 },
    opcaoPapel: { flex: 1, backgroundColor: '#F2F2F7', borderRadius: 10, padding: 12, borderWidth: 1.5, borderColor: '#E5E5EA', alignItems: 'flex-start', gap: 4 },
    opcaoPapelAtiva: { backgroundColor: '#FBF6EE', borderColor: '#b1853a' },
    tituloPapel: { fontSize: 15, fontWeight: 'bold', color: '#444' },
    tituloPapelAtivo: { color: '#121212' },
    descricaoPapel: { fontSize: 11, color: '#777', lineHeight: 14 },
    btnCriar: { flexDirection: 'row', gap: 8, backgroundColor: '#121212', borderRadius: 10, height: 50, justifyContent: 'center', alignItems: 'center', marginTop: 20 },
    btnCriarInativo: { opacity: 0.6 },
    txtBtnCriar: { color: '#fff', fontSize: 16, fontWeight: 'bold' },

    // Cards de usuário
    card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 12, padding: 14, marginBottom: 10, elevation: 1, borderWidth: 1, borderColor: '#EEEEEE' },
    cardInativo: { backgroundColor: '#FAFAFA' },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#8E8E93', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    avatarDono: { backgroundColor: '#b1853a' },
    avatarAdmin: { backgroundColor: '#3a5a8c' },
    avatarInativo: { backgroundColor: '#C7C7CC' },
    txtAvatar: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
    infoUsuario: { flex: 1 },
    linhaNome: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    nomeUsuario: { fontSize: 15, fontWeight: 'bold', color: '#222', flexShrink: 1 },
    tagVoce: { fontSize: 10, fontWeight: 'bold', color: '#b1853a', backgroundColor: '#FBF6EE', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, overflow: 'hidden' },
    loginUsuario: { fontSize: 13, color: '#777', marginTop: 1 },
    linhaDetalhes: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
    badgePapel: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
    badgeDono: { backgroundColor: '#F5E9D4' },
    badgeAdmin: { backgroundColor: '#E3EBF6' },
    badgeFuncionario: { backgroundColor: '#ECECF0' },
    txtBadgePapel: { fontSize: 10, fontWeight: 'bold' },
    txtBadgeDono: { color: '#7a5a1f' },
    txtBadgeAdmin: { color: '#2c4a75' },
    txtBadgeFuncionario: { color: '#555' },
    seloProtegido: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F5E9D4', justifyContent: 'center', alignItems: 'center', marginLeft: 8 },
    txtData: { fontSize: 11, color: '#999' },
    btnAcao: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, minWidth: 86, alignItems: 'center', marginLeft: 8 },
    btnDesativar: { borderColor: '#F3C7C7', backgroundColor: '#FFF5F5' },
    btnReativar: { borderColor: '#C8E6C9', backgroundColor: '#F3FBF3' },
    txtBtnAcao: { fontSize: 13, fontWeight: '600' },

    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60, gap: 10 },
    txtVazio: { fontSize: 14, color: '#888', textAlign: 'center' },
    errorText: { color: '#d9534f', fontSize: 16, textAlign: 'center' },
    btnTentar: { backgroundColor: '#121212', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
    txtBtnTentar: { color: '#fff', fontWeight: '600' },
});
