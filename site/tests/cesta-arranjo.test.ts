// Cesta em escala real: limite (8 ou o que couber), medidas dos produtos e a arrumação dentro da cesta.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { MAX_CESTA, VISIVEL_MIN, ABERTURA, RECORTE, BASE_CESTA, PX_POR_CM, alternar, arranjoCesta, bordaFrente, cabe, caixaDe, noRecorte, type Lugar, type Presente } from '../src/scripts/cesta-arranjo.ts';

const D2R = Math.PI / 180;
const ler = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const linhas = (t: string) => { const [cab, ...ls] = t.trim().split(/\r?\n/); const k = cab.split(','); return ls.map((l) => Object.fromEntries(l.split(',').map((v, i) => [k[i], v]))); };
const MEDIDAS = linhas(ler('../dados/medidas-produtos.csv'));
const CATALOGO = ler('../dados/catalogo-natal-2026.csv').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')[0]);
// largura/altura das fotos recortadas (como o atlas), na ordem do catálogo
const ASPECTO = [0.825, 1.538, 1.143, 1.179, 0.746, 0.803, 0.795, 0.971, 1.145, 1.151, 0.427, 1.374, 1.441, 1.082, 0.588, 0.822];
const PRODUTOS: Presente[] = CATALOGO.map((sku, i) => ({ prop: ASPECTO[i], alturaCm: Number(MEDIDAS.find((m) => m.sku === sku)!.altura_cm) }));
const porNome = (trecho: string) => PRODUTOS[CATALOGO.findIndex((s) => s.includes(trecho))];

/** Cantos da caixa girada em torno do meio da base (como no CSS: transform-origin 50% 100%). */
function cantos(l: Lugar) {
  const c = Math.cos(l.rot * D2R), s = Math.sin(l.rot * D2R);
  const gira = (dx: number, dy: number) => ({ x: l.x + dx * c - dy * s, y: l.base + dx * s + dy * c });
  return { baseEsq: gira(-l.w / 2, 0), baseDir: gira(l.w / 2, 0), topoEsq: gira(-l.w / 2, -l.h), topoDir: gira(l.w / 2, -l.h) };
}

