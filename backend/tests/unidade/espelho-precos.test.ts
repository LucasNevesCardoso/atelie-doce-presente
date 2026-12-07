// Espelho dos preços em CSV (PRECOS_CSV): linhas, formato do arquivo e gravação atômica.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { linhasDoEspelho } from '../../src/aplicacao/espelho-precos.ts';
import type { ImportacaoRegistrada, PrecoNoPainel } from '../../src/aplicacao/portas.ts';
import { CABECALHO_ESPELHO, espelhoCsv, textoDoEspelho } from '../../src/infra/espelho-csv.ts';

const RESUMO: ImportacaoRegistrada['resumo'] = { total: 1, novos: 1, altas: 0, baixas: 0, iguais: 0, ignoradas: 0, comErro: 0 };

function preco(sku: string, centavos: number, validoAte: string | null, atualizadoEm: string): PrecoNoPainel {
  return { sku, nome: `Nome ${sku}`, peso: '100 g', precoCentavos: centavos, precoAnteriorCentavos: null, validoAte, atualizadoEm };
}

describe('linhas do espelho', () => {
  const importacoes: ImportacaoRegistrada[] = [
    { id: 2, usuario: 'gerente', arquivoNome: 'b.csv', resumo: RESUMO, criadaEm: '2026-12-06T02:30:00.000Z' },
    { id: 1, usuario: 'admin', arquivoNome: 'a.csv', resumo: RESUMO, criadaEm: '2026-12-05T15:00:00.000Z' },
  ];

  it('só preços vigentes, com produto, peso, validade e quem aprovou (usuário + data no fuso da loja)', () => {
    const linhas = linhasDoEspelho([
      preco('panetone', 8990, '2026-12-31', '2026-12-05T15:00:00.000Z'),
      preco('trufa', 490, null, '2026-12-06T02:30:00+00:00'), // mesmo instante, outro formato (Supabase)
      preco('vencido', 1000, '2026-12-04', '2026-12-05T15:00:00.000Z'),
    ], importacoes, { fuso: 'America/Sao_Paulo', hoje: '2026-12-05' });
    assert.deepEqual(linhas, [
      { sku: 'panetone', produto: 'Nome panetone', peso: '100 g', precoCentavos: 8990, validoAte: '2026-12-31', aprovadoPor: 'admin 2026-12-05' },
      // 02:30 UTC de 06/12 ainda é 05/12 em São Paulo
      { sku: 'trufa', produto: 'Nome trufa', peso: '100 g', precoCentavos: 490, validoAte: null, aprovadoPor: 'gerente 2026-12-05' },
    ]);
  });

  it('importação fora do histórico: aprovado_por continua preenchido', () => {
    const [linha] = linhasDoEspelho([preco('panetone', 8990, null, '2026-11-01T12:00:00.000Z')], importacoes, { fuso: 'America/Sao_Paulo', hoje: '2026-12-05' });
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

  it('pasta inexistente: erro sobe', async () => {
    await assert.rejects(espelhoCsv(join(pasta, 'nao-existe', 'precos-aprovados.csv')).gravar([linha]));
  });
});
