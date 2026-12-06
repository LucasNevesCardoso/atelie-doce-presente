// Peças comuns dos testes: relógio controlável, catálogo em memória e app com SQLite em memória.
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { criarAplicacao, type Aplicacao } from '../src/app.ts';
import type { Catalogo, ProdutoCatalogo, Relogio, VerificadorHumano } from '../src/aplicacao/portas.ts';
import type { Configuracao } from '../src/config.ts';
import { repositoriosSqlite } from '../src/infra/sqlite/repositorios.ts';

export interface RelogioDeTeste extends Relogio {
  avancar(ms: number): void;
  definir(iso: string): void;
}

export function relogioDeTeste(inicio = '2026-12-05T15:00:00.000Z'): RelogioDeTeste {
  let agora = new Date(inicio).getTime();
  return {
    agora: () => new Date(agora),
    avancar: (ms) => { agora += ms; },
    definir: (iso) => { agora = new Date(iso).getTime(); },
  };
}

export function catalogoDeTeste(produtos: readonly ProdutoCatalogo[], ativo = true): Catalogo {
  const porSku = new Map(produtos.map((p) => [p.sku, p]));
  return { ativo, buscar: (sku) => porSku.get(sku) ?? null, todos: () => produtos };
}

export const PRODUTOS: readonly ProdutoCatalogo[] = [
  { sku: 'trufa-ao-leite', nome: 'Trufa ao Leite', peso: '30 g' },
  { sku: 'caixa-bombons', nome: 'Caixa de Bombons', peso: '250 g' },
  { sku: 'panetone', nome: 'Panetone Trufado', peso: '750 g' },
];

export const USUARIO = 'admin';
export const SENHA = 'senha-de-teste-bem-longa';
/** Resposta de captcha que o verificador falso dos testes aceita. */
export const CAPTCHA_OK = 'humano-ok';

export function configuracaoDeTeste(extra: Partial<Configuracao> = {}): Configuracao {
  return {
    host: '127.0.0.1',
    porta: 0,
    admin: { usuario: USUARIO, senha: SENHA },
    sessaoHoras: 8,
    cookieSeguro: false,
    captcha: null,
    banco: { tipo: 'sqlite', caminho: ':memory:' },
    catalogoCsv: null,
    pastaPainel: fileURLToPath(new URL('./fixtures/painel', import.meta.url)),
    pastaSite: null,
    origensPermitidas: ['https://atelie.exemplo'],
    fusoLoja: 'America/Sao_Paulo',
    ...extra,
  };
}

export interface ServidorDeTeste {
  readonly app: Aplicacao;
  readonly relogio: RelogioDeTeste;
  readonly base: string;
  readonly erros: unknown[];
  pedir(caminho: string, init?: RequestInit & { cookie?: string; json?: unknown }): Promise<Response>;
  entrar(usuario?: string, senha?: string): Promise<string>;
  fechar(): Promise<void>;
}

/** Sobe o servidor de verdade numa porta livre, com SQLite em memória. */
export async function subirServidor(extra: Partial<Configuracao> = {}, verificadorHumano?: VerificadorHumano): Promise<ServidorDeTeste> {
  const relogio = relogioDeTeste();
  const erros: unknown[] = [];
  const app = await criarAplicacao(configuracaoDeTeste(extra), {
    relogio,
    catalogo: catalogoDeTeste(PRODUTOS),
    repositorios: repositoriosSqlite(':memory:'),
    registrarErro: (e) => erros.push(e),
    verificadorHumano,
  });
  await new Promise<void>((ok) => app.servidor.listen(0, '127.0.0.1', ok));
  const { port } = app.servidor.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  const pedir: ServidorDeTeste['pedir'] = (caminho, init = {}) => {
    const { cookie, json, headers, ...resto } = init;
    const cabecalhos = new Headers(headers);
    if (cookie) cabecalhos.set('Cookie', cookie);
    if (json !== undefined) {
      cabecalhos.set('Content-Type', 'application/json');
      if (!cabecalhos.has('Origin')) cabecalhos.set('Origin', base);
    }
    return fetch(base + caminho, { ...resto, headers: cabecalhos, body: json === undefined ? resto.body : JSON.stringify(json) });
  };

  return {
    app, relogio, base, erros, pedir,
    async entrar(usuario = USUARIO, senha = SENHA) {
      const r = await pedir('/master/api/sessao', { method: 'POST', json: { usuario, senha, captcha: CAPTCHA_OK } });
      if (r.status !== 200) throw new Error(`login falhou: ${r.status}`);
      return (r.headers.get('set-cookie') ?? '').split(';')[0]!;
    },
    fechar: () => app.fechar(),
  };
}
