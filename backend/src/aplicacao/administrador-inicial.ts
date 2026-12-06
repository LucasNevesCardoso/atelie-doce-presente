import { normalizarUsuario } from './autenticacao.ts';
import type { Relogio, RepositorioAdministradores, RepositorioSessoes, Senhas } from './portas.ts';

export interface DependenciasAdministradorInicial {
  readonly administradores: RepositorioAdministradores;
  readonly sessoes: RepositorioSessoes;
  readonly senhas: Senhas;
  readonly relogio: Relogio;
}

export type ResultadoAdministradorInicial = 'criado' | 'senha-atualizada' | 'sem-mudanca';

/**
 * O .env é a fonte do login do painel: cria o administrador na primeira vez e,
 * quando a senha muda no .env, troca o hash guardado e derruba as sessões abertas.
 */
export async function garantirAdministrador(
  usuario: string,
  senha: string,
  dep: DependenciasAdministradorInicial,
): Promise<ResultadoAdministradorInicial> {
  const nome = normalizarUsuario(usuario);
  const existente = await dep.administradores.buscarPorUsuario(nome);
  if (!existente) {
    await dep.administradores.criar(nome, await dep.senhas.gerarHash(senha), dep.relogio.agora());
    return 'criado';
  }
  if (await dep.senhas.conferir(senha, existente.senhaHash)) return 'sem-mudanca';
  await dep.administradores.trocarSenha(existente.id, await dep.senhas.gerarHash(senha));
  await dep.sessoes.removerDoAdministrador(existente.id);
  return 'senha-atualizada';
}
