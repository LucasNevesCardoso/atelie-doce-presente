// Texto dos dados (nome, peso, cor) nunca vira HTML: escapes no build e no navegador.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { escapar, jsonParaScript, letras, palavras } from '../src/scripts/html.ts';
import { svgCaixa, type Produto } from '../src/scripts/arte.ts';

const MAU = `Caixa </script><img src=x onerror="alert(1)"> & 'aspas'`;

describe('escapar', () => {
  it('troca & < > " \'', () => {
    assert.equal(escapar(`a & <b> "c" 'd'`), 'a &amp; &lt;b&gt; &quot;c&quot; &#39;d&#39;');
  });
});

describe('letras / palavras', () => {
  it('mantém a estrutura de spans para texto normal', () => {
    assert.equal(palavras('Pedido com'), '<span class="pal">Pedido</span> <span class="pal">com</span>');
    assert.equal(letras('Oi'), '<span class="w"><span class="l">O</span><span class="l">i</span></span>');
  });
  it('não deixa passar tag nem atributo', () => {
    for (const html of [palavras(MAU), letras(MAU)]) {
      assert.doesNotMatch(html, /<(?!\/?span[ >])/);
      assert.doesNotMatch(html, /onerror="/);
    }
  });
});

describe('jsonParaScript', () => {
  it('um nome com </script> não fecha o bloco e o JSON continua igual', () => {
    const dados = { produtos: [{ nome: MAU }] };
    const s = jsonParaScript(dados);
    assert.doesNotMatch(s, /</);
    assert.deepEqual(JSON.parse(s), dados);
  });
});

describe('svgCaixa', () => {
  const p: Produto = {
    sku: 'x', nome: MAU, curto: MAU, peso: '100g"><script>', linha: 'l', ocasioes: [],
    destaque: 0, cor: '#7e1f28"/><script>', foto: null, descricao: '', preco: null,
  };
  it('nome, peso e cor entram escapados', () => {
    const svg = svgCaixa(p);
    assert.doesNotMatch(svg, /<script|<img|<\/script/i);
    assert.doesNotMatch(svg, /onerror="/);
  });
});
