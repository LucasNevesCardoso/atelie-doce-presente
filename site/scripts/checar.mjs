// Trava de marca no build: reprova texto proibido no HTML gerado.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const regras = [
  [/\boficia(l|is)\b/i, '"oficial"'],
  [/loja\s+oficial/i, '"loja oficial"'],
  [/@cacaushow|cacaushow\.(com|net|br)/i, 'domínio/@ com "cacaushow"'],
  [/\bgr[aá]tis\b/i, '"grátis"'],
  [/\bsorteio\b/i, '"sorteio"'],
  [/bit\.ly|tinyurl|encurtador/i, 'link encurtado'],
];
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
    for (const [re, nome] of regras) {
      const m = t.match(re);
      if (m) { console.error(`ERRO ${n}: ${nome} → "${t.slice(Math.max(0, m.index - 40), m.index + 40)}"`); erros++; }
    }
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
