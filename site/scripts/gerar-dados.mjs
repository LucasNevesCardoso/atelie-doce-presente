// Junta catálogo da temporada + preços aprovados + contato → src/data/site.json
// Regras: preço só de ../dados/precos-aprovados.csv vigente (validade em branco vale); foto só se registrada em src/assets/FONTES.md.
// Imagens: src/assets/produtos/ e src/assets/texturas/ (copiadas por `npm run assets`).
import { writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TEXTURAS, lerCsv as csv, lerTexto as ler, arquivosRegistrados, configPublicacao, precosAprovados, pendencias } from './comum.mjs';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OP = resolve(SITE, '..');
const ASSETS = join(SITE, 'src', 'assets');
const arquivoAsset = (f) => (f.startsWith('texturas/') ? join(ASSETS, f) : join(ASSETS, 'produtos', f));

// Preço: ../dados/precos-aprovados.csv (espelho do backend). Regras em precosAprovados (comum.mjs):
// precisa de preco_venda e aprovado_por; valido_ate em branco vale até a próxima importação; data passada = "consulte".
// Preço ou data malformados (CSV editado à mão) ficam de fora e entram nos avisos do build.
function precos(avisos) {
  const p = join(OP, 'dados', 'precos-aprovados.csv');
  return existsSync(p) ? precosAprovados(ler(p), new Date(), avisos) : new Map();
}

// Contato: ../dados/contato.md (operação local) ou variáveis ADP_WHATSAPP / ADP_HORARIO / ADP_INSTAGRAM (build na nuvem).
function contato() {
  const p = join(OP, 'dados', 'contato.md');
  const t = existsSync(p) ? ler(p) : '';
  const pega = (rotulo, env) => {
    const l = t.split(/\r?\n/).find((x) => x.toLowerCase().includes(rotulo));
    const v = l ? l.split(':').slice(1).join(':').trim() : '';
    return v || (process.env[env] ?? '').trim();
  };
  const whats = pega('whatsapp', 'ADP_WHATSAPP').replace(/\D/g, '');
  return {
    whatsapp: /^55\d{10,11}$/.test(whats) ? whats : '',
    horario: pega('horário', 'ADP_HORARIO'),
    instagram: pega('instagram', 'ADP_INSTAGRAM').replace(/^@/, ''),
  };
}

// Fotos registradas em src/assets/FONTES.md (coluna "arquivo").
function fotosRegistradas() {
  const p = join(ASSETS, 'FONTES.md');
  return existsSync(p) ? arquivosRegistrados(ler(p)) : new Set();
}

const ativa = JSON.parse(ler(join(SITE, 'dados', 'temporada.json'))).ativa;
const temporada = JSON.parse(ler(join(SITE, 'dados', 'temporadas', `${ativa}.json`)));
const avisos = [];
const tabela = precos(avisos);
const registradas = fotosRegistradas();
// Só para conferir o layout no computador: aceita foto sem registro. O checar.mjs reprova esse build.
const TESTE = process.env.ADP_FOTOS_TESTE === '1';
if (TESTE) avisos.push('MODO TESTE DE FOTOS: fotos sem registro aceitas. NÃO PUBLICAR este build.');
// Publicação (canonical, Open Graph, noindex, API de preços): variáveis de build, ver comum.mjs.
const { publicacao, erros: errosPub, avisos: avisosPub } = configPublicacao(process.env);
if (errosPub.length) { for (const e of errosPub) console.error('ERRO:', e); process.exit(1); }
avisos.push(...avisosPub);
const registrada = (f) => registradas.has(f) || registradas.has(basename(f)) || TESTE;

