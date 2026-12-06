// Ponto de entrada do painel administrativo.
import { api, ErroApi } from './api.ts';
import { aviso, el, trocarConteudo } from './dom.ts';
import { telaImportar } from './telas/importar.ts';
import { telaHistorico, telaPrecos } from './telas/listas.ts';
import { telaLogin } from './telas/login.ts';

const raiz = document.getElementById('app');
if (!raiz) throw new Error('Elemento #app não encontrado.');
const app: HTMLElement = raiz;

type Aba = 'importar' | 'precos' | 'historico';
const ABAS: ReadonlyArray<[Aba, string]> = [['importar', 'Importar'], ['precos', 'Preços atuais'], ['historico', 'Histórico']];

function mostrarLogin(): void {
  trocarConteudo(app, telaLogin(mostrarPainel));
}

function mostrarPainel(usuario: string): void {
  const conteudo = el('div', { class: 'conteudo' });
  const botoes = new Map<Aba, HTMLButtonElement>();

  async function abrir(aba: Aba): Promise<void> {
    for (const [nome, botao] of botoes) botao.setAttribute('aria-current', String(nome === aba));
    try {
      if (aba === 'importar') trocarConteudo(conteudo, telaImportar(() => void abrir('precos'), mostrarLogin));
      else trocarConteudo(conteudo, aba === 'precos' ? await telaPrecos() : await telaHistorico());
    } catch (erro) {
      if (erro instanceof ErroApi && erro.status === 401) return mostrarLogin();
      trocarConteudo(conteudo, aviso(erro instanceof Error ? erro.message : 'Algo deu errado.', 'erro'));
    }
  }

  const navegacao = el('nav', { class: 'abas', 'aria-label': 'Seções' });
  for (const [aba, texto] of ABAS) {
    const botao = el('button', { type: 'button', class: 'aba' }, texto);
    botao.addEventListener('click', () => void abrir(aba));
    botoes.set(aba, botao);
    navegacao.append(botao);
  }

  const sair = el('button', { type: 'button', class: 'botao botao-discreto' }, 'Sair');
  sair.addEventListener('click', async () => {
    await api.sair().catch(() => undefined);
    mostrarLogin();
  });

  trocarConteudo(app,
    el('header', { class: 'topo' },
      el('div', {}, el('p', { class: 'sobretitulo' }, 'Ateliê Doce Presente'), el('strong', {}, 'Painel de preços')),
      el('div', { class: 'conta' }, el('span', {}, usuario), sair),
    ),
    navegacao,
    el('main', {}, conteudo),
  );
  void abrir('importar');
}

api.sessaoAtual().then(({ usuario }) => mostrarPainel(usuario), mostrarLogin);
