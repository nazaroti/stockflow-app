import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

// Tela provisória: o relatório de desempenho dos produtos ainda não foi implementado.
export default function DesempenhoScreen() {
    return (
        <View style={styles.container}>
            <TouchableOpacity style={styles.btnVoltar} onPress={() => router.back()}>
                <Ionicons name="arrow-back-outline" size={20} color="#121212" style={{ marginRight: 5 }} />
                <Text style={styles.txtVoltar}>Voltar</Text>
            </TouchableOpacity>

            <View style={styles.centro}>
                <Ionicons name="pricetags-outline" size={48} color="#b1853a" />
                <Text style={styles.titulo}>Desempenho dos Produtos</Text>
                <Text style={styles.subtitulo}>Em breve.</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F5F5F7', padding: 16, paddingTop: 60 },
    btnVoltar: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' },
    txtVoltar: { fontSize: 16, color: '#121212', fontWeight: '600' },
    centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
    titulo: { fontSize: 18, fontWeight: 'bold', color: '#333', marginTop: 8 },
    subtitulo: { fontSize: 14, color: '#777' },
});
