import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Pasta backend/ (caminhos relativos do .env partem daqui). */
export const PASTA_BACKEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export type ConfiguracaoBanco =
  | { readonly tipo: 'supabase'; readonly url: string; readonly chaveSecreta: string }
  | { readonly tipo: 'sqlite'; readonly caminho: string };

export interface Configuracao {
  readonly host: string;
  readonly porta: number;
  readonly admin: { readonly usuario: string; readonly senha: string };
  readonly sessaoHoras: number;
  readonly cookieSeguro: boolean;
  readonly banco: ConfiguracaoBanco;
  readonly catalogoCsv: string | null;
  readonly pastaPainel: string;
  readonly pastaSite: string | null;
  readonly origensPermitidas: readonly string[];
  readonly fusoLoja: string;
}

export class ErroConfiguracao extends Error {
  override name = 'ErroConfiguracao';
}

const SENHA_MINIMA = 12;

export function carregarArquivoEnv(caminho = resolve(PASTA_BACKEND, '.env')): void {
  if (existsSync(caminho)) process.loadEnvFile(caminho);
}

export function lerConfiguracao(env: NodeJS.ProcessEnv = process.env): Configuracao {
  const ler = (chave: string, padrao = '') => (env[chave] ?? padrao).trim();
  const obrigatorio = (chave: string) => {
    const valor = ler(chave);
    if (!valor) throw new ErroConfiguracao(`Defina ${chave} no arquivo backend/.env`);
    return valor;
  };
  const caminho = (chave: string, padrao = '') => {
    const valor = ler(chave, padrao);
    return valor ? resolve(PASTA_BACKEND, valor) : null;
  };

  const senha = obrigatorio('ADMIN_SENHA');
  if (senha.length < SENHA_MINIMA) throw new ErroConfiguracao(`ADMIN_SENHA precisa de ${SENHA_MINIMA}+ caracteres`);

  const porta = Number(ler('PORTA', '8787'));
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) throw new ErroConfiguracao('PORTA inválida');

  const sessaoHoras = Number(ler('SESSAO_HORAS', '8'));
  if (!(sessaoHoras >= 1 && sessaoHoras <= 72)) throw new ErroConfiguracao('SESSAO_HORAS deve ficar entre 1 e 72');

  return {
    host: ler('HOST', '127.0.0.1'),
    porta,
    admin: { usuario: obrigatorio('ADMIN_USUARIO'), senha },
    sessaoHoras,
    cookieSeguro: ler('COOKIE_SEGURO', 'false') === 'true',
    banco: lerBanco(ler, obrigatorio),
    catalogoCsv: caminho('CATALOGO_CSV'),
    pastaPainel: caminho('PAINEL_DIST', '../painel/dist') ?? resolve(PASTA_BACKEND, '../painel/dist'),
    pastaSite: caminho('SITE_DIST'),
    origensPermitidas: ler('ORIGENS_PERMITIDAS').split(',').map((o) => o.trim()).filter(Boolean),
    fusoLoja: ler('FUSO_LOJA', 'America/Sao_Paulo'),
  };
}

function lerBanco(ler: (chave: string, padrao?: string) => string, obrigatorio: (chave: string) => string): ConfiguracaoBanco {
  const tipo = ler('BANCO', 'supabase');
  if (tipo === 'sqlite') {
    const arquivo = ler('SQLITE_ARQUIVO', 'dados/atelie.db');
    return { tipo, caminho: arquivo === ':memory:' ? arquivo : resolve(PASTA_BACKEND, arquivo) };
  }
  if (tipo !== 'supabase') throw new ErroConfiguracao('BANCO deve ser "supabase" ou "sqlite"');

  const url = obrigatorio('SUPABASE_URL');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/.test(url) && !url.startsWith('http://127.0.0.1')) {
    throw new ErroConfiguracao('SUPABASE_URL deve ser https://<projeto>.supabase.co');
  }
  return { tipo, url, chaveSecreta: obrigatorio('SUPABASE_CHAVE_SECRETA') };
}
