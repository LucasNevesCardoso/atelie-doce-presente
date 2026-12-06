import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analisarImportacao } from '../../src/aplicacao/analisar-importacao.ts';
import { decodificarTexto, lerPlanilhaDePrecos, linhasDaTabela, MAXIMO_LINHAS } from '../../src/aplicacao/planilha-precos.ts';
import type { Catalogo, PrecoGravado } from '../../src/aplicacao/portas.ts';
import { detectarDelimitador, lerCsv } from '../../src/compartilhado/csv.ts';
import { ErroValidacao } from '../../src/dominio/erros.ts';
import { catalogoDeTeste } from '../apoio.ts';

const csv = (texto: string) => new TextEncoder().encode(texto);

describe('lerCsv', () => {
  it('lê vírgula, aspas, aspas escapadas e CRLF', () => {
    assert.deepEqual(lerCsv('a,b\r\n"x, y","diz ""oi"""'), [['a', 'b'], ['x, y', 'diz "oi"']]);
  });
  it('detecta ponto e vírgula (Excel em português) e remove BOM', () => {
    assert.deepEqual(lerCsv('﻿sku;preco\nabc;89,90'), [['sku', 'preco'], ['abc', '89,90']]);
    assert.equal(detectarDelimitador('a;b;c'), ';');
    assert.equal(detectarDelimitador('a,b'), ',');
  });
  it('aceita quebra de linha dentro de aspas', () => {
    assert.deepEqual(lerCsv('a\n"linha\ncom quebra"'), [['a'], ['linha\ncom quebra']]);
  });
  it('recusa aspas sem fechar', () => {
    assert.throws(() => lerCsv('a,"b\n'), ErroValidacao);
  });
});

describe('decodificarTexto', () => {
  it('lê UTF-8 e cai para Windows-1252 (CSV salvo pelo Excel)', () => {
    assert.equal(decodificarTexto(csv('preço')), 'preço');
    assert.equal(decodificarTexto(new Uint8Array([0x70, 0x72, 0x65, 0xe7, 0x6f])), 'preço');
  });
});

describe('lerPlanilhaDePrecos (CSV)', () => {
  it('aceita cabeçalhos com acento, maiúsculas e apelidos', () => {
    const [linha] = lerPlanilhaDePrecos(csv('Código;Nome;Peso;Preço de venda;Válido até\nTRUFA-1;Trufa;30 g;R$ 4,90;31/12/2026\n'));
    assert.deepEqual(linha, { numero: 2, codigo: 'trufa-1', nome: 'Trufa', peso: '30 g', preco: 'R$ 4,90', validade: '31/12/2026' });
  });
  it('aceita a coluna antiga "sku" como código', () => {
    assert.equal(lerPlanilhaDePrecos(csv('sku,preco\nA,10\n'))[0]?.codigo, 'a');
  });
  it('numera as linhas como no arquivo, mesmo com linhas em branco', () => {
    const linhas = lerPlanilhaDePrecos(csv('codigo;preco_venda\na;1\n\n;\nb;2\n'));
    assert.deepEqual(linhas.map((l) => l.numero), [2, 5]);
  });
  it('exige código e preço no cabeçalho', () => {
    assert.throws(() => lerPlanilhaDePrecos(csv('produto,preco\nx,1\n')), /codigo/);
    assert.throws(() => lerPlanilhaDePrecos(csv('codigo,produto\nx,y\n')), /preco_venda/);
  });
  it('recusa planilha vazia, só cabeçalho ou grande demais', () => {
    assert.throws(() => lerPlanilhaDePrecos(csv('')), /vazia/);
    assert.throws(() => lerPlanilhaDePrecos(csv('codigo,preco\n')), /nenhuma linha/);
    const tabela = [['codigo', 'preco'], ...Array.from({ length: MAXIMO_LINHAS + 1 }, (_, i) => [`s${i}`, '1'])];
    assert.throws(() => linhasDaTabela(tabela), /passa de/);
  });
});