// Altura real da embalagem (cm), para a cesta em escala real.
const MEDIDAS = join(SITE, 'dados', 'medidas-produtos.csv');
const alturas = new Map(existsSync(MEDIDAS) ? csv(ler(MEDIDAS)).map((m) => [m.sku, Number(m.altura_cm)]) : []);
const produtos = csv(ler(join(SITE, 'dados', temporada.catalogo))).map((r) => {
  if (!(alturas.get(r.sku) > 0)) avisos.push(`sem medida em dados/medidas-produtos.csv (a cesta usa a altura padrão): ${r.sku}`);
  const preco = tabela.get(r.sku) ?? null;
  let foto = null;
  if (r.foto) {
    const origem = arquivoAsset(r.foto);
    if (existsSync(origem) && registrada(r.foto)) foto = r.foto;
    else avisos.push(`foto ignorada (sem arquivo em src/assets ou sem registro em FONTES.md; rode npm run assets): ${r.foto}`);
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
    alturaCm: alturas.get(r.sku) > 0 ? alturas.get(r.sku) : null,
  };
});

// Atlas: todas as fotos num único WebP (o site do OpenBot aceita só 20 arquivos).
// Cada recorte cabe em CELxCEL px; posição de cada um vai para site.json (foto: {x,y,w,h}).
const CEL = 560, CEL2 = 400, LARG = 2048, PAD = 4; // hero 560 px; catálogo 400 px
const ATLAS = join(SITE, 'public', 'assets', 'gerado', 'fotos.webp'); // gerado no build, fora do git
let atlas = null;
const comFoto = produtos.filter((p) => p.foto);
const TEX = TEXTURAS.map((n) => `texturas/${n}.png`).filter((f) => existsSync(arquivoAsset(f)) && registrada(f));
const enfeites = [];
if (comFoto.length || TEX.length) {
  const { default: sharp } = await import('sharp');
  const pecas = [];
  for (const p of comFoto) {
    const buf = await sharp(arquivoAsset(p.foto)).ensureAlpha().trim({ threshold: 1 })
      .resize(p.destaque ? CEL : CEL2, p.destaque ? CEL : CEL2, { fit: 'inside', withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    pecas.push({ p, buf: buf.data, w: buf.info.width, h: buf.info.height });
  }
  for (const f of TEX) {
    const buf = await sharp(arquivoAsset(f)).ensureAlpha().trim({ threshold: 1 })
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
  atlas = { src: `/assets/gerado/fotos.webp?v=${v}`, w: W, h: H };
  for (const k of pecas) {
    if (k.p) k.p.foto = { x: k.x, y: k.y, w: k.w, h: k.h, arquivo: k.p.foto };
    else Object.assign(k.e, { x: k.x, y: k.y, w: k.w, h: k.h });
  }
  console.log(`atlas: ${comFoto.length} fotos + ${enfeites.length} enfeites, ${W}x${H}, ${(img.length / 1024).toFixed(0)} KB`);
} else if (existsSync(ATLAS)) rmSync(ATLAS);

// Dados da loja (como pedir, pagamento, entrega, perguntas, sobre, identificação): dados/loja.json.
const loja = JSON.parse(ler(join(SITE, 'dados', 'loja.json')));
delete loja._leia;
const pendentes = pendencias(loja).map((k) => `loja.${k}`).concat(pendencias(temporada).map((k) => `temporada.${k}`));
if (pendentes.length) {
  if (process.env.ADP_INDEXAR === '1') {
    console.error(`ERRO: build de produção com ${pendentes.length} dado(s) [A CONFIRMAR] em dados/loja.json ou na temporada: ${pendentes.join(', ')}`);
    process.exit(1);
  }
  avisos.push(`${pendentes.length} dado(s) [A CONFIRMAR] (prévia; produção falha): ${pendentes.join(', ')}`);
}

const c = contato();
if (!c.whatsapp) avisos.push('WhatsApp vazio (../dados/contato.md ou ADP_WHATSAPP): botão abre o WhatsApp para escolher o contato');
if (!tabela.size) avisos.push('precos-aprovados.csv sem preço vigente: tudo "consulte"');

const out = { gerado_em: new Date().toISOString(), teste_fotos: TESTE, publicacao, temporada, contato: c, loja, atlas, enfeites, produtos };
mkdirSync(join(SITE, 'src', 'data'), { recursive: true });
writeFileSync(join(SITE, 'src', 'data', 'site.json'), JSON.stringify(out, null, 2));
console.log(`site.json: ${produtos.length} produtos, ${produtos.filter((p) => p.destaque).length} destaques, ${tabela.size} preços vigentes`);
for (const a of avisos) console.log('aviso:', a);
