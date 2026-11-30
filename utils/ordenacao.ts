// Ordem dos tamanhos em letra (grade "Letras" do banco: PP a EGG); desconhecidos vão para o fim.
// XG/EXG ficam por compatibilidade com dados antigos.
const ORDEM_LETRAS: Record<string, number> = {
  PP: 1, P: 2, M: 3, G: 4, GG: 5, EGG: 6, XG: 7, EXG: 8,
};

/** Último número que aparece no SKU (ex.: "JMM042" → 42). Sem número → 0. */
export function extrairNumeroDoSku(sku: string): number {
  const match = sku.match(/(\d+)/g);
  if (!match) return 0;
  return parseInt(match[match.length - 1], 10);
}

/**
 * Compara dois tamanhos para ordenação:
 * numéricos em ordem crescente (36, 38, 40…), letras na ordem PP → EXG,
 * e os em letra antes dos numéricos.
 */
export function compararTamanhos(a: string | null | undefined, b: string | null | undefined): number {
  const tamA = a ? a.toUpperCase().trim() : '';
  const tamB = b ? b.toUpperCase().trim() : '';
  const numA = parseInt(tamA, 10);
  const numB = parseInt(tamB, 10);
  const ehNumA = !isNaN(numA);
  const ehNumB = !isNaN(numB);

  if (ehNumA && ehNumB) return numA - numB;
  if (!ehNumA && !ehNumB) return (ORDEM_LETRAS[tamA] || 99) - (ORDEM_LETRAS[tamB] || 99);
  return ehNumA ? 1 : -1;
}

/**
 * Compara dois modelos pelo número do SKU (JMM021 antes de JMM042),
 * com desempate pelo nome para manter a ordem estável.
 */
export function compararModelos(
  a: { sku: string; nome: string },
  b: { sku: string; nome: string }
): number {
  const numA = extrairNumeroDoSku(a.sku);
  const numB = extrairNumeroDoSku(b.sku);
  if (numA !== numB) return numA - numB;
  return a.nome.localeCompare(b.nome);
}
