// Junta catálogo da temporada + preços aprovados + contato → src/data/site.json
// Regras: preço só de ../dados/precos-aprovados.csv vigente; foto só se registrada em fontes.md.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OP = resolve(SITE, '..');
const ler = (p) => readFileSync(p, 'utf8').replace(/^﻿/, '');

function csv(texto) {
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

function data(s) {
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], 23, 59, 59);
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59);
  return null;
}

// Preço: só linha com preco_venda, valido_ate vigente e aprovado_por preenchido.
function precos() {
  const p = join(OP, 'dados', 'precos-aprovados.csv');
  if (!existsSync(p)) return new Map();
  const hoje = new Date();
  const m = new Map();
  for (const r of csv(ler(p))) {
    const valor = Number(String(r.preco_venda || '').replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    const ate = data(r.valido_ate);
    if (!r.sku || !valor || !ate || ate < hoje || !r.aprovado_por) continue;
    m.set(r.sku, { valor, valido_ate: r.valido_ate });
  }
  return m;
}

function contato() {
  const p = join(OP, 'dados', 'contato.md');
  const t = existsSync(p) ? ler(p) : '';
  const pega = (rotulo) => {
    const l = t.split(/\r?\n/).find((x) => x.toLowerCase().includes(rotulo));
    return l ? l.split(':').slice(1).join(':').trim() : '';
  };
  const whats = pega('whatsapp').replace(/\D/g, '');
  return {
    whatsapp: /^55\d{10,11}$/.test(whats) ? whats : '',
    horario: pega('horário'),
    instagram: pega('instagram').replace(/^@/, ''),
  };
}

// Fotos registradas em fontes.md (coluna "arquivo").
function fotosRegistradas() {
  const p = join(OP, 'conteudo', 'fotos', 'oficiais', 'fontes.md');
  if (!existsSync(p)) return new Set();
  const s = new Set();
  for (const l of ler(p).split(/\r?\n/)) {
    const cel = l.split('|').map((x) => x.trim()).filter(Boolean);
    if (cel.length >= 3 && !/^-+$/.test(cel[0]) && cel[0] !== 'arquivo') s.add(cel[0].replace(/`/g, ''));
  }
  return s;
}

const ativa = JSON.parse(ler(join(SITE, 'dados', 'temporada.json'))).ativa;
const temporada = JSON.parse(ler(join(SITE, 'dados', 'temporadas', `${ativa}.json`)));
const tabela = precos();
const registradas = fotosRegistradas();
const avisos = [];
// Só para conferir o layout no computador: aceita foto sem registro. O checar.mjs reprova esse build.
const TESTE = process.env.ADP_FOTOS_TESTE === '1';
if (TESTE) avisos.push('MODO TESTE DE FOTOS: fotos sem registro aceitas. NÃO PUBLICAR este build.');
const registrada = (f) => registradas.has(f) || registradas.has(basename(f)) || TESTE;

const produtos = csv(ler(join(SITE, 'dados', temporada.catalogo))).map((r) => {
  const preco = tabela.get(r.sku) ?? null;
  let foto = null;
  if (r.foto) {
    const origem = join(OP, 'conteudo', 'fotos', 'oficiais', r.foto);
    if (existsSync(origem) && registrada(r.foto)) foto = r.foto;
    else avisos.push(`foto ignorada (sem arquivo ou sem registro em fontes.md): ${r.foto}`);
  }
  return {
    sku: r.sku,
    nome: r.produto,
    curto: r.nome_curto || r.produto,
    peso: r.peso || '',
    linha: r.linha,
    ocasioes: r.ocasioes ? r.ocasioes.split('|').map((x) => x.trim()) : [],
    destaque: r.destaque ? Number(r.destaque) : 0,
    cor: r.cor || temporada.cor_base,
    foto,
    descricao: r.descricao_rotulo || '',
    preco: preco ? preco.valor : null,
  };
});

// Atlas: todas as fotos num único WebP (o site do OpenBot aceita só 20 arquivos).
// Cada recorte cabe em CELxCEL px; posição de cada um vai para site.json (foto: {x,y,w,h}).
const CEL = 560, CEL2 = 400, LARG = 2048, PAD = 4; // hero 560 px; catálogo 400 px
const ATLAS = join(SITE, 'public', 'img', 'fotos.webp');
let atlas = null;
const comFoto = produtos.filter((p) => p.foto);
// Enfeites da "tempestade": texturas registradas em fontes.md (desenho próprio do Criador, nunca produto).
const TEX = ['amendoa-de-cacau-a', 'amendoa-de-cacau-b', 'avela', 'raspas-de-chocolate', 'estrela-dourada-a', 'estrela-dourada-b']
  .map((n) => `texturas/${n}.png`).filter((f) => existsSync(join(OP, 'conteudo', 'fotos', 'oficiais', f)) && registrada(f));
const enfeites = [];
if (comFoto.length || TEX.length) {
  const { default: sharp } = await import('sharp');
  const pecas = [];
  for (const p of comFoto) {
    const buf = await sharp(join(OP, 'conteudo', 'fotos', 'oficiais', p.foto)).ensureAlpha().trim({ threshold: 1 })
      .resize(p.destaque ? CEL : CEL2, p.destaque ? CEL : CEL2, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    pecas.push({ p, buf: buf.data, w: buf.info.width, h: buf.info.height });
  }
  for (const f of TEX) {
    const buf = await sharp(join(OP, 'conteudo', 'fotos', 'oficiais', f)).ensureAlpha().trim({ threshold: 1 })
      .resize(120, 120, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
    const e = { nome: basename(f, '.png') };
    enfeites.push(e);
    pecas.push({ e, buf: buf.data, w: buf.info.width, h: buf.info.height });
  }
  pecas.sort((a, b) => b.h - a.h); // prateleiras mais justas
  let x = 0, y = 0, linhaH = 0, W = 0;
  for (const k of pecas) {
    if (x + k.w > LARG) { x = 0; y += linhaH + PAD; linhaH = 0; }
    k.x = x; k.y = y; x += k.w + PAD; linhaH = Math.max(linhaH, k.h); W = Math.max(W, x);
  }
  const H = y + linhaH;
  const img = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(pecas.map((k) => ({ input: k.buf, left: k.x, top: k.y }))).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toBuffer();
  mkdirSync(dirname(ATLAS), { recursive: true });
  writeFileSync(ATLAS, img);
  const v = createHash('sha1').update(img).digest('hex').slice(0, 8);
  atlas = { src: `/img/fotos.webp?v=${v}`, w: W, h: H };
  for (const k of pecas) {
    if (k.p) k.p.foto = { x: k.x, y: k.y, w: k.w, h: k.h, arquivo: k.p.foto };
    else Object.assign(k.e, { x: k.x, y: k.y, w: k.w, h: k.h });
  }
  console.log(`atlas: ${comFoto.length} fotos + ${enfeites.length} enfeites, ${W}x${H}, ${(img.length / 1024).toFixed(0)} KB`);
} else if (existsSync(ATLAS)) rmSync(ATLAS);

const c = contato();
if (!c.whatsapp) avisos.push('WhatsApp vazio em dados/contato.md: botão abre o WhatsApp para escolher o contato');
if (!tabela.size) avisos.push('precos-aprovados.csv sem preço vigente: tudo "consulte"');

const out = { gerado_em: new Date().toISOString(), teste_fotos: TESTE, temporada, contato: c, atlas, enfeites, produtos };
mkdirSync(join(SITE, 'src', 'data'), { recursive: true });
writeFileSync(join(SITE, 'src', 'data', 'site.json'), JSON.stringify(out, null, 2));
console.log(`site.json: ${produtos.length} produtos, ${produtos.filter((p) => p.destaque).length} destaques, ${tabela.size} preços vigentes`);
for (const a of avisos) console.log('aviso:', a);
