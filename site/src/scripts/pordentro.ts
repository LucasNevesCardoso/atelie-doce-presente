// Ficha do produto: seção fixada na rolagem, 4 passos. A caixa fica quase parada: cada passo tem uma pose
// (ângulo e zoom) e a rolagem leva de uma pose à outra. Um só giro curto: frente → verso no Rótulo e volta.
// No fim, alguns enfeites caem uma vez, devagar (nada em loop). A caixa é desenhada pelo hero (WebGL) ou aqui em CSS 3D (reserva).
import { reduz, clamp, lerp } from './motion';
import { POSES, FIM, PASSO, pose } from './ficha-pose';
import { palco } from './palco';
import type { Produto } from './arte';
import { precoTexto } from './preco';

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
  let atual = -1;
  function textos(n: number) {
    const d = n === 3 && prod ? { t: prod.curto, d: `${prod.peso ? prod.peso + ' · ' : ''}${precoTexto(prod)}` }
      : n === 0 && prod ? { t: prod.curto, d: `Linha ${prod.linha}. Role para ver a embalagem, o rótulo e o preço.` } : TXT[n];
    const troca = () => { tit.textContent = d.t; txt.textContent = d.d; num.textContent = String(n + 1).padStart(2, '0'); };
    passos.forEach((b, i) => b.setAttribute('aria-current', String(i === n)));
    sec.classList.toggle('final', n === 3);
    quero.tabIndex = n === 3 ? 0 : -1;
    if (reduz) { troca(); return; }
    for (const el of [tit, txt, num]) el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => {
      troca();
      [tit, txt, num].forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: i * 60, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }));
    }, 190);
  }
  passos.forEach((b, i) => b.addEventListener('click', () => {
    const r = sec.getBoundingClientRect();
    opts.rolar(scrollY + r.top + (i + 0.3) * PASSO * (r.height - innerHeight));
  }));
  quero.addEventListener('click', () => opts.aoQuero(inBar.getBoundingClientRect()));

  // ---------- enfeites do fim: caem uma vez, devagar, guiados pela rolagem ----------
  let semente = 7;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  const tipos = opts.atlas && opts.enfeites.length ? opts.enfeites : null;
  const pecas = Array.from({ length: 10 }, (_, i) => {
    const atras = i % 3 === 0;
    const el = document.createElement('span');
    el.className = 'peca';
    let tam = (atras ? 0.62 : 1) * (22 + rnd() * 26);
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
    // coluna fixa (espalhada), atraso e giro curtos: cada peça cruza a tela uma vez
    return { el, atras, x: (i + 0.5) / 10 + (rnd() - 0.5) * 0.06, atraso: rnd() * 0.35, rot: rnd() * 360, gira: (rnd() - 0.5) * 70, vis: false };
  });
  function enfeites(q: number) {
    const ligado = q > 0 && q < 1 && !reduz;
    if (!ligado) { for (const p of pecas) if (p.vis) { p.el.style.opacity = '0'; p.vis = false; } return; }
    const W = innerWidth, H = innerHeight;
    for (const p of pecas) {
      const t = clamp((q - p.atraso) / 0.65);
      const y = lerp(-0.1, 1.1, t) * H;
      p.el.style.transform = `translate3d(${p.x * W}px, ${y}px, 0) translate(-50%, -50%) rotate(${p.rot + p.gira * t}deg)`;
      p.el.style.opacity = String(clamp(Math.min(t / 0.15, (1 - t) / 0.15)) * (p.atras ? 0.45 : 0.7));
      p.vis = true;
    }
  }

  // ---------- laço: só lê a rolagem; parado quando a seção está fora da tela ----------
  let ry = POSES[0].ry, sc = 1, ultimo = '';
  function quadro() {
    const r = sec.getBoundingClientRect(), vh = innerHeight;
    if (r.top < vh && r.bottom > 0) {
      const p = clamp(-r.top / Math.max(1, r.height - vh));
      const alvo = pose(p), q = clamp((p - FIM) / (1 - FIM));
      if (alvo.texto !== atual) { atual = alvo.texto; textos(atual); }
      // sem movimento: a caixa muda de lado sem girar e sem zoom
      const ryAlvo = reduz ? (Math.abs(alvo.ry - 180) < 90 ? 180 : 0) : alvo.ry;
      const sAlvo = reduz ? 1 : alvo.s;
      // amortecimento curto (sem loop: para quando chega na pose)
      ry = reduz ? ryAlvo : lerp(ry, ryAlvo, 0.18);
      sc = reduz ? sAlvo : lerp(sc, sAlvo, 0.18);
      if (Math.abs(ry - ryAlvo) < 0.05) ry = ryAlvo;
      if (Math.abs(sc - sAlvo) < 0.0005) sc = sAlvo;
      palco.ry = ry; palco.s = sc; palco.rz = reduz ? 0 : 5 * alvo.giro; palco.bob = 0;
      const chave = `${ry.toFixed(2)}|${sc.toFixed(4)}|${palco.rz.toFixed(2)}|${q.toFixed(3)}`;
      if (chave !== ultimo) {
        ultimo = chave;
        escuro.style.opacity = String(0.2 * Math.sin(Math.PI * q));
        enfeites(q);
        if (document.documentElement.dataset.render !== 'gl') cx.style.transform = `rotateZ(${palco.rz}deg) rotateY(${ry}deg) scale(${sc})`;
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
