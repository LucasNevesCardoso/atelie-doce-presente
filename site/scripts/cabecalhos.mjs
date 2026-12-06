// Depois do astro build, ajusta dist/_headers:
// - põe a origem da API de preços (ADP_API_PRECOS) no connect-src; sem a variável, fica só 'self';
// - fora de produção (sem ADP_INDEXAR=1 e ADP_SITE_URL), acrescenta X-Robots-Tag: noindex no site todo.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { configPublicacao } from './comum.mjs';

// As mesmas regras que o site usa para chamar a API (scripts/comum.mjs, configPublicacao): o connect-src
// recebe exatamente a origem que o site vai chamar, e o que o site recusa o build também recusa aqui.
const LOCAIS = new Set(['127.0.0.1', 'localhost']);

/** Origem segura da API, ou null sem API. Valor que abriria a política derruba o build. */
export function origemDaApi(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) return null;
  let url;
  try {
    url = new URL(texto);
  } catch {
    throw new Error('ADP_API_PRECOS inválida: use https://endereco-da-api');
  }
  const local = url.protocol === 'http:' && LOCAIS.has(url.hostname);
  if (url.protocol !== 'https:' && !local) throw new Error('ADP_API_PRECOS precisa de https (http só no próprio computador)');
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('ADP_API_PRECOS sem usuário, senha, "?" nem "#": use https://endereco-da-api');
  }
  if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(url.origin)) {
    throw new Error('ADP_API_PRECOS com caracteres que não cabem num endereço');
  }
  return url.origin;
}

/** Cabeçalhos do bloco "/*" (nome em minúsculas → valor). */
export function lerBlocoGeral(texto) {
  const cabecalhos = new Map();
  let dentro = false;
  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim() || linha.trim().startsWith('#')) continue;
    if (!/^\s/.test(linha)) { dentro = linha.trim() === '/*'; continue; }
    if (!dentro) continue;
    const i = linha.indexOf(':');
    cabecalhos.set(linha.slice(0, i).trim().toLowerCase(), linha.slice(i + 1).trim());
  }
  return cabecalhos;
}

export function cabecalhosComApi(texto, valorApi) {
  const origem = origemDaApi(valorApi);
  if (!origem) return texto;
  const novo = texto.replace(/connect-src 'self';/, `connect-src 'self' ${origem};`);
  if (novo === texto) throw new Error("_headers sem \"connect-src 'self';\"");
  return novo;
}

/**
 * Fora de produção, o site todo (imagens incluídas, que não têm a meta noindex do HTML) sai com X-Robots-Tag: noindex.
 * A regra é a mesma do HTML (configPublicacao): só ADP_INDEXAR=1 com ADP_SITE_URL indexa.
 */
function comNoindex(texto, env) {
  if (configPublicacao(env).publicacao.indexar || lerBlocoGeral(texto).has('x-robots-tag')) return texto;
  const novo = texto.replace(/^\/\*(\r?\n)/m, (_, nl) => `/*${nl}  X-Robots-Tag: noindex${nl}`);
  if (novo === texto) throw new Error('_headers sem o bloco "/*"');
  return novo;
}

/** O _headers do build: origem da API no connect-src e, fora de produção, noindex. */
export function cabecalhosDoBuild(texto, env = process.env) {
  return comNoindex(cabecalhosComApi(texto, env.ADP_API_PRECOS), env);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arquivo = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist', '_headers');
  if (!existsSync(arquivo)) { console.error('ERRO: dist/_headers não existe (public/_headers some do build?)'); process.exit(1); }
  const texto = cabecalhosDoBuild(readFileSync(arquivo, 'utf8'));
  writeFileSync(arquivo, texto);
  const geral = lerBlocoGeral(texto);
  const csp = geral.get('content-security-policy') ?? '';
  console.log(`cabecalhos: connect-src ${/connect-src ([^;]*)/.exec(csp)?.[1]}; ${geral.has('x-robots-tag') ? 'noindex (fora de produção)' : 'indexável (produção)'}`);
}
