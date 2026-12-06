// O repositório é público: o endereço do painel administrativo não pode aparecer em nenhum arquivo dele.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const PASTAS = ['backend/', 'painel/', 'site/', '.github/'];
const BINARIOS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.xlsx', '.db', '.pdf', '.zip']);

/** Endereço que o painel usava antes de PAINEL_ROTA (montado em partes para este teste não achar a si mesmo). */
const ROTA_ANTIGA = ['', 'mas' + 'ter'].join('/');

const EXCECOES = new Set([
  // Migração já aplicada no Supabase: não se edita (o comentário perde o valor com a rota antiga desligada).
  'backend/supabase/migrations/20261205120000_precos_e_painel.sql',
  // TODO: tirar daqui quando o PR do Front que limpa o comentário da linha 1 entrar no Main.
  'site/src/scripts/preco.ts',
]);

/** Arquivos que iriam para o git: os versionados e os novos que o .gitignore não barra. */
function arquivosDoRepositorio(): string[] {
  const saida = execFileSync('git', ['-C', RAIZ, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...PASTAS], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  return [...new Set(saida.split('\0').filter(Boolean))]
    .filter((arquivo) => !BINARIOS.has(extname(arquivo).toLowerCase()) && existsSync(join(RAIZ, arquivo)));
}

function arquivosCom(trecho: string, ignorarCaixa: boolean): string[] {
  const agulha = ignorarCaixa ? trecho.toLowerCase() : trecho;
  return arquivosDoRepositorio().filter((arquivo) => {
    const texto = readFileSync(join(RAIZ, arquivo), 'utf8');
    return (ignorarCaixa ? texto.toLowerCase() : texto).includes(agulha);
  });
}

describe('repositório público sem o endereço do painel', () => {
  it('a varredura enxerga os arquivos das quatro pastas', () => {
    const arquivos = arquivosDoRepositorio();
    for (const pasta of PASTAS) assert.ok(arquivos.some((a) => a.startsWith(pasta)), pasta);
  });

  it('nenhum arquivo cita a rota antiga do painel', () => {
    const achados = arquivosCom(ROTA_ANTIGA, true).filter((arquivo) => !EXCECOES.has(arquivo));
    assert.deepEqual(achados, []);
  });

  it('nenhum arquivo traz o valor de PAINEL_ROTA do backend/.env local', (t) => {
    const env = join(RAIZ, 'backend', '.env');
    const valor = existsSync(env) ? /^PAINEL_ROTA=(.*)$/m.exec(readFileSync(env, 'utf8'))?.[1]?.trim() : '';
    if (!valor) return t.skip('sem backend/.env com PAINEL_ROTA neste computador');
    // só o nome do arquivo aparece na falha, nunca o valor
    assert.deepEqual(arquivosCom(valor.slice(1), false), []);
  });
});
