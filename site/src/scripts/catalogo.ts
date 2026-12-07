// Catálogo: filtros com FLIP (ideia do naocodei #21, código próprio), inclinação + luz no card (#12), poke.
import { reduz } from './motion';
import { cardEstado } from './palco';
import type { Pedido } from './pedido';
import { precoHtml, type ComPreco } from './preco';

export function iniciarCatalogo(pedido: Pedido, arte: (sku: string) => string) {
  const grade = document.querySelector<HTMLElement>('.grade')!;
  const cards = [...grade.querySelectorAll<HTMLElement>('.card')];
  const chips = [...document.querySelectorAll<HTMLButtonElement>('.chip[data-filtro]')];
  const vazio = document.querySelector<HTMLElement>('.vazio')!;
  let ocupado = false;

  function aplicar(chip: HTMLButtonElement) {
    if (ocupado) return;
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    const [tipo, valor] = (chip.dataset.filtro || 'todos:').split(':');
    const passa = (c: HTMLElement) => tipo === 'todos' || (c.dataset[tipo] || '').split('|').includes(valor);
    const antes = new Map(cards.filter((c) => !c.hidden).map((c) => [c, c.getBoundingClientRect()]));
    const saem = cards.filter((c) => !c.hidden && !passa(c));
    const fim = () => {
      saem.forEach((c) => { c.hidden = true; c.classList.remove('sumindo'); });
      const entram = cards.filter((c) => c.hidden && passa(c));
      entram.forEach((c) => { c.hidden = false; });
      vazio.hidden = cards.some((c) => !c.hidden);
      if (reduz) { ocupado = false; return; }
      cards.filter((c) => !c.hidden).forEach((c) => {
        const a = antes.get(c), d = c.getBoundingClientRect();
        if (a) c.animate([{ transform: `translate(${a.left - d.left}px, ${a.top - d.top}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,.8,.24,1)' });
        else c.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 120, easing: 'cubic-bezier(.22,.8,.24,1)', fill: 'backwards' });
      });
      setTimeout(() => { ocupado = false; }, 540);
    };
    ocupado = true;
    if (saem.length && !reduz) { saem.forEach((c) => c.classList.add('sumindo')); setTimeout(fim, 180); } else fim();
  }
  chips.forEach((c) => c.addEventListener('click', () => aplicar(c)));

  // inclinação (só mouse); a caixa viajante lê cardEstado para acompanhar
  const fino = matchMedia('(hover: hover) and (pointer: fine)').matches;
  cards.forEach((card) => {
    const pk = card.querySelector<HTMLElement>('.pk')!;
    const st = { tx: 0, ty: 0, poke: -1e9 };
    cardEstado.set(card, st);
    if (fino && !reduz) {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `translateY(-8px) rotateX(${-y * 12}deg) rotateY(${x * 12}deg)`;
        card.style.boxShadow = '0 24px 40px -18px rgba(40,30,20,.35)';
        card.style.setProperty('--mx', `${(x + 0.5) * 100}%`); card.style.setProperty('--my', `${(y + 0.5) * 100}%`);
        st.tx = -y * 12; st.ty = x * 12;
      });
      card.addEventListener('pointerleave', () => { card.style.transform = ''; card.style.boxShadow = ''; st.tx = st.ty = 0; });
    }
    card.querySelector('.foto')!.addEventListener('click', () => {
      if (reduz) return;
      st.poke = performance.now();
      pk.classList.remove('poke'); void pk.offsetWidth; pk.classList.add('poke');
    });
    const mais = card.querySelector<HTMLButtonElement>('.mais')!;
    mais.addEventListener('click', () => pedido.add(mais.dataset.sku!, pk.getBoundingClientRect(), arte(mais.dataset.sku!)));
  });
}

/** Troca "consulte" pelo preço nos cards que ganharam preço e esconde os avisos de "preço no WhatsApp". */
export function mostrarPrecosNoCatalogo(porSku: ReadonlyMap<string, ComPreco>) {
  document.querySelectorAll<HTMLElement>('.card[data-sku]').forEach((card) => {
    const p = porSku.get(card.dataset.sku!);
    const alvo = card.querySelector<HTMLElement>('.preco');
    if (!p || p.preco === null || !alvo) return;
    alvo.classList.toggle('com-desconto', p.precoAnterior != null && p.precoAnterior > p.preco);
    alvo.innerHTML = `${precoHtml(p)}<small>preço da revendedora</small>`;
  });
  document.querySelectorAll<HTMLElement>('[data-sem-preco]').forEach((el) => { el.hidden = true; });
}