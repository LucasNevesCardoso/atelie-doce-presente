// Banco SQLite (mesmo contrato do Supabase): transação, trava de concorrência e restrições do esquema.
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { NovaImportacao, NovoPrecoProduto, Repositorios } from '../../src/aplicacao/portas.ts';
import { ErroConcorrencia } from '../../src/dominio/erros.ts';
import { repositoriosSqlite } from '../../src/infra/sqlite/repositorios.ts';

const AGORA = new Date('2026-12-05T15:00:00.000Z');

function importacao(adminId: number): NovaImportacao {
  return {
    administradorId: adminId, arquivoNome: 'precos.xlsx', arquivoSha256: 'a'.repeat(64),
    resumo: { total: 1, novos: 1, baixas: 0, altas: 0, iguais: 0, ignoradas: 0, comErro: 0 }, criadaEm: AGORA,
  };
}

function linha(sku: string, centavos: number, esperado: number | null, anterior: number | null = null): NovoPrecoProduto {
  return {
    sku, nome: sku.toUpperCase(), peso: '', validoAte: null, precoEsperadoCentavos: esperado,
    preco: { centavos, anteriorCentavos: anterior, variacao: anterior ? 'baixa' : esperado === null ? 'novo' : 'alta' },
  };
}

describe('repositório SQLite', () => {
  let repos: Repositorios;
  let adminId: number;
  beforeEach(async () => {
    repos = repositoriosSqlite(':memory:');
    adminId = (await repos.administradores.criar('admin', 'hash', AGORA)).id;
  });
  afterEach(() => repos.fechar());

  it('grava preço, produto, histórico e devolve o id da importação', async () => {
    const id = await repos.precos.gravarImportacao(importacao(adminId), [linha('a', 1000, null)]);
    assert.equal(id, 1);
    const [preco] = await repos.precos.listar();
    assert.equal(preco?.precoCentavos, 1000);
    assert.equal(preco?.nome, 'A');
    const atuais = await repos.precos.buscarAtuais(['a', 'nao-existe']);
    assert.deepEqual([...atuais.keys()], ['a']);
    const [registro] = await repos.precos.listarImportacoes(10);
    assert.equal(registro?.usuario, 'admin');
    assert.equal(registro?.arquivoNome, 'precos.xlsx');
  });

  it('listarAprovados liga cada preço à importação que o gravou, pela chave (mesmo no mesmo instante)', async () => {
    const outroId = (await repos.administradores.criar('gerente', 'hash', AGORA)).id;
    const primeira = await repos.precos.gravarImportacao(importacao(adminId), [linha('a', 1000, null), linha('b', 500, null)]);
    // segunda importação no MESMO milissegundo, por outro usuário: casar pelo instante erraria
    const segunda = await repos.precos.gravarImportacao(importacao(outroId), [linha('b', 600, 500)]);
    const aprovados = new Map((await repos.precos.listarAprovados()).map((p) => [p.sku, p]));
    assert.deepEqual(
      [...aprovados.values()].map((p) => [p.sku, p.precoCentavos, p.importacaoId, p.aprovadoPor, p.aprovadoEm]).sort(),
      [['a', 1000, primeira, 'admin', AGORA.toISOString()], ['b', 600, segunda, 'gerente', AGORA.toISOString()]],
    );
    assert.equal(aprovados.get('a')?.nome, 'A');
  });

  it('preço mudou desde a análise: ErroConcorrencia e nada é gravado', async () => {
    await repos.precos.gravarImportacao(importacao(adminId), [linha('a', 1000, null)]);
    // a análise achava que "a" não tinha preço; outra importação já gravou 1000
    await assert.rejects(
      repos.precos.gravarImportacao(importacao(adminId), [linha('b', 500, null), linha('a', 900, null, 1000)]),
      ErroConcorrencia,
    );
    const precos = await repos.precos.listar();
    assert.deepEqual(precos.map((p) => [p.sku, p.precoCentavos]), [['a', 1000]], '"b" não pode ter entrado (tudo ou nada)');
    assert.equal((await repos.precos.listarImportacoes(10)).length, 1);
  });

  it('o banco recusa preço riscado menor ou igual ao atual', async () => {
    await assert.rejects(repos.precos.gravarImportacao(importacao(adminId), [linha('a', 1000, null, 900)]));
    assert.equal((await repos.precos.listar()).length, 0);
  });

  it('o banco recusa preço zero ou negativo', async () => {
    await assert.rejects(repos.precos.gravarImportacao(importacao(adminId), [linha('a', 0, null)]));
  });

  it('usuário é único sem diferenciar maiúsculas', async () => {
    await assert.rejects(repos.administradores.criar('ADMIN', 'hash', AGORA));
  });

  it('sessões: busca só as válidas e limpa as vencidas', async () => {
    const expira = new Date(AGORA.getTime() + 1000);
    await repos.sessoes.criar({ tokenHash: 'b'.repeat(64), administradorId: adminId, criadaEm: AGORA, expiraEm: expira });
    assert.equal((await repos.sessoes.buscarAdministrador('b'.repeat(64), AGORA))?.usuario, 'admin');
    assert.equal(await repos.sessoes.buscarAdministrador('b'.repeat(64), expira), null);
    assert.equal(await repos.sessoes.removerExpiradas(expira), 1);
  });
});
