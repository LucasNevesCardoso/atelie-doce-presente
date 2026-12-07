// Texto claro (issue #26): expressões proibidas e dados [A CONFIRMAR] que travam o build de produção.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
// @ts-expect-error módulo .mjs sem tipos
import { textoProibido, pendencias, semDescricoesDaMarca } from '../scripts/comum.mjs';

const nomes = (t: string) => textoProibido(t).map((a: { nome: string }) => a.nome);

describe('textoProibido', () => {
  it('pega cada expressão da lista mínima da issue', () => {
    const frases = ['Eu monto e embrulho', 'presentes montados à mão', 'Do pedido à entrega', 'Por dentro do presente',
      'Chocolate que vira presente', 'Feito com carinho', 'para momentos especiais', 'a magia do Natal',
      'loja oficial', 'um momento especial', 'montamos e embrulhamos', 'monto&nbsp;e embrulho', 'feito com carinho', 'frete grátis', 'sorteio de Natal'];
    for (const f of frases) assert.ok(nomes(f).length, f);
  });
  it('não reprova texto funcional', () => {
    assert.deepEqual(nomes('Adicionar ao pedido. Pedir pelo WhatsApp. Revendedora autorizada Cacau Show. Ficha do produto.'), []);
  });
});

describe('pendencias', () => {
  it('lista o caminho de cada [A CONFIRMAR: ...]', () => {
    const d = { a: 'ok', b: '[A CONFIRMAR: x]', c: { d: ['ok', 'tem [A CONFIRMAR: y] aqui'] } };
    assert.deepEqual(pendencias(d), ['b', 'c.d[1]']);
  });
  it('dados sem pendência: lista vazia', () => {
    assert.deepEqual(pendencias({ a: 'ok', b: [1, null, { c: 'ok' }] }), []);
  });
  it('dados/loja.json não inventa avaliação', () => {
    const loja = JSON.parse(readFileSync(new URL('../dados/loja.json', import.meta.url), 'utf8'));
    assert.deepEqual(loja.avaliacoes, []);
  });
});

describe('exceção D1: só a descrição copiada da marca', () => {
  const desc = 'A escolha perfeita para um momento especial.';
  it('a descrição da marca (crua, em JSON ou em HTML) não reprova', () => {
    const t = `<p>${desc}</p><script>{"descricao":${JSON.stringify(desc)}}</script>`;
    assert.deepEqual(nomes(semDescricoesDaMarca(t, [desc])), []);
  });
  it('o mesmo termo em texto próprio reprova', () => {
    const t = `<p>${desc}</p><h2>Presentes para um momento especial</h2>`;
    assert.deepEqual(nomes(semDescricoesDaMarca(t, [desc])), ['"momentos especiais"']);
  });
});
