import type { Relogio } from './portas.ts';

export interface LimiteTentativas {
  /** Segundos até poder tentar de novo; 0 = liberado. */
  segundosBloqueado(chave: string): number;
  registrarFalha(chave: string): void;
  limpar(chave: string): void;
}

export interface OpcoesLimite {
  readonly maximoFalhas: number;
  readonly janelaMs: number;
  readonly relogio: Relogio;
}

/** Janela deslizante em memória: depois de N falhas na janela, bloqueia até a falha mais antiga sair dela. */
export function criarLimiteTentativas({ maximoFalhas, janelaMs, relogio }: OpcoesLimite): LimiteTentativas {
  const falhas = new Map<string, number[]>();

  const recentes = (chave: string) => {
    const corte = relogio.agora().getTime() - janelaMs;
    const lista = (falhas.get(chave) ?? []).filter((t) => t > corte);
    if (lista.length) falhas.set(chave, lista);
    else falhas.delete(chave);
    return lista;
  };

  return {
    segundosBloqueado(chave) {
      const lista = recentes(chave);
      if (lista.length < maximoFalhas) return 0;
      const liberaEm = lista[lista.length - maximoFalhas] + janelaMs;
      return Math.max(1, Math.ceil((liberaEm - relogio.agora().getTime()) / 1000));
    },
    registrarFalha(chave) {
      falhas.set(chave, [...recentes(chave), relogio.agora().getTime()]);
    },
    limpar(chave) {
      falhas.delete(chave);
    },
  };
}
