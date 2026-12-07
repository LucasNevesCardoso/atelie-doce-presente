// Funções usadas por gerar-dados.mjs e sincronizar-assets.mjs.
import { readFileSync } from 'node:fs';

// Enfeites da "tempestade": texturas registradas (desenho próprio do Criador, nunca produto).
export const TEXTURAS = ['amendoa-de-cacau-a', 'amendoa-de-cacau-b', 'avela', 'raspas-de-chocolate', 'estrela-dourada-a', 'estrela-dourada-b'];
// Camadas da cesta de "Monte sua cesta" (arte do Criador, 1600x1200, alinhadas): os presentes ficam entre as duas.
export const CESTA = ['cesta-fundo', 'cesta-frente'];
/** Arquivos de arte (fora do catálogo) que o site usa, relativos a conteudo/fotos/oficiais/ e a src/assets/. */
export const arquivosDeArte = () => [...TEXTURAS.map((n) => `texturas/${n}.png`), ...CESTA.map((n) => `cesta/${n}.png`)];

export const lerTexto = (p) => readFileSync(p, 'utf8').replace(/^﻿/, '');

export function lerCsv(texto) {
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((x) => x.trim() !== '')) linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); if (linha.some((x) => x.trim())) linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return resto.map((l) => Object.fromEntries(cab.map((k, i) => [k.trim(), (l[i] ?? '').trim()])));
}

// Fim do dia (hora local) de "2026-12-31" ou "31/12/2026"; texto que não é data → null.
function fimDoDia(s) {
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59);
  return null;
}

/**
 * Preços de ../dados/precos-aprovados.csv (o espelho que o backend grava a cada importação) → Map sku → { valor, valido_ate }.
 * Vale a linha com sku, preco_venda > 0 e aprovado_por. valido_ate em branco = vale até a próxima importação,
 * como na API; data passada ou ilegível = fica de fora ("consulte").
 */
export function precosAprovados(texto, agora = new Date()) {
  const tabela = new Map();
  for (const r of lerCsv(texto)) {
    const valor = Number(String(r.preco_venda || '').replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    const validoAte = r.valido_ate || '';
    const ate = validoAte ? fimDoDia(validoAte) : null;
    if (!r.sku || !(valor > 0) || !r.aprovado_por) continue;
    if (validoAte && (!ate || ate < agora)) continue;
    tabela.set(r.sku, { valor, valido_ate: validoAte });
  }
  return tabela;
}

// Endereço https sem usuário, busca nem âncora (http só para localhost/127.0.0.1). Vazio → ''; inválido → null.
function endereco(valor) {
  const v = String(valor ?? '').trim();
  if (!v) return '';
  let u;
  try { u = new URL(v); } catch { return null; }
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash) return null;
  return u.origin + u.pathname.replace(/\/+$/, '');
}

// Variáveis de build da publicação:
//   ADP_SITE_URL   endereço público do site (canonical, og:url, og:image). Vazio: sem essas tags.
//   ADP_INDEXAR=1  só no build de produção; sem ele o HTML sai com noindex.
//   ADP_API_PRECOS endereço da API de preços. Vazio: o site não busca preços (fica "consulte").
export function configPublicacao(env = process.env) {
  const erros = [], avisos = [];
  let url = endereco(env.ADP_SITE_URL), apiPrecos = endereco(env.ADP_API_PRECOS);
  if (url === null) { erros.push('ADP_SITE_URL inválida: use https://dominio'); url = ''; }
  if (apiPrecos === null) { erros.push('ADP_API_PRECOS inválida: use https://endereco-da-api'); apiPrecos = ''; }
  const pedeIndexar = env.ADP_INDEXAR === '1';
  if (pedeIndexar && !url) erros.push('ADP_INDEXAR=1 pede ADP_SITE_URL (endereço de produção)');
  if (!url) avisos.push('ADP_SITE_URL vazia: sem canonical, og:url e og:image');
  if (!apiPrecos) avisos.push('ADP_API_PRECOS vazia: o site não busca preços');
  return { publicacao: { url, indexar: pedeIndexar && !!url, apiPrecos }, erros, avisos };
}

// Arquivos listados na 1ª coluna de uma tabela Markdown de registro (fontes.md / FONTES.md).
export function arquivosRegistrados(texto) {
  const s = new Set();
  for (const l of texto.split(/\r?\n/)) {
    const cel = l.split('|').map((x) => x.trim()).filter(Boolean);
    if (cel.length >= 3 && !/^-+$/.test(cel[0]) && cel[0] !== 'arquivo') s.add(cel[0].replace(/`/g, ''));
  }
  return s;
}
