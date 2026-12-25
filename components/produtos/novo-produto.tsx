import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { IconeCategoria } from '@/components/icone-categoria';
import { apiFetch } from '@/services/api';
import { Alert } from '@/utils/alerta';
import { tratarSessaoExpirada } from '@/utils/sessao';
import { CoresDaLoja } from './cores-da-loja';
import { Categoria, Grade, ModeloCatalogo, descreverGrade } from './tipos';

// Aba "Novo produto" (só o dono). O produto aceita todas as cores cadastradas
// e todos os tamanhos da grade escolhida.

type Props = {
    categorias: Categoria[];
    grades: Grade[];
    cores: string[];
    modelos: ModeloCatalogo[];
    onCorCriada: (nome: string) => void;
    onCriado: (sku: string) => void;
};

const SKU_VALIDO = /^[A-Z][A-Z0-9]{1,19}$/;

export function NovoProduto({ categorias, grades, cores, modelos, onCorCriada, onCriado }: Props) {
    const [sku, setSku] = useState('');
    const [nome, setNome] = useState('');
    const [categoriaId, setCategoriaId] = useState<number | null>(null);
    const [gradeId, setGradeId] = useState<number | null>(null);
    const [idealTexto, setIdealTexto] = useState('2');
    const [salvando, setSalvando] = useState(false);

    const grade = grades.find((g) => g.id === gradeId) ?? null;

    // Ao escolher a categoria, sugere a grade mais usada pelos produtos dela
    const escolherCategoria = (id: number) => {
        setCategoriaId(id);
        if (gradeId !== null) return;
        const contagem = new Map<number, number>();
        modelos.filter((m) => m.categoria_id === id).forEach((m) => contagem.set(m.grade_id, (contagem.get(m.grade_id) ?? 0) + 1));
        const sugerida = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        if (sugerida) setGradeId(sugerida);
    };

    const skuLimpo = sku.trim().toUpperCase();
    const skuExistente = useMemo(
        () => modelos.find((m) => m.sku.replace(/[^A-Z0-9]/gi, '').toUpperCase() === skuLimpo),
        [modelos, skuLimpo]
    );
    const ideal = /^\d+$/.test(idealTexto) ? Number(idealTexto) : NaN;

    const problema = (): string | null => {
        if (!SKU_VALIDO.test(skuLimpo)) return 'SKU inválido: use de 2 a 20 letras e números, começando por letra (ex.: JMM09).';
        if (skuExistente) return `Já existe um produto com esse SKU (${skuExistente.sku}: ${skuExistente.nome}).`;
        if (nome.trim().length < 3) return 'Informe o nome do produto (mínimo 3 caracteres).';
        if (!categoriaId) return 'Escolha a categoria.';
        if (!gradeId) return 'Escolha a grade de tamanhos.';
        if (!Number.isInteger(ideal) || ideal < 0 || ideal > 9999) return 'Estoque ideal inválido (0 a 9999).';
        return null;
    };

    const limpar = () => {
        setSku('');
        setNome('');
        setCategoriaId(null);
        setGradeId(null);
        setIdealTexto('2');
    };

    const salvar = async () => {
        const erro = problema();
        if (erro) return Alert.alert('Atenção', erro);
        try {
            setSalvando(true);
            await apiFetch('/modelos', {
                method: 'POST',
                body: JSON.stringify({ sku: skuLimpo, nome: nome.trim(), categoria_id: categoriaId, grade_id: gradeId, estoque_ideal: ideal }),
            });
            Alert.alert(
                'Produto cadastrado',
                `${skuLimpo} já aparece na Produção e no Estoque, em todas as cores e nos tamanhos ${grade ? descreverGrade(grade) : 'da grade'}.\n\n` +
                `Para as vendas do Mercado Livre baixarem o estoque, use no anúncio o SKU no formato ${skuLimpo}-COR-TAMANHO.`
            );
            limpar();
            onCriado(skuLimpo);
        } catch (err: any) {
            if (await tratarSessaoExpirada(err)) return;
            Alert.alert('Não foi possível cadastrar', err?.message || 'Falha na comunicação com o servidor.');
        } finally {
            setSalvando(false);
        }
    };

    return (
        <ScrollView contentContainerStyle={styles.conteudo} keyboardShouldPersistTaps="handled">
            <View style={styles.card}>
                <Text style={styles.label}>SKU (referência)</Text>
                <TextInput
                    style={[styles.input, !!skuLimpo && (!SKU_VALIDO.test(skuLimpo) || skuExistente) && styles.inputInvalido]}
                    placeholder="Ex.: JMM09"
                    placeholderTextColor="#999"
                    value={sku}
                    onChangeText={(t) => setSku(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20))}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    editable={!salvando}
                />
                <Text style={[styles.ajuda, skuExistente && { color: '#c62828' }]}>
                    {skuExistente
                        ? `Já existe: ${skuExistente.sku} - ${skuExistente.nome}`
                        : 'Não pode ser alterado depois. É o mesmo SKU usado nos anúncios do Mercado Livre.'}
                </Text>

                <Text style={styles.label}>Nome</Text>
                <TextInput
                    style={styles.input}
                    placeholder="Ex.: Jaqueta Couro Motociclista Masculina 09"
                    placeholderTextColor="#999"
                    value={nome}
                    onChangeText={setNome}
                    maxLength={150}
                    editable={!salvando}
                />

                <Text style={styles.label}>Categoria</Text>
                <View style={styles.chips}>
                    {categorias.map((c) => {
                        const ativa = categoriaId === c.id;
                        return (
                            <TouchableOpacity
                                key={c.id}
                                style={[styles.chip, ativa && styles.chipAtivo]}
                                onPress={() => escolherCategoria(c.id)}
                                disabled={salvando}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: ativa }}
                            >
                                <IconeCategoria icone={c.icone} tamanho={18} cor={ativa ? '#b1853a' : '#888'} />
                                <Text style={[styles.txtChip, ativa && styles.txtChipAtivo]}>{c.nome}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                <Text style={styles.label}>Grade de tamanhos</Text>
                <View style={styles.chips}>
                    {grades.map((g) => {
                        const ativa = gradeId === g.id;
                        return (
                            <TouchableOpacity
                                key={g.id}
                                style={[styles.chip, ativa && styles.chipAtivo]}
                                onPress={() => setGradeId(g.id)}
                                disabled={salvando}
                                accessibilityRole="radio"
                                accessibilityState={{ selected: ativa }}
                            >
                                <Text style={[styles.txtChip, ativa && styles.txtChipAtivo]}>{descreverGrade(g)}</Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
                <Text style={styles.ajuda}>
                    {grade ? `Tamanhos: ${grade.tamanhos.join(', ')}. ` : ''}Não pode ser alterada depois.
                </Text>

                <Text style={styles.label}>Estoque ideal por variação</Text>
                <View style={styles.stepper}>
                    <TouchableOpacity
                        style={styles.btnStepper}
                        onPress={() => setIdealTexto(String(Math.max(0, (Number.isInteger(ideal) ? ideal : 0) - 1)))}
                        disabled={salvando}
                    >
                        <Feather name="minus" size={18} color="#121212" />
                    </TouchableOpacity>
                    <TextInput
                        style={styles.inputIdeal}
                        value={idealTexto}
                        onChangeText={(t) => setIdealTexto(t.replace(/[^0-9]/g, '').slice(0, 4))}
                        keyboardType="number-pad"
                        maxLength={4}
                        selectTextOnFocus
                        editable={!salvando}
                    />
                    <TouchableOpacity
                        style={styles.btnStepper}
                        onPress={() => setIdealTexto(String(Math.min(9999, (Number.isInteger(ideal) ? ideal : 0) + 1)))}
                        disabled={salvando}
                    >
                        <Feather name="plus" size={18} color="#121212" />
                    </TouchableOpacity>
                    <Text style={styles.ajudaStepper}>0 = sem alerta de estoque baixo</Text>
                </View>

                <Text style={styles.label}>Cores da loja</Text>
                <Text style={[styles.ajuda, { marginTop: 0, marginBottom: 8 }]}>Todo produto aceita todas as cores abaixo.</Text>
                <CoresDaLoja cores={cores} onCorCriada={onCorCriada} desabilitado={salvando} />

                <TouchableOpacity style={[styles.btnCriar, salvando && { opacity: 0.6 }]} onPress={salvar} disabled={salvando} activeOpacity={0.8}>
                    {salvando ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <>
                            <Feather name="plus-circle" size={18} color="#fff" />
                            <Text style={styles.txtBtnCriar}>Cadastrar produto</Text>
                        </>
                    )}
                </TouchableOpacity>
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    conteudo: { paddingBottom: 32 },
    card: { backgroundColor: '#FFF', borderRadius: 12, padding: 16, elevation: 1, borderWidth: 1, borderColor: '#EEEEEE' },
    label: { fontSize: 12, fontWeight: 'bold', color: '#666', marginTop: 14, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
    input: { backgroundColor: '#F2F2F7', borderRadius: 8, paddingHorizontal: 12, height: 46, fontSize: 15, color: '#121212', borderWidth: 1, borderColor: '#E5E5EA' },
    inputInvalido: { borderColor: '#d32f2f' },
    ajuda: { fontSize: 11, color: '#888', marginTop: 4 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#F2F2F7', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1.5, borderColor: '#E5E5EA' },
    chipAtivo: { backgroundColor: '#FBF6EE', borderColor: '#b1853a' },
    txtChip: { fontSize: 13, color: '#444', fontWeight: '500' },
    txtChipAtivo: { color: '#121212', fontWeight: 'bold' },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    btnStepper: { width: 40, height: 40, borderRadius: 8, backgroundColor: '#F2F2F7', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E5E5EA' },
    inputIdeal: { width: 70, height: 40, borderRadius: 8, borderWidth: 1, borderColor: '#E5E5EA', textAlign: 'center', fontSize: 18, fontWeight: 'bold', color: '#121212' },
    ajudaStepper: { fontSize: 11, color: '#888', flex: 1 },
    btnCriar: { flexDirection: 'row', gap: 8, backgroundColor: '#121212', borderRadius: 10, height: 50, justifyContent: 'center', alignItems: 'center', marginTop: 22 },
    txtBtnCriar: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});
