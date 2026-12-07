// "Monte sua cesta": até MAX_CESTA presentes dentro da cesta, em escala real (o que couber), escolha pela miniatura, pedido pelo WhatsApp ou para a lista do pedido.
import { gsap } from 'gsap';
import { reduz, aoVer } from './motion';
import { dims, nomeComPeso, type Produto } from './arte';
import type { Pedido } from './pedido';
import { lerCestaSalva } from './sessao';
import { MAX_CESTA, CESTA_INICIAL, alternar, arranjoCesta, cabe, caixaDe, noRecorte } from './cesta-arranjo';

const CHAVE = 'adp-cesta';
const X = '<svg viewBox="0 0 16 16" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>';
/** Largura/altura da arte do presente: a foto recortada ou a caixa provisória. */
const presente = (p: Produto) => { const d = dims(p); return { prop: d.pw / d.ph, alturaCm: p.alturaCm }; };
const num = (im: Element, prop: string) => gsap.getProperty(im, prop) as number;

export function iniciarCesta(opts: { produtos: Produto[]; arte(p: Produto): string; pedido: Pedido; whatsapp: string; inicial(n: number): Produto[] }) {
  const sec = document.getElementById('cesta')!;
  const porSku = new Map(opts.produtos.map((p) => [p.sku, p]));
  const cena = sec.querySelector<HTMLElement>('.cena')!;
  const frente = cena.querySelector('.frente')!;
  const nomes = sec.querySelector<HTMLUListElement>('.cesta-nomes')!;
  const miniaturas = [...sec.querySelectorAll<HTMLButtonElement>('.mini[data-sku]')];
  const wa = document.getElementById('cesta-wa') as HTMLAnchorElement;
  const pr = document.getElementById('cesta-add') as HTMLButtonElement;
  const aviso = sec.querySelector<HTMLElement>('.cesta-aviso')!;
  const conta = sec.querySelector<HTMLElement>('.cesta-conta')!;
  const cabem = (l: string[]) => cabe(l.map((s) => presente(porSku.get(s)!)));
  let itens = lerCestaSalva(sessionStorage.getItem(CHAVE), porSku, MAX_CESTA);
  while (!cabem(itens)) itens = itens.slice(0, -1);
  let mexeu = itens.length > 0;
  const fotos = new Map<string, HTMLImageElement>();

  function mensagem() {
    const lista = itens.map((s) => `• ${nomeComPeso(porSku.get(s)!)}`);
    return ['Olá! Vim pelo site do Ateliê Doce Presente e quero montar uma cesta com:', '', ...lista, '', 'Pode me passar o preço e a disponibilidade?'].join('\n');
  }

  /** Põe cada presente no lugar dele: o novo cai na cesta, os outros se reacomodam. */
  function arrumar(novo?: string) {
    for (const [sku, im] of fotos) {
      if (itens.includes(sku)) continue;
      fotos.delete(sku);
      gsap.killTweensOf(im);
      if (reduz) im.remove();
      else gsap.to(im, { opacity: 0, scale: 0.7, duration: 0.22, ease: 'power2.in', onComplete: () => im.remove() });
    }
    const lugares = arranjoCesta(itens.map((s) => presente(porSku.get(s)!)));
    itens.forEach((sku, i) => {
      let im = fotos.get(sku);
      const estreia = !im;
      if (!im) {
        im = document.createElement('img');
        im.className = 'item'; im.alt = ''; im.decoding = 'async';
        im.src = opts.arte(porSku.get(sku)!);
        cena.insertBefore(im, frente);
        fotos.set(sku, im);
      }
      const l = lugares[i], alvo = noRecorte(caixaDe(l));
      im.style.zIndex = String(l.z);
      if (estreia || reduz) {
        Object.assign(im.style, alvo); gsap.set(im, { rotation: l.rot });
        if (sku === novo && !reduz) gsap.from(im, { yPercent: -160, opacity: 0, duration: 0.8, ease: 'bounce.out' });
        return;
      }
      // FLIP: o lugar muda de uma vez e a volta é só transform (sem refazer layout a cada quadro)
      const antes = { cx: im.offsetLeft + im.offsetWidth / 2 + num(im, 'x'), base: im.offsetTop + im.offsetHeight + num(im, 'y'), w: im.offsetWidth * num(im, 'scaleX'), h: im.offsetHeight * num(im, 'scaleY') };
      Object.assign(im.style, alvo);
      const w = im.offsetWidth, h = im.offsetHeight;
      gsap.fromTo(im,
        { x: antes.cx - (im.offsetLeft + w / 2), y: antes.base - (im.offsetTop + h), scaleX: antes.w / w, scaleY: antes.h / h },
        { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: l.rot, duration: 0.55, ease: 'power3.out', overwrite: 'auto' });
    });
  }

  function chip(p: Produto) {
    const li = document.createElement('li');
    const nome = document.createElement('span');
    nome.textContent = p.curto;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tirar'; b.innerHTML = X;
    b.setAttribute('aria-label', `Tirar ${p.nome} da cesta`);
    b.addEventListener('click', () => {
      const i = itens.indexOf(p.sku);
      por(p.sku);
      // o foco não se perde: vai para o próximo × (ou para a primeira miniatura, se a cesta esvaziou)
      const resto = nomes.querySelectorAll<HTMLButtonElement>('.tirar');
      (resto[Math.min(i, resto.length - 1)] || miniaturas[0])?.focus();
    });
    li.append(nome, b);
    return li;
  }

  function desenhar(novo?: string) {
    sessionStorage.setItem(CHAVE, JSON.stringify(itens));
    arrumar(novo);
    nomes.replaceChildren(...itens.map((s) => chip(porSku.get(s)!)));
    const n = itens.length;
    miniaturas.forEach((m) => m.setAttribute('aria-pressed', String(itens.includes(m.dataset.sku!))));
    conta.textContent = `${n} ${n === 1 ? 'presente' : 'presentes'}`;
    wa.setAttribute('aria-disabled', String(n === 0));
    pr.disabled = n === 0;
    const t = encodeURIComponent(mensagem());
    wa.href = n ? (opts.whatsapp ? `https://wa.me/${opts.whatsapp}?text=${t}` : `https://wa.me/?text=${t}`) : '#';
    const ultimo = itens.at(-1);
    if (ultimo) sec.style.setProperty('--g', porSku.get(ultimo)!.cor);
  }

  function por(sku: string) {
    mexeu = true;
    const r = alternar(itens, sku, cabem);
    // a região fica sempre no DOM para o leitor de tela anunciar a troca do texto
    const motivo = itens.length >= MAX_CESTA ? `A cesta tem ${MAX_CESTA} lugares.` : 'Esse presente não cabe mais na cesta.';
    aviso.textContent = r.cheia ? `${motivo} Tire um no × para trocar.` : '';
    if (r.cheia) {
      if (!reduz) gsap.fromTo(cena, { x: -10 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
      return;
    }
    const entrou = r.itens.length > itens.length;
    itens = r.itens;
    desenhar(entrou ? sku : undefined);
  }

  miniaturas.forEach((m) => m.addEventListener('click', () => por(m.dataset.sku!)));
  wa.addEventListener('click', (e) => { if (!itens.length) e.preventDefault(); });
  pr.addEventListener('click', () => {
    itens.forEach((sku, i) => {
      const im = fotos.get(sku)!;
      setTimeout(() => opts.pedido.add(sku, im.getBoundingClientRect(), opts.arte(porSku.get(sku)!)), i * 140);
    });
  });

  // começa com alguns presentes quando a seção aparece (se a pessoa ainda não mexeu)
  aoVer(sec, () => {
    if (mexeu || itens.length) return;
    opts.inicial(CESTA_INICIAL).forEach((p, i) => setTimeout(() => {
      if (mexeu || itens.includes(p.sku) || !cabem([...itens, p.sku])) return;
      itens = [...itens, p.sku];
      desenhar(p.sku);
    }, reduz ? 0 : 250 + i * 200));
  }, 0.3);

  desenhar();
}
