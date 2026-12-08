// Ficha do produto (#28): a caixa fica quase parada; a rolagem leva de uma pose à outra.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as mod from '../src/scripts/ficha-pose.ts';

describe('pose da ficha', () => {
  it('cada passo tem uma pose parada na maior parte da rolagem', () => {
    const { pose, POSES, FIM } = mod, passo = FIM / 4;
    for (let n = 0; n < 4; n++) {
      for (const f of [0.05, 0.3, 0.6]) {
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
