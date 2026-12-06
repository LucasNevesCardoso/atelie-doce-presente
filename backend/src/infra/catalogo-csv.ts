import { readFileSync } from 'node:fs';
import { lerCsv } from '../compartilhado/csv.ts';
import type { Catalogo, ProdutoCatalogo } from '../aplicacao/portas.ts';

/** Sem arquivo de catálogo: aceita qualquer SKU (útil antes de a temporada estar definida). */
export const catalogoAberto: Catalogo = { ativo: false, buscar: () => null, todos: () => [] };

/** Lê o catálogo da temporada do site (colunas sku, produto, peso). */
export function carregarCatalogoCsv(caminho: string): Catalogo {
  const [cabecalho = [], ...linhas] = lerCsv(readFileSync(caminho, 'utf8'));
  const coluna = (nome: string) => cabecalho.findIndex((c) => c.trim().toLowerCase() === nome);
  const [iSku, iNome, iPeso] = [coluna('sku'), coluna('produto'), coluna('peso')];
  if (iSku < 0 || iNome < 0) throw new Error(`Catálogo sem as colunas "sku" e "produto": ${caminho}`);

  const produtos: ProdutoCatalogo[] = linhas
    .map((l) => ({ sku: (l[iSku] ?? '').trim().toLowerCase(), nome: (l[iNome] ?? '').trim(), peso: iPeso >= 0 ? (l[iPeso] ?? '').trim() : '' }))
    .filter((p) => p.sku);
  const porSku = new Map(produtos.map((p) => [p.sku, p]));
  return { ativo: true, buscar: (sku) => porSku.get(sku.toLowerCase()) ?? null, todos: () => produtos };
}
