// "Monte sua cesta": 3 lugares, escolha por miniatura, pedido pelo WhatsApp ou para a lista do pedido.
import { reduz, aoVer } from './motion';
import { nomeComPeso, type Produto } from './arte';
import type { Pedido } from './pedido';

const CHAVE = 'adp-cesta';
const LUGARES = 3;

export function iniciarCesta(opts: { produtos: Produto[]; arte(p: Produto): string; pedido: Pedido; whatsapp: string; inicial(): Produto[] }) {
  const sec = document.getElementById('cesta')!;
  const porSku = new Map(opts.produtos.map((p) => [p.sku, p]));
  const slots = [...sec.querySelectorAll<HTMLElement>('.slot')];
  const miniaturas = [...sec.querySelectorAll<HTMLButtonElement>('.mini[data-sku]')];
  const wa = document.getElementById('cesta-wa') as HTMLAnchorElement;
  const pr = document.getElementById('cesta-add') as HTMLButtonElement;
  const aviso = sec.querySelector<HTMLElement>('.cesta-aviso')!;
  const conta = sec.querySelector<HTMLElement>('.cesta-conta')!;
  let itens: (string | null)[] = [null, null, null];
  let mexeu = false;
  try {
    const s = JSON.parse(sessionStorage.getItem(CHAVE) || '[]');
    if (Array.isArray(s)) { itens = [0, 1, 2].map((i) => (porSku.has(s[i]) ? s[i] : null)); mexeu = itens.some(Boolean); }
  } catch { /* vazio */ }

  function mensagem() {
    const lista = itens.filter(Boolean).map((s) => `• ${nomeComPeso(porSku.get(s!)!)}`);
    return ['Olá! Vim pelo site do Ateliê Doce Presente e quero montar uma cesta com:', '', ...lista, '', 'Pode me passar o preço e a disponibilidade?'].join('\n');
  }

  function desenhar(novo = -1) {
    sessionStorage.setItem(CHAVE, JSON.stringify(itens));
    slots.forEach((sl, i) => {
      const sku = itens[i], p = sku ? porSku.get(sku)! : null;
      sl.classList.toggle('cheio', !!p);
      const img = sl.querySelector('img')!;
      const nome = sl.querySelector<HTMLElement>('.slot-nome')!;
      const tirar = sl.querySelector<HTMLButtonElement>('.tirar')!;
      if (p) {
        if (img.dataset.sku !== p.sku) { img.src = opts.arte(p); img.dataset.sku = p.sku; }
        img.alt = p.nome; nome.textContent = p.curto; tirar.setAttribute('aria-label', `Tirar ${p.nome} da cesta`); tirar.hidden = false;
        if (i === novo && !reduz) img.animate([{ transform: 'translateY(-40px) scale(.6)', opacity: 0 }, { transform: 'translateY(4px) scale(1.04)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.3,1.3,.5,1)' });
      } else { img.removeAttribute('src'); delete img.dataset.sku; img.alt = ''; nome.textContent = `lugar ${i + 1}`; tirar.hidden = true; }
    });
    const n = itens.filter(Boolean).length;
    miniaturas.forEach((m) => m.setAttribute('aria-pressed', String(itens.includes(m.dataset.sku!))));
    conta.textContent = `${n} de ${LUGARES}`;
    wa.setAttribute('aria-disabled', String(n === 0));
    pr.disabled = n === 0;
    const t = encodeURIComponent(mensagem());
    wa.href = n ? (opts.whatsapp ? `https://wa.me/${opts.whatsapp}?text=${t}` : `https://wa.me/?text=${t}`) : '#';
    const ultimo = [...itens].reverse().find(Boolean);
    if (ultimo) sec.style.setProperty('--g', porSku.get(ultimo)!.cor);
  }

  function voar(de: DOMRect, para: DOMRect, src: string) {
    if (reduz) return;
    const im = document.createElement('img');
    im.src = src; im.className = 'voo'; im.alt = '';
    Object.assign(im.style, { left: de.left + 'px', top: de.top + 'px', width: de.width + 'px', height: de.height + 'px', objectFit: 'contain' });
    document.body.appendChild(im);
    const dx = para.left + para.width / 2 - (de.left + de.width / 2), dy = para.top + para.height / 2 - (de.top + de.height / 2);
    const k = para.height / Math.max(1, de.height);
    im.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(${(1 + k) / 2}) rotate(-8deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.2 },
    ], { duration: 520, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = () => im.remove();
  }

  function por(sku: string, origem?: Element) {
    mexeu = true;
    const j = itens.indexOf(sku);
    if (j >= 0) { tirar(j); return; }
    const i = itens.indexOf(null);
    if (i < 0) {
      aviso.hidden = false;
      if (!reduz) sec.querySelector('.slots')!.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 });
      return;
    }
    aviso.hidden = true;
    itens[i] = sku;
    if (origem) voar(origem.getBoundingClientRect(), slots[i].querySelector('.slot-in')!.getBoundingClientRect(), opts.arte(porSku.get(sku)!));
    setTimeout(() => desenhar(i), origem && !reduz ? 380 : 0);
  }
  function tirar(i: number) { mexeu = true; itens[i] = null; aviso.hidden = true; desenhar(); }

  miniaturas.forEach((m) => m.addEventListener('click', () => por(m.dataset.sku!, m.querySelector('.mini-img') || m)));
  slots.forEach((sl, i) => sl.querySelector('.tirar')!.addEventListener('click', () => tirar(i)));
  wa.addEventListener('click', (e) => { if (!itens.some(Boolean)) e.preventDefault(); });
  pr.addEventListener('click', () => {
    itens.forEach((sku, i) => {
      if (!sku) return;
      const im = slots[i].querySelector('img')!;
      setTimeout(() => opts.pedido.add(sku, im.getBoundingClientRect(), opts.arte(porSku.get(sku)!)), i * 140);
    });
  });

  // começa cheia quando a seção aparece (se a pessoa ainda não mexeu)
  aoVer(sec, () => {
    if (mexeu || itens.some(Boolean)) return;
    opts.inicial().slice(0, LUGARES).forEach((p, i) => setTimeout(() => { if (!mexeu || itens[i] === null) { itens[i] = p.sku; desenhar(i); } }, reduz ? 0 : 250 + i * 160));
  }, 0.3);

  desenhar();
}
