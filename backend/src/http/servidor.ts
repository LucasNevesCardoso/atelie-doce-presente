import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Autenticacao } from '../aplicacao/autenticacao.ts';
import { ErroImportacaoRecusada, type ServicoPrecos } from '../aplicacao/precos.ts';
import { ErroCaptcha, ErroConcorrencia, ErroMuitasTentativas, ErroNaoAutenticado, ErroValidacao } from '../dominio/erros.ts';
import { lerEstatico } from './estaticos.ts';
import { ErroHttp } from './requisicao.ts';
import { CABECALHOS_MASTER, CABECALHOS_SITE, enviar, enviarJson, enviarVazio, type Cabecalhos } from './respostas.ts';
import { analiseParaJson, criarApiMaster, PREFIXO_API_MASTER } from './rotas-master.ts';

export interface DependenciasServidor {
  readonly autenticacao: Autenticacao;
  readonly precos: ServicoPrecos;
  readonly cookieSeguro: boolean;
  readonly sessaoHoras: number;
  readonly chaveSiteCaptcha: string | null;
  readonly pastaPainel: string;
  readonly pastaSite: string | null;
  readonly origensPermitidas: readonly string[];
  readonly registrarErro?: (erro: unknown) => void;
}

const ROTA_PRECOS_PUBLICA = '/api/precos';
const RAIZ_MASTER = '/master';

export function criarServidor(dep: DependenciasServidor): Server {
  const atenderApiMaster = criarApiMaster(dep);
  const registrarErro = dep.registrarErro ?? ((erro) => console.error(erro));

  async function rotear(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const caminho = new URL(req.url ?? '/', 'http://servidor').pathname;
    if (caminho === ROTA_PRECOS_PUBLICA) return atenderPrecosPublicos(req, res);
    if (caminho.startsWith(PREFIXO_API_MASTER)) return atenderApiMaster(req, res, caminho);
    if (caminho === RAIZ_MASTER || caminho.startsWith(RAIZ_MASTER + '/')) return atenderPainel(req, res, caminho);
    return atenderSite(req, res, caminho);
  }

  /** Preços que o site mostra (sem login). Só os vigentes. */
  async function atenderPrecosPublicos(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const cors = cabecalhosCors(req.headers.origin, dep.origensPermitidas);
    if (req.method === 'OPTIONS') return enviarVazio(res, 204, cors);
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp(405, 'Use GET.');
    const precos = await dep.precos.listarPublicos();
    // Vary sempre: um cache no meio não pode servir a resposta sem CORS para quem tem origem permitida
    enviarJson(res, 200, { precos }, { ...cors, Vary: 'Origin', 'Cache-Control': 'public, max-age=60' });
  }

  /** Front-end do painel. /master e /master/ abrem a tela de login. */
  async function atenderPainel(req: IncomingMessage, res: ServerResponse, caminho: string): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp(405, 'Use GET.');
    const relativo = caminho === RAIZ_MASTER ? '' : caminho.slice(RAIZ_MASTER.length + 1);
    const arquivo = await lerEstatico(dep.pastaPainel, relativo);
    if (!arquivo) return enviar(res, 404, 'Não encontrado.', 'text/plain; charset=utf-8', CABECALHOS_MASTER);
    enviar(res, 200, arquivo.conteudo, arquivo.tipo, CABECALHOS_MASTER);
  }

  /** Site público (build do Astro), quando configurado. */
  async function atenderSite(req: IncomingMessage, res: ServerResponse, caminho: string): Promise<void> {
    const arquivo = dep.pastaSite && (req.method === 'GET' || req.method === 'HEAD')
      ? await lerEstatico(dep.pastaSite, caminho.slice(1))
      : null;
    if (!arquivo) return enviar(res, 404, 'Não encontrado.', 'text/plain; charset=utf-8', CABECALHOS_SITE);
    const cache = arquivo.tipo.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600';
    enviar(res, 200, arquivo.conteudo, arquivo.tipo, { ...CABECALHOS_SITE, 'Cache-Control': cache });
  }

  function responderErro(res: ServerResponse, erro: unknown): void {
    if (res.headersSent) return void res.destroy();
    const [status, corpo, extras] = traduzirErro(erro);
    if (status >= 500) registrarErro(erro);
    enviarJson(res, status, corpo, { 'Cache-Control': 'no-store', ...extras });
  }

  return createServer((req, res) => {
    rotear(req, res).catch((erro) => responderErro(res, erro));
  });
}

function traduzirErro(erro: unknown): [number, Record<string, unknown>, Cabecalhos] {
  if (erro instanceof ErroImportacaoRecusada) return [422, { erro: erro.message, ...analiseParaJson(erro.analise) }, {}];
  if (erro instanceof ErroHttp) return [erro.status, { erro: erro.message }, {}];
  if (erro instanceof ErroValidacao || erro instanceof ErroCaptcha) return [400, { erro: erro.message }, {}];
  if (erro instanceof ErroNaoAutenticado) return [401, { erro: erro.message }, {}];
  if (erro instanceof ErroConcorrencia) return [409, { erro: erro.message }, {}];
  if (erro instanceof ErroMuitasTentativas) {
    return [429, { erro: erro.message }, { 'Retry-After': erro.segundosParaTentar }];
  }
  return [500, { erro: 'Erro interno. Tente de novo.' }, {}];
}

function cabecalhosCors(origem: string | undefined, permitidas: readonly string[]): Cabecalhos {
  if (!origem || !permitidas.includes(origem)) return {};
  return {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Max-Age': 86400,
    Vary: 'Origin',
  };
}
