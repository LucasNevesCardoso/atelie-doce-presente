import { ErroConcorrencia } from '../../dominio/erros.ts';

export interface OpcoesSupabase {
  /** https://<projeto>.supabase.co */
  readonly url: string;
  /** Chave secreta (sb_secret_...) ou service_role. Só no servidor, nunca no navegador. */
  readonly chaveSecreta: string;
  readonly fetch?: typeof fetch;
  readonly tempoLimiteMs?: number;
}

/** Falha do Supabase que não é regra de negócio (rede, permissão, esquema). Vira HTTP 500. */
export class ErroSupabase extends Error {
  override name = 'ErroSupabase';
  readonly status: number;
  readonly codigo: string;
  constructor(status: number, codigo: string, mensagem: string) {
    super(`Supabase ${status} ${codigo}: ${mensagem}`);
    this.status = status;
    this.codigo = codigo;
  }
}

export interface PedidoRest {
  readonly corpo?: unknown;
  readonly prefer?: string;
}

export type ClienteRest = (metodo: string, caminho: string, pedido?: PedidoRest) => Promise<unknown>;

const MENSAGEM_PRECOS_MUDARAM = 'precos_mudaram';

/** Cliente mínimo da API REST (PostgREST) do Supabase, sem dependências. */
export function criarClienteRest(op: OpcoesSupabase): ClienteRest {
  const base = op.url.replace(/\/+$/, '') + '/rest/v1/';
  const buscar = op.fetch ?? fetch;
  // chaves novas (sb_secret_) vão só no apikey; a service_role antiga (JWT) também vai como Bearer
  const autorizacao: Record<string, string> = op.chaveSecreta.startsWith('sb_')
    ? { apikey: op.chaveSecreta }
    : { apikey: op.chaveSecreta, Authorization: `Bearer ${op.chaveSecreta}` };

  return async (metodo, caminho, pedido = {}) => {
    const resposta = await buscar(base + caminho, {
      method: metodo,
      headers: {
        ...autorizacao,
        Accept: 'application/json',
        ...(pedido.corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(pedido.prefer ? { Prefer: pedido.prefer } : {}),
      },
      body: pedido.corpo === undefined ? undefined : JSON.stringify(pedido.corpo),
      signal: AbortSignal.timeout(op.tempoLimiteMs ?? 10_000),
    });
    const texto = await resposta.text();
    const dados: unknown = texto ? JSON.parse(texto) : null;
    if (resposta.ok) return dados;

    const erro = (dados ?? {}) as { code?: string; message?: string };
    if (erro.message === MENSAGEM_PRECOS_MUDARAM) throw new ErroConcorrencia();
    throw new ErroSupabase(resposta.status, erro.code ?? '', erro.message ?? resposta.statusText);
  };
}

/** Valor seguro para filtros eq./gt./lte. na URL. */
export const valorFiltro = (valor: string | number) => encodeURIComponent(String(valor));
