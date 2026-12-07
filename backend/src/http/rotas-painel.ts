// API do painel administrativo: tudo em <PAINEL_ROTA>/api/*. Só a rota de login funciona sem sessão.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AnaliseImportacao } from '../aplicacao/analisar-importacao.ts';
import { ACAO_LOGIN, type Autenticacao } from '../aplicacao/autenticacao.ts';
import type { Administrador } from '../aplicacao/portas.ts';
import type { ServicoPrecos } from '../aplicacao/precos.ts';
import { ipDoCliente, type ProxyConfiavel } from './ip-cliente.ts';
import { ErroHttp, lerCookies, lerJson, mesmaOrigem, textoDoCampo } from './requisicao.ts';
import { CABECALHOS_PAINEL, enviar, enviarJson, enviarVazio } from './respostas.ts';

export const COOKIE_SESSAO = 'adp_sessao';
const LIMITE_LOGIN = 4 * 1024;
/** JSON com o arquivo em base64 (cerca de 1,33 vez o tamanho do arquivo). */
const LIMITE_PLANILHA = 2 * 1024 * 1024;
export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface OpcoesPainel {
  /** Endereço secreto do painel (PAINEL_ROTA): o cookie de sessão só vale nele. */
  readonly painelRota: string;
  readonly autenticacao: Autenticacao;
  readonly precos: ServicoPrecos;
  readonly cookieSeguro: boolean;
  readonly sessaoHoras: number;
  /** Chave pública do Turnstile para o painel desenhar o captcha; null = sem captcha. */
  readonly chaveSiteCaptcha: string | null;
  /** Proxy na frente do servidor em que se pode confiar para saber o IP do cliente (PROXY_CONFIAVEL). */
  readonly proxyConfiavel: ProxyConfiavel;
}

interface Pedido {
  readonly req: IncomingMessage;
  readonly res: ServerResponse;
}

interface PedidoAutenticado extends Pedido {
  readonly administrador: Administrador;
}

type Rota =
  | { readonly publica: true; readonly atender: (p: Pedido) => Promise<void> }
  | { readonly publica: false; readonly atender: (p: PedidoAutenticado) => Promise<void> };

export function criarApiPainel(op: OpcoesPainel) {
  const { autenticacao, precos } = op;
  const json = (res: ServerResponse, status: number, corpo: unknown, extras = {}) =>
    enviarJson(res, status, corpo, { ...CABECALHOS_PAINEL, ...extras });

  const cookieSessao = (valor: string, maxAgeSegundos: number) =>
    [
      `${COOKIE_SESSAO}=${valor}`, `Path=${op.painelRota}`, 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSegundos}`,
      ...(op.cookieSeguro ? ['Secure'] : []),
    ].join('; ');

  const rotas: Record<string, Rota> = {
    'POST sessao': {
      publica: true,
      async atender({ req, res }) {
        const corpo = await lerJson(req, LIMITE_LOGIN);
        const sessao = await autenticacao.entrar({
          usuario: textoDoCampo(corpo, 'usuario'),
          senha: textoDoCampo(corpo, 'senha'),
          origem: ipDoCliente(req.socket.remoteAddress, req.headers, op.proxyConfiavel),
          captcha: textoDoCampo(corpo, 'captcha'),
        });
        json(res, 200, { usuario: sessao.administrador.usuario }, {
          'Set-Cookie': cookieSessao(sessao.token, Math.round(op.sessaoHoras * 3600)),
        });
      },
    },
    'GET captcha': {
      publica: true,
      async atender({ res }) {
        json(res, 200, { chaveSite: op.chaveSiteCaptcha, acao: ACAO_LOGIN });
      },
    },
    'GET sessao': {
      publica: false,
      async atender({ res, administrador }) {
        json(res, 200, { usuario: administrador.usuario });
      },
    },
    'DELETE sessao': {
      publica: false,
      async atender({ req, res }) {
        await autenticacao.sair(lerCookies(req).get(COOKIE_SESSAO));
        enviarVazio(res, 204, { ...CABECALHOS_PAINEL, 'Set-Cookie': cookieSessao('', 0) });
      },
    },
    'POST importacoes/previa': {
      publica: false,
      async atender({ req, res }) {
        const corpo = await lerJson(req, LIMITE_PLANILHA);
        const previa = await precos.previa(arquivoDoCorpo(corpo));
        json(res, 200, { ...analiseParaJson(previa), assinatura: previa.assinatura });
      },
    },
    'POST importacoes': {
      publica: false,
      async atender({ req, res, administrador }) {
        const corpo = await lerJson(req, LIMITE_PLANILHA);
        const arquivo = arquivoDoCorpo(corpo);
        const assinaturaPrevia = textoDoCampo(corpo, 'assinaturaPrevia');
        if (!assinaturaPrevia) throw new ErroHttp(400, 'Gere a prévia antes de importar.');
        const { importacaoId, analise, avisoEspelho } = await precos.importar({
          arquivo,
          arquivoNome: textoDoCampo(corpo, 'arquivoNome'),
          assinaturaPrevia,
          administrador,
        });
        json(res, 201, { importacaoId, ...analiseParaJson(analise), ...(avisoEspelho ? { avisoEspelho } : {}) });
      },
    },
    'GET importacoes': {
      publica: false,
      async atender({ res }) {
        json(res, 200, { importacoes: await precos.importacoesRecentes() });
      },
    },
    'GET precos': {
      publica: false,
      async atender({ res }) {
        json(res, 200, { precos: await precos.listarNoPainel() });
      },
    },
    'GET modelo.xlsx': {
      publica: false,
      async atender({ res }) {
        enviar(res, 200, await precos.modeloPlanilha(), TIPO_XLSX, {
          ...CABECALHOS_PAINEL,
          'Content-Disposition': 'attachment; filename="precos-modelo.xlsx"',
        });
      },
    },
  };

  /** `caminhoApi` é o que vem depois de <PAINEL_ROTA>/api/ (ex.: "sessao"). */
  return async function atenderApiPainel(req: IncomingMessage, res: ServerResponse, caminhoApi: string): Promise<void> {
    const metodo = req.method ?? 'GET';
    const rota = rotas[`${metodo} ${caminhoApi}`];
    if (!rota) throw new ErroHttp(404, 'Rota não encontrada.');
    if (metodo !== 'GET' && !mesmaOrigem(req)) throw new ErroHttp(403, 'Origem não permitida.');

    if (rota.publica) return rota.atender({ req, res });
    const administrador = await autenticacao.administradorDaSessao(lerCookies(req).get(COOKIE_SESSAO));
    if (!administrador) throw new ErroHttp(401, 'Entre de novo para continuar.');
    return rota.atender({ req, res, administrador });
  };
}

/** O painel manda o arquivo em base64 no campo arquivoBase64. */
function arquivoDoCorpo(corpo: Record<string, unknown>): Buffer {
  const base64 = textoDoCampo(corpo, 'arquivoBase64');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new ErroHttp(400, 'Arquivo inválido.');
  const arquivo = Buffer.from(base64, 'base64');
  if (arquivo.length === 0) throw new ErroHttp(400, 'Escolha uma planilha.');
  return arquivo;
}

/** A análise vai para o painel sem a lista interna do que gravar. */
export function analiseParaJson({ valida, resumo, linhas }: AnaliseImportacao) {
  return { valida, resumo, linhas };
}
