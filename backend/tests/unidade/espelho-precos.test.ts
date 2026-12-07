// Espelho dos preços em CSV (PRECOS_CSV): linhas, formato do arquivo e gravação atômica.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { linhasDoEspelho } from '../../src/aplicacao/espelho-precos.ts';
import type { PrecoAprovado } from '../../src/aplicacao/portas.ts';
import { CABECALHO_ESPELHO, espelhoCsv, textoDoEspelho } from '../../src/infra/espelho-csv.ts';

function aprovado(sku: string, centavos: number, validoAte: string | null, importacaoId: number, aprovadoPor: string, aprovadoEm: string): PrecoAprovado {
  return {
    sku, nome: `Nome ${sku}`, peso: '100 g', precoCentavos: centavos, precoAnteriorCentavos: null, validoAte,
    atualizadoEm: aprovadoEm, importacaoId, aprovadoPor, aprovadoEm,
  };
}

describe('linhas do espelho', () => {
  it('só preços vigentes, com produto, peso, validade e quem aprovou (usuário + data no fuso da loja)', () => {
    const linhas = linhasDoEspelho([
      aprovado('panetone', 8990, '2026-12-31', 1, 'admin', '2026-12-05T15:00:00.000Z'),
      aprovado('trufa', 490, null, 2, 'gerente', '2026-12-06T02:30:00+00:00'), // formato do Supabase
      aprovado('vencido', 1000, '2026-12-04', 1, 'admin', '2026-12-05T15:00:00.000Z'),
    ], { fuso: 'America/Sao_Paulo', hoje: '2026-12-05' });
    assert.deepEqual(linhas, [
      { sku: 'panetone', produto: 'Nome panetone', peso: '100 g', precoCentavos: 8990, validoAte: '2026-12-31', aprovadoPor: 'admin 2026-12-05' },
      // 02:30 UTC de 06/12 ainda é 05/12 em São Paulo
      { sku: 'trufa', produto: 'Nome trufa', peso: '100 g', precoCentavos: 490, validoAte: null, aprovadoPor: 'gerente 2026-12-05' },
    ]);
  });

  it('duas importações no mesmo instante: cada preço fica com quem o gravou (vem do banco pela chave)', () => {
    const linhas = linhasDoEspelho([
      aprovado('a', 100, null, 1, 'admin', '2026-12-05T15:00:00.000Z'),
      aprovado('b', 200, null, 2, 'gerente', '2026-12-05T15:00:00.000Z'),
    ], { fuso: 'America/Sao_Paulo', hoje: '2026-12-05' });
    assert.deepEqual(linhas.map((l) => l.aprovadoPor), ['admin 2026-12-05', 'gerente 2026-12-05']);
  });

  it('usuário vazio: aprovado_por continua preenchido', () => {
    const [linha] = linhasDoEspelho([aprovado('a', 100, null, 1, '', '2026-11-01T12:00:00.000Z')], { fuso: 'America/Sao_Paulo', hoje: '2026-12-05' });
    assert.equal(linha?.aprovadoPor, 'painel administrativo 2026-11-01');
  });
});

describe('texto do espelho (formato de precos-aprovados.csv)', () => {
  it('UTF-8 sem BOM, vírgula, LF, cabeçalho fixo e quebra de linha no fim', () => {
    const texto = textoDoEspelho([
      { sku: 'panetone', produto: 'Panetone Trufado', peso: '750 g', precoCentavos: 8990, validoAte: '2026-12-31', aprovadoPor: 'admin 2026-12-05' },
      { sku: 'trufa', produto: 'Trufa', peso: '30 g', precoCentavos: 500, validoAte: null, aprovadoPor: 'admin 2026-12-05' },
    ]);
    assert.equal(CABECALHO_ESPELHO, 'sku,produto,peso,preco_venda,valido_ate,aprovado_por');
    assert.equal(texto, [
      CABECALHO_ESPELHO,
      'panetone,Panetone Trufado,750 g,89.90,2026-12-31,admin 2026-12-05',
      'trufa,Trufa,30 g,5.00,,admin 2026-12-05',
      '',
    ].join('\n'));
    assert.equal(texto.charCodeAt(0), 's'.charCodeAt(0), 'sem BOM');
    assert.doesNotMatch(texto, /\r/);
  });

  it('sem preço: só o cabeçalho (igual ao arquivo de hoje)', () => {
    assert.equal(textoDoEspelho([]), `${CABECALHO_ESPELHO}\n`);
  });

  it('sku é a chave do site: sai igual (só aspas se precisar), sem apóstrofo de fórmula', () => {
    const texto = textoDoEspelho([
      { sku: '-promo', produto: 'P', peso: '', precoCentavos: 100, validoAte: null, aprovadoPor: 'admin 2026-12-05' },
      { sku: 'a,b', produto: 'Q', peso: '', precoCentavos: 100, validoAte: null, aprovadoPor: 'admin 2026-12-05' },
    ]);
    assert.deepEqual(texto.split('\n').slice(1, 3), ['-promo,P,,1.00,,admin 2026-12-05', '"a,b",Q,,1.00,,admin 2026-12-05']);
  });

  it('aspas em campo com vírgula, aspas ou quebra; fórmula de planilha neutralizada', () => {
    const texto = textoDoEspelho([
      { sku: 'cesta', produto: 'Cesta "Luxo", grande', peso: '1\nkg', precoCentavos: 123456, validoAte: null, aprovadoPor: '=HYPERLINK("x") 2026-12-05' },
    ]);
    const linha = texto.split('\n').slice(1).join('\n');
    assert.equal(linha, `cesta,"Cesta ""Luxo"", grande","1\nkg",1234.56,,"'=HYPERLINK(""x"") 2026-12-05"\n`);
  });
});

