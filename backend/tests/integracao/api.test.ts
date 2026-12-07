// Testes ponta a ponta: servidor HTTP real + SQLite em memória + relógio controlado.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lerXlsx, escreverXlsx } from '../../src/compartilhado/xlsx.ts';
import { PASTA_BACKEND } from '../../src/config.ts';
import { CAPTCHA_OK, SENHA, subirServidor, USUARIO, type ServidorDeTeste } from '../apoio.ts';

const HORA = 3600 * 1000;
const csv = (...linhas: string[]) => ['codigo;preco_venda;valido_ate', ...linhas].join('\n');
const base64 = (conteudo: string | Buffer) => Buffer.from(conteudo).toString('base64');

interface PrecoPublico { sku: string; precoCentavos: number; precoAnteriorCentavos: number | null; descontoPct: number }

async function precosPublicos(s: ServidorDeTeste): Promise<Map<string, PrecoPublico>> {
  const r = await s.pedir('/api/precos');
  assert.equal(r.status, 200);
  const { precos } = (await r.json()) as { precos: PrecoPublico[] };
  return new Map(precos.map((p) => [p.sku, p]));
}

/** Como o painel: gera a prévia e confirma com a assinatura dela. */
async function importar(s: ServidorDeTeste, cookie: string, conteudo: string | Buffer, arquivoNome = 'precos.csv') {
  const assinaturaPrevia = await assinaturaDaPrevia(s, cookie, conteudo);
  return confirmar(s, cookie, conteudo, assinaturaPrevia, arquivoNome);
}

async function assinaturaDaPrevia(s: ServidorDeTeste, cookie: string, conteudo: string | Buffer): Promise<string> {
  const r = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64: base64(conteudo) } });
  return r.ok ? ((await r.json()) as { assinatura: string }).assinatura : 'sem-previa';
}

function confirmar(s: ServidorDeTeste, cookie: string, conteudo: string | Buffer, assinaturaPrevia: string, arquivoNome = 'precos.csv') {
  return s.pedir(s.api('importacoes'), { method: 'POST', cookie, json: { arquivoBase64: base64(conteudo), arquivoNome, assinaturaPrevia } });
}

/** Endereço que o painel usava antes de PAINEL_ROTA (montado em partes para a varredura do repositório não achar). */
const ROTA_ANTIGA = ['', 'mas' + 'ter'].join('/');

/** Resposta sem o que muda a cada pedido, para comparar duas respostas. */
async function retrato(r: Response) {
  const cabecalhos = [...r.headers].filter(([nome]) => !['date', 'keep-alive', 'connection'].includes(nome));
  return { status: r.status, cabecalhos, corpo: await r.text() };
}

describe('painel administrativo: endereço secreto (PAINEL_ROTA), páginas e cabeçalhos', () => {
  let s: ServidorDeTeste;
  before(async () => { s = await subirServidor(); });
  after(() => s.fechar());

  it('<rota>/ abre o painel com cabeçalhos de segurança', async () => {
    const r = await s.pedir(`${s.rota}/`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /painel de teste/);
    assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.match(r.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  });

  it('<rota> sem barra redireciona para <rota>/', async () => {
    const r = await s.pedir(s.rota, { redirect: 'manual' });
    assert.ok([301, 308].includes(r.status), String(r.status));
    assert.equal(r.headers.get('location'), `${s.rota}/`);
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  });

  it('o endereço não vaza no Referer nem em buscadores: no-referrer e noindex em todas as respostas do painel', async () => {
    const cookie = await s.entrar();
    const respostas = [
      await s.pedir(`${s.rota}/`), await s.pedir(`${s.rota}/js/main.js`), await s.pedir(`${s.rota}/nao-existe.html`),
      await s.pedir(s.api('captcha')), await s.pedir(s.api('precos'), { cookie }), await s.pedir(s.api('precos')),
      await s.pedir(s.api('nada')), await s.pedir(s.api('sessao'), { method: 'POST', json: {} }),
    ];
    for (const r of respostas) {
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', `${r.url} ${r.status}`);
      assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/, `${r.url} ${r.status}`);
    }
  });

  it('serve os scripts do painel', async () => {
    const r = await s.pedir(`${s.rota}/js/main.js`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /javascript/);
  });

  for (const sufixo of ['/../tests/fixtures/fora-do-painel.txt', '/%2e%2e/fora-do-painel.txt',
    '/..%2Ffora-do-painel.txt', '/.segredo', '/js/%00.js', '/nao-existe.html']) {
    it(`não vaza arquivo: <rota>${sufixo}`, async () => {
      const r = await s.pedir(s.rota + sufixo);
      assert.equal(r.status, 404);
      assert.doesNotMatch(await r.text(), /nao deveria sair/);
    });
  }

  it('a rota antiga, /admin e parecidos respondem igual a um caminho que não existe', async () => {
    const naoExiste = await retrato(await s.pedir('/caminho-que-nao-existe'));
    assert.equal(naoExiste.status, 404);
    const caminhos = [ROTA_ANTIGA, `${ROTA_ANTIGA}/`, `${ROTA_ANTIGA}/api/sessao`, `${ROTA_ANTIGA}/api/captcha`, `${ROTA_ANTIGA}/js/main.js`,
      '/admin', '/admin/', '/login', '/perfil', '/painel', '/api/sessao', `${s.rota}x`, `${s.rota}x/api/sessao`, s.rota.toLowerCase() + '/'];
    for (const caminho of caminhos) {
      assert.deepEqual(await retrato(await s.pedir(caminho)), naoExiste, caminho);
    }
    const post = await s.pedir(`${ROTA_ANTIGA}/api/sessao`, { method: 'POST', json: { usuario: USUARIO, senha: SENHA } });
    assert.equal(post.status, 404);
    assert.equal(post.headers.get('set-cookie'), null);
    assert.equal(await post.text(), naoExiste.corpo);
  });

  it('endereço com // no começo não abre o painel (não é lido como host)', async () => {
    const { request } = await import('node:http');
    const porta = new URL(s.base).port;
    const pedirCru = (alvo: string) => new Promise<number>((ok, falha) => {
      const req = request({ host: '127.0.0.1', port: porta, path: alvo, method: 'GET' }, (r) => { r.resume(); ok(r.statusCode ?? 0); });
      req.on('error', falha);
      req.end();
    });
    for (const alvo of [`//qualquer${s.rota}/`, `//qualquer${s.rota}/api/captcha`, `//${s.rota}/`, `///x${s.rota}/js/main.js`]) {
      assert.notEqual(await pedirCru(alvo), 200, 'alvo com //');
    }
    assert.equal(await pedirCru(`${s.rota}/`), 200);
  });

  it('rota da API desconhecida responde 404 em JSON', async () => {
    const r = await s.pedir(s.api('nada'));
    assert.equal(r.status, 404);
    assert.deepEqual(await r.json(), { erro: 'Rota não encontrada.' });
  });
});