describe('medidas dos produtos', () => {
  it('todo produto do catálogo tem altura, largura e profundidade, com fonte ou marcado como estimado', () => {
    for (const sku of CATALOGO) {
      const m = MEDIDAS.find((x) => x.sku === sku);
      assert.ok(m, `sem medida: ${sku}`);
      for (const k of ['altura_cm', 'largura_cm', 'profundidade_cm']) assert.ok(Number(m[k]) > 0 && Number(m[k]) < 60, `${sku}: ${k}`);
      assert.ok(m.status === 'estimada' ? m.metodo.length > 0 : /^https:\/\//.test(m.fonte), `${sku}: sem fonte nem método`);
      assert.match(m.data, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(['embalagem', 'frete'].includes(m.tipo_medida), `${sku}: tipo_medida (embalagem do produto ou caixa de envio)`);
    }
  });

  it('na cesta, a razão de altura entre dois produtos é a das medidas reais', () => {
    const copo = porNome('copo-mickey'), globo = porNome('globo-de-natal');
    const [a, b] = arranjoCesta([copo, globo]);
    assert.ok(Math.abs(a.h / b.h - 24 / 12.5) < 1e-9, `copo/globo ${(a.h / b.h).toFixed(3)}`);
    assert.ok(Math.abs(a.h - 24 * PX_POR_CM) < 1e-9, 'altura em px = cm × escala');
    assert.ok(Math.abs(a.w / a.h - copo.prop) < 1e-9, 'a foto mantém a proporção');
  });
});

describe('limite da cesta', () => {
  it('é 8 pelo número', () => {
    let itens: string[] = [];
    for (let i = 1; i <= MAX_CESTA; i++) {
      const r = alternar(itens, `p${i}`);
      assert.equal(r.cheia, false);
      itens = r.itens;
    }
    const nono = alternar(itens, 'p9');
    assert.equal(nono.cheia, true);
    assert.deepEqual(nono.itens, itens);
  });

  it('antes de 8, enche pelo tamanho: o que não cabe é recusado', () => {
    const r = alternar(['a', 'b'], 'c', (l) => l.length < 3);
    assert.deepEqual(r, { itens: ['a', 'b'], cheia: true });
    const grandes = Array(MAX_CESTA).fill(porNome('calendario'));
    assert.equal(cabe(grandes.slice(0, 1)), true, 'um calendário cabe');
    assert.equal(cabe(grandes.slice(0, 2)), false, 'o segundo ficaria escondido atrás do primeiro');
  });

  it('cada produto do catálogo cabe sozinho, e 8 lembrancinhas pequenas cabem juntas', () => {
    for (const p of PRODUTOS) assert.ok(cabe([p]));
    const pequenas = ['estrela', 'mini-show', 'bless', 'estrela', 'mini-show', 'bless', 'estrela', 'mini-show'].map(porNome);
    assert.ok(cabe(pequenas));
  });

  it('tocar de novo tira o presente, mesmo com a cesta cheia', () => {
    const cheia = Array.from({ length: MAX_CESTA }, (_, i) => `p${i + 1}`);
    const r = alternar(cheia, 'p3', () => false);
    assert.equal(r.cheia, false);
    assert.deepEqual(r.itens, ['p1', 'p2', 'p4', 'p5', 'p6', 'p7', 'p8']);
  });

  it('não altera a lista recebida', () => {
    const itens = Object.freeze(['a', 'b']);
    alternar(itens, 'c'); alternar(itens, 'a');
    assert.deepEqual(itens, ['a', 'b']);
  });
});

/** Combinações do catálogo: enche em ordem (pulando o que não cabe), a partir de cada produto. */
function cestas() {
  const out: Presente[][] = [];
  for (let k = 0; k < PRODUTOS.length; k++)
    for (const passo of [1, 3, 5, 7]) {
      const c: Presente[] = [];
      for (let i = 0; i < PRODUTOS.length && c.length < MAX_CESTA; i++) {
        const p = PRODUTOS[(k + i * passo) % PRODUTOS.length];
        if (cabe([...c, p])) c.push(p);
      }
      for (let n = 1; n <= c.length; n++) out.push(c.slice(0, n));
    }
  return out;
}

describe('arrumação dentro da cesta (escala real)', () => {
  const todas = cestas();

  it(`${todas.length} cestas do catálogo: nada sai da cesta nem da arte`, () => {
    for (const c of todas) {
      const lugares = arranjoCesta(c);
      assert.equal(lugares.length, c.length, 'todos os que cabem têm lugar');
      lugares.forEach((l, i) => {
        assert.ok(Math.abs(l.rot) <= 4, 'só uma leve rotação');
        const k = cantos(l);
        for (const p of Object.values(k)) {
          assert.ok(p.x >= ABERTURA.cx - ABERTURA.rx && p.x <= ABERTURA.cx + ABERTURA.rx, `presente ${i + 1} sai pela lateral (x ${p.x.toFixed(0)})`);
          assert.ok(p.y >= RECORTE.y, `presente ${i + 1} cortado em cima (y ${p.y.toFixed(0)})`);
          assert.ok(p.y < BASE_CESTA - 300, 'termina dentro da cesta, longe do pé');
        }
        if (l.fileira === 0) {
          for (const p of [k.baseEsq, k.baseDir]) assert.ok(p.y >= bordaFrente(p.x) + 6, `base do presente ${i + 1} aparece acima do aro`);
          assert.ok(l.base - bordaFrente(l.x) <= 0.25 * l.h, `presente ${i + 1} afunda demais na cesta`);
        }
        const [left, top, width, height] = Object.values(noRecorte(caixaDe(l))).map(parseFloat);
        assert.ok(left >= 0 && left + width <= 100.001 && top >= 0 && top + height <= 100.001, 'em % dentro do recorte');
      });
    }
  });

  it('na mesma fileira ninguém cobre o vizinho; a de trás fica atrás e mais alta', () => {
    for (const c of todas) {
      const lugares = arranjoCesta(c);
      for (const f of [0, 1] as const) {
        const fila = lugares.filter((l) => l.fileira === f).sort((a, b) => a.x - b.x);
        for (let i = 1; i < fila.length; i++) {
          const folga = fila[i].x - fila[i].w / 2 - (fila[i - 1].x + fila[i - 1].w / 2);
          assert.ok(folga >= 8, `fileira ${f}: ${folga.toFixed(1)} entre dois presentes`);
        }
        if (fila.length) {
          const esq = fila[0].x - fila[0].w / 2, dir = fila.at(-1)!.x + fila.at(-1)!.w / 2;
          assert.ok(Math.abs((esq + dir) / 2 - ABERTURA.cx) < 1e-6, 'fileira centralizada');
        }
      }
      const frente = lugares.filter((l) => l.fileira === 0), tras = lugares.filter((l) => l.fileira === 1);
      for (const t of tras) for (const fr of frente) {
        assert.ok(t.z < fr.z, 'a de trás é desenhada antes');
        assert.ok(t.base < fr.base, 'a de trás fica mais alta');
      }
    }
  });

  it('os mais altos ficam atrás, e cada presente de trás fica ao menos 40% à vista', () => {
    for (const c of todas) {
      const lugares = arranjoCesta(c);
      const frente = lugares.filter((l) => l.fileira === 0), tras = lugares.filter((l) => l.fileira === 1);
      for (const t of tras) {
        for (const fr of frente) assert.ok(t.h >= fr.h, 'na frente só os mais baixos');
        const cobre = Math.min(bordaFrente(t.x), ...frente.filter((fr) => Math.abs(fr.x - t.x) < (fr.w + t.w) / 2).map((fr) => fr.base - fr.h));
        const visivel = Math.min(1, Math.max(0, cobre - (t.base - t.h)) / t.h);
        assert.ok(visivel >= VISIVEL_MIN - 1e-9, `presente de trás só ${(visivel * 100).toFixed(0)}% à vista`);
      }
    }
  });

  it('o recorte mostra a cesta inteira, até o pé', () => assert.ok(RECORTE.y + RECORTE.h >= BASE_CESTA));
});
