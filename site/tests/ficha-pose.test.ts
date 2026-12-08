// Ficha do produto (#28): a caixa fica quase parada; a rolagem leva de uma pose à outra.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as mod from '../src/scripts/ficha-pose.ts';

describe('pose da ficha', () => {
  it('cada passo tem uma pose parada na maior parte da rolagem', () => {
    const { pose, POSES, FIM } = mod, passo = FIM / 4;
    for (let n = 0; n < 4; n++) {
      for (const f of [0.05, 0.25, 0.45]) {
        const a = pose((n + f) * passo);
        assert.equal(a.n, n);
        assert.equal(a.ry, POSES[n].ry);
        assert.equal(a.s, POSES[n].s);
      }
    }
  });
  it('um só giro: frente → verso no Rótulo e volta pelo mesmo caminho', () => {
    const { POSES } = mod;
    assert.equal(POSES[1].ry, 180);
    for (const p of POSES) assert.ok(p.ry >= -20 && p.ry <= 180, `ry ${p.ry}`);
    const total = POSES.slice(1).reduce((t, p, i) => t + Math.abs(p.ry - POSES[i].ry), 0);
    assert.ok(total <= 400, `giro total ${total}° (antes: 720° + 720° no fim)`);
  });
  it('zoom discreto (até 12%) e sem salto entre passos', () => {
    const { pose } = mod;
    let ant = pose(0);
    for (let i = 1; i <= 1000; i++) {
      const a = pose(i / 1000);
      assert.ok(a.s >= 0.95 && a.s <= 1.12);
      assert.ok(Math.abs(a.ry - ant.ry) < 6, `salto de ${Math.abs(a.ry - ant.ry)}° em p=${i / 1000}`);
      ant = a;
    }
  });
  it('o fim da rolagem não gira mais a caixa', () => {
    const { pose, FIM } = mod;
    assert.deepEqual([pose(FIM).ry, pose(1).ry], [0, 0]);
  });
});

describe('#30: transição mais longa e texto junto com a caixa', () => {
  it('a transição ocupa 45–50% do passo', () => {
    assert.ok(mod.TRANSICAO >= 0.45 && mod.TRANSICAO <= 0.5);
  });
  it('em 390×844 o giro Produto → Rótulo ocupa mais de 160 px de rolagem (antes ~127 px)', () => {
    const rolavel = 3.0 * 844 - 844; // seção de 300svh
    assert.ok(mod.TRANSICAO * mod.PASSO * rolavel > 160);
  });
  it('o texto troca no meio da transição, quando a caixa está na metade do giro', () => {
    const { pose, PASSO, POSES } = mod;
    for (let n = 0; n < 3; n++) {
      const inicio = (n + 1 - mod.TRANSICAO) * PASSO;
      const antes = pose(inicio + 0.49 * mod.TRANSICAO * PASSO), depois = pose(inicio + 0.51 * mod.TRANSICAO * PASSO);
      assert.equal(antes.texto, n);
      assert.equal(depois.texto, n + 1);
      const meio = (POSES[n].ry + POSES[n + 1].ry) / 2;
      assert.ok(Math.abs(depois.ry - meio) < 10, `ry ${depois.ry} longe do meio ${meio}`);
    }
  });
  it('fora da transição, o texto é o do passo', () => {
    const { pose, PASSO } = mod;
    for (let n = 0; n < 4; n++) assert.equal(pose((n + 0.2) * PASSO).texto, n);
  });
});
