// Variáveis de build da publicação: endereço do site (canonical, Open Graph), indexação e API de preços.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error módulo .mjs sem tipos
import { configPublicacao } from '../scripts/comum.mjs';

describe('configPublicacao', () => {
  it('sem variáveis (prévia): noindex, sem URL e sem chamada de preços', () => {
    const { publicacao, erros } = configPublicacao({});
    assert.deepEqual(publicacao, { url: '', indexar: false, apiPrecos: '' });
    assert.deepEqual(erros, []);
  });

  it('produção: indexa só com ADP_INDEXAR=1 e endereço https', () => {
    const { publicacao, erros } = configPublicacao({ ADP_SITE_URL: 'https://exemplo.com.br/', ADP_INDEXAR: '1', ADP_API_PRECOS: 'https://api.exemplo.com.br' });
    assert.deepEqual(publicacao, { url: 'https://exemplo.com.br', indexar: true, apiPrecos: 'https://api.exemplo.com.br' });
    assert.deepEqual(erros, []);
  });

  it('ADP_SITE_URL sem ADP_INDEXAR continua noindex (prévia com tags)', () => {
    assert.equal(configPublicacao({ ADP_SITE_URL: 'https://previa.exemplo.site' }).publicacao.indexar, false);
  });

  it('ADP_INDEXAR=1 sem endereço do site é erro (não publica indexável sem canonical)', () => {
    const { publicacao, erros } = configPublicacao({ ADP_INDEXAR: '1' });
    assert.equal(publicacao.indexar, false);
    assert.equal(erros.length, 1);
  });

  it('endereço que não é https (ou tem usuário, busca ou âncora) é erro', () => {
    for (const v of ['http://exemplo.com.br', 'javascript:alert(1)', 'exemplo.com.br', 'https://u:s@exemplo.com.br', 'https://exemplo.com.br/?x=1', 'https://exemplo.com.br/#a']) {
      const r = configPublicacao({ ADP_SITE_URL: v, ADP_API_PRECOS: v });
      assert.equal(r.erros.length, 2, v);
      assert.deepEqual(r.publicacao, { url: '', indexar: false, apiPrecos: '' }, v);
    }
  });

  it('API local (http://localhost ou 127.0.0.1) vale para teste no computador', () => {
    assert.equal(configPublicacao({ ADP_API_PRECOS: 'http://127.0.0.1:8787/' }).publicacao.apiPrecos, 'http://127.0.0.1:8787');
    assert.equal(configPublicacao({ ADP_API_PRECOS: 'http://localhost:8787' }).publicacao.apiPrecos, 'http://localhost:8787');
  });
});
