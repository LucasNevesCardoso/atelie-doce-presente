// Leitura do pedido e da cesta guardados no sessionStorage. Tudo o que não tiver o formato esperado é descartado.

export const MAX_QTD = 99;
/** Só o que a leitura precisa do catálogo: um Set ou o próprio Map por SKU. */
type Catalogo = { has(sku: string): boolean };
const qtdValida = (q: unknown): q is number => Number.isInteger(q) && (q as number) >= 1 && (q as number) <= MAX_QTD;

function lerJson(raw: string | null): unknown {
  try { return JSON.parse(raw || '[]'); } catch { return null; }
}

/** Pedido salvo: lista de [sku, quantidade]; só SKU do catálogo, sem repetir, quantidade inteira de 1 a 99. */
export function lerPedidoSalvo(raw: string | null, skus: Catalogo): Map<string, number> {
  const itens = new Map<string, number>();
  const lista = lerJson(raw);
  if (!Array.isArray(lista)) return itens;
  for (const par of lista) {
    if (!Array.isArray(par) || par.length !== 2) continue;
    const [sku, q] = par;
    if (typeof sku === 'string' && skus.has(sku) && !itens.has(sku) && qtdValida(q)) itens.set(sku, q);
  }
  return itens;
}

/** Cesta salva: até `limite` SKUs do catálogo, na ordem, sem repetir; o que não for SKU conhecido é descartado. */
export function lerCestaSalva(raw: string | null, skus: Catalogo, limite: number): string[] {
  const lista = lerJson(raw);
  if (!Array.isArray(lista)) return [];
  const usados = new Set<string>();
  for (const sku of lista) {
    if (usados.size >= limite) break;
    if (typeof sku === 'string' && skus.has(sku)) usados.add(sku);
  }
  return [...usados];
}

/** Nome acessível dos botões que abrem o pedido: começa pelo texto visível ("Pedido") e traz o número do selo. */
export const rotuloPedido = (n: number) => `Pedido, ${qtdItens(n)}`;
export const qtdItens = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`;
