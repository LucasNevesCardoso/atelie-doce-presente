// Trava de marca e de texto claro no build: reprova texto proibido no HTML gerado
// e, no build de produção (ADP_INDEXAR=1), qualquer "[A CONFIRMAR: ...]" que sobrou.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { textoProibido, MARCA_PENDENTE, semDescricoesDaMarca } from './comum.mjs';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PRODUCAO = process.env.ADP_INDEXAR === '1';
const DESCRICOES = JSON.parse(readFileSync(join(DIST, '..', 'src', 'data', 'site.json'), 'utf8')).produtos.map((p) => p.descricao);
let erros = 0, arquivos = 0, total = 0;
function andar(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n), s = statSync(p);
    if (s.isDirectory()) { andar(p); continue; }
    arquivos++; total += s.size;
    if (s.size > 1024 * 1024) { console.error(`ERRO ${n}: ${s.size} bytes (> 1 MB)`); erros++; }
    if (!['.html', '.js', '.css', '.json'].includes(extname(n))) continue;
    // só o texto visível/strings, não nomes de arquivo de logo
    const t = readFileSync(p, 'utf8').replace(/logo-cacau-show[\w-]*\.svg/g, '');
    for (const { nome, trecho } of textoProibido(semDescricoesDaMarca(t, DESCRICOES))) { console.error(`ERRO ${n}: ${nome} → "${trecho}"`); erros++; }
    if (PRODUCAO && t.includes(MARCA_PENDENTE)) { console.error(`ERRO ${n}: sobrou "[A CONFIRMAR: ...]" no build de produção`); erros++; }
  }
}
andar(DIST);
const dados = JSON.parse(readFileSync(join(DIST, '..', 'src', 'data', 'site.json'), 'utf8'));
if (dados.teste_fotos) {
  if (process.env.ADP_FOTOS_TESTE === '1') console.warn('AVISO: build de TESTE com fotos sem registro em fontes.md. Não publicar.');
  else { console.error('ERRO: site.json em modo teste de fotos. Rode "npm run build" sem ADP_FOTOS_TESTE.'); erros++; }
}
console.log(`checar: ${arquivos} arquivos, ${(total / 1024).toFixed(0)} KB`);
if (arquivos > 20 || total > 2 * 1024 * 1024) console.warn('aviso: acima do limite do site do OpenBot (20 arquivos / 2 MB); ok para Cloudflare Pages');
if (erros) { console.error(`checar: ${erros} erro(s)`); process.exit(1); }
console.log('checar: OK');
