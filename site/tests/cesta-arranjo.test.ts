// Cesta: limite de 8 presentes e a arrumação dentro da cesta (fileira da frente, depois a de trás).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MAX_CESTA, ABERTURA, RECORTE, BASE_CESTA, alternar, arranjoCesta, bordaFrente, caixaDe, noRecorte, type Lugar } from '../src/scripts/cesta-arranjo.ts';

// largura/altura das fotos: panetone alto, Globo redondo, Dreams e Livro largos, copo estreito, caixa provisória (296×400)
const FOTOS = [0.82, 1.18, 1.54, 1.14, 0.43, 2, 0.75, 0.74];
const D2R = Math.PI / 180;

/** Cantos da caixa girada em torno do meio da base (como no CSS: transform-origin 50% 100%). */
function cantos(l: Lugar) {
  const c = Math.cos(l.rot * D2R), s = Math.sin(l.rot * D2R);
  const gira = (dx: number, dy: number) => ({ x: l.x + dx * c - dy * s, y: l.base + dx * s + dy * c });
  return { baseEsq: gira(-l.w / 2, 0), baseDir: gira(l.w / 2, 0), topoEsq: gira(-l.w / 2, -l.h), topoDir: gira(l.w / 2, -l.h) };
}

describe('limite da cesta', () => {
  it('é 8', () => assert.equal(MAX_CESTA, 8));

  it('põe até 8, recusa o 9º e não repete', () => {
    let itens: string[] = [];
    for (let i = 1; i <= MAX_CESTA; i++) {
      const r = alternar(itens, `p${i}`);
      assert.equal(r.cheia, false);
      itens = r.itens;
    }
    assert.equal(itens.length, 8);
    const nono = alternar(itens, 'p9');
    assert.equal(nono.cheia, true);
    assert.deepEqual(nono.itens, itens);
  });

  it('tocar de novo tira o presente, mesmo com a cesta cheia', () => {
    const cheia = Array.from({ length: MAX_CESTA }, (_, i) => `p${i + 1}`);
    const r = alternar(cheia, 'p3');
    assert.equal(r.cheia, false);
    assert.deepEqual(r.itens, ['p1', 'p2', 'p4', 'p5', 'p6', 'p7', 'p8']);
    assert.deepEqual(alternar(r.itens, 'p3').itens.at(-1), 'p3');
  });

  it('não altera a lista recebida', () => {
    const itens = Object.freeze(['a', 'b']);
    alternar(itens, 'c'); alternar(itens, 'a');
    assert.deepEqual(itens, ['a', 'b']);
  });
});

describe('arrumação dentro da cesta', () => {
  for (let n = 1; n <= MAX_CESTA; n++) {
    const props = Array.from({ length: n }, (_, i) => FOTOS[(i * 3) % FOTOS.length]);

    it(`${n} ${n === 1 ? 'presente' : 'presentes'}: cada um no seu lugar, sem sair da cesta`, () => {
      const lugares = arranjoCesta(props);
      assert.equal(lugares.length, n);
      lugares.forEach((l, i) => {
        assert.equal(l.fileira, i < 4 ? 0 : 1, 'os 4 primeiros na frente (embaixo), os outros atrás');
        assert.ok(Math.abs(l.w / l.h - props[i]) < 1e-9, 'a foto mantém a proporção');
        assert.ok(Math.abs(l.rot) <= 4, 'só uma leve rotação');
        const k = cantos(l);
        // nada sai pelas laterais da boca da cesta
        for (const p of Object.values(k)) {
          assert.ok(p.x >= ABERTURA.cx - ABERTURA.rx && p.x <= ABERTURA.cx + ABERTURA.rx, `presente ${i + 1} sai pela lateral (x ${p.x.toFixed(0)})`);
          assert.ok(p.y >= RECORTE.y, `presente ${i + 1} cortado em cima`);
        }
        // fileira da frente: a base fica escondida atrás do aro (6 ou mais abaixo da borda de cima), e o presente aparece quase inteiro
        if (l.fileira === 0) {
          for (const p of [k.baseEsq, k.baseDir]) assert.ok(p.y >= bordaFrente(p.x) + 6, `base do presente ${i + 1} aparece acima do aro`);
          assert.ok(l.base - bordaFrente(l.x) <= 0.25 * l.h, `presente ${i + 1} afunda demais na cesta`);
        }
      });
    });

    it(`${n}: na mesma fileira ninguém cobre o vizinho, e a de trás fica atrás, mais alta e menor`, () => {
      const lugares = arranjoCesta(props);
      for (const f of [0, 1] as const) {
        const fila = lugares.filter((l) => l.fileira === f).sort((a, b) => a.x - b.x);
        for (let i = 1; i < fila.length; i++) {
          const folga = fila[i].x - fila[i].w / 2 - (fila[i - 1].x + fila[i - 1].w / 2);
          assert.ok(folga >= 8, `fileira ${f}: ${folga.toFixed(1)} entre dois presentes`);
        }
        // centralizada
        if (fila.length) assert.ok(Math.abs((fila[0].x + fila.at(-1)!.x) / 2 - ABERTURA.cx) < 1e-6, 'fileira centralizada');
      }
      const frente = lugares.filter((l) => l.fileira === 0), tras = lugares.filter((l) => l.fileira === 1);
      for (const t of tras) {
        for (const fr of frente) {
          assert.ok(t.z < fr.z, 'a de trás é desenhada antes');
          assert.ok(t.base < fr.base, 'a de trás fica mais alta');
        }
      }
    });

    it(`${n}: os presentes ficam acima do pé da cesta (a lista de nomes, embaixo, não encosta neles)`, () => {
      for (const l of arranjoCesta(props)) {
        const fundo = Math.max(...Object.values(cantos(l)).map((p) => p.y));
        assert.ok(fundo < BASE_CESTA - 300, 'o presente termina dentro da cesta, longe do pé');
      }
      assert.ok(RECORTE.y + RECORTE.h >= BASE_CESTA, 'o recorte mostra a cesta inteira, até o pé');
    });
  }

  it('a fileira de trás fica em escala menor', () => {
    const l = arranjoCesta(Array(MAX_CESTA).fill(0.8));
    assert.ok(l[4].h < l[0].h && l[4].w < l[0].w);
  });

  it('com poucos presentes eles aparecem maiores', () => {
    const h = (n: number) => arranjoCesta(Array(n).fill(0.8))[0].h;
    assert.ok(h(1) > h(2) && h(2) > h(3) && h(3) > h(4));
    assert.equal(h(4), h(8), 'a fileira da frente não muda quando entra a de trás');
  });

  it('a posição em % fica dentro do recorte da cesta', () => {
    for (const l of arranjoCesta(FOTOS)) {
      const [left, top, width, height] = Object.values(noRecorte(caixaDe(l))).map(parseFloat);
      assert.ok(left >= 0 && left + width <= 100.001, 'na largura');
      assert.ok(top >= 0 && top + height <= 100.001, 'na altura');
    }
  });
});
