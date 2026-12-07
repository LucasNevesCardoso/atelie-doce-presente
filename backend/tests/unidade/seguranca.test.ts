import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { criarLimiteTentativas } from '../../src/aplicacao/limite-tentativas.ts';
import { resolve } from 'node:path';
import { lerConfiguracao, PASTA_BACKEND } from '../../src/config.ts';
import { senhasScrypt, tokensAleatorios } from '../../src/infra/seguranca.ts';
import { relogioDeTeste, rotaDePainelAleatoria } from '../apoio.ts';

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
  const base = { ADMIN_USUARIO: 'admin', ADMIN_SENHA: 'senha-com-mais-de-12', BANCO: 'sqlite', PAINEL_ROTA: rotaDePainelAleatoria() };

  it('lê os padrões', () => {
    const c = lerConfiguracao(base);
    assert.equal(c.porta, 8787);
    assert.equal(c.host, '127.0.0.1');
    assert.equal(c.banco.tipo, 'sqlite');
    assert.equal(c.cookieSeguro, false);
  });
  it('PRECOS_CSV: ausente ou vazio = sem espelho; relativo parte da pasta backend/', () => {
    assert.equal(lerConfiguracao(base).precosCsv, null);
    assert.equal(lerConfiguracao({ ...base, PRECOS_CSV: '   ' }).precosCsv, null);
    assert.equal(lerConfiguracao({ ...base, PRECOS_CSV: '../dados/precos-aprovados.csv' }).precosCsv, resolve(PASTA_BACKEND, '../dados/precos-aprovados.csv'));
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
  it('captcha: as duas chaves juntas; obrigatório e com chaves reais em produção', () => {
    assert.equal(lerConfiguracao(base).captcha, null, 'local sem captcha é permitido');
    assert.throws(() => lerConfiguracao({ ...base, TURNSTILE_CHAVE_SITE: '0x4AAA' }), /TURNSTILE_CHAVE_SECRETA/);
    assert.throws(() => lerConfiguracao({ ...base, COOKIE_SEGURO: 'true' }), /exige captcha/);
    const teste = { TURNSTILE_CHAVE_SITE: '1x00000000000000000000AA', TURNSTILE_CHAVE_SECRETA: '1x0000000000000000000000000000000AA' };
    assert.equal(lerConfiguracao({ ...base, ...teste }).captcha?.chaveSite, '1x00000000000000000000AA', 'chave de teste vale localmente');
    assert.throws(() => lerConfiguracao({ ...base, ...teste, COOKIE_SEGURO: 'true' }), /chaves de teste/);
    const reais = { TURNSTILE_CHAVE_SITE: '0x4AAAAAAAreal', TURNSTILE_CHAVE_SECRETA: '0x4AAAAAAAsecreta' };
    const producao = lerConfiguracao({ ...base, ...reais, COOKIE_SEGURO: 'true' }).captcha;
    assert.equal(producao?.chaveSecreta, '0x4AAAAAAAsecreta');
    assert.equal(producao?.exigirAcao, true);
    assert.equal(lerConfiguracao({ ...base, ...teste }).captcha?.exigirAcao, false);
    assert.throws(() => lerConfiguracao({ ...base, TURNSTILE_CHAVE_SITE: '1X00000000000000000000AA', TURNSTILE_CHAVE_SECRETA: '1X0000000000000000000000000000000AA', COOKIE_SEGURO: 'true' }), /chaves de teste/);
  });

  it('COOKIE_SEGURO estrito: erro de digitação não desliga o captcha calado', () => {
    for (const valor of ['1', 'yes', 'on', '"true"', 'true # prod', 'verdadeiro']) {
      assert.throws(() => lerConfiguracao({ ...base, COOKIE_SEGURO: valor }), /COOKIE_SEGURO/, valor);
    }
    assert.throws(() => lerConfiguracao({ ...base, COOKIE_SEGURO: 'TRUE' }), /exige captcha/, 'TRUE conta como produção');
    assert.equal(lerConfiguracao({ ...base, COOKIE_SEGURO: ' False ' }).cookieSeguro, false);
  });

  it('PAINEL_ROTA: obrigatória e difícil de adivinhar', () => {
    assert.equal(lerConfiguracao(base).painelRota, base.PAINEL_ROTA);
    assert.equal(lerConfiguracao({ ...base, PAINEL_ROTA: ` ${base.PAINEL_ROTA} ` }).painelRota, base.PAINEL_ROTA);
    const { PAINEL_ROTA: _, ...semRota } = base;
    assert.throws(() => lerConfiguracao(semRota), /PAINEL_ROTA/);
    const forte = 'Q7x_k2Lm-9PzR4vT8wYc3NbH';
    assert.equal(lerConfiguracao({ ...base, PAINEL_ROTA: '/' + forte }).painelRota, '/' + forte, '24 caracteres variados bastam');
    const fracas = [
      '', '/', forte, `/${forte}/`, `/${forte.slice(1)}`, `/a/${forte}`, `/${forte}.html`, `/${forte} `.trim() + '?x=1',
      `/${'a'.repeat(30)}`, `/${'ab'.repeat(15)}`, '/painel-administrativo-1234', `/${'admin'}${forte}`, `/${'Admin'}${forte}`,
      `/${'api'}${forte}`, `/${'mas' + 'ter'}${forte}`, `/${forte}%2e`, `/${forte}ç`,
    ];
    for (const PAINEL_ROTA of fracas) {
      assert.throws(() => lerConfiguracao({ ...base, PAINEL_ROTA }), /PAINEL_ROTA/, `recusa: ${JSON.stringify(PAINEL_ROTA)}`);
    }
  });

  it('PAINEL_ROTA: a mensagem de erro nunca repete o valor', () => {
    const quase = '/painel-administrativo-1234';
    assert.throws(() => lerConfiguracao({ ...base, PAINEL_ROTA: quase }), (erro: Error) => !erro.message.includes(quase.slice(1)));
  });

  it('PROXY_CONFIAVEL: desligado por padrão; só "cloudflare" liga; o resto é erro', () => {
    assert.equal(lerConfiguracao(base).proxyConfiavel, 'nenhum');
    assert.equal(lerConfiguracao({ ...base, PROXY_CONFIAVEL: '' }).proxyConfiavel, 'nenhum');
    assert.equal(lerConfiguracao({ ...base, PROXY_CONFIAVEL: ' Cloudflare ' }).proxyConfiavel, 'cloudflare');
    for (const valor of ['true', 'nginx', 'cf', '*']) {
      assert.throws(() => lerConfiguracao({ ...base, PROXY_CONFIAVEL: valor }), /PROXY_CONFIAVEL/, valor);
    }
  });

  it('recusa banco desconhecido e porta inválida', () => {
    assert.throws(() => lerConfiguracao({ ...base, BANCO: 'mysql' }), /BANCO/);
    assert.throws(() => lerConfiguracao({ ...base, PORTA: '99999' }), /PORTA/);
  });
});
