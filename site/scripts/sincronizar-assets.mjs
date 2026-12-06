// Traz para o repositório só as imagens que o site usa, com o registro de origem de cada uma.
// Origem: ../conteudo/fotos/oficiais/ (fora do git). Destino: src/assets/produtos/ e src/assets/texturas/.
// Cópia byte a byte (sem retoque). Só entra arquivo registrado em fontes.md.
// Uso: npm run assets (rode quando a temporada ou as fotos mudarem e faça commit do resultado).
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXTURAS, lerCsv, lerTexto } from './comum.mjs';

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ORIGEM = resolve(SITE, '..', 'conteudo', 'fotos', 'oficiais');
const ASSETS = join(SITE, 'src', 'assets');

if (!existsSync(join(ORIGEM, 'fontes.md'))) {
  console.error(`sincronizar-assets: não achei ${ORIGEM}/fontes.md. Rode na pasta da operação.`);
  process.exit(1);
}

const fontes = lerTexto(join(ORIGEM, 'fontes.md')).split(/\r?\n/);
const celulas = (l) => l.split('|').map((x) => x.trim()).filter(Boolean);
const linhaDe = new Map();
for (const l of fontes) {
  const c = celulas(l);
  if (c.length >= 3 && !/^-+$/.test(c[0]) && c[0] !== 'arquivo') linhaDe.set(c[0].replace(/`/g, ''), l);
}

const ativa = JSON.parse(lerTexto(join(SITE, 'dados', 'temporada.json'))).ativa;
const temporada = JSON.parse(lerTexto(join(SITE, 'dados', 'temporadas', `${ativa}.json`)));
const fotos = lerCsv(lerTexto(join(SITE, 'dados', temporada.catalogo))).map((r) => r.foto).filter(Boolean);

const copiar = [];
const avisos = [];
for (const f of fotos) {
  if (!linhaDe.has(f)) { avisos.push(`sem registro em fontes.md, não copiada: ${f}`); continue; }
  if (!existsSync(join(ORIGEM, f))) { avisos.push(`registrada mas sem arquivo: ${f}`); continue; }
  copiar.push({ de: join(ORIGEM, f), para: join(ASSETS, 'produtos', f), chave: f });
}
for (const n of TEXTURAS) {
  const f = `texturas/${n}.png`;
  if (linhaDe.has(f) && existsSync(join(ORIGEM, f))) copiar.push({ de: join(ORIGEM, f), para: join(ASSETS, f), chave: f });
  else avisos.push(`textura sem arquivo ou registro: ${f}`);
}

// Limpa o que saiu do catálogo (só imagens dentro de src/assets/produtos e src/assets/texturas).
const manter = new Set(copiar.map((c) => resolve(c.para)));
function limpar(d) {
  if (!existsSync(d)) return;
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) { limpar(p); if (!readdirSync(p).length) rmSync(p, { recursive: true }); }
    else if (/\.(png|jpe?g|webp)$/i.test(n) && !manter.has(resolve(p))) { rmSync(p); console.log('removida:', relative(SITE, p)); }
  }
}
limpar(join(ASSETS, 'produtos'));
limpar(join(ASSETS, 'texturas'));

let bytes = 0;
for (const c of copiar) {
  mkdirSync(dirname(c.para), { recursive: true });
  copyFileSync(c.de, c.para);
  bytes += statSync(c.para).size;
}

// Registro de origem só das imagens copiadas (o build confere a foto contra este arquivo).
const cab = '| arquivo | produto/descrição | detalhes (colunas de conteudo/fotos/oficiais/fontes.md) |\n|---|---|---|';
const registro = [
  '# Origem das imagens do site',
  '',
  `Gerado por \`npm run assets\` em ${new Date().toISOString().slice(0, 10)} a partir de \`conteudo/fotos/oficiais/fontes.md\` (fora do repositório).`,
  'Cada linha é a linha original do registro. Cópia byte a byte, sem retoque na embalagem. Arquivo sem linha aqui não entra no site.',
  '',
  cab,
  ...copiar.map((c) => linhaDe.get(c.chave)),
  '',
].join('\n');
writeFileSync(join(ASSETS, 'FONTES.md'), registro);

console.log(`assets: ${copiar.length} imagens (${(bytes / 1024 / 1024).toFixed(1)} MB) em src/assets/`);
for (const a of avisos) console.log('aviso:', a);
