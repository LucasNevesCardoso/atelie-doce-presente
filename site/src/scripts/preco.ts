// Preços do ateliê: vêm do backend (/api/precos), importados pelo painel administrativo.
// Quando o preço baixou, o site mostra o antigo riscado e o novo em destaque; quando subiu, só o valor.
// Sem backend (prévia estática) ou sem preço importado, tudo continua "consulte".

export interface ComPreco {
  sku: string;
  preco: number | null;
  precoAnterior?: number | null;
  descontoPct?: number;
}

/** Formato público de GET /api/precos (valores em centavos). */
export interface PrecoDaApi {
  sku: string;
  precoCentavos: number;
  precoAnteriorCentavos: number | null;
  descontoPct: number;
}

export const EVENTO_PRECOS = 'adp:precos';
const TEMPO_LIMITE_MS = 6000;

/** 1299.9 → "R$ 1.299,90" */
export function reais(valor: number): string {
  const centavos = Math.round(valor * 100);
  const inteiro = Math.floor(centavos / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${inteiro},${String(centavos % 100).padStart(2, '0')}`;
}

export function temDesconto(p: ComPreco): boolean {
  return p.preco !== null && p.precoAnterior != null && p.precoAnterior > p.preco;
}

/** HTML do preço (só números formatados, sem texto vindo de fora). */
export function precoHtml(p: ComPreco, semPreco = 'preço: consulte'): string {
  if (p.preco === null) return semPreco;
  if (!temDesconto(p)) return `<span class="agora">${reais(p.preco)}</span>`;
  const selo = p.descontoPct && p.descontoPct > 0 ? ` <em class="off">−${Math.floor(p.descontoPct)}%</em>` : '';
  return `<s class="antes" aria-label="de ${reais(p.precoAnterior!)}">${reais(p.precoAnterior!)}</s> ` +
    `<strong class="agora destaque">${reais(p.preco)}</strong>${selo}`;
}

/** Versão em texto (textContent, mensagem do WhatsApp). */
export function precoTexto(p: ComPreco, semPreco = 'preço: consulte'): string {
  if (p.preco === null) return semPreco;
  return temDesconto(p) ? `de ${reais(p.precoAnterior!)} por ${reais(p.preco)}` : reais(p.preco);
}

function ehPrecoDaApi(v: unknown): v is PrecoDaApi {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  const centavos = (n: unknown) => Number.isInteger(n) && (n as number) > 0;
  return typeof p.sku === 'string' && centavos(p.precoCentavos) &&
    (p.precoAnteriorCentavos === null || centavos(p.precoAnteriorCentavos)) &&
    typeof p.descontoPct === 'number';
}

/** Lê a resposta da API e descarta o que não tiver o formato esperado. */
export function lerRespostaPrecos(corpo: unknown): PrecoDaApi[] {
  const lista = (corpo as { precos?: unknown } | null)?.precos;
  return Array.isArray(lista) ? lista.filter(ehPrecoDaApi) : [];
}

/**
 * Aplica os preços da API nos produtos (em reais, como o resto do site usa).
 * Produto que não veio na API fica como estava. Devolve quantos produtos ganharam preço.
 */
export function aplicarPrecos<T extends ComPreco>(produtos: readonly T[], precos: readonly PrecoDaApi[]): number {
  const porSku = new Map(precos.map((p) => [p.sku.toLowerCase(), p]));
  let aplicados = 0;
  for (const produto of produtos) {
    const novo = porSku.get(produto.sku.toLowerCase());
    if (!novo) continue;
    produto.preco = novo.precoCentavos / 100;
    produto.precoAnterior = novo.precoAnteriorCentavos === null ? null : novo.precoAnteriorCentavos / 100;
    produto.descontoPct = novo.descontoPct;
    aplicados++;
  }
  return aplicados;
}

/** Busca os preços. Sem API configurada no build, não chama nada. Falha em silêncio: o site segue com "consulte". */
export async function buscarPrecos(base: string, buscar: typeof fetch = fetch): Promise<PrecoDaApi[]> {
  if (!base) return [];
  const controle = new AbortController();
  const tempo = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const resposta = await buscar(`${base.replace(/\/+$/, '')}/api/precos`, { signal: controle.signal, credentials: 'omit' });
    if (!resposta.ok) return [];
    return lerRespostaPrecos(await resposta.json());
  } catch {
    return [];
  } finally {
    clearTimeout(tempo);
  }
}
