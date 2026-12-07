// Preços do build (gerar-dados.mjs): leitura de ../dados/precos-aprovados.csv, o espelho que o backend grava.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
// @ts-expect-error módulo .mjs sem tipos
import { precosAprovados } from '../scripts/comum.mjs';
import { textoDoEspelho } from '../../backend/src/infra/espelho-csv.ts';

type Tabela = Map<string, { valor: number; valido_ate: string }>;
const ler = (texto: string, agora: Date): Tabela => precosAprovados(texto, agora);
const AGORA = new Date(2026, 11, 7, 10, 0, 0); // 07/12/2026 10h, hora local
const CABECALHO = 'sku,produto,peso,preco_venda,valido_ate,aprovado_por';
const csv = (...linhas: string[]) => [CABECALHO, ...linhas, ''].join('\n');

describe('precosAprovados (build do site)', () => {
  it('valido_ate em branco = vigente até a próxima importação (mostra o preço)', () => {
    const t = ler(csv('panetone,Panetone,750 g,89.90,,admin 2026-12-07'), AGORA);
    assert.deepEqual(t.get('panetone'), { valor: 89.9, valido_ate: '' });
  });

  it('data futura ou de hoje vale; data passada volta para "consulte"', () => {
    const t = ler(csv(
      'futuro,F,,10.00,2026-12-31,admin 2026-12-07',
      'hoje,H,,11.00,07/12/2026,admin 2026-12-07',
      'ontem,O,,12.00,2026-12-06,admin 2026-12-05',
    ), AGORA);
    assert.deepEqual([...t.keys()].sort(), ['futuro', 'hoje']);
    assert.equal(t.get('hoje')?.valor, 11);
  });

  it('continua exigindo sku, preco_venda e aprovado_por; data ilegível não vale', () => {
    const t = ler(csv(
      ',Sem sku,,10.00,,admin 2026-12-07',
      'sem-preco,X,,,,admin 2026-12-07',
      'preco-zero,X,,0,,admin 2026-12-07',
      'sem-aprovacao,X,,10.00,,',
      'data-ruim,X,,10.00,31-12-2026,admin 2026-12-07',
    ), AGORA);
    assert.equal(t.size, 0);
  });

  it('aceita preço com vírgula ou milhar, como a planilha antiga', () => {
    const t = ler(csv('a,A,,"1.299,90",,admin', 'b,B,,"89,90",,admin'), AGORA);
    assert.equal(t.get('a')?.valor, 1299.9);
    assert.equal(t.get('b')?.valor, 89.9);
  });

  it('build com o CSV espelho gravado pelo backend (PRECOS_CSV)', () => {
    const texto = textoDoEspelho([
      { sku: 'panetone', produto: 'Panetone Trufado', peso: '750 g', precoCentavos: 8990, validoAte: null, aprovadoPor: 'admin 2026-12-07' },
      { sku: 'caixa', produto: 'Caixa "Luxo", 250 g', peso: '250 g', precoCentavos: 129990, validoAte: '2026-12-31', aprovadoPor: 'admin 2026-12-07' },
      { sku: 'trufa', produto: 'Trufa', peso: '30 g', precoCentavos: 490, validoAte: '2026-12-01', aprovadoPor: 'admin 2026-11-20' },
    ]);
    const t = ler(texto, AGORA);
    assert.deepEqual(Object.fromEntries([...t].map(([sku, p]) => [sku, p.valor])), { panetone: 89.9, caixa: 1299.9 });
  });
});