describe('analisarImportacao (validação por código)', () => {
  const catalogo: Catalogo = catalogoDeTeste([
    { sku: 'a', nome: 'Produto A', peso: '100 g' },
    { sku: 'b', nome: 'Produto B', peso: '200 g' },
    { sku: 'c', nome: 'Produto C', peso: '300 g' },
    { sku: 'd', nome: 'Produto D', peso: '' },
  ]);
  const atuais = new Map<string, PrecoGravado>([
    ['b', { centavos: 8990, anteriorCentavos: null, validoAte: null }],
    ['c', { centavos: 5000, anteriorCentavos: null, validoAte: '2026-12-31' }],
    ['d', { centavos: 7990, anteriorCentavos: 8990, validoAte: null }],
  ]);
  const analisar = (texto: string) =>
    analisarImportacao(lerPlanilhaDePrecos(csv(texto)), { catalogo, hoje: '2026-12-05', atuais });

  it('classifica novo, baixa, alta e igual e calcula o riscado', () => {
    const r = analisar('codigo;preco_venda\na;10,00\nb;79,90\nc;55,00\nd;79,90\n');
    assert.equal(r.valida, true);
    assert.deepEqual(r.resumo, { total: 4, novos: 1, baixas: 1, altas: 1, iguais: 1, ignoradas: 0, comErro: 0 });
    const [a, b, c, d] = r.linhas;
    assert.equal(a?.variacao, 'novo');
    assert.equal(a?.precoRiscadoCentavos, null);
    assert.equal(b?.variacao, 'baixa');
    assert.equal(b?.precoRiscadoCentavos, 8990);
    assert.equal(b?.descontoPct, 11);
    assert.equal(c?.variacao, 'alta');
    assert.equal(c?.precoRiscadoCentavos, null);
    assert.equal(d?.variacao, 'igual');
    assert.equal(d?.precoRiscadoCentavos, 8990);
    assert.equal(r.aGravar.length, 4);
    assert.equal(r.aGravar.find((g) => g.sku === 'b')?.precoEsperadoCentavos, 8990);
    assert.equal(r.aGravar.find((g) => g.sku === 'a')?.precoEsperadoCentavos, null);
  });

  it('nome e peso gravados vêm do catálogo, não do que foi digitado', () => {
    const r = analisar('codigo;produto;peso;preco\na;produto a;999 kg;10\n');
    assert.equal(r.valida, true);
    assert.equal(r.aGravar[0]?.nome, 'Produto A');
    assert.equal(r.aGravar[0]?.peso, '100 g');
  });

  it('nome que não bate com o código barra a linha (linha trocada)', () => {
    const r = analisar('codigo;produto;preco\na;Produto B;10\n');
    assert.equal(r.valida, false);
    assert.match(r.linhas[0]!.erros[0]!, /o código é de "Produto A"/);
  });

  it('preço em branco: linha mantida, sem erro e sem gravar', () => {
    const r = analisar('codigo;preco_venda\na;\nb;79,90\n');
    assert.equal(r.valida, true);
    assert.equal(r.linhas[0]?.ignorada, true);
    assert.equal(r.resumo.ignoradas, 1);
    assert.deepEqual(r.aGravar.map((g) => g.sku), ['b']);
  });

  it('aponta cada erro e não deixa nada para gravar (tudo ou nada)', () => {
    const r = analisar([
      'codigo;preco;validade',
      'a;10;',
      ';10;',
      'zzz;10;',
      'b;abc;',
      'c;;31/12/2026',
      'd;30;31/02/2027',
      'a;10;01/12/2026',
    ].join('\n'));
    assert.equal(r.valida, false);
    assert.equal(r.aGravar.length, 0);
    const erros = r.linhas.map((l) => l.erros.join(' | '));
    assert.match(erros[0]!, /código repetido/);
    assert.match(erros[1]!, /código vazio/);
    assert.match(erros[2]!, /"zzz" não existe no catálogo/);
    assert.match(erros[3]!, /preço inválido/);
    assert.match(erros[4]!, /validade preenchida sem preço/);
    assert.match(erros[5]!, /validade inválida/);
    assert.match(erros[6]!, /código repetido/);
    assert.match(erros[6]!, /já passou/);
    assert.equal(r.resumo.comErro, 7);
  });

  it('preço gravado já vencido não vira riscado: o novo entra como novo', () => {
    const r = analisarImportacao(lerPlanilhaDePrecos(csv('codigo,preco\nb,50\n')), {
      catalogo, hoje: '2026-12-05',
      atuais: new Map([['b', { centavos: 8990, anteriorCentavos: null, validoAte: '2026-12-04' }]]),
    });
    assert.equal(r.linhas[0]?.variacao, 'novo');
    assert.equal(r.linhas[0]?.precoRiscadoCentavos, null);
    assert.equal(r.aGravar[0]?.precoEsperadoCentavos, 8990, 'a trava de concorrência usa o valor gravado');
  });

  it('sem catálogo ativo aceita qualquer código', () => {
    const r = analisarImportacao(lerPlanilhaDePrecos(csv('codigo,preco\nnovo-codigo,10\n')), {
      catalogo: catalogoDeTeste([], false), hoje: '2026-12-05', atuais: new Map(),
    });
    assert.equal(r.valida, true);
  });
});
