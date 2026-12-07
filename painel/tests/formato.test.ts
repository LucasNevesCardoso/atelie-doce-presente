import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { avisosDaImportacao, dataCurta, dataHora, paraBase64, precoExibido, reais, rotuloDaLinha, temOQueImportar, textoDoResumo } from '../src/formato.ts';

describe('reais', () => {
  it('formata centavos com milhar e vírgula', () => {
    assert.equal(reais(8990), 'R$ 89,90');
    assert.equal(reais(129990), 'R$ 1.299,90');
    assert.equal(reais(5), 'R$ 0,05');
    assert.equal(reais(100000000), 'R$ 1.000.000,00');
  });
});

describe('datas', () => {
  it('converte data ISO para dd/mm/aaaa', () => {
    assert.equal(dataCurta('2026-12-31'), '31/12/2026');
    assert.equal(dataCurta(null), 'sem validade');
  });
  it('mostra data e hora no fuso de São Paulo', () => {
    assert.equal(dataHora('2026-12-05T15:30:00.000Z'), '05/12/2026 12:30');
  });
  it('devolve o texto original quando a data é inválida', () => {
    assert.equal(dataHora('ontem'), 'ontem');
  });
});

describe('precoExibido', () => {
  it('baixa: antigo riscado, novo e selo de desconto', () => {
    assert.deepEqual(precoExibido(7990, 8990, 11), { riscado: 'R$ 89,90', atual: 'R$ 79,90', desconto: '−11%' });
  });
  it('sem preço anterior: só o valor', () => {
    assert.deepEqual(precoExibido(8990, null, 0), { riscado: null, atual: 'R$ 89,90', desconto: null });
  });
  it('ignora anterior que não é maior que o atual', () => {
    assert.deepEqual(precoExibido(8990, 8990, 0), { riscado: null, atual: 'R$ 89,90', desconto: null });
  });
  it('desconto menor que 1% mantém o riscado sem selo', () => {
    assert.deepEqual(precoExibido(9950, 10000, 0), { riscado: 'R$ 100,00', atual: 'R$ 99,50', desconto: null });
  });
});

describe('rotuloDaLinha', () => {
  it('traduz cada variação', () => {
    assert.equal(rotuloDaLinha({ variacao: 'novo', erros: [], ignorada: false }).texto, 'Novo');
    assert.equal(rotuloDaLinha({ variacao: 'baixa', erros: [], ignorada: false }).texto, 'Baixou');
    assert.equal(rotuloDaLinha({ variacao: 'alta', erros: [], ignorada: false }).texto, 'Subiu');
    assert.equal(rotuloDaLinha({ variacao: 'igual', erros: [], ignorada: false }).texto, 'Igual');
  });
  it('erro tem prioridade', () => {
    assert.equal(rotuloDaLinha({ variacao: null, erros: ['código vazio'], ignorada: false }).classe, 'tag-erro');
  });
  it('preço em branco aparece como mantido', () => {
    assert.equal(rotuloDaLinha({ variacao: null, erros: [], ignorada: true }).texto, 'Mantido');
  });
});

describe('textoDoResumo', () => {
  it('lista só o que aconteceu', () => {
    assert.equal(
      textoDoResumo({ total: 5, novos: 1, baixas: 2, altas: 0, iguais: 1, ignoradas: 1, comErro: 0 }),
      '5 linha(s) · 1 novo(s) · 2 com desconto · 1 sem mudança · 1 em branco (mantidos)',
    );
  });
});

describe('temOQueImportar', () => {
  const resumo = { total: 3, novos: 0, baixas: 0, altas: 0, iguais: 0, ignoradas: 3, comErro: 0 };
  it('planilha só com preços em branco não libera o botão', () => {
    assert.equal(temOQueImportar(resumo, true), false);
  });
  it('com um preço preenchido e sem erro, libera', () => {
    assert.equal(temOQueImportar({ ...resumo, novos: 1 }, true), true);
    assert.equal(temOQueImportar({ ...resumo, novos: 1 }, false), false);
  });
});

describe('paraBase64', () => {
  it('converte bytes (inclusive arquivos grandes) igual ao Buffer do Node', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 31) % 256);
    assert.equal(paraBase64(bytes), Buffer.from(bytes).toString('base64'));
    assert.equal(paraBase64(new Uint8Array()), '');
  });
});
describe('avisos depois de importar', () => {
  const resumo = { total: 2, novos: 2, baixas: 0, altas: 0, iguais: 0, ignoradas: 0, comErro: 0 };
  it('só a confirmação quando a cópia para o site deu certo (ou não está ligada)', () => {
    assert.deepEqual(avisosDaImportacao({ resumo }), [{ texto: 'Preços importados: 2 linha(s) · 2 novo(s).', tipo: 'ok' }]);
  });
  it('cópia para o site falhou: confirmação + aviso de erro', () => {
    const avisos = avisosDaImportacao({ resumo, avisoEspelho: 'A cópia para o site não foi atualizada.' });
    assert.deepEqual(avisos.map((a) => a.tipo), ['ok', 'erro']);
    assert.equal(avisos[1]?.texto, 'A cópia para o site não foi atualizada.');
  });
});
