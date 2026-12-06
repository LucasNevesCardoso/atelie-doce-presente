import { api, ErroApi } from '../api.ts';
import { montarCaptcha, semCaptcha, type Captcha } from '../captcha.ts';
import { aviso, el, trocarConteudo } from '../dom.ts';

/** Tela de entrada. Chama `aoEntrar` com o usuário quando o login dá certo. */
export function telaLogin(aoEntrar: (usuario: string) => void): HTMLElement {
  const usuario = el('input', { id: 'usuario', name: 'usuario', autocomplete: 'username', required: true, maxlength: '200' });
  const senha = el('input', {
    id: 'senha', name: 'senha', type: 'password', autocomplete: 'current-password', required: true, maxlength: '200',
  });
  const quadroCaptcha = el('div', { class: 'captcha', 'aria-label': 'Verificação de segurança' });
  const botao = el('button', { type: 'submit', class: 'botao botao-principal', disabled: true }, 'Entrar');
  const mensagem = el('div', { class: 'mensagem' });

  const formulario = el('form', { class: 'cartao login', novalidate: true },
    el('p', { class: 'sobretitulo' }, 'Ateliê Doce Presente'),
    el('h1', {}, 'Painel de preços'),
    el('label', { for: 'usuario' }, 'Usuário'), usuario,
    el('label', { for: 'senha' }, 'Senha'), senha,
    quadroCaptcha,
    mensagem,
    botao,
  );

  let captcha: Captcha | null = null;
  let enviando = false;
  const atualizarBotao = () => { botao.disabled = enviando || captcha === null || captcha.resposta() === null; };

  void prepararCaptcha();

  async function prepararCaptcha(): Promise<void> {
    try {
      const { chaveSite, acao } = await api.captcha();
      if (!chaveSite) {
        quadroCaptcha.remove();
        captcha = semCaptcha;
      } else {
        captcha = await montarCaptcha(quadroCaptcha, chaveSite, acao, atualizarBotao);
      }
      atualizarBotao();
    } catch {
      trocarConteudo(mensagem, aviso('Não foi possível carregar a verificação de segurança. Confira a internet e recarregue a página.', 'erro'));
    }
  }

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!usuario.value.trim() || !senha.value) {
      trocarConteudo(mensagem, aviso('Preencha usuário e senha.', 'erro'));
      return;
    }
    const resposta = captcha?.resposta();
    if (!captcha || resposta == null) {
      trocarConteudo(mensagem, aviso('Espere a verificação de segurança terminar.', 'erro'));
      return;
    }
    enviando = true;
    atualizarBotao();
    trocarConteudo(mensagem);
    try {
      const { usuario: nome } = await api.entrar(usuario.value, senha.value, resposta);
      aoEntrar(nome);
    } catch (erro) {
      senha.value = '';
      trocarConteudo(mensagem, aviso(erro instanceof ErroApi ? erro.message : 'Não foi possível entrar.', 'erro'));
      captcha.renovar(); // cada verificação vale uma tentativa
      senha.focus();
    } finally {
      enviando = false;
      atualizarBotao();
    }
  });

  queueMicrotask(() => usuario.focus());
  return el('main', { class: 'centro' }, formulario);
}
