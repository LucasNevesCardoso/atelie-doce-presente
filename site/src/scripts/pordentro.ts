// Ficha do produto: seção fixada na rolagem, 4 passos com a caixa girando 180°/passo
// e a "tempestade" de enfeites no fim. A caixa é desenhada pelo hero (WebGL) ou aqui em CSS 3D (reserva).
import { reduz, clamp, lerp, easeInOut, tween, type Tween } from './motion';
import { palco } from './palco';
import type { Produto } from './arte';
import { precoTexto } from './preco';

const ANG = [0, 180, 360, 720];
const seno = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

export interface Enfeite { nome: string; x: number; y: number; w: number; h: number }
export interface PorDentro { produto(p: Produto, frente: string, verso: string): void }

export function iniciarPorDentro(opts: {
  aoQuero(rect: DOMRect): void;
  rolar(y: number): void;
  atlas: { src: string; w: number; h: number } | null;
  enfeites: Enfeite[];
}): PorDentro {
  const sec = document.getElementById('por-dentro')!;
  const inBar = document.getElementById('inBar')!;
  const tit = sec.querySelector<HTMLElement>('.in-tit')!;
  const txt = sec.querySelector<HTMLElement>('.in-txt')!;
  const num = sec.querySelector<HTMLElement>('.in-num')!;
  const escuro = sec.querySelector<HTMLElement>('.in-dark')!;
  const passos = [...sec.querySelectorAll<HTMLButtonElement>('.in-passos button')];
  const quero = document.getElementById('in-quero') as HTMLButtonElement;
  const camadas = [sec.querySelector<HTMLElement>('.storm.atras')!, sec.querySelector<HTMLElement>('.storm.frente')!];

  const TXT = [
    { t: '', d: '' },
    { t: 'Rótulo', d: 'Nome, peso e descrição da página do produto da marca, sem adjetivos de propaganda. Ingredientes e alergênicos: consulte o rótulo.' },
    { t: 'Como pedir', d: 'Adicione ao pedido e envie a lista pelo WhatsApp. Preço e disponibilidade são confirmados na conversa.' },
    { t: '', d: '' },
  ];
  let prod: Produto | null = null;

  // caixa em CSS 3D (quando não há WebGL)
  const cx = document.createElement('div'); cx.className = 'cx3d';
  cx.innerHTML = '<img class="face f" alt=""><img class="face v" alt="">';
  inBar.appendChild(cx);
  const [imF, imV] = [...cx.querySelectorAll('img')];

  // ---------- passos ----------
  let atual = -1, baseRy = 0, rzFlip = 0, tw: Tween | null = null;
  function textos(n: number) {
    const d = n === 3 && prod ? { t: prod.curto, d: `${prod.peso ? prod.peso + ' · ' : ''}${precoTexto(prod)}` }
      : n === 0 && prod ? { t: prod.curto, d: `Linha ${prod.linha}. Role para ver a embalagem, o rótulo e o preço.` } : TXT[n];
    const troca = () => { tit.textContent = d.t; txt.textContent = d.d; num.textContent = String(n + 1).padStart(2, '0'); };
    passos.forEach((b, i) => b.setAttribute('aria-current', String(i === n)));
    sec.classList.toggle('final', n === 3);
    quero.tabIndex = n === 3 ? 0 : -1;
    if (reduz) { troca(); return; }
    for (const el of [tit, txt, num]) el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-12px)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => {
      troca();
      [tit, txt, num].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 50, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }));
    }, 210);
  }
  function irPasso(n: number) {
    const de = baseRy, para = ANG[n], dir = Math.sign(para - de) || 1;
    atual = n;
    tw?.cancel();
    const ms = reduz ? 0 : Math.min(1300, (720 * Math.abs(para - de)) / 180);
    let trocou = false;
    tw = tween(ms, seno, (v, t) => {
      baseRy = lerp(de, para, v);
      rzFlip = 14 * Math.sin(Math.PI * t) * dir;
      if (!trocou && t >= 0.38) { trocou = true; textos(n); }
    }, () => { rzFlip = 0; if (!trocou) textos(n); });
  }
  passos.forEach((b, i) => b.addEventListener('click', () => {
    const r = sec.getBoundingClientRect();
    opts.rolar(scrollY + r.top + (i * 0.19 + 0.1) * (r.height - innerHeight));
  }));
  quero.addEventListener('click', () => opts.aoQuero(inBar.getBoundingClientRect()));

  // ---------- tempestade ----------
  let semente = 7;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const tipos = opts.atlas && opts.enfeites.length ? opts.enfeites : null;
  const pecas = Array.from({ length: 20 }, (_, i) => {
    const atras = i % 5 < 2; // 8 atrás da caixa, 12 na frente
    const el = document.createElement('span');
    el.className = 'peca';
    let tam = (atras ? 0.62 : 1) * (26 + rnd() * 34);
    if (tipos) {
      const e = tipos[i % tipos.length];
      const a = opts.atlas!, k = tam / Math.max(e.w, e.h);
      Object.assign(el.style, {
        width: e.w * k + 'px', height: e.h * k + 'px', backgroundImage: `url(${a.src})`,
        backgroundSize: `${a.w * k}px ${a.h * k}px`, backgroundPosition: `${-e.x * k}px ${-e.y * k}px`,
      });
    } else {
      const t = i % 3;
      el.classList.add(['estrela', 'fita', 'confete'][t]);
      if (t === 0) { el.textContent = '✦'; el.style.fontSize = tam + 'px'; }
      if (t === 1) tam *= 1.1;
    }
    camadas[atras ? 0 : 1].appendChild(el);
    return { el, atras, th: i * 2.39996, dir: i % 2 ? 1 : -1, r0: 0.62 + rnd() * 0.3, rmin: 0.55 + rnd() * 0.55, rot: rnd() * 360, vel: 0.7 + rnd() * 0.6, vis: false };
  });
  function tempestade(q: number) {
    const ligada = q > 0 && q < 1 && !reduz;
    sec.classList.toggle('tempestade', ligada);
    if (!ligada) { for (const p of pecas) if (p.vis) { p.el.style.opacity = '0'; p.vis = false; } return; }
    const rb = inBar.getBoundingClientRect();
    const cx0 = rb.left + rb.width / 2, cy0 = rb.top + rb.height / 2, M = Math.max(innerWidth, innerHeight);
    for (const p of pecas) {
      const R = q < 0.55 ? lerp(p.r0 * M, p.rmin * rb.height, 1 - Math.pow(1 - q / 0.55, 3)) : lerp(p.rmin * rb.height, p.r0 * M * 1.15, Math.pow((q - 0.55) / 0.45, 2));
      const a = p.th + p.dir * 2.4 * Math.PI * q * p.vel;
      const x = cx0 + Math.cos(a) * R, y = cy0 + Math.sin(a) * R * 0.8;
      const op = clamp(Math.min(q / 0.08, (1 - q) / 0.12));
      p.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${p.rot + p.dir * 540 * q}deg)`;
      p.el.style.opacity = String(op * (p.atras ? 0.75 : 1));
      p.vis = true;
    }
  }

  // ---------- laço ----------
  function quadro(now: number) {
    const r = sec.getBoundingClientRect(), vh = innerHeight;
    const p = clamp(-r.top / Math.max(1, r.height - vh));
    const n = Math.min(3, Math.floor(Math.min(p, 0.759) / 0.19));
    const q = clamp((p - 0.76) / 0.24);
    if (n !== atual) irPasso(n);
    palco.ry = baseRy + 720 * easeInOut(q);
    palco.rz = rzFlip;
    palco.s = 1 + 0.06 * Math.sin(Math.PI * q);
    palco.bob = reduz ? 0 : Math.sin(now / 900) * 6;
    if (r.top < vh && r.bottom > 0) {
      escuro.style.opacity = String(0.45 * Math.sin(Math.PI * q));
      tempestade(q);
      if (document.documentElement.dataset.render !== 'gl') {
        cx.style.transform = `translateY(${palco.bob}px) rotateZ(${palco.rz}deg) rotateY(${palco.ry}deg) scale(${palco.s})`;
      }
    }
    requestAnimationFrame(quadro);
  }
  requestAnimationFrame(quadro);

  return {
    produto(p, frente, verso) {
      prod = p;
      sec.style.setProperty('--c', p.cor);
      imF.src = frente; imV.src = verso;
      if (atual === 0 || atual === 3) textos(atual);
    },
  };
}
