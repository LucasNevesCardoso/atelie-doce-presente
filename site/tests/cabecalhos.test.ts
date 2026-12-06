import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { cabecalhosComApi, cabecalhosDoBuild, lerBlocoGeral, origemDaApi } from '../scripts/cabecalhos.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { configPublicacao } from '../scripts/comum.mjs';

const HEADERS = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const csp = (texto: string) => lerBlocoGeral(texto).get('content-security-policy') ?? '';

describe('public/_headers (Cloudflare Pages)', () => {
  const geral = lerBlocoGeral(HEADERS);

  it('traz os cabeçalhos de segurança para todas as páginas', () => {
    for (const nome of ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'referrer-policy',
      'permissions-policy', 'x-frame-options', 'cross-origin-opener-policy']) {
      assert.ok(geral.get(nome), nome);
    }
    assert.equal(geral.get('x-content-type-options'), 'nosniff');
    assert.equal(geral.get('x-frame-options'), 'DENY');
    assert.ok(Number(/max-age=(\d+)/.exec(geral.get('strict-transport-security') ?? '')?.[1]) >= 31536000);
    assert.doesNotMatch(geral.get('strict-transport-security') ?? '', /preload/, 'preload é difícil de desfazer: só com aprovação');
  });

  it('CSP: script só do próprio site, sem eval, sem iframe; imagem data: para o atlas e a arte em SVG', () => {
    const politica = csp(HEADERS);
    for (const diretiva of ["default-src 'self'", "script-src 'self';", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
      "font-src 'self'", "connect-src 'self';", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'"]) {
      assert.ok(politica.includes(diretiva), diretiva);
    }
    assert.doesNotMatch(politica, /unsafe-eval|\*|http:/);
  });
});

describe('origem da API de preços (ADP_API_PRECOS)', () => {
  it('vazia: sem API de fora', () => {
    assert.equal(origemDaApi(undefined), null);
    assert.equal(origemDaApi('  '), null);
  });

  it('aceita https e guarda só a origem', () => {
    assert.equal(origemDaApi('https://api.atelie.com.br'), 'https://api.atelie.com.br');
    assert.equal(origemDaApi('https://api.atelie.com.br/api/precos'), 'https://api.atelie.com.br');
    assert.equal(origemDaApi('https://atelie.com.br/backend/'), 'https://atelie.com.br');
    assert.equal(origemDaApi('https://API.Atelie.com.br:8443/'), 'https://api.atelie.com.br:8443');
  });

  it('http só no próprio computador', () => {
    assert.equal(origemDaApi('http://127.0.0.1:8787'), 'http://127.0.0.1:8787');
    assert.equal(origemDaApi('http://localhost:8787/api/precos'), 'http://localhost:8787');
  });

  it('recusa o que abriria a política', () => {
    for (const valor of ['http://api.atelie.com.br', 'https://a.com;script-src', "https://a.com; script-src 'unsafe-inline'",
      '*', 'https://*.atelie.com.br', 'javascript:alert(1)', 'data:text/html,x', 'api.atelie.com.br', 'ftp://a.com',
      // o site (scripts/comum.mjs) também recusa estes: as duas leituras não podem divergir
      'https://u:s@api.atelie.com.br', 'https://api.atelie.com.br/?x=1', 'https://api.atelie.com.br/#a', 'http://[::1]:8787']) {
      assert.throws(() => origemDaApi(valor), /ADP_API_PRECOS/, valor);
    }
  });
});

describe('cabecalhosComApi', () => {
  it('sem API, o arquivo fica igual', () => {
    assert.equal(cabecalhosComApi(HEADERS, ''), HEADERS);
  });

  it('com API, só o connect-src ganha a origem', () => {
    const novo = cabecalhosComApi(HEADERS, 'https://api.atelie.com.br/api/precos');
    assert.match(csp(novo), /connect-src 'self' https:\/\/api\.atelie\.com\.br;/);
    assert.equal(csp(novo).replace(" https://api.atelie.com.br", ''), csp(HEADERS));
    const [antes, depois] = [lerBlocoGeral(HEADERS), lerBlocoGeral(novo)];
    for (const [nome, valor] of antes) if (nome !== 'content-security-policy') assert.equal(depois.get(nome), valor, nome);
  });

  it('valor inválido derruba o build', () => {
    assert.throws(() => cabecalhosComApi(HEADERS, 'http://api.atelie.com.br'), /ADP_API_PRECOS/);
  });
});

describe('cabecalhosDoBuild: noindex fora de produção (I-e)', () => {
  const PRODUCAO = { ADP_INDEXAR: '1', ADP_SITE_URL: 'https://atelie.com.br' };
  const robots = (texto: string) => lerBlocoGeral(texto).get('x-robots-tag');

  it('public/_headers não traz X-Robots-Tag: quem decide é o build', () => {
    assert.equal(robots(HEADERS), undefined);
  });

  it('sem ADP_INDEXAR=1, o site todo (imagens incluídas) sai com noindex', () => {
    const novo = cabecalhosDoBuild(HEADERS, {});
    assert.equal(robots(novo), 'noindex');
    const [antes, depois] = [lerBlocoGeral(HEADERS), lerBlocoGeral(novo)];
    for (const [nome, valor] of antes) assert.equal(depois.get(nome), valor, nome);
    assert.equal(depois.size, antes.size + 1);
  });

  it('com ADP_INDEXAR=1 e ADP_SITE_URL, o arquivo fica igual (sem noindex)', () => {
    assert.equal(cabecalhosDoBuild(HEADERS, PRODUCAO), HEADERS);
  });

  it('segue a mesma regra do noindex do HTML (configPublicacao)', () => {
    for (const env of [{}, { ADP_INDEXAR: '1' }, { ADP_INDEXAR: 'sim', ADP_SITE_URL: 'https://atelie.com.br' }, { ADP_SITE_URL: 'https://atelie.com.br' }, PRODUCAO]) {
      const indexa = configPublicacao(env).publicacao.indexar;
      assert.equal(robots(cabecalhosDoBuild(HEADERS, env)), indexa ? undefined : 'noindex', JSON.stringify(env));
    }
  });

  it('junta com a origem da API e não repete a linha', () => {
    const novo = cabecalhosDoBuild(HEADERS, { ADP_API_PRECOS: 'https://api.atelie.com.br' });
    assert.match(csp(novo), /connect-src 'self' https:\/\/api\.atelie\.com\.br;/);
    assert.equal(robots(novo), 'noindex');
    assert.equal(cabecalhosDoBuild(novo, {}).match(/^\s+X-Robots-Tag:/gm)?.length, 1);
  });
});
