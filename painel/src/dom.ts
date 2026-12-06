// Montagem de elementos sem innerHTML: todo texto entra como textContent.

type Filho = Node | string | null | undefined | false;
type Atributos = Record<string, string | boolean | undefined>;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  atributos: Atributos = {},
  ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const elemento = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) {
    if (valor === undefined || valor === false) continue;
    elemento.setAttribute(nome, valor === true ? '' : valor);
  }
  for (const filho of filhos) {
    if (filho === null || filho === undefined || filho === false) continue;
    elemento.append(typeof filho === 'string' ? document.createTextNode(filho) : filho);
  }
  return elemento;
}

export function trocarConteudo(alvo: Element, ...filhos: Filho[]): void {
  alvo.replaceChildren(...filhos.filter((f): f is Node | string => f !== null && f !== undefined && f !== false));
}

export function aviso(texto: string, tipo: 'erro' | 'ok' | 'info' = 'info'): HTMLElement {
  return el('p', { class: `aviso aviso-${tipo}`, role: tipo === 'erro' ? 'alert' : 'status' }, texto);
}
