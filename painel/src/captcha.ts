// Captcha do login (Cloudflare Turnstile). O servidor diz se está ligado e qual a chave pública.

const URL_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface OpcoesTurnstile {
  sitekey: string;
  action: string;
  language: string;
  theme: 'light' | 'dark' | 'auto';
  callback: (resposta: string) => void;
  'expired-callback': () => void;
  'error-callback': () => void;
}

interface Turnstile {
  render(alvo: HTMLElement, opcoes: OpcoesTurnstile): string;
  reset(id: string): void;
}

declare global {
  interface Window { turnstile?: Turnstile }
}

export interface Captcha {
  /** Resposta atual; null enquanto a verificação não terminou ou depois de vencer. */
  resposta(): string | null;
  /** Cada resposta vale uma vez: depois de cada tentativa de login, pede outra. */
  renovar(): void;
}

/** Sem captcha no servidor (uso local): não desenha nada e sempre responde vazio. */
export const semCaptcha: Captcha = { resposta: () => '', renovar: () => undefined };

let carregamento: Promise<Turnstile> | null = null;

function carregarTurnstile(): Promise<Turnstile> {
  carregamento ??= new Promise<Turnstile>((ok, falhar) => {
    const script = document.createElement('script');
    script.src = URL_SCRIPT;
    script.async = true;
    script.addEventListener('load', () => (window.turnstile ? ok(window.turnstile) : falhar(new Error('turnstile'))));
    script.addEventListener('error', () => { carregamento = null; falhar(new Error('turnstile')); });
    document.head.append(script);
  });
  return carregamento;
}

/**
 * Desenha o captcha em `alvo`. `aoMudar(pronto)` avisa quando há (ou deixa de haver) resposta válida,
 * para a tela ligar e desligar o botão de entrar.
 */
export async function montarCaptcha(alvo: HTMLElement, chaveSite: string, acao: string, aoMudar: (pronto: boolean) => void): Promise<Captcha> {
  const turnstile = await carregarTurnstile();
  let atual: string | null = null;
  const definir = (resposta: string | null) => { atual = resposta; aoMudar(resposta !== null); };
  const id = turnstile.render(alvo, {
    sitekey: chaveSite,
    action: acao,
    language: 'pt-br',
    theme: 'light',
    callback: (resposta) => definir(resposta),
    'expired-callback': () => definir(null),
    'error-callback': () => definir(null),
  });
  return {
    resposta: () => atual,
    renovar() { definir(null); turnstile.reset(id); },
  };
}
