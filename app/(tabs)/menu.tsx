import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getUsuarioLogado } from '@/services/api';
import { temAcessoTotal } from '@/utils/papeis';

export default function MenuGeralScreen() {
    // O card de Vendas (histórico + Mercado Livre) só aparece para o dono e administradores
    const [ehDono, setEhDono] = useState(false);

    useEffect(() => {
        getUsuarioLogado().then((usuario) => setEhDono(temAcessoTotal(usuario?.papel)));
    }, []);

    return (
        <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
            <Text style={styles.titulo}>Painel Geral de Controle</Text>

            <View style={styles.grid}>
                {/* 📋 Histórico OP */}
                <TouchableOpacity style={styles.cardMenu} onPress={() => router.push('/historico')}>
                    <View style={styles.containerIcone}>
                        <Ionicons name="clipboard-outline" size={32} color="#b1853a" />
                    </View>
                    <Text style={styles.cardTitulo}>Histórico OP</Text>
                    <Text style={styles.cardSub}>Lotes antigos e finalizados</Text>
                </TouchableOpacity>

                {/* 📦 Vendas — só dono e administradores */}
                {ehDono && (
                    <TouchableOpacity style={styles.cardMenu} onPress={() => router.push('/vendas')}>
                        <View style={styles.containerIcone}>
                            {/* MaterialCommunityIcons tem ícones ótimos para logística */}
                            <MaterialCommunityIcons name="truck-delivery-outline" size={34} color="#b1853a" />
                        </View>
                        <Text style={styles.cardTitulo}>Vendas</Text>
                        <Text style={styles.cardSub}>Histórico e Mercado Livre</Text>
                    </TouchableOpacity>
                )}

                {/* 🏷️ Produtos: edição dos produtos (estoque ideal) */}
                <TouchableOpacity style={styles.cardMenu} onPress={() => router.push('/produtos')}>
                    <View style={styles.containerIcone}>
                        <Ionicons name="pricetags-outline" size={30} color="#b1853a" />
                    </View>
                    <Text style={styles.cardTitulo}>Produtos</Text>
                    <Text style={styles.cardSub}>Editar produtos e estoque ideal</Text>
                </TouchableOpacity>

                {/* 👥 Funcionários — só dono e administradores */}
                {ehDono && (
                    <TouchableOpacity style={styles.cardMenu} onPress={() => router.push('/funcionarios')}>
                        <View style={styles.containerIcone}>
                            <Ionicons name="people-outline" size={32} color="#b1853a" />
                        </View>
                        <Text style={styles.cardTitulo}>Funcionários</Text>
                        <Text style={styles.cardSub}>Criar e gerenciar usuários</Text>
                    </TouchableOpacity>
                )}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', padding: 16, paddingTop: 60 },
    titulo: { fontSize: 22, fontWeight: 'bold', color: '#333', marginBottom: 20 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', gap: 12 }, // Ajustado justifyContent para flex-start para melhor alinhamento quando houver número ímpar de cards

    // Card estilo monocromático e limpo
    cardMenu: {
        backgroundColor: '#FFF',
        width: '48%', // Mantém o grid de 2 colunas
        paddingVertical: 20,
        paddingHorizontal: 10,
        borderRadius: 16, // Cantos ligeiramente mais arredondados para um visual moderno
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05, // Sombra bem sutil
        shadowRadius: 4,
        elevation: 1,
        marginBottom: 4,
        borderWidth: 1, // Borda sutil para definir melhor o card no fundo cinza claro
        borderColor: '#EEEEEE'
    },

    // Container para centralizar e dar respiro ao ícone
    containerIcone: {
        height: 50,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 10
    },

    cardTitulo: { fontSize: 15, fontWeight: 'bold', color: '#000000', textAlign: 'center' },
    cardSub: { fontSize: 11, color: '#666', textAlign: 'center', marginTop: 4, lineHeight: 14 }
});