describe('gravação atômica do espelho', () => {
  let pasta: string;
  before(async () => { pasta = await mkdtemp(join(tmpdir(), 'espelho-')); });
  after(() => rm(pasta, { recursive: true, force: true }));

  const linha = { sku: 'panetone', produto: 'Panetone', peso: '750 g', precoCentavos: 8990, validoAte: null, aprovadoPor: 'admin 2026-12-05' };

  it('substitui o arquivo e não deixa temporário', async () => {
    const destino = join(pasta, 'ok', 'precos-aprovados.csv');
    await mkdir(join(pasta, 'ok'));
    await writeFile(destino, `${CABECALHO_ESPELHO}\n`);
    await espelhoCsv(destino).gravar([linha]);
    assert.equal(await readFile(destino, 'utf8'), textoDoEspelho([linha]));
    assert.deepEqual(await readdir(join(pasta, 'ok')), ['precos-aprovados.csv']);
  });

  it('falha ao trocar o arquivo: erro sobe, nada de temporário largado', async () => {
    const dir = join(pasta, 'falha');
    const destino = join(dir, 'precos-aprovados.csv');
    await mkdir(destino, { recursive: true }); // o destino é uma pasta: o rename falha
    await assert.rejects(espelhoCsv(destino).gravar([linha]));
    assert.deepEqual(await readdir(dir), ['precos-aprovados.csv']);
  });

  describe('arquivo preso no Windows (aberto em outro programa)', () => {
    const preso = (codigo: string) => Object.assign(new Error(`${codigo}: arquivo em uso`), { code: codigo });
    const semEspera = async () => {};

    it('tenta trocar o arquivo de novo e grava quando ele é liberado', async () => {
      const dir = join(pasta, 'preso-libera');
      await mkdir(dir);
      const destino = join(dir, 'precos-aprovados.csv');
      let tentativas = 0;
      const esperas: number[] = [];
      await espelhoCsv(destino, {
        renomear: async (de, para) => { if (++tentativas < 3) throw preso('EPERM'); await rename(de, para); },
        esperar: async (ms) => { esperas.push(ms); },
      }).gravar([linha]);
      assert.equal(tentativas, 3);
      assert.equal(esperas.length, 2);
      assert.ok(esperas.every((ms) => ms > 0 && ms <= 1000), 'esperas curtas');
      assert.equal(await readFile(destino, 'utf8'), textoDoEspelho([linha]));
      assert.deepEqual(await readdir(dir), ['precos-aprovados.csv']);
    });

    it('continua preso: desiste depois de poucas tentativas, erro sobe e nada de temporário', async () => {
      const dir = join(pasta, 'preso-sempre');
      await mkdir(dir);
      let tentativas = 0;
      await assert.rejects(
        espelhoCsv(join(dir, 'precos-aprovados.csv'), { renomear: async () => { tentativas++; throw preso('EBUSY'); }, esperar: semEspera }).gravar([linha]),
        /EBUSY/,
      );
      assert.ok(tentativas >= 3 && tentativas <= 5, `tentativas: ${tentativas}`);
      assert.deepEqual(await readdir(dir), []);
    });

    it('erro que não é de arquivo preso não tenta de novo', async () => {
      const dir = join(pasta, 'outro-erro');
      await mkdir(dir);
      let tentativas = 0;
      await assert.rejects(
        espelhoCsv(join(dir, 'precos-aprovados.csv'), { renomear: async () => { tentativas++; throw preso('ENOENT'); }, esperar: semEspera }).gravar([linha]),
        /ENOENT/,
      );
      assert.equal(tentativas, 1);
      assert.deepEqual(await readdir(dir), []);
    });
  });

  it('pasta inexistente: erro sobe', async () => {
    await assert.rejects(espelhoCsv(join(pasta, 'nao-existe', 'precos-aprovados.csv')).gravar([linha]));
  });
});