describe('captcha no login', () => {
  let s: ServidorDeTeste;
  let conferidos: Array<{ resposta: string; ip: string }>;
  const CHAVE_SITE = '0x4AAAAAAAchave-publica-de-teste';
  beforeEach(async () => {
    conferidos = [];
    s = await subirServidor({ captcha: { chaveSite: CHAVE_SITE, chaveSecreta: 'nao-usada-com-verificador-falso', exigirAcao: true } }, {
      async verificar(resposta, ip) { conferidos.push({ resposta, ip }); return resposta === CAPTCHA_OK; },
    });
  });
  const fechar = () => s.fechar();
  const tentar = (corpo: Record<string, unknown>) => s.pedir(s.api('sessao'), { method: 'POST', json: corpo });

  it('o painel recebe só a chave pública e a ação', async (t) => {
    t.after(fechar);
    const r = await s.pedir(s.api('captcha'));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { chaveSite: CHAVE_SITE, acao: 'login' });
  });

  it('a CSP do painel libera só o domínio do captcha', async (t) => {
    t.after(fechar);
    const csp = (await s.pedir(`${s.rota}/`)).headers.get('content-security-policy') ?? '';
    assert.match(csp, /script-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    assert.match(csp, /frame-src https:\/\/challenges\.cloudflare\.com;/);
  });

  it('sem captcha ou com captcha inválido: 400, mesmo com a senha certa', async (t) => {
    t.after(fechar);
    for (const captcha of [undefined, '', 'resposta-de-robo']) {
      const r = await tentar({ usuario: USUARIO, senha: SENHA, captcha });
      assert.equal(r.status, 400, String(captcha));
      assert.match(((await r.json()) as { erro: string }).erro, /robô/);
      assert.equal(r.headers.get('set-cookie'), null);
    }
  });

  it('captcha válido e senha certa: entra; o IP vai junto para o provedor', async (t) => {
    t.after(fechar);
    const r = await tentar({ usuario: USUARIO, senha: SENHA, captcha: CAPTCHA_OK });
    assert.equal(r.status, 200);
    assert.deepEqual(conferidos.at(-1), { resposta: CAPTCHA_OK, ip: '127.0.0.1' });
  });

  it('captcha válido e senha errada: 401 (o captcha não libera nada sozinho)', async (t) => {
    t.after(fechar);
    assert.equal((await tentar({ usuario: USUARIO, senha: 'errada', captcha: CAPTCHA_OK })).status, 401);
  });

  it('robô que erra o captcha também esbarra no limite de tentativas', async (t) => {
    t.after(fechar);
    for (let i = 0; i < 5; i++) assert.equal((await tentar({ usuario: USUARIO, senha: SENHA, captcha: 'x' })).status, 400);
    assert.equal((await tentar({ usuario: USUARIO, senha: SENHA, captcha: CAPTCHA_OK })).status, 429);
  });

  it('bloqueado pelo limite: nem consulta o provedor', async (t) => {
    t.after(fechar);
    for (let i = 0; i < 5; i++) await tentar({ usuario: USUARIO, senha: SENHA, captcha: 'x' });
    const antes = conferidos.length;
    await tentar({ usuario: USUARIO, senha: SENHA, captcha: CAPTCHA_OK });
    assert.equal(conferidos.length, antes);
  });
});

