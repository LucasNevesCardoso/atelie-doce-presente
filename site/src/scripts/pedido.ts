// Lista do pedido + mensagem pronta para o WhatsApp (sem checkout, sem dados guardados no servidor).
import { nomeComPeso, nomeSemPeso, type Produto } from './arte';
import { reduz, voo } from './motion';
import { EVENTO_PRECOS, precoHtml, precoTexto, reais } from './preco';

const CHAVE = 'adp-pedido';
type Itens = Map<string, number>;

export interface Pedido { add(sku: string, origem?: DOMRect | null, arte?: string): void; abrir(): void }

export function iniciarPedido(produtos: Produto[], whatsapp: string, arte: (p: Produto) => string): Pedido {
  const porSku = new Map(produtos.map((p) => [p.sku, p]));
  let itens: Itens = new Map();
  try { itens = new Map(JSON.parse(sessionStorage.getItem(CHAVE) || '[]')); } catch { /* vazio */ }
  for (const k of [...itens.keys()]) if (!porSku.has(k)) itens.delete(k);

  const gav = document.getElementById('pedido')!;
  const lista = gav.querySelector<HTMLUListElement>('.itens')!;
  const vazio = gav.querySelector<HTMLElement>('.vazio-ped')!;
  const enviar = document.getElementById('enviar') as HTMLAnchorElement;
  const nota = gav.querySelector<HTMLElement>('.nota-num')!;
  const resumo = gav.querySelector<HTMLElement>('.resumo')!;
  const badges = [...document.querySelectorAll<HTMLElement>('[data-badge]')];
  const barra = document.getElementById('barra');

  const total = () => [...itens.values()].reduce((a, b) => a + b, 0);
  const salvar = () => sessionStorage.setItem(CHAVE, JSON.stringify([...itens]));
  const temTodosOsPrecos = () => [...itens.keys()].every((s) => porSku.get(s)!.preco !== null);
  const somaCentavos = () => [...itens].reduce((a, [s, q]) => a + Math.round(porSku.get(s)!.preco! * 100) * q, 0);

  function mensagem() {
    const entrega = (gav.querySelector<HTMLInputElement>('input[name="entrega"]:checked')?.value) || 'combinar';
    const linhas = [...itens].map(([sku, q]) => {
      const p = porSku.get(sku)!;
      return `• ${q}x ${nomeComPeso(p)}${p.preco ? ` · ${precoTexto(p)} cada` : ''}`;
    });
    const soma = temTodosOsPrecos() ? somaCentavos() : 0;
    return [
      'Olá! Vim pelo site do Ateliê Doce Presente e quero fazer um pedido:',
      '',
      ...linhas,
      '',
      soma ? `Total pelo site: ${reais(soma / 100)} (confirmar)` : 'Pode me passar o preço e a disponibilidade?',
      entrega === 'retirada' ? 'Prefiro retirar.' : 'Quero combinar a entrega.',
    ].join('\n');
  }

  function link() {
    const txt = encodeURIComponent(mensagem());
    return whatsapp ? `https://wa.me/${whatsapp}?text=${txt}` : `https://wa.me/?text=${txt}`;
  }

  function atualizar(pop = false) {
    const n = total();
    for (const b of badges) {
      b.textContent = String(n);
      b.classList.toggle('on', n > 0);
      if (pop && !reduz) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    }
    barra?.classList.toggle('tem', n > 0);
    document.querySelectorAll<HTMLElement>('.mais[data-sku]').forEach((m) => {
      const q = itens.get(m.dataset.sku!) || 0;
      m.classList.toggle('tem', q > 0);
      m.querySelector('.qt')!.textContent = String(q);
    });
    lista.innerHTML = '';
    for (const [sku, q] of itens) {
      const p = porSku.get(sku)!;
      const li = document.createElement('li');
      li.style.setProperty('--c', p.cor);
      li.innerHTML = `<img src="${arte(p)}" alt=""><div><div class="n"></div><div class="s">${p.peso ? p.peso + ' · ' : ''}${precoHtml(p)}</div></div>
        <div class="qtd"><button type="button" data-d="-1" aria-label="Tirar um">−</button><output>${q}</output><button type="button" data-d="1" aria-label="Pôr mais um">+</button></div>`;
      li.querySelector('.n')!.textContent = nomeSemPeso(p);
      li.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
        const nq = (itens.get(sku) || 0) + Number(b.dataset.d);
        if (nq <= 0) itens.delete(sku); else itens.set(sku, nq);
        salvar(); atualizar();
      }));
      lista.appendChild(li);
    }
    vazio.hidden = n > 0;
    enviar.setAttribute('aria-disabled', String(n === 0));
    enviar.href = n ? link() : '#';
    resumo.innerHTML = `<span>${n} ${n === 1 ? 'item' : 'itens'}</span><b>${n && temTodosOsPrecos() ? reais(somaCentavos() / 100) : 'preço: consulte'}</b>`;
  }

  // voo até o contador (spec: 900 ms, 3 quadros-chave)
  function voar(origem: DOMRect, src: string, fim: () => void) {
    const alvoEl = [...document.querySelectorAll<HTMLElement>('[data-alvo-voo]')].find((e) => e.offsetParent !== null);
    if (!alvoEl || reduz) { fim(); return; }
    const a = alvoEl.getBoundingClientRect();
    const im = document.createElement('img');
    im.src = src; im.className = 'voo'; im.alt = '';
    Object.assign(im.style, { left: origem.left + 'px', top: origem.top + 'px', width: origem.width + 'px', height: origem.height + 'px' });
    document.body.appendChild(im);
    const dx = a.left + a.width / 2 - (origem.left + origem.width / 2);
    const dy = a.top + a.height / 2 - (origem.top + origem.height / 2);
    const k = Math.min(0.2, 30 / origem.height), lift = Math.min(160, 0.35 * Math.abs(dy) + 60);
    const anim = im.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1 },
      { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - lift}px) scale(${0.45 + k}) rotate(-10deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k}) rotate(-18deg)`, opacity: 0.15 },
    ], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' });
    void voo;
    anim.onfinish = () => {
      im.remove();
      alvoEl.classList.remove('chip-bump'); void alvoEl.offsetWidth; alvoEl.classList.add('chip-bump');
      fim();
    };
  }

  function abrir() {
    gav.classList.add('aberto'); gav.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    (gav.querySelector('.fechar') as HTMLElement).focus();
  }
  function fechar() {
    gav.classList.remove('aberto'); gav.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }
  gav.querySelectorAll('.fechar, .fundo').forEach((b) => b.addEventListener('click', fechar));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && gav.classList.contains('aberto')) fechar(); });
  document.querySelectorAll('[data-abrir-pedido]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); abrir(); }));
  gav.querySelectorAll('input[name="entrega"]').forEach((i) => i.addEventListener('change', () => atualizar()));
  enviar.addEventListener('click', (e) => { if (!total()) e.preventDefault(); });
  if (!whatsapp) nota.hidden = false;

  atualizar();
  document.addEventListener(EVENTO_PRECOS, () => atualizar());

  return {
    add(sku, origem, src) {
      const p = porSku.get(sku); if (!p) return;
      itens.set(sku, (itens.get(sku) || 0) + 1); salvar();
      if (origem && src) voar(origem, src, () => atualizar(true)); else atualizar(true);
    },
    abrir,
  };
}
