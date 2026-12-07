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

// Fim do dia (hora local) de "2026-12-31" ou "31/12/2026". Data que não existe no calendário (2027-02-31) ou
// texto em outro formato → null: a data é recriada e o dia, o mês e o ano têm de bater.
function fimDoDia(s) {
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const [ano, mes, dia] = iso ? [+iso[1], +iso[2], +iso[3]] : br ? [+br[3], +br[2], +br[1]] : [];
  if (!ano) return null;
  const d = new Date(ano, mes - 1, dia, 23, 59, 59);
  return d.getFullYear() === ano && d.getMonth() === mes - 1 && d.getDate() === dia ? d : null;
}

// Preço em reais: "89.90", "89,9", "100", "1.299,90" ou "1.299" (ponto de milhar). Até 2 casas, sem sinal,
// moeda, expoente ou outro caractere. Fora disso → NaN.
const PRECO_COM_MILHAR = /^\d{1,3}(\.\d{3})*(,\d{1,2})?$/;
const PRECO_SIMPLES = /^\d+([.,]\d{1,2})?$/;
function lerPreco(s) {
  if (PRECO_COM_MILHAR.test(s)) return Number(s.replaceAll('.', '').replace(',', '.'));
  if (PRECO_SIMPLES.test(s)) return Number(s.replace(',', '.'));
  return NaN;
}

/**
 * Preços de ../dados/precos-aprovados.csv (o espelho que o backend grava a cada importação) → Map sku → { valor, valido_ate }.
 * Vale a linha com sku, preco_venda válido e > 0 e aprovado_por. valido_ate em branco = vale até a próxima importação,
 * como na API; data passada = fica de fora ("consulte"). Preço ou data malformados (CSV editado à mão) também ficam
 * de fora, com uma mensagem em `avisos` para o build mostrar.
 */
export function precosAprovados(texto, agora = new Date(), avisos = []) {
  const tabela = new Map();
  lerCsv(texto).forEach((r, i) => {
    const onde = `precos-aprovados.csv linha ${i + 2} (${r.sku || 'sem sku'})`;
    const precoTexto = r.preco_venda || '';
    const validoAte = r.valido_ate || '';
    if (!r.sku || !precoTexto || !r.aprovado_por) return;
    const valor = lerPreco(precoTexto);
    if (!(valor > 0)) {
      avisos.push(`${onde}: preco_venda inválido "${precoTexto}" (use 89.90 ou 89,90): fica "consulte"`);
      return;
    }
    const ate = validoAte ? fimDoDia(validoAte) : null;
    if (validoAte && !ate) {
      avisos.push(`${onde}: valido_ate inválido "${validoAte}" (use 2026-12-31 ou 31/12/2026): fica "consulte"`);
      return;
    }
    if (ate && ate < agora) return;
    tabela.set(r.sku, { valor, valido_ate: validoAte });
  });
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

// ---------- texto claro (issue #26, guia-texto-claro.md) ----------
// Expressões que não podem aparecer no site: marca (oficial/grátis/sorteio) e frases de efeito.
export const TEXTO_PROIBIDO = [
  [/\boficia(l|is)\b/i, '"oficial"'],
  [/loja\s+oficial/i, '"loja oficial"'],
  [/@cacaushow|cacaushow\.(com|net|br)/i, 'domínio/@ com "cacaushow"'],
  [/\bgr[aá]tis\b/i, '"grátis"'],
  [/\bsorteio\b/i, '"sorteio"'],
  [/bit\.ly|tinyurl|encurtador/i, 'link encurtado'],
  [/mont(o|amos|a)\s+e\s+embrulh(o|amos|a)/i, '"monto e embrulho"'],
  [/montad[oa]s?\s+[àa]\s+m[ãa]o/i, '"montados à mão"'],
  [/do\s+pedido\s+[àa]\s+entrega/i, '"do pedido à entrega"'],
  [/por\s+dentro\s+do\s+presente/i, '"por dentro do presente"'],
  [/que\s+vira\s+presente/i, '"que vira presente"'],
  [/feito\s+com\s+carinho/i, '"feito com carinho"'],
  [/momentos?\s+especia(l|is)/i, '"momentos especiais"'],
  [/\bmagia\b/i, '"magia"'],
];
export function textoProibido(t) {
  t = t.replace(/&nbsp;|&#160;| /g, ' '); // espaço inquebrável não escapa da trava
  const achados = [];
  for (const [re, nome] of TEXTO_PROIBIDO) {
    const m = t.match(re);
    if (m) achados.push({ nome, trecho: t.slice(Math.max(0, m.index - 40), m.index + 40) });
  }
  return achados;
}

// Dados a confirmar: "[A CONFIRMAR: ...]". Devolve o caminho de cada um (ex.: entrega.taxa).
export const MARCA_PENDENTE = '[A CONFIRMAR';
export function pendencias(v, caminho = '') {
  if (typeof v === 'string') return v.includes(MARCA_PENDENTE) ? [caminho] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => pendencias(x, `${caminho}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => pendencias(x, caminho ? `${caminho}.${k}` : k));
  return [];
}

// Decisão D1 (#26): a descrição copiada da embalagem da marca (campo "descricao" do produto) é exceção à trava.
// Só o texto exato de cada descrição sai da checagem (cru, em JSON e em HTML); o mesmo termo em texto próprio reprova.
const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export function semDescricoesDaMarca(t, descricoes) {
  for (const d of descricoes.filter(Boolean)) {
    const json = JSON.stringify(d).slice(1, -1);
    for (const v of new Set([d, json, json.replace(/</g, '\u003c'), htmlEsc(d)])) t = t.split(v).join(' ');
  }
  return t;
}
