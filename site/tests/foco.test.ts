// Gaveta do pedido (diálogo modal): Tab e Shift+Tab dão a volta e nunca saem da folha (WCAG 2.1.2 e 2.4.3).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { destinoTab } from '../src/scripts/foco.ts';

const lista = ['fechar', 'menos', 'mais', 'combinar', 'enviar'];
const [fechar, menos, mais, , enviar] = lista;

describe('destinoTab', () => {
  it('Tab no último volta ao primeiro; Shift+Tab no primeiro vai ao último', () => {
    assert.equal(destinoTab(lista, enviar, false), fechar);
    assert.equal(destinoTab(lista, fechar, true), enviar);
  });
  it('no meio da lista deixa o navegador seguir a ordem normal', () => {
    assert.equal(destinoTab(lista, menos, false), null);
    assert.equal(destinoTab(lista, mais, true), null);
  });
  it('foco fora da folha (body ou página por trás) volta para dentro', () => {
    assert.equal(destinoTab(lista, null, false), fechar);
    assert.equal(destinoTab(lista, 'link-da-pagina', false), fechar);
    assert.equal(destinoTab(lista, 'link-da-pagina', true), enviar);
  });
  it('com um só elemento, Tab e Shift+Tab ficam nele', () => {
    assert.equal(destinoTab([fechar], fechar, false), fechar);
    assert.equal(destinoTab([fechar], fechar, true), fechar);
  });
});
