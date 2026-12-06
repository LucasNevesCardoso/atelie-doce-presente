import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { baseDaApi } from '../src/rota.ts';

describe('baseDaApi: a API fica ao lado da página do painel, sem endereço fixo no código', () => {
  it('a partir da pasta do painel', () => {
    assert.equal(baseDaApi('/QualquerEndereco123/'), '/QualquerEndereco123/api/');
    assert.equal(baseDaApi('/QualquerEndereco123/index.html'), '/QualquerEndereco123/api/');
  });

  it('funciona em qualquer profundidade', () => {
    assert.equal(baseDaApi('/a/b/'), '/a/b/api/');
    assert.equal(baseDaApi('/'), '/api/');
  });
});
