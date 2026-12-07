// Raiz de composição: liga as implementações concretas aos casos de uso.
import type { Server } from 'node:http';
import { garantirAdministrador } from './aplicacao/administrador-inicial.ts';
import { criarAutenticacao, type Autenticacao } from './aplicacao/autenticacao.ts';
import { criarLimiteTentativas } from './aplicacao/limite-tentativas.ts';
import type { Catalogo, Relogio, Repositorios, VerificadorHumano } from './aplicacao/portas.ts';
import { criarServicoPrecos, type ServicoPrecos } from './aplicacao/precos.ts';
import type { Configuracao, ConfiguracaoBanco, ConfiguracaoCaptcha } from './config.ts';
import { verificadorDesligado, verificadorTurnstile } from './infra/captcha.ts';
import { carregarCatalogoCsv, catalogoAberto } from './infra/catalogo-csv.ts';
import { espelhoCsv } from './infra/espelho-csv.ts';
import { senhasScrypt, tokensAleatorios } from './infra/seguranca.ts';
import { repositoriosSqlite } from './infra/sqlite/repositorios.ts';
import { repositoriosSupabase } from './infra/supabase/repositorios.ts';
import { criarServidor } from './http/servidor.ts';

export const relogioDoSistema: Relogio = { agora: () => new Date() };

const MAXIMO_FALHAS_LOGIN = 5;
const JANELA_FALHAS_MS = 15 * 60 * 1000;

export interface Aplicacao {
  readonly servidor: Server;
  readonly autenticacao: Autenticacao;
  readonly precos: ServicoPrecos;
  fechar(): Promise<void>;
}

export interface OpcoesAplicacao {
  readonly relogio?: Relogio;
  readonly catalogo?: Catalogo;
  readonly repositorios?: Repositorios;
  readonly registrarErro?: (erro: unknown) => void;
  readonly verificadorHumano?: VerificadorHumano;
}

export function abrirVerificadorHumano(captcha: ConfiguracaoCaptcha | null): VerificadorHumano {
  return captcha
    ? verificadorTurnstile({ chaveSecreta: captcha.chaveSecreta, exigirAcao: captcha.exigirAcao })
    : verificadorDesligado;
}

export function abrirRepositorios(banco: ConfiguracaoBanco): Repositorios {
  return banco.tipo === 'supabase'
    ? repositoriosSupabase({ url: banco.url, chaveSecreta: banco.chaveSecreta })
    : repositoriosSqlite(banco.caminho);
}

export async function criarAplicacao(config: Configuracao, opcoes: OpcoesAplicacao = {}): Promise<Aplicacao> {
  const relogio = opcoes.relogio ?? relogioDoSistema;
  const catalogo = opcoes.catalogo ?? (config.catalogoCsv ? carregarCatalogoCsv(config.catalogoCsv) : catalogoAberto);
  const repositorios = opcoes.repositorios ?? abrirRepositorios(config.banco);
  const { administradores, sessoes } = repositorios;

  await garantirAdministrador(config.admin.usuario, config.admin.senha, { administradores, sessoes, senhas: senhasScrypt, relogio });

  const autenticacao = criarAutenticacao({
    administradores,
    sessoes,
    senhas: senhasScrypt,
    tokens: tokensAleatorios,
    relogio,
    limite: criarLimiteTentativas({ maximoFalhas: MAXIMO_FALHAS_LOGIN, janelaMs: JANELA_FALHAS_MS, relogio }),
    humano: opcoes.verificadorHumano ?? abrirVerificadorHumano(config.captcha),
    duracaoSessaoMs: config.sessaoHoras * 3600 * 1000,
    hashFalso: await senhasScrypt.gerarHash(tokensAleatorios.gerar()),
  });

  const precos = criarServicoPrecos({
    precos: repositorios.precos,
    catalogo,
    relogio,
    fusoLoja: config.fusoLoja,
    espelho: config.precosCsv ? espelhoCsv(config.precosCsv) : null,
    registrarErro: opcoes.registrarErro,
  });

  const servidor = criarServidor({
    autenticacao,
    precos,
    cookieSeguro: config.cookieSeguro,
    sessaoHoras: config.sessaoHoras,
    chaveSiteCaptcha: config.captcha?.chaveSite ?? null,
    painelRota: config.painelRota,
    proxyConfiavel: config.proxyConfiavel,
    pastaPainel: config.pastaPainel,
    pastaSite: config.pastaSite,
    origensPermitidas: config.origensPermitidas,
    registrarErro: opcoes.registrarErro,
  });

  return {
    servidor,
    autenticacao,
    precos,
    async fechar() {
      await new Promise<void>((ok) => (servidor.listening ? servidor.close(() => ok()) : ok()));
      await repositorios.fechar();
    },
  };
}
