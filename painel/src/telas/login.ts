import { api, ErroApi } from '../api.ts';
import { aviso, el, trocarConteudo } from '../dom.ts';

/** Tela de entrada. Chama `aoEntrar` com o usuário quando o login dá certo. */
export function telaLogin(aoEntrar: (usuario: string) => void): HTMLElement {
  const usuario = el('input', { id: 'usuario', name: 'usuario', autocomplete: 'username', required: true, maxlength: '200' });
  const senha = el('input', {
    id: 'senha', name: 'senha', type: 'password', autocomplete: 'current-password', required: true, maxlength: '200',
  });
  const botao = el('button', { type: 'submit', class: 'botao botao-principal' }, 'Entrar');
  const mensagem = el('div', { class: 'mensagem' });

  const formulario = el('form', { class: 'cartao login', novalidate: true },
    el('p', { class: 'sobretitulo' }, 'Ateliê Doce Presente'),
    el('h1', {}, 'Painel de preços'),
    el('label', { for: 'usuario' }, 'Usuário'), usuario,
    el('label', { for: 'senha' }, 'Senha'), senha,
    mensagem,
    botao,
  );

  formulario.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (!usuario.value.trim() || !senha.value) {
      trocarConteudo(mensagem, aviso('Preencha usuário e senha.', 'erro'));
      return;
    }
    botao.disabled = true;
    trocarConteudo(mensagem);
    try {
      const { usuario: nome } = await api.entrar(usuario.value, senha.value);
      aoEntrar(nome);
    } catch (erro) {
      senha.value = '';
      trocarConteudo(mensagem, aviso(erro instanceof ErroApi ? erro.message : 'Não foi possível entrar.', 'erro'));
      senha.focus();
    } finally {
      botao.disabled = false;
    }
  });

  queueMicrotask(() => usuario.focus());
  return el('main', { class: 'centro' }, formulario);
}
