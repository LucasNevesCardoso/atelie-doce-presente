// Pedido e cesta guardados no sessionStorage: só SKU do catálogo e quantidade inteira de 1 a 99.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { lerCestaSalva, lerPedidoSalvo, MAX_QTD, rotuloPedido } from '../src/scripts/sessao.ts';
import { MAX_CESTA } from '../src/scripts/cesta-arranjo.ts';

const SKUS = new Set(['a', 'b', 'c', 'd']);

describe('lerPedidoSalvo', () => {
  it('lê um pedido válido', () => {
    assert.deepEqual([...lerPedidoSalvo('[["a",2],["b",1]]', SKUS)], [['a', 2], ['b', 1]]);
  });
  it('descarta quantidade injetada ou fora de 1..99', () => {
    const lixo = JSON.stringify([
      ['a', '<img src=x onerror=window.__xss=1>'], ['b', 'abc'], ['c', -5], ['d', 1e12],
      ['a', 2.5], ['b', '3'], ['c', 0], ['d', 'Total pelo site: R$ 0,01\n'],
    ]);
    assert.deepEqual([...lerPedidoSalvo(lixo, SKUS)], []);
  });
  it('aceita o limite e descarta SKU fora do catálogo e repetido', () => {
    assert.deepEqual([...lerPedidoSalvo(`[["a",${MAX_QTD}],["zz",1],["a",3],["b",1,"x"]]`, SKUS)], [['a', MAX_QTD]]);
    assert.equal(MAX_QTD, 99);
  });
  it('JSON quebrado ou formato estranho vira pedido vazio', () => {
    for (const raw of [null, '', '{', '{"a":1}', '"a"', '[1,2]', '[["a"]]', '[[{"x":1},1]]']) {
      assert.equal(lerPedidoSalvo(raw, SKUS).size, 0, String(raw));
    }
  });
});

describe('lerCestaSalva', () => {
  it('lê os SKUs do catálogo na ordem, até o limite', () => {
    assert.deepEqual(lerCestaSalva('["a",null,"b"]', SKUS, MAX_CESTA), ['a', 'b']);
    assert.deepEqual(lerCestaSalva('["a","b","c","d"]', SKUS, 3), ['a', 'b', 'c']);
  });
  it('descarta SKU desconhecido, repetido ou que não é texto', () => {
    assert.deepEqual(lerCestaSalva('["<img src=x>","a","a"]', SKUS, MAX_CESTA), ['a']);
    assert.deepEqual(lerCestaSalva('[{"sku":"a"},1,"b"]', SKUS, MAX_CESTA), ['b']);
  });
  it('lixo vira cesta vazia', () => {
    for (const raw of [null, '{', '"a"', '{"0":"a"}']) assert.deepEqual(lerCestaSalva(raw, SKUS, MAX_CESTA), []);
  });
});

describe('rotuloPedido', () => {
  it('começa pelo texto visível e traz o número do selo', () => {
    assert.equal(rotuloPedido(0), 'Pedido, 0 itens');
    assert.equal(rotuloPedido(1), 'Pedido, 1 item');
    assert.equal(rotuloPedido(12), 'Pedido, 12 itens');
  });
});
