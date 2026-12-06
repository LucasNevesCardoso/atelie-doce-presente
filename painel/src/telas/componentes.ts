import { el } from '../dom.ts';
import { precoExibido } from '../formato.ts';

/** Preço como o site mostra: antigo riscado + novo em destaque + selo de desconto. */
export function celulaPreco(atualCentavos: number, anteriorCentavos: number | null, descontoPct: number): HTMLElement {
  const preco = precoExibido(atualCentavos, anteriorCentavos, descontoPct);
  return el('span', { class: 'preco' },
    preco.riscado && el('s', { class: 'antes' }, preco.riscado),
    el('strong', { class: preco.riscado ? 'agora destaque' : 'agora' }, preco.atual),
    preco.desconto && el('em', { class: 'off' }, preco.desconto),
  );
}

export function tabela(cabecalhos: readonly string[], linhas: readonly HTMLTableRowElement[], vazio: string): HTMLElement {
  if (linhas.length === 0) return el('p', { class: 'vazio' }, vazio);
  return el('div', { class: 'rolagem' },
    el('table', {},
      el('thead', {}, el('tr', {}, ...cabecalhos.map((c) => el('th', { scope: 'col' }, c)))),
      el('tbody', {}, ...linhas),
    ),
  );
}

export function tag(texto: string, classe: string): HTMLElement {
  return el('span', { class: `tag ${classe}` }, texto);
}
