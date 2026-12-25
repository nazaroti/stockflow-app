import { apiFetch } from '@/services/api';
import { Alert } from '@/utils/alerta';
import { tratarSessaoExpirada } from '@/utils/sessao';

// Formatos das rotas do catálogo (backend/catalogo/rotas.js)

export interface Categoria { id: number; nome: string; icone: string | null }
export interface Grade { id: number; nome: string; tamanhos: string[] }

export interface ModeloCatalogo {
    sku: string;
    nome: string;
    estoque_ideal: number;
    ativo: boolean;
    desativado_em: string | null;
    criado_em: string | null;
    categoria_id: number | null;
    grade_id: number;
    categoria: string | null;
    grade: string | null;
    variacoes: number;          // linhas (cor/tamanho) no estoque
    total_pecas: number;
    abaixo_ideal: number;
}

// "48 a 62", "PP a EGG", "Único"
export function descreverGrade(g: Grade) {
    if (g.tamanhos.length <= 1) return g.tamanhos[0] ?? g.nome;
    return `${g.tamanhos[0]} a ${g.tamanhos[g.tamanhos.length - 1]}`;
}

// Cadastra uma cor nova; devolve o nome como ficou gravado (ou null, já avisando o erro)
export async function cadastrarCor(nome: string): Promise<string | null> {
    try {
        const cor = await apiFetch('/cores', { method: 'POST', body: JSON.stringify({ nome }) });
        return cor?.nome ?? null;
    } catch (err: any) {
        if (await tratarSessaoExpirada(err)) return null;
        Alert.alert('Não foi possível cadastrar a cor', err?.message || 'Falha na comunicação com o servidor.');
        return null;
    }
}
