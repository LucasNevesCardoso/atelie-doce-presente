// Destaques (celular e telas largas): o produto ativo fica inteiro, no centro e na frente; nenhuma caixa cobre outra, nem durante a troca.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { layoutArco, type Colocada, type Quadro } from '../src/scripts/arco.ts';
import { BH, dims, type Produto } from '../src/scripts/arte.ts';

/** Largura/altura da caixa, como o hero calcula, a partir da proporção largura/altura da foto. */
const larguras = (...proporcoes: number[]) =>
  proporcoes.map((a) => dims({ foto: { x: 0, y: 0, w: a * 1000, h: 1000 } } as Produto).pw / BH);
const TEMPORADA = larguras(0.825, 1.4, 1.1, 1, 0.747); // Panetone (alto), Dreams e Livro (largos), Globo (redondo), Mil-Folhas
const TODAS_LARGAS = larguras(1.5, 1.5, 1.5, 1.5, 1.5);
const MISTURA = larguras(0.747, 1.3, 0.6, 1.2, 0.74, 2);

// largura × altura da seção (100svh), retrato
const TELAS: [number, number][] = [[320, 568], [375, 667], [390, 664], [390, 844], [430, 932]];
const FOLGA = 8; // px mínimos entre duas caixas paradas

const quadro = (vw: number, H: number, now = 0): Quadro => ({ vw, vh: H, H, top: 0, now, parado: false });
const caixa = (c: Colocada, l: readonly number[]) => {
  const w = l[c.prod] * c.e.h;
  return { esq: c.e.x - w / 2, dir: c.e.x + w / 2, topo: c.e.y - c.e.h / 2, base: c.e.y + c.e.h / 2 };
};
/** Caixas visíveis na tela, da esquerda para a direita. */
function naTela(lista: Colocada[], l: readonly number[], vw: number) {
  return lista.filter((c) => c.e.op > 0.01).map((c) => ({ c, ...caixa(c, l) })).filter((b) => b.dir > 0 && b.esq < vw).sort((a, b) => a.esq - b.esq);
}
/** Espaço livre entre cada par de caixas vizinhas na tela, em px (negativo = sobreposição). */
const folgas = (vis: ReturnType<typeof naTela>) => vis.slice(1).map((b, i) => ({ a: vis[i], b, px: b.esq - vis[i].dir }));

for (const [nome, l] of [['temporada', TEMPORADA], ['todas largas', TODAS_LARGAS], ['mistura', MISTURA]] as const) {
  describe(`arco no celular (${nome})`, () => {
    for (const [vw, H] of TELAS) {
      it(`${vw}×${H}: em cada slide o ativo fica inteiro, no centro e na frente, com espaço para os vizinhos`, () => {
        for (let p = 0; p < l.length; p++) {
          const lista = layoutArco(p, l, quadro(vw, H, p * 777));
          const ativo = lista[lista.length - 1];
          assert.equal(ativo.j, p, 'o ativo é desenhado por último (na frente)');
          const a = caixa(ativo, l);
          assert.ok(a.esq >= 0 && a.dir <= vw, `slide ${p + 1}: ativo cortado (${a.esq.toFixed(0)}..${a.dir.toFixed(0)} de ${vw})`);
          assert.ok(a.topo >= 0 && a.base <= H, `slide ${p + 1}: ativo fora da altura`);
          assert.ok(Math.abs(ativo.e.x - vw / 2) < 0.5, 'ativo no centro');
          const vis = naTela(lista, l, vw);
          assert.ok(vis.length <= 3, `slide ${p + 1}: ${vis.length} caixas na tela (o ativo e no máximo um vizinho de cada lado)`);
          for (const { a, b, px } of folgas(vis))
            assert.ok(px >= FOLGA, `slide ${p + 1}: caixas ${a.c.prod + 1} e ${b.c.prod + 1} a ${px.toFixed(1)} px (mínimo ${FOLGA})`);
          for (const b of vis) if (b.c !== ativo) assert.ok(b.c.e.h < ativo.e.h, 'vizinho menor que o ativo');
        }
      });

      it(`${vw}×${H}: durante a troca (para a frente e para trás) nenhuma caixa cobre outra`, () => {
        for (let pos = -1; pos <= l.length + 1; pos += 0.05) {
          for (const { px } of folgas(naTela(layoutArco(pos, l, quadro(vw, H, pos * 1000)), l, vw)))
            assert.ok(px >= 0, `pos ${pos.toFixed(2)}: caixas sobrepostas em ${(-px).toFixed(1)} px`);
        }
      });
    }
  });
}