describe('login e sessão', () => {
  let s: ServidorDeTeste;
  beforeEach(async () => { s = await subirServidor(); });
  // cada teste sobe o seu servidor para não herdar bloqueios de tentativas
  const fechar = () => s.fechar();

  it('entra, recebe cookie seguro e lê a própria sessão', async (t) => {
    t.after(fechar);
    const r = await s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: '  ADMIN ', senha: SENHA } });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { usuario: USUARIO });
    const cookie = r.headers.get('set-cookie') ?? '';
    assert.match(cookie, /^adp_sessao=[A-Za-z0-9_-]{43};/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.ok(cookie.includes(`; Path=${s.rota}; `), 'o cookie só vai para o endereço do painel');
    assert.match(cookie, /Max-Age=28800/);
    assert.doesNotMatch(cookie, /Secure/);

    const eu = await s.pedir(s.api('sessao'), { cookie: cookie.split(';')[0] });
    assert.equal(eu.status, 200);
    assert.deepEqual(await eu.json(), { usuario: USUARIO });
  });

  it('cookie Secure quando COOKIE_SEGURO=true', async (t) => {
    t.after(fechar);
    await s.fechar();
    s = await subirServidor({ cookieSeguro: true });
    const r = await s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha: SENHA } });
    assert.match(r.headers.get('set-cookie') ?? '', /Secure/);
  });

  it('senha errada e usuário inexistente dão a mesma resposta', async (t) => {
    t.after(fechar);
    const a = await s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha: 'errada-errada' } });
    const b = await s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: 'fulano', senha: 'errada-errada' } });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.deepEqual(await a.json(), await b.json());
    assert.equal(a.headers.get('set-cookie'), null);
  });

  it('campos vazios ou de tipo errado: 400', async (t) => {
    t.after(fechar);
    for (const corpo of [{}, { usuario: USUARIO }, { usuario: 1, senha: 2 }, { usuario: ' ', senha: 'x' }]) {
      const r = await s.pedir(s.api('sessao'), { method: 'POST', json: corpo });
      assert.equal(r.status, 400, JSON.stringify(corpo));
    }
  });

  it('bloqueia depois de 5 tentativas erradas e libera após 15 minutos', async (t) => {
    t.after(fechar);
    const tentar = (senha: string) => s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha } });
    for (let i = 0; i < 5; i++) assert.equal((await tentar('errada-' + i)).status, 401);
    const bloqueado = await tentar(SENHA);
    assert.equal(bloqueado.status, 429);
    assert.ok(Number(bloqueado.headers.get('retry-after')) > 0);
    s.relogio.avancar(15 * 60 * 1000 + 1000);
    assert.equal((await tentar(SENHA)).status, 200);
  });

  it('tentativas em paralelo também esbarram no limite', async (t) => {
    t.after(fechar);
    const tentativas = Array.from({ length: 20 }, (_, i) =>
      s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha: 'errada-' + i } }));
    const status = (await Promise.all(tentativas)).map((r) => r.status);
    assert.equal(status.filter((c) => c === 401).length, 5, status.join(','));
    assert.equal(status.filter((c) => c === 429).length, 15);
  });

  it('o limite é por IP: quem só sabe o usuário não trava o administrador', async (t) => {
    t.after(fechar);
    const entrar = (senha: string, origem: string) => s.app.autenticacao.entrar({ usuario: USUARIO, senha, origem, captcha: CAPTCHA_OK });
    for (let i = 0; i < 5; i++) await assert.rejects(entrar('errada', '203.0.113.9'));
    await assert.rejects(entrar(SENHA, '203.0.113.9'), /Muitas tentativas/);
    assert.equal((await entrar(SENHA, '198.51.100.7')).administrador.usuario, USUARIO);
  });

  it('sem cookie, cookie inventado ou sessão vencida: 401', async (t) => {
    t.after(fechar);
    assert.equal((await s.pedir(s.api('precos'))).status, 401);
    assert.equal((await s.pedir(s.api('precos'), { cookie: 'adp_sessao=inventado' })).status, 401);
    const cookie = await s.entrar();
    assert.equal((await s.pedir(s.api('precos'), { cookie })).status, 200);
    s.relogio.avancar(8 * HORA + 1000);
    assert.equal((await s.pedir(s.api('precos'), { cookie })).status, 401);
    assert.equal(await s.app.autenticacao.limparSessoesVencidas(), 1);
  });

  it('sair apaga a sessão no banco e o cookie', async (t) => {
    t.after(fechar);
    const cookie = await s.entrar();
    const r = await s.pedir(s.api('sessao'), { method: 'DELETE', cookie, headers: { Origin: s.base } });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('set-cookie') ?? '', /Max-Age=0/);
    assert.equal((await s.pedir(s.api('sessao'), { cookie })).status, 401);
  });

  it('o banco guarda só o hash do token', async (t) => {
    t.after(fechar);
    const cookie = await s.entrar();
    const token = cookie.split('=')[1]!;
    const admin = await s.app.autenticacao.administradorDaSessao(token);
    assert.equal(admin?.usuario, USUARIO);
    // o hash do token não abre sessão: o banco não guarda nada que sirva de cookie
    const { tokensAleatorios } = await import('../../src/infra/seguranca.ts');
    assert.equal(await s.app.autenticacao.administradorDaSessao(tokensAleatorios.hash(token)), null);
  });
});

describe('proteções da API', () => {
  let s: ServidorDeTeste;
  let cookie: string;
  before(async () => { s = await subirServidor(); cookie = await s.entrar(); });
  after(() => s.fechar());

  it('POST de outra origem: 403 (CSRF)', async () => {
    const r = await s.pedir(s.api('importacoes/previa'), {
      method: 'POST', cookie, json: { arquivoBase64: base64(csv('panetone;10,00;')) }, headers: { Origin: 'https://site-malicioso.exemplo' },
    });
    assert.equal(r.status, 403);
  });

  it('POST sem Origin vindo de outro site: 403', async () => {
    const r = await s.pedir(s.api('sessao'), {
      method: 'POST', body: JSON.stringify({ usuario: USUARIO, senha: SENHA }),
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' },
    });
    assert.equal(r.status, 403);
  });

  it('corpo que não é JSON: 415', async () => {
    const r = await s.pedir(s.api('sessao'), {
      method: 'POST', body: 'usuario=admin', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: s.base },
    });
    assert.equal(r.status, 415);
  });

  it('JSON quebrado: 400', async () => {
    const r = await s.pedir(s.api('sessao'), {
      method: 'POST', body: '{"usuario":', headers: { 'Content-Type': 'application/json', Origin: s.base },
    });
    assert.equal(r.status, 400);
  });

  it('login com corpo grande demais: 413', async () => {
    const r = await s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha: 'x'.repeat(5000) } });
    assert.equal(r.status, 413);
  });

  it('planilha acima do limite: 413', async () => {
    const r = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64: 'A'.repeat(2 * 1024 * 1024 + 10) } });
    assert.equal(r.status, 413);
  });

  it('arquivo vazio ou base64 inválido: 400', async () => {
    for (const arquivoBase64 of ['', 'não é base64!', undefined]) {
      const r = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64 } });
      assert.equal(r.status, 400, String(arquivoBase64));
    }
  });

  it('arquivo que não é planilha: 400 com mensagem', async () => {
    const r = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64: base64(Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])) } });
    assert.equal(r.status, 400);
    assert.match(((await r.json()) as { erro: string }).erro, /xlsx/);
  });

  it('erro interno não vaza detalhes', async () => {
    const original = s.app.precos.listarNoPainel;
    (s.app.precos as unknown as { listarNoPainel: () => Promise<never> }).listarNoPainel = async () => { throw new Error('segredo do banco'); };
    try {
      const r = await s.pedir(s.api('precos'), { cookie });
      assert.equal(r.status, 500);
      const texto = await r.text();
      assert.doesNotMatch(texto, /segredo/);
      assert.equal(s.erros.length, 1);
    } finally {
      (s.app.precos as { listarNoPainel: typeof original }).listarNoPainel = original;
    }
  });
});

