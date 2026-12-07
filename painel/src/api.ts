// Cliente da API do painel. Mesmo domínio, cookie de sessão HttpOnly.
import { baseDaApi } from './rota.ts';
import type { Analise, Importacao, PrecoNoPainel } from './tipos.ts';

const BASE = baseDaApi(location.pathname);
export const URL_MODELO_PLANILHA = `${BASE}modelo.xlsx`;

export class ErroApi extends Error {
  override name = 'ErroApi';
  readonly status: number;
  /** Corpo da resposta de erro (ex.: análise completa quando a planilha é recusada). */
  readonly dados: Record<string, unknown>;
  constructor(status: number, mensagem: string, dados: Record<string, unknown>) {
    super(mensagem);
    this.status = status;
    this.dados = dados;
  }
}

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(BASE + caminho, {
      method: metodo,
      credentials: 'same-origin',
      headers: corpo === undefined ? {} : { 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi(0, 'Sem conexão com o servidor. Confira se ele está ligado.', {});
  }
  if (resposta.status === 204) return undefined as T;
  const dados = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    const mensagem = typeof dados.erro === 'string' ? dados.erro : `Erro ${resposta.status}.`;
    throw new ErroApi(resposta.status, mensagem, dados);
  }
  return dados as T;
}

export const api = {
  sessaoAtual: () => chamar<{ usuario: string }>('GET', 'sessao'),
  captcha: () => chamar<{ chaveSite: string | null; acao: string }>('GET', 'captcha'),
  entrar: (usuario: string, senha: string, captcha: string) =>
    chamar<{ usuario: string }>('POST', 'sessao', { usuario, senha, captcha }),
  sair: () => chamar<void>('DELETE', 'sessao'),
  previa: (arquivoBase64: string) => chamar<Analise & { assinatura: string }>('POST', 'importacoes/previa', { arquivoBase64 }),
  importar: (arquivoBase64: string, arquivoNome: string, assinaturaPrevia: string) =>
    chamar<Analise & { importacaoId: number; avisoEspelho?: string }>('POST', 'importacoes', { arquivoBase64, arquivoNome, assinaturaPrevia }),
  precos: () => chamar<{ precos: PrecoNoPainel[] }>('GET', 'precos'),
  importacoes: () => chamar<{ importacoes: Importacao[] }>('GET', 'importacoes'),
};

/** Quando a planilha é recusada (422), a resposta traz a análise linha a linha. */
export function analiseDoErro(erro: unknown): Analise | null {
  if (!(erro instanceof ErroApi) || erro.status !== 422) return null;
  const { valida, resumo, linhas } = erro.dados;
  if (typeof valida !== 'boolean' || !resumo || !Array.isArray(linhas)) return null;
  return erro.dados as unknown as Analise;
}
