import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLimiteTentativas } from '../../src/aplicacao/limite-tentativas.ts';
import { lerConfiguracao } from '../../src/config.ts';
import { senhasScrypt, tokensAleatorios } from '../../src/infra/seguranca.ts';
import { relogioDeTeste } from '../apoio.ts';

describe('senhas (scrypt)', () => {
  it('gera hash com sal e confere', async () => {
    const a = await senhasScrypt.gerarHash('uma senha longa');
    const b = await senhasScrypt.gerarHash('uma senha longa');
    assert.notEqual(a, b, 'sal diferente a cada hash');
    assert.match(a, /^scrypt\$/);
    assert.doesNotMatch(a, /uma senha longa/);
    assert.equal(await senhasScrypt.conferir('uma senha longa', a), true);
    assert.equal(await senhasScrypt.conferir('outra senha', a), false);
  });
  it('hash corrompido não derruba o login, só nega', async () => {
    assert.equal(await senhasScrypt.conferir('x', 'lixo'), false);
    assert.equal(await senhasScrypt.conferir('x', 'scrypt$15$8$1$$'), false);
  });
});

describe('tokens de sessão', () => {
  it('256 bits aleatórios e hash SHA-256 estável', () => {
    const t = tokensAleatorios.gerar();
    assert.match(t, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(t, tokensAleatorios.gerar());
    assert.match(tokensAleatorios.hash(t), /^[0-9a-f]{64}$/);
    assert.equal(tokensAleatorios.hash(t), tokensAleatorios.hash(t));
  });
});

describe('limite de tentativas', () => {
  it('bloqueia na 5ª falha, conta o tempo e libera depois da janela', () => {
    const relogio = relogioDeTeste();
    const limite = criarLimiteTentativas({ maximoFalhas: 5, janelaMs: 60_000, relogio });
    for (let i = 0; i < 4; i++) limite.registrarFalha('ip:1');
    assert.equal(limite.segundosBloqueado('ip:1'), 0);
    limite.registrarFalha('ip:1');
    assert.ok(limite.segundosBloqueado('ip:1') > 0);
    assert.equal(limite.segundosBloqueado('ip:2'), 0, 'cada chave conta separado');
    relogio.avancar(61_000);
    assert.equal(limite.segundosBloqueado('ip:1'), 0);
  });
  it('limpar zera as falhas', () => {
    const limite = criarLimiteTentativas({ maximoFalhas: 2, janelaMs: 60_000, relogio: relogioDeTeste() });
    limite.registrarFalha('k');
    limite.limpar('k');
    limite.registrarFalha('k');
    assert.equal(limite.segundosBloqueado('k'), 0);
  });
});

describe('configuração (.env)', () => {
  const base = { ADMIN_USUARIO: 'admin', ADMIN_SENHA: 'senha-com-mais-de-12', BANCO: 'sqlite' };

  it('lê os padrões', () => {
    const c = lerConfiguracao(base);
    assert.equal(c.porta, 8787);
    assert.equal(c.host, '127.0.0.1');
    assert.equal(c.banco.tipo, 'sqlite');
    assert.equal(c.cookieSeguro, false);
  });
  it('exige senha longa e usuário', () => {
    assert.throws(() => lerConfiguracao({ ...base, ADMIN_SENHA: 'curta' }), /12\+/);
    assert.throws(() => lerConfiguracao({ ...base, ADMIN_USUARIO: '' }), /ADMIN_USUARIO/);
  });
  it('Supabase exige URL do projeto e chave secreta', () => {
    assert.throws(() => lerConfiguracao({ ...base, BANCO: 'supabase', SUPABASE_URL: 'http://exemplo.com', SUPABASE_CHAVE_SECRETA: 'x' }), /SUPABASE_URL/);
    assert.throws(() => lerConfiguracao({ ...base, BANCO: 'supabase', SUPABASE_URL: 'https://abc.supabase.co' }), /SUPABASE_CHAVE_SECRETA/);
    const c = lerConfiguracao({ ...base, BANCO: 'supabase', SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_CHAVE_SECRETA: 'sb_secret_x' });
    assert.equal(c.banco.tipo, 'supabase');
  });
  it('recusa banco desconhecido e porta inválida', () => {
    assert.throws(() => lerConfiguracao({ ...base, BANCO: 'mysql' }), /BANCO/);
    assert.throws(() => lerConfiguracao({ ...base, PORTA: '99999' }), /PORTA/);
  });
});