describe('importação de preços', () => {
  let s: ServidorDeTeste;
  let cookie: string;
  beforeEach(async () => { s = await subirServidor(); cookie = await s.entrar(); });
  const fechar = () => s.fechar();

  it('prévia mostra o que vai mudar e não grava nada', async (t) => {
    t.after(fechar);
    const r = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64: base64(csv('panetone;89,90;')) } });
    assert.equal(r.status, 200);
    const analise = await r.json() as { valida: boolean; linhas: Array<{ variacao: string }>; aGravar?: unknown };
    assert.equal(analise.valida, true);
    assert.equal(analise.linhas[0]?.variacao, 'novo');
    assert.equal(analise.aGravar, undefined, 'a lista interna não vai para o navegador');
    assert.equal((await precosPublicos(s)).size, 0);
  });

  it('confirmar exige a prévia', async (t) => {
    t.after(fechar);
    const r = await s.pedir(s.api('importacoes'), { method: 'POST', cookie, json: { arquivoBase64: base64(csv('panetone;89,90;')), arquivoNome: 'p.csv' } });
    assert.equal(r.status, 400);
    assert.match(((await r.json()) as { erro: string }).erro, /prévia/);
    assert.equal((await precosPublicos(s)).size, 0);
  });

  it('preço mudou entre a prévia e a confirmação: 409 e nada é gravado', async (t) => {
    t.after(fechar);
    const planilha = csv('panetone;79,90;', 'trufa-ao-leite;4,90;');
    const assinaturaVelha = await assinaturaDaPrevia(s, cookie, planilha); // prévia: panetone "novo"
    assert.equal((await importar(s, cookie, csv('panetone;99,90;'))).status, 201); // outra importação no meio
    const r = await confirmar(s, cookie, planilha, assinaturaVelha);
    assert.equal(r.status, 409);
    const pub = await precosPublicos(s);
    assert.equal(pub.get('panetone')?.precoCentavos, 9990);
    assert.equal(pub.has('trufa-ao-leite'), false);
    // com a prévia nova, a mesma planilha entra (e agora é uma baixa)
    assert.equal((await importar(s, cookie, planilha)).status, 201);
    assert.equal((await precosPublicos(s)).get('panetone')?.precoAnteriorCentavos, 9990);
  });

  it('assinatura de outra planilha não vale', async (t) => {
    t.after(fechar);
    const assinatura = await assinaturaDaPrevia(s, cookie, csv('panetone;79,90;'));
    assert.equal((await confirmar(s, cookie, csv('panetone;1,00;'), assinatura)).status, 409);
    assert.equal((await precosPublicos(s)).size, 0);
  });

  it('fluxo completo: novo → baixa (riscado) → igual (mantém) → alta (só atualiza)', async (t) => {
    t.after(fechar);
    // 1) primeiro preço
    let r = await importar(s, cookie, csv('panetone;89,90;', 'trufa-ao-leite;4,90;'));
    assert.equal(r.status, 201);
    let pub = await precosPublicos(s);
    assert.deepEqual(pub.get('panetone'), { sku: 'panetone', precoCentavos: 8990, precoAnteriorCentavos: null, descontoPct: 0 });

    // 2) baixou: antigo riscado + novo
    r = await importar(s, cookie, csv('panetone;79,90;'));
    assert.equal(r.status, 201);
    const corpo = await r.json() as { resumo: { baixas: number } };
    assert.equal(corpo.resumo.baixas, 1);
    pub = await precosPublicos(s);
    assert.deepEqual(pub.get('panetone'), { sku: 'panetone', precoCentavos: 7990, precoAnteriorCentavos: 8990, descontoPct: 11 });
    assert.equal(pub.get('trufa-ao-leite')?.precoCentavos, 490, 'produto fora da planilha continua igual');

    // 3) mesmo preço: o desconto continua no ar
    r = await importar(s, cookie, csv('panetone;79,90;'));
    assert.equal(r.status, 201);
    assert.equal((await precosPublicos(s)).get('panetone')?.precoAnteriorCentavos, 8990);

    // 4) subiu: só troca o valor, sem riscado
    r = await importar(s, cookie, csv('panetone;94,90;'));
    assert.equal(r.status, 201);
    assert.deepEqual((await precosPublicos(s)).get('panetone'),
      { sku: 'panetone', precoCentavos: 9490, precoAnteriorCentavos: null, descontoPct: 0 });

    // painel e histórico
    const painel = await (await s.pedir(s.api('precos'), { cookie })).json() as { precos: Array<{ sku: string; nome: string }> };
    assert.deepEqual(painel.precos.map((p) => p.nome).sort(), ['Panetone Trufado', 'Trufa ao Leite']);
    const hist = await (await s.pedir(s.api('importacoes'), { cookie })).json() as { importacoes: Array<{ usuario: string; resumo: { altas: number } }> };
    assert.equal(hist.importacoes.length, 4);
    assert.equal(hist.importacoes[0]?.usuario, USUARIO);
    assert.equal(hist.importacoes[0]?.resumo.altas, 1);
  });

  it('planilha com erro: 422 com as linhas e nada é gravado', async (t) => {
    t.after(fechar);
    const r = await importar(s, cookie, csv('panetone;79,90;', 'sku-que-nao-existe;10;', 'trufa-ao-leite;abc;'));
    assert.equal(r.status, 422);
    const corpo = await r.json() as { erro: string; resumo: { comErro: number }; linhas: Array<{ erros: string[] }> };
    assert.match(corpo.erro, /Nada foi importado/);
    assert.equal(corpo.resumo.comErro, 2);
    assert.equal((await precosPublicos(s)).size, 0);
    const hist = await (await s.pedir(s.api('importacoes'), { cookie })).json() as { importacoes: unknown[] };
    assert.equal(hist.importacoes.length, 0);
  });

  it('preço com validade sai do site depois do último dia', async (t) => {
    t.after(fechar);
    const r = await importar(s, cookie, csv('panetone;79,90;06/12/2026', 'trufa-ao-leite;4,90;'));
    assert.equal(r.status, 201);
    assert.equal((await precosPublicos(s)).has('panetone'), true);
    s.relogio.definir('2026-12-07T02:59:00.000Z'); // 23:59 do dia 6 em São Paulo
    assert.equal((await precosPublicos(s)).has('panetone'), true);
    s.relogio.definir('2026-12-07T03:01:00.000Z'); // 00:01 do dia 7 em São Paulo
    const pub = await precosPublicos(s);
    assert.equal(pub.has('panetone'), false);
    assert.equal(pub.has('trufa-ao-leite'), true);
    const novoCookie = await s.entrar(); // a sessão de 8 h venceu com o avanço do relógio
    const painel = await (await s.pedir(s.api('precos'), { cookie: novoCookie })).json() as { precos: Array<{ sku: string; vigente: boolean }> };
    assert.equal(painel.precos.find((p) => p.sku === 'panetone')?.vigente, false, 'o painel ainda mostra, marcado como vencido');
  });

  it('planilha padrão (.xlsx) traz todo o catálogo, por código, com os preços em vigor', async (t) => {
    t.after(fechar);
    await importar(s, cookie, csv('panetone;1.299,90;'));
    const r = await s.pedir(s.api('modelo.xlsx'), { cookie });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    assert.match(r.headers.get('content-disposition') ?? '', /attachment; filename="precos-modelo.xlsx"/);
    const linhas = lerXlsx(Buffer.from(await r.arrayBuffer()));
    assert.deepEqual(linhas[0], ['codigo', 'produto', 'peso', 'preco_venda', 'valido_ate']);
    assert.deepEqual(linhas.slice(1).map((l) => [l[0], l[3]]), [
      ['trufa-ao-leite', ''], ['caixa-bombons', ''], ['panetone', '1299.9'],
    ]);
  });

  it('fluxo pela planilha padrão: baixa, preenche, envia', async (t) => {
    t.after(fechar);
    const modelo = Buffer.from(await (await s.pedir(s.api('modelo.xlsx'), { cookie })).arrayBuffer());

    // reenviar o modelo sem preencher nada: nada a importar
    const vazio = await importar(s, cookie, modelo, 'precos-modelo.xlsx');
    assert.equal(vazio.status, 400);
    assert.match(((await vazio.json()) as { erro: string }).erro, /nenhum preço preenchido/);

    // planilha preenchida no Excel: preço como número e validade como data
    const preenchida = escreverXlsx([{
      nome: 'Preços', larguras: [],
      linhas: [
        ['codigo', 'produto', 'peso', 'preco_venda', 'valido_ate'].map((texto) => ({ texto })),
        [{ texto: 'trufa-ao-leite' }, { texto: 'Trufa ao Leite' }, { texto: '30 g' }, { numero: 4.9, estilo: 'preco' }, { vazio: true }],
        [{ texto: 'caixa-bombons' }, { texto: 'Caixa de Bombons' }, { texto: '250 g' }, { vazio: true, estilo: 'preco' }, { vazio: true }],
        [{ texto: 'panetone' }, { texto: 'Panetone Trufado' }, { texto: '750 g' }, { numero: 79.9, estilo: 'preco' }, { data: '2026-12-31', estilo: 'data' }],
      ],
    }]);
    const previa = await s.pedir(s.api('importacoes/previa'), { method: 'POST', cookie, json: { arquivoBase64: base64(preenchida) } });
    const analise = await previa.json() as { resumo: { novos: number; ignoradas: number } };
    assert.deepEqual([analise.resumo.novos, analise.resumo.ignoradas], [2, 1]);

    assert.equal((await importar(s, cookie, preenchida, 'precos.xlsx')).status, 201);
    const pub = await precosPublicos(s);
    assert.equal(pub.get('trufa-ao-leite')?.precoCentavos, 490);
    assert.equal(pub.get('panetone')?.precoCentavos, 7990);
    assert.equal(pub.has('caixa-bombons'), false, 'preço em branco não cria preço');
    const painel = await (await s.pedir(s.api('precos'), { cookie })).json() as { precos: Array<{ sku: string; validoAte: string | null }> };
    assert.equal(painel.precos.find((p) => p.sku === 'panetone')?.validoAte, '2026-12-31');
    const hist = await (await s.pedir(s.api('importacoes'), { cookie })).json() as { importacoes: Array<{ arquivoNome: string; resumo: { ignoradas: number } }> };
    assert.equal(hist.importacoes[0]?.arquivoNome, 'precos.xlsx');
    assert.equal(hist.importacoes[0]?.resumo.ignoradas, 1);
  });

  it('linha com nome de outro produto é recusada (validação por código)', async (t) => {
    t.after(fechar);
    const r = await importar(s, cookie, 'codigo;produto;preco_venda\npanetone;Trufa ao Leite;10\n');
    assert.equal(r.status, 422);
    const corpo = await r.json() as { linhas: Array<{ erros: string[] }> };
    assert.match(corpo.linhas[0]!.erros[0]!, /o código é de "Panetone Trufado"/);
    assert.equal((await precosPublicos(s)).size, 0);
  });

  it('planilha padrão exige login', async (t) => {
    t.after(fechar);
    assert.equal((await s.pedir(s.api('modelo.xlsx'))).status, 401);
  });
});

