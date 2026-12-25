import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { cadastrarCor } from './tipos';

// Cores cadastradas na loja: todo produto aceita todas elas.
// O dono pode cadastrar uma cor nova (não dá para renomear nem apagar pelo app:
// estoque, OPs e histórico guardam o nome da cor).

type Props = {
    cores: string[];
    onCorCriada: (nome: string) => void;
    desabilitado?: boolean;
};

export function CoresDaLoja({ cores, onCorCriada, desabilitado }: Props) {
    const [mostrar, setMostrar] = useState(false);
    const [nome, setNome] = useState('');
    const [criando, setCriando] = useState(false);

    const criar = async () => {
        const limpo = nome.trim();
        if (!limpo) return;
        setCriando(true);
        const gravada = await cadastrarCor(limpo);
        setCriando(false);
        if (gravada) {
            onCorCriada(gravada);
            setNome('');
            setMostrar(false);
        }
    };

    return (
        <View>
            <View style={styles.chips}>
                {cores.map((c) => (
                    <View key={c} style={styles.chip}>
                        <Text style={styles.txtChip}>{c}</Text>
                    </View>
                ))}
            </View>

            {mostrar ? (
                <View style={styles.linhaNova}>
                    <TextInput
                        style={styles.input}
                        placeholder="Nome da nova cor"
                        placeholderTextColor="#999"
                        value={nome}
                        onChangeText={setNome}
                        maxLength={50}
                        editable={!criando}
                        autoFocus
                    />
                    <TouchableOpacity style={styles.btnOk} onPress={criar} disabled={criando || !nome.trim()}>
                        {criando ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.txtOk}>Adicionar</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setMostrar(false)} disabled={criando} hitSlop={8}>
                        <Feather name="x" size={18} color="#888" />
                    </TouchableOpacity>
                </View>
            ) : (
                <TouchableOpacity style={styles.btnMostrar} onPress={() => setMostrar(true)} disabled={desabilitado}>
                    <Feather name="plus" size={14} color="#b1853a" />
                    <Text style={styles.txtMostrar}>Cadastrar cor nova</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: { backgroundColor: '#F2F2F7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: '#E5E5EA' },
    txtChip: { fontSize: 12, color: '#444', fontWeight: '500' },
    btnMostrar: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, alignSelf: 'flex-start', paddingVertical: 4 },
    txtMostrar: { fontSize: 13, fontWeight: '600', color: '#b1853a' },
    linhaNova: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
    input: { flex: 1, backgroundColor: '#F2F2F7', borderRadius: 8, paddingHorizontal: 10, height: 40, fontSize: 14, color: '#121212', borderWidth: 1, borderColor: '#E5E5EA' },
    btnOk: { backgroundColor: '#121212', borderRadius: 8, paddingHorizontal: 12, height: 40, justifyContent: 'center', minWidth: 90, alignItems: 'center' },
    txtOk: { color: '#FFF', fontWeight: '600', fontSize: 13 },
});
