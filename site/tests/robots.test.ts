// robots.txt de produção (I4). Ele é público: não pode dar pista de endereço que não está no site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const ROBOTS = readFileSync(new URL('../public/robots.txt', import.meta.url), 'utf8');
const regras = ROBOTS.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

describe('public/robots.txt', () => {
  it('libera o site inteiro para todos os robôs', () => {
    assert.deepEqual(regras, ['User-agent: *', 'Allow: /']);
  });

  it('não lista nenhum caminho bloqueado (um Disallow revelaria o endereço)', () => {
    assert.doesNotMatch(ROBOTS, /disallow/i);
  });

  it('não cita painel, login nem API', () => {
    assert.doesNotMatch(ROBOTS, /painel|admin|login|sessao|api|mas[t]er/i);
  });
});
