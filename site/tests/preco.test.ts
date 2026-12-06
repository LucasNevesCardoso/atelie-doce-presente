import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { aplicarPrecos, buscarPrecos, lerRespostaPrecos, precoHtml, precoTexto, reais, type ComPreco } from '../src/scripts/preco.ts';

const produto = (sku: string, preco: number | null = null): ComPreco => ({ sku, preco });

describe('reais', () => {
  it('formata valores em reais sem erro de arredondamento', () => {
    assert.equal(reais(89.9), 'R$ 89,90');
    assert.equal(reais(1299.9), 'R$ 1.299,90');
    assert.equal(reais(0.1 + 0.2), 'R$ 0,30');
  });
});

describe('precoHtml / precoTexto', () => {
  it('sem preço: consulte', () => {
    assert.equal(precoHtml(produto('a')), 'preço: consulte');
    assert.equal(precoTexto(produto('a'), 'consulte'), 'consulte');
  });
  it('preço normal: só o valor', () => {
    assert.equal(precoHtml({ sku: 'a', preco: 89.9, precoAnterior: null }), '<span class="agora">R$ 89,90</span>');
    assert.equal(precoTexto({ sku: 'a', preco: 89.9 }), 'R$ 89,90');
  });
  it('preço que baixou: antigo riscado, novo em destaque e selo', () => {
    const p = { sku: 'a', preco: 79.9, precoAnterior: 89.9, descontoPct: 11 };
    const html = precoHtml(p);
    assert.match(html, /<s class="antes"[^>]*>R\$ 89,90<\/s>/);
    assert.match(html, /<strong class="agora destaque">R\$ 79,90<\/strong>/);
    assert.match(html, /<em class="off">−11%<\/em>/);
    assert.equal(precoTexto(p), 'de R$ 89,90 por R$ 79,90');
  });
  it('anterior menor ou igual ao atual não vira desconto', () => {
    assert.equal(precoHtml({ sku: 'a', preco: 89.9, precoAnterior: 79.9, descontoPct: 0 }), '<span class="agora">R$ 89,90</span>');
  });
});

describe('lerRespostaPrecos', () => {
  it('aceita só itens no formato certo', () => {
    const lista = lerRespostaPrecos({
      precos: [
        { sku: 'ok', precoCentavos: 8990, precoAnteriorCentavos: null, descontoPct: 0 },
        { sku: 'quebrado', precoCentavos: '89,90', precoAnteriorCentavos: null, descontoPct: 0 },
        { sku: 'negativo', precoCentavos: -1, precoAnteriorCentavos: null, descontoPct: 0 },
        null,
      ],
    });
    assert.deepEqual(lista.map((p) => p.sku), ['ok']);
  });
  it('resposta estranha vira lista vazia', () => {
    assert.deepEqual(lerRespostaPrecos(null), []);
    assert.deepEqual(lerRespostaPrecos({ precos: 'x' }), []);
  });
});

describe('aplicarPrecos', () => {
  it('converte centavos em reais e só mexe nos produtos que vieram', () => {
    const a = produto('Trufa-1'), b = produto('b', 50);
    const n = aplicarPrecos([a, b], [{ sku: 'trufa-1', precoCentavos: 7990, precoAnteriorCentavos: 8990, descontoPct: 11 }]);
    assert.equal(n, 1);
    assert.deepEqual(a, { sku: 'Trufa-1', preco: 79.9, precoAnterior: 89.9, descontoPct: 11 });
    assert.deepEqual(b, { sku: 'b', preco: 50 });
  });
});

describe('buscarPrecos', () => {
  const resposta = (status: number, corpo: unknown) =>
    (async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch;

  it('lê a lista da API', async () => {
    let url = '';
    const buscar = (async (u: string) => { url = u; return new Response(JSON.stringify({ precos: [{ sku: 'a', precoCentavos: 100, precoAnteriorCentavos: null, descontoPct: 0 }] })); }) as unknown as typeof fetch;
    const lista = await buscarPrecos('https://api.exemplo.com/', buscar);
    assert.equal(url, 'https://api.exemplo.com/api/precos');
    assert.equal(lista.length, 1);
  });
  it('falha em silêncio (404, rede fora, JSON inválido)', async () => {
    const base = 'https://api.exemplo.com';
    assert.deepEqual(await buscarPrecos(base, resposta(404, {})), []);
    assert.deepEqual(await buscarPrecos(base, (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch), []);
    assert.deepEqual(await buscarPrecos(base, (async () => new Response('<html>')) as unknown as typeof fetch), []);
  });
  it('sem API configurada no build: não faz nenhuma chamada', async () => {
    let chamadas = 0;
    const buscar = (async () => { chamadas++; return new Response('{}'); }) as unknown as typeof fetch;
    assert.deepEqual(await buscarPrecos('', buscar), []);
    assert.equal(chamadas, 0);
  });
});
