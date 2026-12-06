// Depois do astro build: põe a origem da API de preços (ADP_API_PRECOS) no connect-src de dist/_headers.
// Sem a variável, o arquivo fica como está em public/_headers (só 'self').
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arquivo = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist', '_headers');
  if (!existsSync(arquivo)) { console.error('ERRO: dist/_headers não existe (public/_headers some do build?)'); process.exit(1); }
  const texto = cabecalhosComApi(readFileSync(arquivo, 'utf8'), process.env.ADP_API_PRECOS);
  writeFileSync(arquivo, texto);
  const csp = lerBlocoGeral(texto).get('content-security-policy') ?? '';
  console.log(`cabecalhos: ${/connect-src ([^;]*)/.exec(csp)?.[1]}`);
}
