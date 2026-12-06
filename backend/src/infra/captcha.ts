// Captcha do login: Cloudflare Turnstile (gratuito). A chave secreta fica só no servidor.
import { ACAO_LOGIN } from '../aplicacao/autenticacao.ts';
import type { VerificadorHumano } from '../aplicacao/portas.ts';

const URL_VERIFICACAO = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
/** Tamanho máximo de uma resposta do Turnstile, pela documentação. */
const TAMANHO_MAXIMO_RESPOSTA = 2048;

export interface OpcoesTurnstile {
  readonly chaveSecreta: string;
  /** true em produção: recusa resposta sem a ação "login". */
  readonly exigirAcao?: boolean;
  readonly fetch?: typeof fetch;
  readonly tempoLimiteMs?: number;
}

interface RespostaTurnstile {
  readonly success?: unknown;
  readonly action?: unknown;
}

/** Confere a resposta no Cloudflare. Rede fora ou resposta estranha = recusa (falha fechada). */
export function verificadorTurnstile({
  chaveSecreta, exigirAcao = true, fetch: buscar = fetch, tempoLimiteMs = 8000,
}: OpcoesTurnstile): VerificadorHumano {
  return {
    async verificar(resposta, ip) {
      if (!resposta || resposta.length > TAMANHO_MAXIMO_RESPOSTA) return false;
      try {
        const r = await buscar(URL_VERIFICACAO, {
          method: 'POST',
          body: new URLSearchParams({ secret: chaveSecreta, response: resposta, remoteip: ip }),
          signal: AbortSignal.timeout(tempoLimiteMs),
        });
        if (!r.ok) return false;
        const dados = (await r.json()) as RespostaTurnstile;
        // as chaves reais devolvem a ação do painel; só as de teste (uso local) vêm sem "action"
        const acaoConfere = dados.action === ACAO_LOGIN || (!exigirAcao && dados.action === undefined);
        return dados.success === true && acaoConfere;
      } catch {
        return false;
      }
    },
  };
}

/** Sem captcha: só para testes automáticos e uso local. A configuração impede isso em produção. */
export const verificadorDesligado: VerificadorHumano = { verificar: async () => true };
