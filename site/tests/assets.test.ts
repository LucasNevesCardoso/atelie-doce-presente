// Estrutura de imagens: nada solto, toda foto do catálogo no repositório e registrada.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
// @ts-expect-error módulo .mjs sem tipos
import { CESTA, arquivosDeArte, arquivosRegistrados, lerCsv, lerTexto } from '../scripts/comum.mjs';

const SITE = resolve(fileURLToPath(new URL('..', import.meta.url)));
const IMAGEM = /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i;

function arquivos(d: string): string[] {
  if (!existsSync(d)) return [];
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? arquivos(p) : [p];
  });
}

describe('imagens nunca soltas', () => {
  it('toda imagem de public/ fica em public/assets/<pasta>/', () => {
    const soltas = arquivos(join(SITE, 'public'))
      .filter((p) => IMAGEM.test(p))
      .map((p) => relative(join(SITE, 'public'), p).split(sep).join('/'))
      .filter((r) => !/^assets\/(marca|posts|gerado)\//.test(r));
    assert.deepEqual(soltas, []);
  });

  it('toda imagem de src/ fica em src/assets/produtos, src/assets/texturas ou src/assets/cesta', () => {
    const soltas = arquivos(join(SITE, 'src'))
      .filter((p) => IMAGEM.test(p))
      .map((p) => relative(join(SITE, 'src'), p).split(sep).join('/'))
      .filter((r) => !/^assets\/(produtos|texturas|cesta)\//.test(r));
    assert.deepEqual(soltas, []);
  });
});

describe('logo Cacau Show', () => {
  // Cópia byte a byte do original (conteudo/marca-oficial/logo-original-site.svg).
  // Se falhar num clone no Windows, confira o .gitattributes (*.svg -text) e refaça o checkout do arquivo.
  const SHA256_LOGO = 'a2a7ac1bdd2dd80cf8550d9d3f1cde64298b8ffe4405aeccb426efde0aa11fb5';

  it('o logo publicado é idêntico ao original', () => {
    const logo = readFileSync(join(SITE, 'public', 'assets', 'marca', 'logo-cacau-show-claro.svg'));
    assert.equal(createHash('sha256').update(logo).digest('hex'), SHA256_LOGO);
  });
});

describe('nenhuma captura de tela no GitHub', () => {
  const RAIZ = resolve(SITE, '..');
  /** Arquivos que iriam para o git: os versionados e os novos que o .gitignore não barra. */
  const doRepositorio = (...pastas: string[]): string[] =>
    execFileSync('git', ['-C', RAIZ, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...pastas], { encoding: 'utf8' })
      .split('\0').filter((a) => a && existsSync(join(RAIZ, a)));

  it('backend/, painel/ e .github/ não têm imagem (só o favicon do painel)', () => {
    const imagens = doRepositorio('backend/', 'painel/', '.github/')
      .filter((a) => IMAGEM.test(a) && a !== 'painel/public/favicon.svg');
    assert.deepEqual(imagens, []);
  });

  it('nenhuma pasta de capturas entra no repositório', () => {
    const capturas = doRepositorio('.').filter((a) => /(^|\/)(capturas|screenshots)\/|\.capture\.png$/i.test(a));
    assert.deepEqual(capturas, []);
  });
});

describe('fotos do catálogo', () => {
  const ativa = JSON.parse(lerTexto(join(SITE, 'dados', 'temporada.json'))).ativa;
  const temporada = JSON.parse(lerTexto(join(SITE, 'dados', 'temporadas', `${ativa}.json`)));
  const fotos: string[] = lerCsv(lerTexto(join(SITE, 'dados', temporada.catalogo))).map((r: { foto: string }) => r.foto).filter(Boolean);
  const registro: Set<string> = arquivosRegistrados(readFileSync(join(SITE, 'src', 'assets', 'FONTES.md'), 'utf8'));

  it('cada foto da temporada está em src/assets/produtos e registrada em FONTES.md', () => {
    assert.ok(fotos.length > 0);
    for (const f of fotos) {
      assert.ok(existsSync(join(SITE, 'src', 'assets', 'produtos', f)), `sem arquivo: ${f}`);
      assert.ok(registro.has(f), `sem registro: ${f}`);
    }
  });

  it('cada textura e cada camada da cesta está em src/assets e registrada', () => {
    assert.deepEqual(CESTA, ['cesta-fundo', 'cesta-frente']);
    for (const f of arquivosDeArte() as string[]) {
      assert.ok(existsSync(join(SITE, 'src', 'assets', f)), `sem arquivo: ${f}`);
      assert.ok(registro.has(f), `sem registro: ${f}`);
    }
  });

  it('nenhuma imagem em src/assets fica sem registro', () => {
    const semRegistro = arquivos(join(SITE, 'src', 'assets'))
      .filter((p) => IMAGEM.test(p))
      .map((p) => relative(join(SITE, 'src', 'assets'), p).split(sep).join('/'))
      .map((r) => r.replace(/^produtos\//, ''))
      .filter((r) => !registro.has(r));
    assert.deepEqual(semRegistro, []);
  });
});