describe('arco no celular baixo: a caixa ativa fica entre o contador/Auto e o título', () => {
  // faixa livre medida no hero: fundo do botão Auto (168 px) + 8 até o topo do eyebrow do título − 8
  const CASOS: [number, number, number][] = [[320, 568, 332], [320, 640, 404], [375, 667, 425]];
  for (const [vw, H, eyebrow] of CASOS) {
    it(`${vw}×${H}`, () => {
      const faixa = { teto: 176, piso: eyebrow - 8 };
      for (let p = 0; p < TEMPORADA.length; p++) {
        const lista = layoutArco(p, TEMPORADA, { ...quadro(vw, H), parado: true, faixa });
        const a = caixa(lista[lista.length - 1], TEMPORADA);
        assert.ok(a.topo >= faixa.teto - 0.5, `slide ${p + 1}: topo da caixa em ${a.topo.toFixed(0)}, embaixo do Auto (${faixa.teto})`);
        assert.ok(a.base <= faixa.piso + 0.5, `slide ${p + 1}: base da caixa em ${a.base.toFixed(0)}, sobre o título (${faixa.piso})`);
        for (const { px } of folgas(naTela(lista, TEMPORADA, vw))) assert.ok(px >= FOLGA, 'vizinhos ainda com espaço');
      }
    });
  }

  it('em celular alto, com espaço sobrando, nada muda', () => {
    const sem = layoutArco(0, TEMPORADA, quadro(390, 844));
    const com = layoutArco(0, TEMPORADA, { ...quadro(390, 844), faixa: { teto: 176, piso: 582 } });
    assert.deepEqual(com, sem);
  });
});

// telas largas (#14): largura × altura da janela; a seção do hero ocupa a janela inteira
const LARGAS: [number, number][] = [[768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]];
for (const [nome, l] of [['temporada', TEMPORADA], ['todas largas', TODAS_LARGAS], ['mistura', MISTURA]] as const) {
  describe(`arco em tela larga (${nome})`, () => {
    for (const [vw, H] of LARGAS) {
      const q = (pos: number, parado = false): Quadro => ({ vw, vh: H, H, top: 0, now: pos * 777, parado });
      it(`${vw}×${H}: em cada slide o ativo fica inteiro, no centro e na frente, sem vizinho encostado`, () => {
        for (let p = 0; p < l.length; p++) {
          const lista = layoutArco(p, l, q(p));
          const ativo = lista[lista.length - 1];
          assert.equal(ativo.j, p, 'o ativo é desenhado por último (na frente)');
          const a = caixa(ativo, l);
          assert.ok(a.esq >= 0 && a.dir <= vw && a.topo >= 0 && a.base <= H, `slide ${p + 1}: ativo cortado`);
          assert.ok(Math.abs(ativo.e.x - vw / 2) < 0.5, 'ativo no centro');
          for (const { a: x, b, px } of folgas(naTela(lista, l, vw)))
            assert.ok(px >= FOLGA, `slide ${p + 1}: caixas ${x.c.prod + 1} e ${b.c.prod + 1} a ${px.toFixed(1)} px (mínimo ${FOLGA})`);
        }
      });
      it(`${vw}×${H}: durante a troca nenhuma caixa cobre outra`, () => {
        for (let pos = -1; pos <= l.length + 1; pos += 0.05)
          for (const { px } of folgas(naTela(layoutArco(pos, l, q(pos)), l, vw)))
            assert.ok(px >= 0, `pos ${pos.toFixed(2)}: caixas sobrepostas em ${(-px).toFixed(1)} px`);
      });
    }
  });
}
