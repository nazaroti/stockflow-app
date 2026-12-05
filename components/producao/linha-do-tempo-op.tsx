import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { apiFetch } from '@/services/api';
import { tratarSessaoExpirada } from '@/utils/sessao';

// Linha do tempo de uma OP: quem criou, quem avançou cada etapa, quem finalizou ou cancelou.
// Vem de GET /api/producoes/:id/historico (todos os usuários podem ver).

interface EventoOP {
    id: number;
    acao: 'CRIADA' | 'ETAPA' | 'FINALIZADA' | 'CANCELADA' | 'DEVOLVIDA';
    status_anterior: string | null;
    status_novo: string;
    origem: 'app' | 'mercado_livre' | 'migracao';
    motivo: string | null;
    criado_em: string;
    usuario: string;
}

interface DadosOP {
    op: {
        id: number; sku: string; nome: string; cor: string; tamanho: string; qtd: number; status: string; origem: string;
        personalizada?: boolean; pedido_ml_id?: string | null;
    };
    eventos: EventoOP[];
}

const COR_ACAO: Record<EventoOP['acao'], string> = {
    CRIADA: '#4A90E2',
    ETAPA: '#F5A623',
    FINALIZADA: '#2ECC71',
    CANCELADA: '#E74C3C',
    DEVOLVIDA: '#9013FE',
};

function descreverEvento(e: EventoOP, op: DadosOP['op']): string {
    switch (e.acao) {
        case 'CRIADA': return 'OP criada';
        // OP de venda do ML: o motivo diz se as peças foram para o cliente ou para o estoque
        case 'FINALIZADA':
            if (e.motivo) return 'OP finalizada';
            return op.personalizada ? 'Finalizada (sob medida, fora do estoque)' : 'Finalizada (peças no estoque)';
        case 'CANCELADA': return 'OP cancelada';
        case 'DEVOLVIDA': return 'Pedido cancelado: peças voltaram ao estoque';
        // Primeira etapa: a produção começou de fato
        case 'ETAPA':
            if (e.status_anterior === 'Pendente') return 'Produção iniciada (Em Corte)';
            return e.status_anterior ? `${e.status_anterior} → ${e.status_novo}` : e.status_novo;
        default: return e.status_anterior ? `${e.status_anterior} → ${e.status_novo}` : e.status_novo;
    }
}

function formatarDataHora(iso: string): string {
    const d = new Date(iso);
    return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function LinhaDoTempoOP({ opId, onFechar }: { opId: number | null; onFechar: () => void }) {
    const [dados, setDados] = useState<DadosOP | null>(null);
    const [erro, setErro] = useState<string | null>(null);

    useEffect(() => {
        if (opId === null) return;
        let ativo = true;
        setDados(null);
        setErro(null);
        apiFetch(`/producoes/${opId}/historico`)
            .then((d: DadosOP) => { if (ativo) setDados(d); })
            .catch(async (e: any) => {
                if (await tratarSessaoExpirada(e)) return;
                if (ativo) setErro(e.message || 'Erro ao carregar o histórico.');
            });
        return () => { ativo = false; };
    }, [opId]);

    return (
        <Modal visible={opId !== null} animationType="fade" transparent onRequestClose={onFechar}>
            <View style={styles.fundo}>
                <View style={styles.caixa}>
                    <Text style={styles.titulo}>Histórico da OP #{opId}</Text>
                    {dados && (
                        <Text style={styles.subtitulo}>
                            {dados.op.nome} · {dados.op.cor} {dados.op.tamanho} · {dados.op.qtd} un
                            {dados.op.origem === 'mercado_livre'
                                ? (dados.op.pedido_ml_id ? ` · venda ML (pedido ${dados.op.pedido_ml_id})` : ' · Mercado Livre')
                                : ''}
                        </Text>
                    )}

                    {erro ? (
                        <Text style={styles.erro}>{erro}</Text>
                    ) : !dados ? (
                        <ActivityIndicator color="#C5A059" style={{ marginVertical: 20 }} />
                    ) : (
                        <ScrollView style={{ maxHeight: 380 }}>
                            {dados.eventos.length === 0 && <Text style={styles.vazio}>Nenhuma ação registrada.</Text>}
                            {dados.eventos.map((e, i) => (
                                <View key={e.id} style={styles.evento}>
                                    <View style={styles.trilha}>
                                        <View style={[styles.ponto, { backgroundColor: COR_ACAO[e.acao] }]} />
                                        {i < dados.eventos.length - 1 && <View style={styles.linha} />}
                                    </View>
                                    <View style={styles.conteudo}>
                                        <Text style={styles.acao}>{descreverEvento(e, dados.op)}</Text>
                                        <Text style={styles.quem}>
                                            {e.usuario} · {formatarDataHora(e.criado_em)}
                                        </Text>
                                        {e.motivo && <Text style={styles.motivo}>{e.motivo}</Text>}
                                    </View>
                                </View>
                            ))}
                        </ScrollView>
                    )}

                    <TouchableOpacity style={styles.botaoFechar} onPress={onFechar}>
                        <Text style={styles.botaoFecharTexto}>Fechar</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    fundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
    caixa: { backgroundColor: '#fff', width: '100%', maxWidth: 480, borderRadius: 10, padding: 20 },
    titulo: { fontSize: 16, fontWeight: 'bold', color: '#222', textAlign: 'center' },
    subtitulo: { fontSize: 12, color: '#777', textAlign: 'center', marginTop: 4, marginBottom: 14 },
    erro: { color: '#E74C3C', textAlign: 'center', marginVertical: 16 },
    vazio: { color: '#aaa', fontStyle: 'italic', textAlign: 'center', marginVertical: 16 },
    evento: { flexDirection: 'row' },
    trilha: { width: 18, alignItems: 'center' },
    ponto: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
    linha: { flex: 1, width: 2, backgroundColor: '#e5e5e5', marginVertical: 2 },
    conteudo: { flex: 1, paddingLeft: 8, paddingBottom: 14 },
    acao: { fontSize: 14, fontWeight: '600', color: '#333' },
    quem: { fontSize: 12, color: '#777', marginTop: 2 },
    motivo: { fontSize: 12, color: '#555', fontStyle: 'italic', marginTop: 2 },
    botaoFechar: { marginTop: 10, backgroundColor: '#eee', padding: 12, borderRadius: 6, alignItems: 'center' },
    botaoFecharTexto: { color: '#555', fontWeight: '600' },
});
