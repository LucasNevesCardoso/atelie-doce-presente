// Foco de um diálogo modal: prende Tab/Shift+Tab, deixa o resto da página inerte e devolve o foco a quem abriu.

/**
 * Para onde levar o foco ao apertar Tab, ou null para o navegador seguir a ordem normal.
 * Só interfere nas pontas da lista e quando o foco está fora dela.
 */
export function destinoTab<T>(lista: readonly T[], atual: T | null, voltar: boolean): T | null {
  if (!lista.length) return null;
  const i = atual === null ? -1 : lista.indexOf(atual);
  const primeiro = lista[0], ultimo = lista[lista.length - 1];
  if (i < 0) return voltar ? ultimo : primeiro;
  if (!voltar && i === lista.length - 1) return primeiro;
  if (voltar && i === 0) return ultimo;
  return null;
}

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Elementos que o Tab alcança, na ordem; de cada grupo de rádios só o marcado (como o navegador faz). */
function focaveis(caixa: HTMLElement): HTMLElement[] {
  return [...caixa.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((e) => {
    if (!e.getClientRects().length || e.closest('[hidden], [inert]')) return false;
    if (e instanceof HTMLInputElement && e.type === 'radio' && !e.checked) {
      const grupo = [...caixa.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(e.name)}"]`)];
      return !grupo.some((r) => r.checked) && grupo[0] === e;
    }
    return true;
  });
}

export interface Modal { abrir(inicial: HTMLElement): void; fechar(reserva?: HTMLElement): void }

/** `raiz`: o diálogo (filho direto do body); `caixa`: a parte que recebe o foco. */
export function modal(raiz: HTMLElement, caixa: HTMLElement): Modal {
  let quemAbriu: HTMLElement | null = null;
  let inertes: HTMLElement[] = [];

  function noTab(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const lista = focaveis(caixa);
    const atual = document.activeElement instanceof HTMLElement && caixa.contains(document.activeElement) ? document.activeElement : null;
    const alvo = lista.length ? destinoTab(lista, atual, e.shiftKey) : caixa;
    if (alvo) { e.preventDefault(); alvo.focus(); }
  }

  return {
    abrir(inicial) {
      quemAbriu = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      inertes = [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== raiz && !e.inert);
      for (const e of inertes) e.inert = true;
      document.addEventListener('keydown', noTab);
      inicial.focus();
    },
    fechar(reserva) {
      document.removeEventListener('keydown', noTab);
      for (const e of inertes) e.inert = false;
      inertes = [];
      const volta = quemAbriu?.isConnected && quemAbriu.getClientRects().length ? quemAbriu : reserva;
      quemAbriu = null;
      volta?.focus();
    },
  };
}
