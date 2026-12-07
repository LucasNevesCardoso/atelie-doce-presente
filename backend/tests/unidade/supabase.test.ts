// Adaptador Supabase com fetch falso: confere URL, cabeçalhos, corpo e tradução de erros sem rede.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ErroConcorrencia } from '../../src/dominio/erros.ts';
import { criarClienteRest, ErroSupabase } from '../../src/infra/supabase/cliente.ts';
import { repositoriosSupabase } from '../../src/infra/supabase/repositorios.ts';

interface Chamada { url: string; metodo: string; cabecalhos: Record<string, string>; corpo: unknown }

function fetchFalso(respostas: Array<{ status?: number; corpo?: unknown }>) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: string, init: RequestInit) => {
    chamadas.push({
      url, metodo: String(init.method),
      cabecalhos: init.headers as Record<string, string>,
      corpo: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const r = respostas.shift() ?? {};
    return new Response(r.corpo === undefined ? '' : JSON.stringify(r.corpo), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  return { buscar, chamadas };
}

const URL_PROJETO = 'https://abcdefgh.supabase.co';

describe('cliente REST do Supabase', () => {
  it('chave nova (sb_secret_) vai só no apikey', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: [] }]);
    await criarClienteRest({ url: URL_PROJETO + '/', chaveSecreta: 'sb_secret_x', fetch: buscar })('GET', 'produtos');
    assert.equal(chamadas[0]?.url, 'https://abcdefgh.supabase.co/rest/v1/produtos');
    assert.equal(chamadas[0]?.cabecalhos.apikey, 'sb_secret_x');
    assert.equal(chamadas[0]?.cabecalhos.Authorization, undefined);
  });

  it('chave antiga (JWT service_role) também vai como Bearer', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: [] }]);
    await criarClienteRest({ url: URL_PROJETO, chaveSecreta: 'eyJhbGciOi', fetch: buscar })('GET', 'produtos');
    assert.equal(chamadas[0]?.cabecalhos.Authorization, 'Bearer eyJhbGciOi');
  });

  it('erro "precos_mudaram" vira ErroConcorrencia (HTTP 409 no painel)', async () => {
    const { buscar } = fetchFalso([{ status: 400, corpo: { code: 'PT409', message: 'precos_mudaram' } }]);
    await assert.rejects(criarClienteRest({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar })('POST', 'rpc/x'), ErroConcorrencia);
  });

  it('outros erros viram ErroSupabase com status e código', async () => {
    const { buscar } = fetchFalso([{ status: 401, corpo: { code: 'PGRST301', message: 'JWT inválido' } }]);
    await assert.rejects(
      criarClienteRest({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar })('GET', 'x'),
      (e: unknown) => e instanceof ErroSupabase && e.status === 401 && e.codigo === 'PGRST301',
    );
  });
});

describe('repositórios Supabase', () => {
  it('filtros vão codificados na URL (sem injeção no PostgREST)', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: [] }]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    assert.equal(await repos.administradores.buscarPorUsuario('a&usuario=neq.x'), null);
    assert.match(chamadas[0]!.url, /usuario=eq\.a%26usuario%3Dneq\.x$/);
  });

  it('buscarAtuais usa a função do banco e lê validade', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: [{ sku: 'a', preco_centavos: 900, preco_anterior_centavos: 1000, valido_ate: '2026-12-31' }] }]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    const atuais = await repos.precos.buscarAtuais(['a']);
    assert.deepEqual(atuais.get('a'), { centavos: 900, anteriorCentavos: 1000, validoAte: '2026-12-31' });
    assert.match(chamadas[0]!.url, /rpc\/precos_atuais_de$/);
    assert.deepEqual(chamadas[0]?.corpo, { p_skus: ['a'] });
  });

  it('buscarAtuais sem códigos não chama a rede', async () => {
    const { buscar, chamadas } = fetchFalso([]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    assert.equal((await repos.precos.buscarAtuais([])).size, 0);
    assert.equal(chamadas.length, 0);
  });

  it('gravarImportacao manda tudo numa chamada (transação no banco)', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: 42 }]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    const id = await repos.precos.gravarImportacao(
      {
        administradorId: 1, arquivoNome: 'p.xlsx', arquivoSha256: 'f'.repeat(64), criadaEm: new Date('2026-12-05T12:00:00Z'),
        resumo: { total: 2, novos: 0, baixas: 1, altas: 0, iguais: 0, ignoradas: 1, comErro: 0 },
      },
      [{ sku: 'a', nome: 'A', peso: '', validoAte: null, precoEsperadoCentavos: 1000, preco: { centavos: 900, anteriorCentavos: 1000, variacao: 'baixa' } }],
    );
    assert.equal(id, 42);
    assert.equal(chamadas.length, 1);
    assert.match(chamadas[0]!.url, /rpc\/gravar_importacao$/);
    const corpo = chamadas[0]!.corpo as { p_importacao: Record<string, unknown>; p_linhas: Array<Record<string, unknown>> };
    assert.equal(corpo.p_importacao.ignoradas, 1);
    assert.deepEqual(corpo.p_linhas[0], {
      sku: 'a', nome: 'A', peso: '', preco_centavos: 900, preco_anterior_centavos: 1000,
      variacao: 'baixa', valido_ate: null, preco_esperado_centavos: 1000,
    });
  });

  it('listarAprovados embute produto e importação (com o usuário) pela chave estrangeira', async () => {
    const { buscar, chamadas } = fetchFalso([{ corpo: [{
      sku: 'panetone', preco_centavos: 8990, preco_anterior_centavos: null, valido_ate: '2026-12-31', atualizado_em: '2026-12-05T15:00:00+00:00',
      produtos: { nome: 'Panetone Trufado', peso: '750 g' },
      importacoes: { id: 4, criada_em: '2026-12-05T15:00:00+00:00', administradores: { usuario: 'admin' } },
    }] }]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    assert.deepEqual(await repos.precos.listarAprovados(), [{
      sku: 'panetone', nome: 'Panetone Trufado', peso: '750 g', precoCentavos: 8990, precoAnteriorCentavos: null,
      validoAte: '2026-12-31', atualizadoEm: '2026-12-05T15:00:00+00:00',
      importacaoId: 4, aprovadoPor: 'admin', aprovadoEm: '2026-12-05T15:00:00+00:00',
    }]);
    assert.equal(chamadas[0]?.metodo, 'GET');
    assert.equal(chamadas[0]?.url, `${URL_PROJETO}/rest/v1/precos_atuais?select=sku,preco_centavos,preco_anterior_centavos,valido_ate,atualizado_em,` +
      'produtos(nome,peso),importacoes(id,criada_em,administradores(usuario))&order=sku.asc');
  });

  it('sessão traz o administrador embutido', async () => {
    const { buscar } = fetchFalso([{ corpo: [{ administradores: { id: 7, usuario: 'admin' } }] }]);
    const repos = repositoriosSupabase({ url: URL_PROJETO, chaveSecreta: 'sb_secret_x', fetch: buscar });
    assert.deepEqual(await repos.sessoes.buscarAdministrador('a'.repeat(64), new Date()), { id: 7, usuario: 'admin' });
  });
});
