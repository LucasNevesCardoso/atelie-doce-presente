import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatarReais, lerPrecoEmCentavos, PRECO_MAXIMO_CENTAVOS } from '../../src/dominio/dinheiro.ts';
import { ErroValidacao } from '../../src/dominio/erros.ts';
import { atualizarPreco, descontoPercentual } from '../../src/dominio/regra-preco.ts';
import { estaVigente, hojeNoFuso, lerValidade } from '../../src/dominio/validade.ts';

describe('lerPrecoEmCentavos', () => {
  const casos: Array<[string, number]> = [
    ['89,90', 8990], ['R$ 89,90', 8990], ['r$89,9', 8990], [' 89 ', 8900], ['1.299,90', 129990],
    ['1,299.90', 129990], ['89.9', 8990], ['89.90', 8990], ['1.299', 129900], ['0,01', 1], ['1,5', 150],
  ];
  for (const [texto, esperado] of casos) {
    it(`"${texto}" → ${esperado}`, () => assert.equal(lerPrecoEmCentavos(texto), esperado));
  }

  for (const invalido of ['', 'abc', '89,', '89,999', '-10', '1.29,90', '12.34.5', '0', '0,00', '8 9,90x']) {
    it(`recusa "${invalido}"`, () => assert.throws(() => lerPrecoEmCentavos(invalido), ErroValidacao));
  }

  it('recusa preço acima do teto', () => {
    assert.throws(() => lerPrecoEmCentavos('10.000,01'), /alto demais/);
    assert.equal(lerPrecoEmCentavos('10.000,00'), PRECO_MAXIMO_CENTAVOS);
  });
});

describe('formatarReais', () => {
  it('formata com milhar e centavos', () => {
    assert.equal(formatarReais(8990), 'R$ 89,90');
    assert.equal(formatarReais(129990), 'R$ 1.299,90');
    assert.equal(formatarReais(7), 'R$ 0,07');
  });
});

describe('regra de preço', () => {
  it('primeiro preço: novo, sem riscado', () => {
    assert.deepEqual(atualizarPreco(null, 8990), { centavos: 8990, anteriorCentavos: null, variacao: 'novo' });
  });

  it('preço baixou: o vigente vira o riscado', () => {
    assert.deepEqual(atualizarPreco({ centavos: 8990, anteriorCentavos: null }, 7990),
      { centavos: 7990, anteriorCentavos: 8990, variacao: 'baixa' });
  });

  it('baixou de novo: o riscado passa a ser o último preço vigente', () => {
    assert.deepEqual(atualizarPreco({ centavos: 7990, anteriorCentavos: 8990 }, 6990),
      { centavos: 6990, anteriorCentavos: 7990, variacao: 'baixa' });
  });

  it('preço subiu: só troca o valor e some o riscado', () => {
    assert.deepEqual(atualizarPreco({ centavos: 7990, anteriorCentavos: 8990 }, 9990),
      { centavos: 9990, anteriorCentavos: null, variacao: 'alta' });
  });

  it('subiu mas ficou abaixo do antigo riscado: ainda assim só atualiza', () => {
    assert.deepEqual(atualizarPreco({ centavos: 7990, anteriorCentavos: 8990 }, 8490),
      { centavos: 8490, anteriorCentavos: null, variacao: 'alta' });
  });

  it('mesmo preço: mantém o desconto que já estava no ar', () => {
    assert.deepEqual(atualizarPreco({ centavos: 7990, anteriorCentavos: 8990 }, 7990),
      { centavos: 7990, anteriorCentavos: 8990, variacao: 'igual' });
  });

  it('desconto percentual arredonda para baixo (nunca promete mais do que dá)', () => {
    assert.equal(descontoPercentual(8990, 7990), 11);
    assert.equal(descontoPercentual(10000, 5000), 50);
    assert.equal(descontoPercentual(10000, 9950), 0);
    assert.equal(descontoPercentual(null, 7990), 0);
    assert.equal(descontoPercentual(7990, 8990), 0);
  });
});

describe('validade', () => {
  it('aceita vazio, ISO e dd/mm/aaaa', () => {
    assert.equal(lerValidade(''), null);
    assert.equal(lerValidade('  '), null);
    assert.equal(lerValidade('2026-12-31'), '2026-12-31');
    assert.equal(lerValidade('31/12/2026'), '2026-12-31');
    assert.equal(lerValidade('5/1/2027'), '2027-01-05');
  });

  for (const invalida of ['31/02/2026', '2026-13-01', 'amanhã', '2026/12/31', '29/02/2027']) {
    it(`recusa "${invalida}"`, () => assert.throws(() => lerValidade(invalida), ErroValidacao));
  }

  it('hoje no fuso da loja (não no UTC do servidor)', () => {
    // 01:30 UTC do dia 6 ainda é dia 5 em São Paulo
    assert.equal(hojeNoFuso('America/Sao_Paulo', new Date('2026-12-06T01:30:00Z')), '2026-12-05');
  });

  it('vigente até o fim do último dia', () => {
    assert.equal(estaVigente(null, '2026-12-05'), true);
    assert.equal(estaVigente('2026-12-05', '2026-12-05'), true);
    assert.equal(estaVigente('2026-12-04', '2026-12-05'), false);
  });
});
