import { isIPv6 } from 'node:net';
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

/**
 * Chave do limite de login para um IP. IPv6: quem tem um endereço costuma ter a rede /64 inteira,
 * então trocar o fim do endereço não pode zerar a contagem.
 */
export function chaveDoLimite(ip: string): string {
  if (!isIPv6(ip)) return `ip:${ip}`;
  return `ip6:${expandirIPv6(ip).slice(0, 4).join(':')}::/64`;
}

/** 8 grupos de 4 dígitos hexadecimais, minúsculos (IPv6 já validado). */
function expandirIPv6(ip: string): string[] {
  const [inicio = '', fim = ''] = ip.toLowerCase().split('::');
  const grupos = (parte: string) => (parte ? parte.split(':') : []);
  const esquerda = grupos(inicio);
  const direita = ip.includes('::') ? grupos(fim) : [];
  const zeros = Array<string>(8 - esquerda.length - direita.length).fill('0');
  return [...esquerda, ...zeros, ...direita].map((g) => g.padStart(4, '0'));
}
