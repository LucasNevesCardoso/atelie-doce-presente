import { ErroCaptcha, ErroMuitasTentativas, ErroNaoAutenticado, ErroValidacao } from '../dominio/erros.ts';
import { chaveDoLimite, type LimiteTentativas } from './limite-tentativas.ts';
import type {
  Administrador, Relogio, RepositorioAdministradores, RepositorioSessoes, Senhas, Tokens, VerificadorHumano,
} from './portas.ts';

export interface Credenciais {
  readonly usuario: string;
  readonly senha: string;
  /** IP de quem tentou entrar, para limitar tentativas. */
  readonly origem: string;
  /** Resposta do captcha gerada no navegador. */
  readonly captcha: string;
}

export interface SessaoAberta {
  readonly token: string;
  readonly administrador: Administrador;
  readonly expiraEm: Date;
}

export interface Autenticacao {
  entrar(credenciais: Credenciais): Promise<SessaoAberta>;
  administradorDaSessao(token: string | undefined): Promise<Administrador | null>;
  sair(token: string | undefined): Promise<void>;
  limparSessoesVencidas(): Promise<number>;
}

export interface DependenciasAutenticacao {
  readonly administradores: RepositorioAdministradores;
  readonly sessoes: RepositorioSessoes;
  readonly senhas: Senhas;
  readonly tokens: Tokens;
  readonly relogio: Relogio;
  readonly limite: LimiteTentativas;
  readonly humano: VerificadorHumano;
  readonly duracaoSessaoMs: number;
  /** Hash usado quando o usuário não existe, para a resposta levar o mesmo tempo. */
  readonly hashFalso: string;
}

/** Ação que o painel informa ao captcha: resposta gerada para outro formulário não vale no login. */
export const ACAO_LOGIN = 'login';

const TAMANHO_MAXIMO = 200;
const MENSAGEM_LOGIN_INVALIDO = 'Usuário ou senha incorretos.';

/** Usuário sem diferença de maiúsculas e espaços nas pontas. */
export const normalizarUsuario = (usuario: string) => usuario.trim().toLowerCase();

export function criarAutenticacao(dep: DependenciasAutenticacao): Autenticacao {
  return {
    async entrar({ usuario, senha, origem, captcha }) {
      validarFormato(usuario, senha);
      const nome = normalizarUsuario(usuario);
      // Por IP, não por usuário: assim ninguém trava o administrador só sabendo o nome dele.
      const chave = chaveDoLimite(origem);
      const espera = dep.limite.segundosBloqueado(chave);
      if (espera > 0) throw new ErroMuitasTentativas(espera);
      // Conta a tentativa antes de qualquer await: pedidos em paralelo também esbarram no limite.
      dep.limite.registrarFalha(chave);
      // Captcha antes da senha: robô não chega a testar senha nem gasta o scrypt do servidor.
      if (!(await dep.humano.verificar(captcha, origem))) throw new ErroCaptcha();

      const admin = await dep.administradores.buscarPorUsuario(nome);
      const senhaConfere = await dep.senhas.conferir(senha, admin?.senhaHash ?? dep.hashFalso);
      if (!admin || !senhaConfere) throw new ErroNaoAutenticado(MENSAGEM_LOGIN_INVALIDO);

      dep.limite.limpar(chave);
      const agora = dep.relogio.agora();
      const token = dep.tokens.gerar();
      const expiraEm = new Date(agora.getTime() + dep.duracaoSessaoMs);
      await dep.sessoes.criar({ tokenHash: dep.tokens.hash(token), administradorId: admin.id, criadaEm: agora, expiraEm });
      await dep.administradores.registrarEntrada(admin.id, agora);
      return { token, administrador: { id: admin.id, usuario: admin.usuario }, expiraEm };
    },

    async administradorDaSessao(token) {
      if (!token) return null;
      return dep.sessoes.buscarAdministrador(dep.tokens.hash(token), dep.relogio.agora());
    },

    async sair(token) {
      if (token) await dep.sessoes.remover(dep.tokens.hash(token));
    },

    limparSessoesVencidas: () => dep.sessoes.removerExpiradas(dep.relogio.agora()),
  };
}

function validarFormato(usuario: unknown, senha: unknown): void {
  if (typeof usuario !== 'string' || typeof senha !== 'string' || !usuario.trim() || !senha) {
    throw new ErroValidacao('Informe usuário e senha.');
  }
  if (usuario.length > TAMANHO_MAXIMO || senha.length > TAMANHO_MAXIMO) {
    throw new ErroNaoAutenticado(MENSAGEM_LOGIN_INVALIDO);
  }
}
