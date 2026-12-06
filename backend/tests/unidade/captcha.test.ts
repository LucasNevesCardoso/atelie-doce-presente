// Verificador do Turnstile com fetch falso: confere o pedido ao Cloudflare e a recusa em qualquer dúvida.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { verificadorDesligado, verificadorTurnstile } from '../../src/infra/captcha.ts';

function cloudflareFalso(resposta: { status?: number; corpo?: unknown; falhaDeRede?: boolean }) {
  const pedidos: Array<{ url: string; corpo: URLSearchParams }> = [];
  const buscar = (async (url: string, init: RequestInit) => {
    pedidos.push({ url, corpo: init.body as URLSearchParams });
    if (resposta.falhaDeRede) throw new TypeError('fetch failed');
    return new Response(JSON.stringify(resposta.corpo ?? {}), { status: resposta.status ?? 200 });
  }) as unknown as typeof fetch;
  return { buscar, pedidos };
}

describe('captcha (Cloudflare Turnstile)', () => {
  it('manda chave secreta, resposta e IP para o Cloudflare', async () => {
    const { buscar, pedidos } = cloudflareFalso({ corpo: { success: true, action: 'login' } });
    assert.equal(await verificadorTurnstile({ chaveSecreta: 'segredo', fetch: buscar }).verificar('resposta', '203.0.113.9'), true);
    assert.equal(pedidos[0]?.url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.deepEqual(Object.fromEntries(pedidos[0]!.corpo), { secret: 'segredo', response: 'resposta', remoteip: '203.0.113.9' });
  });

  it('resposta sem "action" (chaves de teste): vale só fora de produção', async () => {
    const { buscar } = cloudflareFalso({ corpo: { success: true, hostname: 'example.com' } });
    assert.equal(await verificadorTurnstile({ chaveSecreta: 's', exigirAcao: false, fetch: buscar }).verificar('r', 'ip'), true);
    assert.equal(await verificadorTurnstile({ chaveSecreta: 's', exigirAcao: true, fetch: buscar }).verificar('r', 'ip'), false);
    assert.equal(await verificadorTurnstile({ chaveSecreta: 's', fetch: buscar }).verificar('r', 'ip'), false, 'o padrão é exigir');
  });

  it('recusa: success falso, ação de outro formulário, HTTP de erro, JSON estranho e rede fora', async () => {
    const casos = [
      { corpo: { success: false, 'error-codes': ['invalid-input-response'] } },
      { corpo: { success: true, action: 'cadastro' } },
      { corpo: { success: 'true' } },
      { status: 500, corpo: { success: true } },
      { falhaDeRede: true },
    ];
    for (const caso of casos) {
      const { buscar } = cloudflareFalso(caso);
      assert.equal(await verificadorTurnstile({ chaveSecreta: 's', fetch: buscar }).verificar('r', 'ip'), false, JSON.stringify(caso));
    }
  });

  it('resposta vazia ou longa demais é recusada sem chamar o Cloudflare', async () => {
    const { buscar, pedidos } = cloudflareFalso({ corpo: { success: true } });
    const verificador = verificadorTurnstile({ chaveSecreta: 's', fetch: buscar });
    assert.equal(await verificador.verificar('', 'ip'), false);
    assert.equal(await verificador.verificar('x'.repeat(2049), 'ip'), false);
    assert.equal(pedidos.length, 0);
  });

  it('Cloudflare lento demais: recusa em vez de prender o login', async () => {
    const lento = ((_: string, init: RequestInit) => new Promise((_ok, falhar) => {
      init.signal?.addEventListener('abort', () => falhar(init.signal?.reason));
    })) as unknown as typeof fetch;
    const inicio = Date.now();
    assert.equal(await verificadorTurnstile({ chaveSecreta: 's', fetch: lento, tempoLimiteMs: 50 }).verificar('r', 'ip'), false);
    assert.ok(Date.now() - inicio < 2000);
  });

  it('desligado aprova tudo (só para testes e uso local)', async () => {
    assert.equal(await verificadorDesligado.verificar('', ''), true);
  });
});
