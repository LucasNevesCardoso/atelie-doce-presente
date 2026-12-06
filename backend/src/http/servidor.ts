import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Autenticacao } from '../aplicacao/autenticacao.ts';
import { ErroImportacaoRecusada, type ServicoPrecos } from '../aplicacao/precos.ts';
import { ErroCaptcha, ErroConcorrencia, ErroMuitasTentativas, ErroNaoAutenticado, ErroValidacao } from '../dominio/erros.ts';
import { lerEstatico } from './estaticos.ts';
import type { ProxyConfiavel } from './ip-cliente.ts';
import { ErroHttp } from './requisicao.ts';
import { CABECALHOS_PAINEL, CABECALHOS_SITE, enviar, enviarJson, enviarVazio, type Cabecalhos } from './respostas.ts';
import { analiseParaJson, criarApiPainel } from './rotas-painel.ts';

export interface DependenciasServidor {
  readonly autenticacao: Autenticacao;
  readonly precos: ServicoPrecos;
  readonly cookieSeguro: boolean;
  readonly sessaoHoras: number;
  readonly chaveSiteCaptcha: string | null;
  /** Endereço secreto do painel administrativo (PAINEL_ROTA). Fora dele, o painel não existe (404). */
  readonly painelRota: string;
  readonly proxyConfiavel: ProxyConfiavel;
  readonly pastaPainel: string;
  readonly pastaSite: string | null;
  readonly origensPermitidas: readonly string[];
  readonly registrarErro?: (erro: unknown) => void;
}

const ROTA_PRECOS_PUBLICA = '/api/precos';

export function criarServidor(dep: DependenciasServidor): Server {
  const atenderApiPainel = criarApiPainel(dep);
  const registrarErro = dep.registrarErro ?? ((erro) => console.error(erro));
  const raizPainel = dep.painelRota + '/';
  const prefixoApiPainel = raizPainel + 'api/';

  const ehDoPainel = (caminho: string) => caminho === dep.painelRota || caminho.startsWith(raizPainel);

  async function rotear(req: IncomingMessage, res: ServerResponse, caminho: string): Promise<void> {
    if (caminho === ROTA_PRECOS_PUBLICA) return atenderPrecosPublicos(req, res);
    if (caminho === dep.painelRota) return enviarVazio(res, 308, { ...CABECALHOS_PAINEL, Location: raizPainel });
    if (caminho.startsWith(prefixoApiPainel)) return atenderApiPainel(req, res, caminho.slice(prefixoApiPainel.length));
    if (caminho.startsWith(raizPainel)) return atenderPainel(req, res, caminho.slice(raizPainel.length));
    // Qualquer outro endereço (inclusive os antigos do painel) cai no site: 404 igual a qualquer caminho inexistente.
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

  /** Front-end do painel. <PAINEL_ROTA>/ abre a tela de login; `relativo` é o que vem depois da barra. */
  async function atenderPainel(req: IncomingMessage, res: ServerResponse, relativo: string): Promise<void> {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ErroHttp(405, 'Use GET.');
    const arquivo = await lerEstatico(dep.pastaPainel, relativo);
    if (!arquivo) return enviar(res, 404, 'Não encontrado.', 'text/plain; charset=utf-8', CABECALHOS_PAINEL);
    enviar(res, 200, arquivo.conteudo, arquivo.tipo, CABECALHOS_PAINEL);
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

  function responderErro(res: ServerResponse, erro: unknown, cabecalhos: Cabecalhos): void {
    if (res.headersSent) return void res.destroy();
    const [status, corpo, extras] = traduzirErro(erro);
    if (status >= 500) registrarErro(erro);
    enviarJson(res, status, corpo, { ...cabecalhos, 'Cache-Control': 'no-store', ...extras });
  }

  return createServer((req, res) => {
    let caminho: string;
    try {
      // Só a forma de origem ("/caminho"). Concatenar em vez de usar base: com base, "//x/..." vira host e o caminho perde o "//x".
      const alvo = req.url ?? '/';
      if (!alvo.startsWith('/')) throw new Error('alvo fora da forma de origem');
      caminho = new URL('http://servidor' + alvo).pathname;
    } catch {
      return responderErro(res, new ErroHttp(400, 'Endereço inválido.'), {});
    }
    rotear(req, res, caminho).catch((erro) => responderErro(res, erro, ehDoPainel(caminho) ? CABECALHOS_PAINEL : {}));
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