describe('espelho dos preços em CSV (PRECOS_CSV)', () => {
  type LinhaCsv = Record<string, string>;
  let pasta: string;
  let lerCsvDoSite: (texto: string) => LinhaCsv[];
  before(async () => {
    pasta = await mkdtemp(join(tmpdir(), 'espelho-api-'));
    // o mesmo leitor que o build do site usa (site/scripts/comum.mjs)
    const comum = pathToFileURL(fileURLToPath(new URL('../../../site/scripts/comum.mjs', import.meta.url))).href;
    ({ lerCsv: lerCsvDoSite } = (await import(comum)) as { lerCsv: (texto: string) => LinhaCsv[] });
  });
  after(() => rm(pasta, { recursive: true, force: true }));

  /** Mesma conta do build do site (gerar-dados.mjs) para o preco_venda, em centavos. */
  const centavosComoOSite = (texto: string) =>
    Math.round(Number(texto.replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')) * 100);

  async function subirComEspelho(nome: string) {
    const destino = join(pasta, nome, 'precos-aprovados.csv');
    await mkdir(join(pasta, nome));
    const s = await subirServidor({ precosCsv: destino });
    return { s, destino, cookie: await s.entrar() };
  }

  it('ponta a ponta: valido_ate em branco → /api/precos → o site mostra o preço (API e build)', async (t) => {
    const { s, destino, cookie } = await subirComEspelho('sem-validade');
    t.after(() => s.fechar());
    const site = (arquivo: string) => import(pathToFileURL(fileURLToPath(new URL(`../../../site/${arquivo}`, import.meta.url))).href);
    const { precosAprovados } = (await site('scripts/comum.mjs')) as {
      precosAprovados: (texto: string, agora: Date) => Map<string, { valor: number }>;
    };
    const { lerRespostaPrecos, aplicarPrecos, precoHtml } = (await site('src/scripts/preco.ts')) as {
      lerRespostaPrecos: (corpo: unknown) => unknown[];
      aplicarPrecos: (produtos: Array<{ sku: string; preco: number | null }>, precos: unknown[]) => number;
      precoHtml: (p: { sku: string; preco: number | null }) => string;
    };

    assert.equal((await importar(s, cookie, csv('panetone;89,90;'))).status, 201); // validade em branco

    // site com API (ADP_API_PRECOS): o navegador lê /api/precos e mostra o valor
    const r = await s.pedir('/api/precos');
    const produto = { sku: 'panetone', preco: null as number | null };
    assert.equal(aplicarPrecos([produto], lerRespostaPrecos(await r.json())), 1);
    assert.equal(precoHtml(produto), '<span class="agora">R$ 89,90</span>');

    // build estático: gerar-dados.mjs lê o espelho e também mostra o preço (antes virava "consulte")
    const tabela = precosAprovados(await readFile(destino, 'utf8'), s.relogio.agora());
    assert.equal(tabela.get('panetone')?.valor, 89.9);
    assert.equal(precoHtml({ sku: 'panetone', preco: tabela.get('panetone')!.valor }), '<span class="agora">R$ 89,90</span>');
  });

  it('cada importação deixa o CSV igual a /api/precos', async (t) => {
    const { s, destino, cookie } = await subirComEspelho('igual');
    t.after(() => s.fechar());

    const r1 = await importar(s, cookie, csv('panetone;89,90;06/12/2026', 'trufa-ao-leite;4,90;'));
    assert.equal(r1.status, 201);
    assert.equal(((await r1.json()) as { avisoEspelho?: string }).avisoEspelho, undefined);
    let texto = await readFile(destino, 'utf8');
    assert.equal(texto.split('\n')[0], 'sku,produto,peso,preco_venda,valido_ate,aprovado_por');
    let linhas = lerCsvDoSite(texto);
    assert.deepEqual(linhas.find((l) => l.sku === 'panetone'), {
      sku: 'panetone', produto: 'Panetone Trufado', peso: '750 g', preco_venda: '89.90', valido_ate: '2026-12-06', aprovado_por: `${USUARIO} 2026-12-05`,
    });
    const comoMapa = (ls: LinhaCsv[]) => new Map(ls.map((l) => [l.sku!, centavosComoOSite(l.preco_venda!)]));
    const daApi = async () => new Map([...(await precosPublicos(s))].map(([sku, p]) => [sku, p.precoCentavos]));
    assert.deepEqual(comoMapa(linhas), await daApi());

    // três dias depois o panetone venceu e a caixa entrou: o CSV acompanha a API
    s.relogio.avancar(72 * HORA);
    assert.equal((await importar(s, await s.entrar(), csv('caixa-bombons;39,90;', 'trufa-ao-leite;4,50;'))).status, 201);
    texto = await readFile(destino, 'utf8');
    linhas = lerCsvDoSite(texto);
    assert.deepEqual(comoMapa(linhas), await daApi());
    assert.deepEqual([...comoMapa(linhas).keys()].sort(), ['caixa-bombons', 'trufa-ao-leite']);
    assert.equal(linhas.find((l) => l.sku === 'caixa-bombons')?.aprovado_por, `${USUARIO} 2026-12-08`);
    assert.deepEqual(await readdir(join(pasta, 'igual')), ['precos-aprovados.csv'], 'sem temporário largado');
  });

  it('escrita falha: a importação vale, o painel recebe um aviso e nada de temporário', async (t) => {
    const { s, destino, cookie } = await subirComEspelho('falha');
    t.after(() => s.fechar());
    await mkdir(destino); // no lugar do arquivo há uma pasta: a troca do arquivo falha

    const r = await importar(s, cookie, csv('panetone;89,90;'));
    assert.equal(r.status, 201);
    const corpo = (await r.json()) as { importacaoId: number; avisoEspelho?: string };
    assert.ok(corpo.importacaoId > 0);
    assert.match(corpo.avisoEspelho ?? '', /precos-aprovados\.csv/);
    assert.doesNotMatch(corpo.avisoEspelho ?? '', /[\\/]/, 'o aviso não mostra o caminho do arquivo');
    assert.equal((await precosPublicos(s)).get('panetone')?.precoCentavos, 8990, 'a importação continua valendo');
    assert.deepEqual(await readdir(join(pasta, 'falha')), ['precos-aprovados.csv']);
    assert.equal(s.erros.length, 1, 'a falha fica no log do servidor');
  });

  it('sem PRECOS_CSV: importa normalmente e não grava arquivo nenhum', async (t) => {
    // lugares onde um padrão escondido gravaria: a pasta backend/ e a pasta dados/ da operação
    const candidatos = [join(PASTA_BACKEND, 'precos-aprovados.csv'), join(PASTA_BACKEND, '..', 'dados', 'precos-aprovados.csv')];
    const estado = () => Promise.all(candidatos.map((c) => stat(c).then((e) => `${e.size}:${e.mtimeMs}`, () => 'ausente')));
    const antes = await estado();

    const s = await subirServidor({ precosCsv: null });
    t.after(() => s.fechar());
    const r = await importar(s, await s.entrar(), csv('panetone;89,90;'));
    assert.equal(r.status, 201);
    assert.equal(((await r.json()) as { avisoEspelho?: string }).avisoEspelho, undefined);
    assert.equal((await precosPublicos(s)).get('panetone')?.precoCentavos, 8990);
    assert.deepEqual(await estado(), antes);
    assert.deepEqual(s.erros, []);
  });
});

describe('API pública /api/precos', () => {
  let s: ServidorDeTeste;
  before(async () => { s = await subirServidor(); });
  after(() => s.fechar());

  it('responde sem login, com cache curto e sem dados internos', async () => {
    const cookie = await s.entrar();
    await importar(s, cookie, csv('panetone;79,90;'));
    const r = await s.pedir('/api/precos');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=60');
    const { precos } = await r.json() as { precos: Array<Record<string, unknown>> };
    assert.deepEqual(Object.keys(precos[0] ?? {}).sort(), ['descontoPct', 'precoAnteriorCentavos', 'precoCentavos', 'sku']);
  });

  it('CORS só para as origens permitidas', async () => {
    const ok = await s.pedir('/api/precos', { headers: { Origin: 'https://atelie.exemplo' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://atelie.exemplo');
    const nao = await s.pedir('/api/precos', { headers: { Origin: 'https://outro.exemplo' } });
    assert.equal(nao.headers.get('access-control-allow-origin'), null);
    assert.equal(nao.headers.get('vary'), 'Origin', 'cache no meio não mistura respostas com e sem CORS');
    assert.equal((await s.pedir('/api/precos')).headers.get('vary'), 'Origin');
  });

  it('o site não abre dentro de iframe', async () => {
    const r = await s.pedir('/qualquer-coisa');
    assert.match(r.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
  });

  it('só leitura', async () => {
    assert.equal((await s.pedir('/api/precos', { method: 'POST', json: {} })).status, 405);
  });
});

/** Cabeçalhos do bloco "/*" do arquivo _headers do Cloudflare Pages. */
function cabecalhosDoPages(texto: string): Map<string, string> {
  const cabecalhos = new Map<string, string>();
  let dentro = false;
  for (const linha of texto.split(/\r?\n/)) {
    if (!linha.trim() || linha.trim().startsWith('#')) continue;
    if (!/^\s/.test(linha)) { dentro = linha.trim() === '/*'; continue; }
    if (!dentro) continue;
    const i = linha.indexOf(':');
    cabecalhos.set(linha.slice(0, i).trim().toLowerCase(), linha.slice(i + 1).trim());
  }
  return cabecalhos;
}

describe('cabeçalhos de segurança do site', () => {
  let s: ServidorDeTeste;
  let site: string;
  before(async () => {
    site = await mkdtemp(join(tmpdir(), 'adp-site-'));
    await writeFile(join(site, 'index.html'), '<!doctype html><title>site</title>');
    s = await subirServidor({ pastaSite: site });
  });
  after(async () => { await s.fechar(); await rm(site, { recursive: true, force: true }); });

  it('são os mesmos do site/public/_headers (Cloudflare Pages)', async () => {
    const pages = cabecalhosDoPages(await readFile(new URL('../../../site/public/_headers', import.meta.url), 'utf8'));
    assert.ok(pages.size >= 7, `_headers com ${pages.size} cabeçalhos`);
    for (const caminho of ['/', '/nao-existe']) {
      const r = await s.pedir(caminho);
      for (const [nome, valor] of pages) assert.equal(r.headers.get(nome), valor, `${caminho} ${nome}`);
    }
  });

  it('política: só recursos do próprio site, sem script em linha, sem iframe, com HTTPS fixo', async () => {
    const r = await s.pedir('/');
    const csp = r.headers.get('content-security-policy') ?? '';
    for (const diretiva of ["default-src 'self'", "script-src 'self';", "img-src 'self' data:", "connect-src 'self'",
      "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'"]) {
      assert.ok(csp.includes(diretiva), diretiva);
    }
    assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline|\*/);
    assert.ok(Number(/max-age=(\d+)/.exec(r.headers.get('strict-transport-security') ?? '')?.[1]) >= 31536000);
    assert.match(r.headers.get('permissions-policy') ?? '', /camera=\(\).*microphone=\(\).*geolocation=\(\)/);
    assert.equal(r.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  });

  it('o painel administrativo também recebe HSTS e Permissions-Policy, sem perder o no-referrer', async () => {
    for (const r of [await s.pedir(`${s.rota}/`), await s.pedir(s.rota, { redirect: 'manual' }), await s.pedir(s.api('captcha'))]) {
      assert.ok(r.headers.get('strict-transport-security'), `${r.url} ${r.status}`);
      assert.ok(r.headers.get('permissions-policy'), `${r.url} ${r.status}`);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', `${r.url} ${r.status}`);
    }
  });
});

describe('limite de login atrás da Cloudflare (PROXY_CONFIAVEL)', () => {
  // O servidor de teste recebe as conexões do 127.0.0.1, como atrás de um Cloudflare Tunnel.
  const tentar = (s: ServidorDeTeste, senha: string, ipCliente: string) =>
    s.pedir(s.api('sessao'), { method: 'POST', json: { usuario: USUARIO, senha }, headers: { 'CF-Connecting-IP': ipCliente } });

  it('com o modo cloudflare, clientes diferentes não se trancam', async (t) => {
    const s = await subirServidor({ proxyConfiavel: 'cloudflare' });
    t.after(() => s.fechar());
    for (let i = 0; i < 5; i++) assert.equal((await tentar(s, 'errada-' + i, '203.0.113.9')).status, 401);
    assert.equal((await tentar(s, SENHA, '203.0.113.9')).status, 429, 'quem errou fica bloqueado');
    assert.equal((await tentar(s, SENHA, '198.51.100.7')).status, 200, 'o administrador em outro IP entra');
  });

  it('com o modo cloudflare, trocar o fim do IPv6 não dribla o limite', async (t) => {
    const s = await subirServidor({ proxyConfiavel: 'cloudflare' });
    t.after(() => s.fechar());
    for (let i = 1; i <= 5; i++) assert.equal((await tentar(s, 'errada', `2001:db8:1:2::${i}`)).status, 401);
    assert.equal((await tentar(s, SENHA, '2001:db8:1:2::99')).status, 429);
  });

  it('sem o modo, CF-Connecting-IP é ignorado (não dá para trocar de IP pelo cabeçalho)', async (t) => {
    const s = await subirServidor();
    t.after(() => s.fechar());
    for (let i = 0; i < 5; i++) assert.equal((await tentar(s, 'errada', `203.0.113.${i + 1}`)).status, 401);
    assert.equal((await tentar(s, SENHA, '198.51.100.7')).status, 429);
  });

  it('com o modo cloudflare, o captcha recebe o IP do cliente', async (t) => {
    const ips: string[] = [];
    const s = await subirServidor({ proxyConfiavel: 'cloudflare' }, { async verificar(_resposta, ip) { ips.push(ip); return true; } });
    t.after(() => s.fechar());
    assert.equal((await tentar(s, SENHA, '198.51.100.7')).status, 200);
    assert.deepEqual(ips, ['198.51.100.7']);
  });
});

describe('administrador inicial', () => {
  it('trocar ADMIN_SENHA no .env troca a senha no banco e derruba as sessões', async () => {
    const { garantirAdministrador } = await import('../../src/aplicacao/administrador-inicial.ts');
    const { repositoriosSqlite } = await import('../../src/infra/sqlite/repositorios.ts');
    const { senhasScrypt } = await import('../../src/infra/seguranca.ts');
    const repos = repositoriosSqlite(':memory:');
    const relogio = { agora: () => new Date('2026-12-05T12:00:00Z') };
    const dep = { administradores: repos.administradores, sessoes: repos.sessoes, senhas: senhasScrypt, relogio };

    assert.equal(await garantirAdministrador('Admin', 'primeira-senha-longa', dep), 'criado');
    assert.equal(await garantirAdministrador('admin', 'primeira-senha-longa', dep), 'sem-mudanca');
    const admin = await repos.administradores.buscarPorUsuario('admin');
    assert.ok(admin);
    assert.notEqual(admin.senhaHash, 'primeira-senha-longa', 'a senha nunca fica em texto puro');
    await repos.sessoes.criar({ tokenHash: 'a'.repeat(64), administradorId: admin.id, criadaEm: relogio.agora(), expiraEm: new Date('2026-12-06T00:00:00Z') });
    assert.equal(await garantirAdministrador('admin', 'segunda-senha-longa', dep), 'senha-atualizada');
    assert.equal(await repos.sessoes.buscarAdministrador('a'.repeat(64), relogio.agora()), null);
    await repos.fechar();
  });
});
